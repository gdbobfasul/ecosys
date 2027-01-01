// Version: 1.0253
/* №1, компютърът на администратора: командите ги върши самата -admin; „всички офис“ не го засяга. Пусни: node test/own-run.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { LockServer } = require('../master/server.cjs'), OWN = require('../master/own-run.cjs'), BR = require('../shared/ai-install-bridge.cjs'), P = require('../client/programs.cjs');
let passed = 0, failed = 0; const test = async (n, f) => { try { await f(); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + e.message); } };
const until = async (f, ms = 40000) => { for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 25))) { const v = f(); if (v) return v; } throw new Error('не дойде: ' + f); };
const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), KEY = pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), pub = pair.publicKey.export({ format: 'jwk' });
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-own-')), put = [], lifted = [], did = [], scans = [{ code: 0, out: '' }, { code: 2, out: 'found 1 threats' }, { code: 2, out: 'CmdTool: Failed with hr = 0x80508023' }];
  const s = new LockServer({ store: {}, lessons: false, places: true, runKey: () => KEY, siteAuth: () => 'TAINA', installBridge: {}, aiLauncher: {}, shots: { put: (c, m) => (put.push([c, m.data]), put.length < 2), count: () => put.length, moved() {}, list: () => [] } });
  const row = () => s.list().find((c) => c.code === 'ADMIN'), ask = (p) => s.cmd({ code: 'ADMIN', ...p }, 'admin'), st = (r) => s.runs.list.find((x) => x.id === r.id).to.ADMIN;
  await test('преди връзката командите за №1 не се приемат', () => assert.strictEqual(ask({ action: 'crash' }).ok, false));
  const own = OWN({ server: s, dir, pub, log: () => {}, capture: async () => Buffer.from('снимка'), bridge: { verdict: BR.verdict, scan: async () => scans.shift() },
    make: { lift: async (x) => (lifted.push(x), { code: 0, log: 'OK' }), tools: () => ({ desk: async (a) => (did.push(['desk', a]), { code: 0, log: 'OK' }) }), programs: (o) => P({ ...o, read: async () => [{ n: 'Pupikes-Chat', v: '1.0.1', d: 'C:\\x' }], open: async (e) => did.push(['open', e]) }) } });
  await Promise.all([
    test('🩺 истинският скрипт минава тук и отчетът се чете', async () => { const r = ask({ action: 'crash' }); assert(r.ok); await until(() => ['done', 'fail'].includes(st(r).s)); assert.strictEqual(st(r).s, 'done', st(r).log); assert(/^S\|Windows /m.test(s.cmd({ action: 'crash', code: 'ADMIN', payload: { read: true } }, 'admin').last.log)); assert.strictEqual(row().crash.s, 'done'); }),
    test('програмите се виждат, самата -admin я няма сред тях', async () => { await until(() => row().progs); assert.deepStrictEqual(row().progs, [{ exe: 'Pupikes-Chat', v: '1.0.1' }]); }),
  ]);
  await test('скрийншот, Desk и пускане на програма', async () => {
    const a = ask({ action: 'shot' }); assert(a.ok); await until(() => st(a).s === 'done'); assert.deepStrictEqual(put, [['ADMIN', Buffer.from('снимка').toString('base64')]]);
    const b = ask({ action: 'run', payload: { preset: 'desk', codes: ['ADMIN'] } }); await until(() => st(b).s === 'done'); const c = ask({ action: 'open', payload: { apps: ['Pupikes-Chat'] } }); await until(() => st(c).s === 'done'); assert.deepStrictEqual(did, [['desk', 'TAINA'], ['open', path.join('C:\\x', 'Pupikes-Chat.exe')]]); });
  await test('незаписаната снимка е провал, а не „готово“', async () => { const a = ask({ action: 'shot' }); assert(a.ok); await until(() => ['done', 'fail'].includes(st(a).s)); assert.strictEqual(st(a).s, 'fail'); });
  await test('инсталиране: с въпроса на Windows', async () => { const r = ask({ action: 'run', payload: { preset: 'inst', item: { kind: 'winget', id: 'VideoLAN.VLC', ver: '3.0.23' }, codes: ['ADMIN'] } }); assert(r.ok); await until(() => st(r).s === 'done'); assert(lifted[0].includes("'VideoLAN.VLC'")); });
  await test('антивирус: чисто, заплаха и грешка не се бъркат', async () => { for (const [want, log] of [['done', /^$/], ['failed', /^THREAT /], ['failed', /^ERROR 2 /]]) { const t = ask({ action: 'task', slot: 1, taskKind: 'scan', payload: {} }).task; await until(() => t.status !== 'pending'); assert.strictEqual(t.status, want); assert(log.test(t.log), t.log); assert.strictEqual(row().ended.filter((x) => x.kind === 'scan').pop().id, t.id); } });
  await test('„всички офис“ не засяга №1, дори за изключване', async () => { const n = lifted.length; for (const preset of ['restart', 'shutdown']) assert.strictEqual(ask({ action: 'run', payload: { preset, group: 'office' } }).error, 'nobody'); assert(s.runs.view().pcs.find((p) => p.code === 'ADMIN').admin); await new Promise((r) => setTimeout(r, 300)); assert.strictEqual(lifted.length, n); });
  await test('модераторът няма достъп', () => { for (const action of ['crash', 'shot', 'run', 'open', 'update']) assert.strictEqual(s.cmd({ action, code: 'ADMIN', payload: { preset: 'desk', codes: ['ADMIN'], apps: ['Pupikes-Chat'] } }, 'mod').ok, false, action); });
  own.stop(); fs.rmSync(dir, { recursive: true, force: true }); console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
})();
