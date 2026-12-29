// Version: 1.0253
/* Услугата на Pupikes-Desk за системните прозорци: -admin я праща сам в залата, веднъж за версия. node test/desk-service.test.cjs */
'use strict';
const assert = require('assert'), cp = require('child_process'), crypto = require('crypto');
const { Commands } = require('../master/commands.cjs'), DW = require('../master/desk-service.cjs');
let ok = 0, bad = 0; const test = (n, f) => { try { f(); ok++; console.log('  ✓ ' + n); } catch (e) { bad++; console.log('  ✗ ' + n + '\n    ' + e.message); } };
const KEY = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const pc = (code, kind, exe, x = {}) => ({ code, kind, slot: 2, seq: 2, progs: exe ? [{ exe, v: '1.0.19' }] : [], ...x }), sent = [];
const S = { store: { computers: { A: pc('A', 'office', 'Pupikes-Desk'), B: pc('B', 'office', 'Pupikes-Chat'), H: pc('H', 'home', 'Pupikes-Desk'), N: pc('N', 'office', 'Pupikes-Desk', { admin: true }), C: pc('C', 'office', 'Pupikes-Desk') } }, live: new Map([['A', { online: true, ws: {}, run: { v: 1, admin: true } }]]), saveStore() {}, onChange() {}, _bound: () => [], _send: (code, m) => sent.push([code, m]) };
const C = new Commands(S, () => KEY);
test('файлът на услугата е намерен', () => { const s = DW.load(); assert(s && s.bytes.length > 20000 && s.ver.length === 64); });
test('само компютри в залата с Pupikes-Desk; вкъщи, без Desk и №1 — не', () => { for (const c of ['B', 'H', 'N']) assert.strictEqual(C.deskWin(c), null, c); assert.strictEqual(C.list.length, 0); assert(C.deskWin('A').ok); assert.strictEqual(C.list.length, 1); });
test('изпраща се подписана, с администраторски права и целия файл; в списъка стои само кратко обяснение', () => { const m = sent.find(([c, x]) => c === 'A' && x.type === 'run')[1], j = JSON.parse(Buffer.from(m.p, 'base64').toString()); assert.strictEqual(j.as, 'admin'); assert(j.script.includes(DW.load().ver)); assert(j.script.length > 15000 && j.script.length < 100000); const v = C.view().runs[0]; assert(v.auto && v.script.includes('New-Service') && v.script.length < 4000 && !/[A-Za-z0-9+/]{400}/.test(v.script)); });
test('втори път не; друг компютър влиза в същата команда; грешка — пак след ден', () => {
  assert.strictEqual(C.deskWin('A'), null); assert(C.deskWin('C').ok); assert.strictEqual(C.list.length, 1); const t = C.list[0].to.A; t.s = 'done'; assert.strictEqual(C.deskWin('A'), null); t.s = 'fail'; t.at = Date.now(); assert.strictEqual(C.deskWin('A'), null); t.at -= 90000000; assert(C.deskWin('A').ok); });
test('нова версия на услугата → нова команда', () => { C.list[0].ver = 'old'; C.list[0].to.A.s = 'done'; assert(C.deskWin('A').ok); assert.strictEqual(C.list.length, 2); });
test('изчистване: маха приключилите от избрания вид, чакащите остават; услугата не се праща пак', () => {
  for (const c of ['A', 'C']) C.list[1].to[c] = { s: 'done', at: 1, log: '' }; C.list[1].ver = DW.load().ver; C.list[0].to.C.s = 'wait'; C.list.push({ id: 90, title: 'мое', own: 1, to: { A: { s: 'fail', at: 1, log: '' } } }, { id: 91, preset: 'update', apps: ['Pupikes-Chat'], title: '⟳', to: { A: { s: 'done', at: 1, log: '' } } });
  assert.strictEqual(C.clear({ auto: true }).n, 2); assert.strictEqual(C.list.map((r) => r.preset || r.id).join(), 'deskwin,90'); assert.strictEqual(C.deskWin('A'), null); assert.strictEqual(C.clear({}).n, 1); assert.strictEqual(C.list.length, 1); });
test('при препълване първо падат автоматичните, командите на човека остават', () => { C.list.length = 0; C.list.push({ id: 1, title: 'мое', to: { A: { s: 'done', at: 1, log: '' } } }); for (let i = 2; i < 260; i++) C.list.push({ id: i, preset: 'update', apps: ['x'], to: { A: { s: 'done', at: 1, log: '' } } }); C._trim(); assert.strictEqual(C.list.length, 200); assert.strictEqual(C.list[0].id, 1); });
test('скриптът е без грешки и вади точно същия файл', () => {
  const s = DW.script(), head = s.split('\n').slice(0, 5).join('\n').replace("{ 'BAD FILE'; exit 1 }", "{ 'BAD FILE'; exit 1 } else { 'SAME' }"), cmd = `$e=$null;[void][Management.Automation.Language.Parser]::ParseInput([Console]::In.ReadToEnd(),[ref]$null,[ref]$e);'E'+$e.Count`;
  const run = (args, input) => cp.spawnSync('powershell', ['-NoProfile', '-NonInteractive', ...args], { input, encoding: 'utf8' }).stdout.trim();
  assert.strictEqual(run(['-Command', cmd], s), 'E0'); const f = require('path').join(require('os').tmpdir(), 'pk-dw-' + process.pid + '.ps1'); require('fs').writeFileSync(f, head); try { assert.strictEqual(run(['-ExecutionPolicy', 'Bypass', '-File', f]), 'SAME'); } finally { require('fs').rmSync(f, { force: true }); }
});
test('мястото на клика се чете вярно и на български, руски и киргизки Windows', () => assert.strictEqual(cp.spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', require('path').join(__dirname, 'desk-input.test.ps1')], { encoding: 'utf8' }).stdout.trim(), 'OK'));
console.log(`\n== Общо: ${ok} успешни, ${bad} провалени ==`); process.exit(bad ? 1 : 0);
