/* Live тест: реален WebSocket сървър ⇄ агент + клиентска логика. node test/live-server.test.cjs */
'use strict';
const assert = require('assert');
const WebSocket = require('ws');
const { LockServer } = require('../master/server.cjs');
const { AgentLogic } = require('../client/agent-logic.cjs');
const M = require('../shared/model.cjs');

let passed = 0, failed = 0;
const ok = (n, c) => { if (c) { passed++; console.log('  ✓ ' + n); } else { failed++; console.log('  ✗ ' + n); } };

(async () => {
  console.log('\n== Live сървър ⇄ агент (реален ws) ==');
  // ИИ-мостът за инсталации живее на СЪРВЪРА; тук го инжектираме mock (без реален ИИ/Ollama).
  let lastProposeOpts = null;
  const mockBridge = {
    propose: async (app, opts) => { lastProposeOpts = opts || {}; return { ok: true, status: 'pending', proposal: { app, method: 'winget', command: 'winget install -e --id VideoLAN.VLC', isFree: true, source: 'winget' } }; },
    apply: async () => ({ ok: true, status: 'done', log: 'installed' }),
  };
  // no-op авто-стартер на ИИ (в теста не пускаме реален ollama serve)
  const mockAI = { ensureOllama: async () => ({ ok: true, started: false }) };
  const server = new LockServer({ store: {}, saveStore: () => {}, installBridge: mockBridge, aiLauncher: mockAI }).start(0);
  const port = server.wss.address().port;
  const CODE = 'PK-LIVE-0001';
  const agent = new AgentLogic(CODE);

  const ws = new WebSocket('ws://127.0.0.1:' + port);
  const msgs = [];
  ws.on('message', d => { const m = JSON.parse(d); msgs.push(m); });
  function waitFor(type, ms = 2000) {
    return new Promise((res, rej) => { const t0 = Date.now(); (function poll() {
      const m = msgs.find(x => x.type === type && !x.__seen);
      if (m) { m.__seen = true; return res(m); }
      if (Date.now() - t0 > ms) return rej(new Error('timeout: ' + type));
      setTimeout(poll, 15);
    })(); });
  }
  await new Promise(r => ws.on('open', r));

  // 1) hello → welcome (unassigned)
  ws.send(JSON.stringify({ type: 'hello', code: CODE, host: 'pc-live', status: 'waiting', remainingSec: 0 }));
  const wel = await waitFor('welcome');
  ok('welcome: нова машина е unassigned', wel.kind === 'unassigned' && wel.slot === null && wel.seq === 1);

  // 2) assign office slot 2
  server.cmd({ action: 'assign', code: CODE, kind: 'office', slot: 2 });
  const asg = await waitFor('assign');
  ok('assign office slot 2 стига до агента', asg.kind === 'office' && asg.slot === 2);
  agent.setAssign(asg.kind, asg.slot);
  ok('офис + нищо предплатено → агентът ЗАКЛЮЧВА', agent.shouldLock(Date.now()) === true);

  // 3) активна резервация сега → не заключва
  const now = Date.now();
  server.cmd({ action: 'reserve', slot: 2, name: 'Иван', fromTs: now, hours: 1 });
  const rsv = await waitFor('reserve');
  ok('reserve стига до агента', rsv.reservation && rsv.reservation.name === 'Иван');
  agent.upsertReservation(rsv.reservation);
  ok('активна поименна резервация → агентът НЕ заключва', agent.shouldLock(now + 60000) === false);

  // 4) предупреждение ≥4ч (резервация след 3ч)
  server.cmd({ action: 'reserve', slot: 2, name: 'Мария', fromTs: now + 3 * M.HOUR_MS, hours: 1 });
  const rsv2 = await waitFor('reserve');
  agent.upsertReservation(rsv2.reservation);
  const warn = agent.reservationWarning(now);
  ok('агентът смята предупреждение ~180 мин за Мария', warn && warn.name === 'Мария' && warn.minutesLeft >= 179 && warn.minutesLeft <= 181);
  ws.send(JSON.stringify({ type: 'warn-reserve', minutesLeft: warn.minutesLeft, name: warn.name }));
  await new Promise(r => setTimeout(r, 60));
  ok('предупреждението стои И на сървъра (list.warn)', (server.list().find(x => x.code === CODE).warn || {}).name === 'Мария');

  // 5) задача install → ИИ-предложението се прави НА СЪРВЪРА → одобрение → клиентът изпълнява (без ИИ)
  server.cmd({ action: 'setAI', payload: { mode: 'uncensored', model: 'kcy-local', ollamaUrl: 'http://127.0.0.1:11434' } });
  ok('setAI запазва избора на сървърен ИИ', server.store.ai && server.store.ai.model === 'kcy-local' && server.store.ai.mode === 'uncensored');
  server.cmd({ action: 'task', slot: 2, taskKind: 'install', payload: { app: 'VLC' } });
  let instTask = null;
  for (let i = 0; i < 60; i++) { instTask = server.store.tasks.find(t => t.kind === 'install'); if (instTask && (instTask.payload || {}).proposal) break; await new Promise(r => setTimeout(r, 10)); }
  ok('ИИ-предложението се прави на сървъра (не на клиента)', !!(instTask && instTask.payload.proposal && instTask.payload.proposal.command));
  ok('сървърът подава избрания модел на ИИ-моста', lastProposeOpts && lastProposeOpts.model === 'kcy-local');
  ok('чакащата инсталация НЕ се праща на клиента', !msgs.some(m => m.type === 'task' && m.task && m.task.kind === 'install'));
  agent.upsertTask(instTask);
  ok('задача install блокира заключването', agent.ctx(now + 999 * M.HOUR_MS).installTask === true);
  server.cmd({ action: 'approveTask', id: instTask.id });
  const appr = await waitFor('task-approved');
  ok('одобрението с готовата команда стига до клиента', appr.id === instTask.id && !!(appr.proposal && appr.proposal.command));
  ws.send(JSON.stringify({ type: 'task-result', taskId: instTask.id, ok: true, status: 'done', log: 'installed' }));
  await new Promise(r => setTimeout(r, 60));
  ok('сървърът отбелязва задачата done', server.store.tasks.find(t => t.id === instTask.id).status === 'done');

  // 6) време / заключи / отключи
  server.cmd({ action: 'hours', code: CODE, value: 2 });
  const grant = await waitFor('grant');
  ok('grant 2ч стига до агента', grant.hours === 2);
  server.cmd({ action: 'lock', code: CODE }); await waitFor('lock'); ok('lock стига до агента', true);
  server.cmd({ action: 'unlock', code: CODE }); await waitFor('unlock'); ok('unlock стига до агента', true);

  // 7) list() отразява тип/слот/онлайн
  const row = server.list().find(x => x.code === CODE);
  ok('list: офис, слот 2, онлайн', row.kind === 'office' && row.slot === 2 && row.online === true);

  // 8) повторно hello пази идентичността (не дава нов №/тип)
  ws.send(JSON.stringify({ type: 'hello', code: CODE, host: 'pc-live-2' }));
  const wel2 = await waitFor('welcome');
  ok('повторно hello пази № и тип', wel2.seq === 1 && wel2.kind === 'office' && wel2.slot === 2);

  // 9) покупка време вписва плащане с име на ползвателя
  server.cmd({ action: 'setUser', code: CODE, name: 'Петър' });
  server.cmd({ action: 'buyTime', code: CODE, hours: 3, name: 'Петър' });
  const rowU = server.list().find(x => x.code === CODE);
  const repT = M.report(server.store);
  ok('buyTime: записан ползвател + плащане', rowU.user === 'Петър' && repT.byItem['time'] > 0);

  // 10) резервация (предплатена) + месечен график я показва
  const when = new Date(); when.setDate(15); when.setHours(14, 0, 0, 0);
  server.cmd({ action: 'reserve', slot: 2, name: 'Иван', fromTs: when.getTime(), hours: 2 });
  const sch = server.monthSchedule(when.getFullYear(), when.getMonth());
  const day15 = sch.days.find(d => d.date.endsWith('-15'));
  ok('график: резервацията е в деня', !!day15 && day15.entries.some(e => e.type === 'reservation' && e.name === 'Иван'));
  ok('резервацията вписа предплатено', M.report(server.store).byItem['reservation'] > 0);

  // 11) записване за обучение → groupStart + качване на course-data към слота
  server.cmd({ action: 'enroll', name: 'Пешо', payload: { course: 'programming', period: 'm1', groupStart: '2027-01-13' }, slot: 2 });
  const enr = await waitFor('enroll');
  ok('enroll стига до агента с groupStart', enr.enrollment && enr.enrollment.groupStart === '2027-01-13');
  const cd = await waitFor('course-data');
  ok('course-data: курс+уроци+група', cd.course && cd.course.key === 'programming' && cd.course.lessons.length > 0 && cd.group && cd.group.start === '2027-01-13');
  ok('course-data: групата не е активна (<6)', cd.active === false);
  agent.setCourseData(cd);
  ok('агентът пази course-data', !!(agent.courseData && agent.courseData.course));

  // 12) отговор от обучаван → записва се в сървъра (store.answers)
  ws.send(JSON.stringify({ type: 'train-answer', course: 'programming', groupStart: '2027-01-13', dateKey: '2027-01-13', lessonNo: 1, taskId: 'l1', text: 'готово' }));
  await new Promise(r => setTimeout(r, 80));
  const ans = (server.store.answers || []);
  ok('train-answer се записа с курс/урок', ans.length === 1 && ans[0].course === 'programming' && ans[0].lessonNo === 1 && ans[0].text === 'готово');
  ok('server.answers() ги връща', server.answers().length === 1);

  // 13) смяна офис → домашно: освобождава слота, без промяна в дневника
  const ledgerBefore = M.report(server.store).total;
  server.cmd({ action: 'switchToHome', id: enr.enrollment.id });
  const rem = await waitFor('enroll-remove');
  ok('enroll-remove стига до стария офис слот', rem.id === enr.enrollment.id);
  const eRow = server.store.enrollments.find(e => e.id === enr.enrollment.id);
  ok('записът вече е домашен (slot=null)', eRow && eRow.slot === null);
  ok('дневникът не е променен (цената пази)', M.report(server.store).total === ledgerBefore);

  // 14) активността се опреснява на вече записания офис курсист щом групата стигне 6
  //     (CODE е офис слот 2; първи запис → active=false; след 6-ия → re-push active=true)
  server.cmd({ action: 'enroll', name: 'Г1', payload: { course: 'bulgarian', period: 'y1', groupStart: '2027-04-13', code: CODE } });
  await new Promise(r => setTimeout(r, 90));
  const cd1 = [...msgs].reverse().find(m => m.type === 'course-data' && m.course && m.course.key === 'bulgarian');
  ok('нов запис → course-data (български) active=false (сам)', !!cd1 && cd1.active === false);
  for (let i = 2; i <= 6; i++) server.cmd({ action: 'enroll', name: 'Г' + i, payload: { course: 'bulgarian', period: 'y1', groupStart: '2027-04-13' } });
  await new Promise(r => setTimeout(r, 150));
  const lastCd = [...msgs].reverse().find(m => m.type === 'course-data' && m.course && m.course.key === 'bulgarian');
  ok('след 6-ия запис групата е активна (re-push active=true)', !!lastCd && lastCd.active === true);

  ws.close(); server.stop();
  console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==\n`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ГРЕШКА:', e); process.exit(1); });
