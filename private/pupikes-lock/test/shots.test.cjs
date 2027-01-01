// Version: 1.0253
/* Скрийншотите: от клавишите на компютъра (зала и дом) до администратора. Пусни: node test/shots.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), WebSocket = require('ws'), { EventEmitter } = require('events');
const { LockServer } = require('../master/server.cjs'), { Shots } = require('../master/shots.cjs'), SHOT = require('../client/shot.cjs');
let passed = 0, failed = 0; const test = async (n, f) => { try { await f(); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + e.message); } };
const until = async (f, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 15))) { const v = f(); if (v) return v; } throw new Error('не дойде: ' + f); };
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pls-')), jpg = (n = 900) => Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(n, 7)]);
const A = 'PK-AAAA-0001', H = 'PK-CCCC-0003';
(async () => {
  const shots = new Shots(path.join(T, 's')), srv = new LockServer({ store: {}, lessons: false, places: true, shots, installBridge: {}, aiLauncher: {} }); srv.start(0, '127.0.0.1'); await new Promise((r) => srv.wss.once('listening', r));
  const row = (c) => srv.list().find((x) => x.code === c), mk = (code, send, x = {}) => { const said = []; return Object.assign(SHOT({ code, send, tell: (t) => said.push(t), log() {}, t: (k) => require('../shared/texts.cjs').T('bg', k), capture: async () => jpg(), ...x }), { said }); };
  let clock = 1e6; const tick = () => (clock += 5000);
  const ws = new WebSocket('ws://127.0.0.1:' + srv.wss.address().port), say = (o) => { ws.send(JSON.stringify(o)); return true; }; await new Promise((r) => ws.on('open', r));
  const a = mk(A, say, { now: tick }); ws.on('message', (b) => { const m = JSON.parse(b); if (!a.onMsg(m) && m.type === 'welcome') a.online(true); });
  await test('без връзка чака в паметта; щом клубът приеме компютъра, отива при администратора и тук не остава', async () => {
    assert(await a.take()); assert.strictEqual(a.waiting(), 1); assert(/щом има връзка/.test(a.said[0]));
    say({ type: 'hello', code: A, want: 'office', host: 'pc-a', macs: ['AA:00:00:00:00:01'], status: 'waiting' }); await until(() => shots.count(A) === 1 && a.waiting() === 0); assert(/изпратен/.test(a.said[1])); assert.strictEqual(row(A).shots, 1); });
  await test('домашен компютър през интернет: същото; непознат не може да праща', async () => {
    const out = [], g = Object.assign(new EventEmitter(), { readyState: 1, __remote: true, send: (s) => out.push(JSON.parse(s)), close() {} }); srv._onConn(g, { socket: { remoteAddress: 'net:1.1.1.1' }, headers: {} });
    const say2 = (o) => { g.emit('message', JSON.stringify(o)); return true; }, h = mk(H, say2, { now: tick }); say2({ type: 'hello', code: H, want: 'home', host: 'dom', macs: [] });
    say2({ type: 'shot', id: 1, data: jpg().toString('base64') }); assert.strictEqual(shots.count(H), 0); srv.cmd({ action: 'addComputer', code: H, kind: 'home' });
    if (!srv.store.computers[H]) srv.store.computers[H] = { code: H, seq: 50, kind: 'home', name: 'dom' }; say2({ type: 'hello', code: H, want: 'home', host: 'dom', macs: [] }); h.online(true); await h.take(); assert.strictEqual(shots.count(H), 1); assert.strictEqual(row(H).shots, 1);
    h.onMsg(out.filter((m) => m.type === 'shot-ok').pop()); assert.strictEqual(h.waiting(), 0); });
  await test('заключен екран не се снима; два пъти бързо е един; над 10 чакащи се отказват', async () => {
    assert.strictEqual(await mk(A, () => true, { locked: () => true }).take(), false); const q = mk(A, () => true); assert(await q.take()); assert.strictEqual(await q.take(), false);
    const w = mk(A, () => false, { now: tick }); for (let i = 0; i < 10; i++) assert(await w.take()); assert.strictEqual(await w.take(), false); });
  await test('приема се само JPEG, само с истински код и име', () => {
    assert.strictEqual(shots.put(A, { data: Buffer.alloc(900, 1).toString('base64') }), false); assert.strictEqual(shots.put(A, { data: 5 }), false); assert.throws(() => shots.put('..\\x', { data: jpg().toString('base64') })); assert.throws(() => shots.file(A, '..\\..\\clients.json')); });
  await test('новите са първи; преинсталираният компютър си пази снимките; изтриването намалява броя', () => {
    const now = Date.now(); shots.put(A, { data: jpg(500).toString('base64'), ago: 3600000 }, now); const l = shots.list(A); assert(l[0] > l[1]); shots.moved(A, 'PK-AAAA-9999'); assert.deepStrictEqual([shots.count(A), shots.list('PK-AAAA-9999').length], [0, 2]);
    fs.unlinkSync(shots.file('PK-AAAA-9999', l[0])); shots.list('PK-AAAA-9999'); assert.strictEqual(shots.count('PK-AAAA-9999'), 1); });
  await test('клавишите: 9 и до 3 секунди 0 с другите три; само 9 или закъсняло 0 не снима; надписите са същите навсякъде', async () => {
    const C = require('../client/shot.cjs'), on = {}, G = { register: (k, f) => { if (on[k]) return false; on[k] = f; return true; }, unregister: (k) => { delete on[k]; } }; let took = 0; const press = (k) => on[C.KEYS[k]] && on[C.KEYS[k]]();
    assert(C.keys(G, () => took++, 60)); press(1); assert.strictEqual(took, 0); press(0); press(1); assert.strictEqual(took, 1); press(1); assert.strictEqual(took, 1); press(0); press(0); press(1); assert.strictEqual(took, 2); press(0); await new Promise((r) => setTimeout(r, 120)); press(1); assert.strictEqual(took, 2);
    const X = require('../shared/texts.cjs'); for (const c of X.CODES) assert(X.T(c, 'shot').includes(C.SHOWN), c); assert(fs.readFileSync(path.join(__dirname, '../../../desktop/pupikes-apps/manager/index.html'), 'utf8').includes("'" + C.SHOWN + "'")); });
  await test('поискан от администратора: заключен екран → LOCKED; човекът вижда кой го е направил', async () => {
    let lock = true, sent = null; const said = [], x = require('../client/shot.cjs')({ code: A, send: (m) => { sent = m; return true; }, tell: (k) => said.push(k), log() {}, locked: () => lock, capture: async () => jpg() }); x.online(true);
    assert.strictEqual(await x.asked(), 'LOCKED'); assert(!sent); lock = false; assert.strictEqual(await x.asked(), 'ok'); x.onMsg({ type: 'shot-ok', id: sent.id, ok: true }); assert.deepStrictEqual(said, ['shotBy']); });
  await test('снимката от компютъра на администратора се пази като другите', () => {
    assert(shots.put('ADMIN', { data: jpg().toString('base64') })); assert.strictEqual(shots.count('ADMIN'), 1); assert(shots.size() > 900); assert.throws(() => shots.list('ADMIN2') && shots.put('ADMIN2', { data: jpg().toString('base64') })); });
  await test('след изтриване прозорецът остава отворен: следващата снимка, новопристигналата и накрая надпис, че няма', async () => {
    const el = {}, $ = (k) => el[k] = el[k] || { style: {}, focus() {}, removeAttribute(a) { delete this[a]; } }; let disk = ['3', '2', '1'].map((n) => n.repeat(13) + '.jpg');
    const api = { shots: async (q) => q.do === 'list' ? [...disk] : q.do === 'get' ? 'data:' + q.name : q.do === 'size' ? 0 : q.do === 'del' ? (disk = disk.filter((x) => x !== q.name), { ok: true }) : null };
    const src = fs.readFileSync(path.join(__dirname, '../master/renderer/app.js'), 'utf8'), f = src.slice(src.indexOf('async function openShots(c) {'), src.indexOf('function trainCmd(c) {')), wait = () => new Promise((r) => setTimeout(r, 20));
    await new Function('$', 'window', 'document', 'T', 'takeShot', f + '; return openShots')($, { api }, { addEventListener() {}, removeEventListener() {} }, (k) => k, () => {})({ code: A, kind: 'office', slot: 2, online: true }); await wait();
    const del = async () => { await el['#shDel'].onclick(); await wait(); }, open = () => el['#shots'].style.display === 'flex';
    assert(el['#shImg'].src.includes('3333')); await del(); assert(open() && el['#shImg'].src.includes('2222')); disk.unshift('4'.repeat(13) + '.jpg'); await del(); assert(open() && el['#shImg'].src.includes('4444')); await del(); assert(el['#shImg'].src.includes('1111'));
    await del(); assert(open()); assert.strictEqual(el['#shMsg'].textContent, 'shNone'); assert(!el['#shImg'].src && el['#shDel'].disabled && el['#shSave'].disabled); await el['#shDel'].onclick(); el['#shClose'].onclick(); assert(!open()); });
  await test('надписите ги има на 15-те езика; гледа само администраторът', () => {
    const r = {}; new Function('window', 'document', 'navigator', 'localStorage', fs.readFileSync(path.join(__dirname, '../master/renderer/i18n.js'), 'utf8'))(r, {}, {}, {}); assert.strictEqual(r.PLI18N.LANGS.length, 15);
    for (const [l] of r.PLI18N.LANGS) for (const k of ['shOpen', 'shSave', 'shDel', 'shClose', 'shSaved', 'shBad', 'shFolder', 'shTake', 'shNoAns', 'shNo', 'shLock', 'shBad2', 'shNone', 'waOn']) { const v = r.PLI18N.tr(l, k); assert(v && v !== k, l + ' ' + k); if (l !== 'en' && k !== 'shX') assert.notStrictEqual(v, r.PLI18N.tr('en', k), l + ' ' + k); }
    assert(/get\('shots',[\s\S]*?\n\}, true\);/.test(fs.readFileSync(path.join(__dirname, '../master/main.cjs'), 'utf8'))); });
  ws.close(); srv.stop(); fs.rmSync(T, { recursive: true, force: true }); console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
})();
