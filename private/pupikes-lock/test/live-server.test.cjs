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
  const when = new Date(); when.setMonth(when.getMonth() + 1, 15); when.setHours(14, 0, 0, 0);
  server.cmd({ action: 'reserve', slot: 2, name: 'Иван', fromTs: when.getTime(), hours: 2 });
  const sch = server.monthSchedule(when.getFullYear(), when.getMonth());
  const day15 = sch.days.find(d => d.date.endsWith('-15'));
  ok('график: резервацията е в деня', !!day15 && day15.entries.some(e => e.type === 'reservation' && e.name === 'Иван'));
  ok('резервацията е предплатена и чака часа си', server.accounting().roomsPending > 0);

  // 11) вход на курсист: курсът идва само при него, грешна парола не минава, отговорът носи името му
  const LOGIN = require('../shared/login.cjs'), day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
  const buy = (i, extra) => server.cmd({ action: 'enroll', payload: { name: 'Г' + i, course: 'italian', period: 'm3', place: 'home', user: 'g' + i, pass: 'тайна-' + i, ...extra } });
  for (let i = 1; i <= 4; i++) buy(i);
  const until = async (f) => { for (let i = 0; i < 100; i++) { if (f()) return true; await new Promise(r => setTimeout(r, 20)); } return false; };
  const login = async (user, pass) => {
    msgs.length = 0; ws.send(JSON.stringify({ type: 'login', user })); await until(() => msgs.some(m => m.type === 'login-challenge' || m.type === 'login-fail'));
    const c = msgs.find(m => m.type === 'login-challenge'); if (!c) return msgs.find(m => m.type === 'login-fail').error;
    ws.send(JSON.stringify({ type: 'login-proof', proof: LOGIN.proof(LOGIN.makeKey(pass, c.salt), c.nonce) }));
    await until(() => msgs.some(m => m.type === 'login-ok' || m.type === 'login-fail')); const f = msgs.find(m => m.type === 'login-fail'); return f ? f.error : 'ok';
  };
  ok('грешна парола → отказ', await login('g1', 'грешна') === 'bad'); ok('непознат потребител → същият отказ', await login('няма', 'x') === 'bad');
  ok('без вход курсът не идва', !msgs.some(m => m.type === 'course-data'));
  ok('верен вход', await login('G1 ', 'тайна-1') === 'ok'); await until(() => msgs.some(m => m.type === 'course-data'));
  let cd = msgs.filter(m => m.type === 'course-data'); ok('идва само неговият курс, още чака хора', cd.length === 1 && cd[0].enrollment.name === 'Г1' && cd[0].active === false && cd[0].waiting.count === 4);
  msgs.length = 0; buy(5); await until(() => msgs.some(m => m.type === 'course-data')); cd = msgs.filter(m => m.type === 'course-data');
  ok('петият се записа → курсът тръгва веднага и при вече влезлия', cd.length === 1 && cd[0].active && cd[0].group.entries.length > 60 && cd[0].course.lessons.length === 39);
  ws.send(JSON.stringify({ type: 'train-answer', course: 'italian', dateKey: '2027-01-13', lessonNo: 1, taskId: 'l1', text: 'готово' })); await until(() => server.answers().length === 1);
  ok('отговорът е с името на курсиста', server.answers()[0].name === 'Г1' && server.answers()[0].text === 'готово');
  const sc = server.monthSchedule(day(10).getFullYear(), day(10).getMonth()).days.flatMap(d => d.entries).filter(e => e.type === 'training');
  ok('месечният график показва курса с хората му', sc.length > 0 && sc[0].students.length === 5);
  msgs.length = 0; server.cmd({ action: 'removeEnroll', id: server.store.enrollments[0].id }); await until(() => msgs.some(m => m.type === 'enroll-remove')); ok('премахнат → курсът изчезва при него', msgs.some(m => m.type === 'enroll-remove'));
  for (let i = 0; i < 5; i++) await login('g2', 'грешна'); ok('след 5 грешки този потребител чака', await login('g2', 'тайна-2') === 'wait'); ok('другите могат да влязат', await login('g3', 'тайна-3') === 'ok');

  { // настройка в залата: екранът е отключен само докато тя тече; приключи ли я администраторът, компютърът пак се заключва
    const slot = server.store.computers[CODE].slot, a = new AgentLogic(CODE); a.setAssign('office', slot); const r = server.cmd({ action: 'task', code: null, slot, taskKind: 'maintenance', payload: { app: 'proba' } }); const t = await r; await until(() => msgs.some((m) => m.type === 'task' && m.task.id === t.task.id));
    a.upsertTask(msgs.find((m) => m.type === 'task' && m.task.id === t.task.id).task); ok('докато тече настройка, залата не се заключва', a.shouldLock() === false); ok('-admin вижда задачата', server.list().find((c) => c.code === CODE).tasks.some((x) => x.id === t.task.id && x.kind === 'maintenance'));
    server.cmd({ action: 'finishTask', id: t.task.id }); await until(() => msgs.some((m) => m.type === 'task-rejected' && m.id === t.task.id)); a.setTaskStatus(t.task.id, 'rejected'); ok('приключената настройка връща заключването', a.shouldLock() === true); }

  ws.close(); server.stop();
  console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==\n`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ГРЕШКА:', e); process.exit(1); });
