/* Логика на инсталационния поток (SPEC §10):
 *   клиентът НЕ решава кога → админът създава заявка → ИИ предлага НА СЪРВЪРА → админът одобрява →
 *   клиентът (при свързване/вдигане) получава готовата команда и я изпълнява.
 * node test/install-flow.test.cjs */
'use strict';
const assert = require('assert');
const { LockServer } = require('../master/server.cjs');
const M = require('../shared/model.cjs');

let passed = 0, failed = 0;
const ok = (n, c) => { if (c) { passed++; console.log('  ✓ ' + n); } else { failed++; console.log('  ✗ ' + n); } };
const delay = ms => new Promise(r => setTimeout(r, ms));
async function waitProposal(server, app) {
  for (let i = 0; i < 100; i++) {
    const t = (server.store.tasks || []).filter(x => x.kind === 'install' && (x.payload || {}).app === app).pop();
    if (t && (t.payload || {}).proposal) return t;
    await delay(10);
  }
  return (server.store.tasks || []).filter(x => x.kind === 'install' && (x.payload || {}).app === app).pop();
}

(async () => {
  console.log('\n== Логика на инсталационния поток ==');
  const mockBridge = {
    propose: async (app) => ({ ok: true, status: 'pending', proposal: { app, method: 'choco', command: 'choco install ' + app + ' -y', isFree: true, source: 'chocolatey' } }),
    apply: async () => ({ ok: true, status: 'done', log: 'installed' }),
  };
  const mockAI = { ensureOllama: async () => ({ ok: true, started: false }) };
  const server = new LockServer({ store: {}, saveStore() {}, installBridge: mockBridge, aiLauncher: mockAI });

  const CODE = 'PK-FLOW-0001';
  M.registerComputer(server.store, { code: CODE });
  server.cmd({ action: 'assign', code: CODE, kind: 'office', slot: 1 });

  // фалшив транспорт към клиента (без реален ws) — събира пратените съобщения
  let sent = [];
  server.live.set(CODE, { ws: { readyState: 1, send: s => sent.push(JSON.parse(s)) }, online: true, status: 'waiting' });

  // 1) Админът създава заявка → ИИ предлага НА СЪРВЪРА; клиентът не решава и нищо не тръгва само
  sent = [];
  server.cmd({ action: 'task', slot: 1, taskKind: 'install', payload: { app: 'gimp' } });
  const t = await waitProposal(server, 'gimp');
  ok('ИИ предлага на сървъра (proposal с команда)', !!(t && t.payload.proposal && t.payload.proposal.command));
  ok('задачата изчаква (pending) — НЕ стартира сама', t && t.status === 'pending');
  ok('pending инсталация НЕ се праща на клиента', !sent.some(m => m.type === 'task-approved'));
  ok('инсталацията се таксува 200 в дневника (Р5)', (M.report(server.store).byItem['install'] || 0) === 200);

  // 2) Админът ОДОБРЯВА → онлайн клиентът получава готовата команда
  sent = [];
  server.cmd({ action: 'approveTask', id: t.id });
  const ap = sent.find(m => m.type === 'task-approved');
  ok('след одобрение клиентът получава командата', !!(ap && ap.id === t.id && ap.proposal && ap.proposal.command === 'choco install gimp -y'));

  // 3) REBOOT: клиентът е бил изключен при одобрението → вдига се сам при вход в Windows и при
  //    свързване получава одобрената инсталация (авто-старт), без ръчно пускане
  sent = [];
  server._pushStateTo(CODE);
  const red = sent.find(m => m.type === 'task-approved' && m.id === t.id);
  ok('reboot/свързване: одобрената инсталация се доставя автоматично', !!(red && red.proposal && red.proposal.command));

  // 4) Отказана инсталация НЕ се доставя при свързване
  server.cmd({ action: 'task', slot: 1, taskKind: 'install', payload: { app: 'paidapp' } });
  const t2 = await waitProposal(server, 'paidapp');
  server.cmd({ action: 'rejectTask', id: t2.id });
  sent = [];
  server._pushStateTo(CODE);
  ok('отказана инсталация НЕ се доставя', !sent.some(m => m.type === 'task-approved' && m.id === t2.id));

  // 5) Клиентът докладва резултата → сървърът го отбелязва
  M.setTaskStatus(server.store, t.id, 'done', 'installed');
  ok('резултатът от клиента се отбелязва (done)', (server.store.tasks.find(x => x.id === t.id) || {}).status === 'done');

  // 6) Правило §3: докато инсталацията е в ход (pending/approved) офис машината НЕ се заключва
  const busy = M.lockContext(server.store, server.store.computers[CODE], Date.now(), {}).installTask;
  // t е done, t2 rejected → не блокира; нова pending трябва да блокира
  server.cmd({ action: 'task', slot: 1, taskKind: 'install', payload: { app: 'inkscape' } });
  const t3 = await waitProposal(server, 'inkscape');
  const busy2 = M.lockContext(server.store, server.store.computers[CODE], Date.now(), {}).installTask;
  ok('приключилите/отказаните задачи не блокират; нова чакаща блокира заключването', busy === false && busy2 === true && !!t3);

  // 7) Настройка (configure) = задача maintenance → таксува се 100 (не 200)
  server.cmd({ action: 'task', slot: 1, taskKind: 'maintenance', payload: { app: 'vlc' } });
  ok('настройката се таксува 100 в дневника', (M.report(server.store).byItem['configure'] || 0) === 100);

  // 8) Автоматичен режим → папка по подразбиране D:\Apps; антивирус по подр. включен
  server.cmd({ action: 'task', slot: 1, taskKind: 'install', payload: { app: 'audacity' } });
  const ta = await waitProposal(server, 'audacity');
  ok('auto режим: папка по подразбиране D:\\Apps', (ta.payload || {}).dir === 'D:\\Apps');
  ok('антивирус скан по подразбиране включен', !!(ta.payload.proposal && ta.payload.proposal.avScan === true));

  // 9) Ръчен режим + избрана папка + изключен антивирус (по задача)
  server.cmd({ action: 'task', slot: 1, taskKind: 'install', payload: { app: 'krita', mode: 'manual', dir: 'D:\\Soft', avScan: false } });
  const tm = await waitProposal(server, 'krita');
  ok('ръчен режим пази избраната папка (D:\\Soft)', (tm.payload || {}).dir === 'D:\\Soft');
  ok('антивирус може да се изключи по задача', !!(tm.payload.proposal && tm.payload.proposal.avScan === false));

  // 10) Операторски magnet → торент предложение БЕЗ ИИ
  server.cmd({ action: 'task', slot: 1, taskKind: 'install', payload: { app: 'Ubuntu ISO', magnet: 'magnet:?xt=urn:btih:abc' } });
  const tt = (server.store.tasks || []).filter(t => t.kind === 'install' && (t.payload || {}).app === 'Ubuntu ISO').pop();
  ok('magnet → торент предложение (операторски, без ИИ)', !!(tt && tt.payload.proposal && tt.payload.proposal.method === 'torrent' && tt.payload.proposal.magnet === 'magnet:?xt=urn:btih:abc'));

  // 11) setAppInstall сменя папката по подразбиране
  server.cmd({ action: 'setAppInstall', payload: { dir: 'D:\\Programs' } });
  ok('setAppInstall сменя папката по подразбиране', server.appInstall().dir === 'D:\\Programs');

  // 12) Повторно въвеждане на легитимен ключ → записан + пратен на клиента
  sent = [];
  server.cmd({ action: 'setLicense', id: ta.id, value: 'KEY-123' });
  ok('повторно въвеждане на ключ: записан + пратен на клиента', (server.store.tasks.find(t => t.id === ta.id).payload.licenseKey === 'KEY-123') && sent.some(m => m.type === 'license' && m.licenseKey === 'KEY-123'));

  // 13) Отделен антивирус скан (задача scan) стига до клиента
  sent = [];
  server.cmd({ action: 'task', slot: 1, taskKind: 'scan', payload: { path: 'D:\\Apps' } });
  ok('отделен антивирус скан се праща на клиента', sent.some(m => m.type === 'task' && m.task && m.task.kind === 'scan'));

  console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ГРЕШКА:', e); process.exit(1); });
