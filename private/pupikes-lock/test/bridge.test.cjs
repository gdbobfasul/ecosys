/* Тест на моста Lock ⇄ пренос-бот (с макет ИИ/run, без мрежа). node test/bridge.test.cjs */
'use strict';
const assert = require('assert');
const fs = require('fs');
const B = require('../shared/ai-install-bridge.cjs');
const M = require('../shared/model.cjs');

let passed = 0, failed = 0;
function ok(name, cond) { if (cond) { passed++; console.log('  ✓ ' + name); } else { failed++; console.log('  ✗ ' + name); } }

(async () => {
  console.log('\n== Мост Lock ⇄ пренос-бот ==');
  ok('модулът на пренос-бота съществува', fs.existsSync(B._modulePath));

  const aiGood = async () => JSON.stringify({ app: 'VLC', method: 'winget', command: 'winget install -e --id VideoLAN.VLC', isFree: true, source: 'winget', notes: 'official free open-source' });
  const aiTrial = async () => JSON.stringify({ app: 'IDM', method: 'url', url: 'https://x', command: 'x', isFree: true, notes: '30-day trial' });

  const good = await B.propose('VLC', { askAI: aiGood });
  ok('добро предложение минава моста → pending', good.ok && good.status === 'pending');
  ok('предложението носи winget команда', /winget install/.test(good.proposal.command));

  const trial = await B.propose('IDM', { askAI: aiTrial });
  ok('trial се отхвърля през моста', trial.status === 'rejected');

  const blocked = await B.apply(good.proposal, { approved: false });
  ok('без одобрение на оператора → blocked (Р3)', blocked.status === 'blocked');

  const done = await B.apply(good.proposal, { approved: true, run: async () => ({ code: 0, out: 'installed' }) });
  ok('след одобрение + успех → done', done.status === 'done');

  // Интеграция с модела на задачите: задача install, одобрение, резултат.
  console.log('\n== Интеграция със задачите (модел) ==');
  const s = M.ensureStore({});
  M.registerComputer(s, { code: 'A' }); M.assignComputer(s, 'A', 'office', 1);
  const t = M.addTask(s, { slot: 1, kind: 'install', payload: { app: 'VLC' } });
  ok('задачата блокира заключването (installTask)', M.lockContext(s, s.computers['A'], Date.now(), {}).installTask === true);
  M.setTaskStatus(s, t.id, 'approved');
  const res = await B.apply(good.proposal, { approved: true, run: async () => ({ code: 0, out: 'ok' }) });
  M.setTaskStatus(s, t.id, res.ok ? 'done' : 'failed', res.log);
  ok('след done задачата вече не блокира', M.lockContext(s, s.computers['A'], Date.now(), {}).installTask === false);

  console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==\n`);
  process.exit(failed ? 1 : 0);
})();
