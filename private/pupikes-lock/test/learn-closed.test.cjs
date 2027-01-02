// Version: 1.0253
/* Затворен Install-n-Learn: в залата се пуска пак сам, вкъщи и до -admin остава затворен. Пусни: node test/learn-closed.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), WebSocket = require('ws'), Module = require('module');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-closed-')), load = Module._load;
Module._load = function (n, ...a) { return n === 'electron' ? { app: { getPath: () => dir }, safeStorage: { decryptString: () => '{}', encryptString: (s) => Buffer.from(s) } } : load.call(this, n, ...a); };
const learn = require('../client/learn.cjs'), real = Date.now, realEvery = setInterval; let skew = 0, passed = 0, failed = 0; Date.now = () => real() + skew;
const ticks = []; global.setInterval = (f, ms) => { if (ms === 5000) ticks.push(f); const t = realEvery(() => {}, 1e8); t.unref(); return t; };      // часовникът се върти на ръка
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), test = async (n, f) => { try { await f(); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + e.message); } };
async function make(o) {
  const s = { runs: 0, on: false, sock: null }; ticks.length = 0;
  s.l = learn({ code: 'X', send: () => true, log: () => {}, tell: () => {}, onResult: () => {}, running: (cb) => cb(s.on), ...o, start: (a) => { s.runs++; const w = s.sock = new WebSocket(a[1].slice(7)); w.on('error', () => {}); return true; } });
  const mine = ticks.slice(); s.pass = async (sec) => { for (let i = 0; i < sec; i += 5) { skew += 5000; mine.forEach((f) => f()); } await wait(150); }; await wait(150); s.close = async () => { s.sock.close(); await wait(150); }; return s;
}
(async () => {
  await test('в залата: затворен → пуска се пак', async () => { const s = await make({ home: false }); assert.strictEqual(s.runs, 1); await s.close(); await s.pass(30); assert.strictEqual(s.runs, 2); s.sock.close(); });
  for (const [name, o] of [['вкъщи', { home: true }], ['до -admin', { home: false, own: true }]]) {
    await test(name + ': затворен → остава затворен', async () => { const s = await make(o); assert.strictEqual(s.runs, 1); await s.close(); await s.pass(600); assert.strictEqual(s.runs, 1); });
    await test(name + ': човекът го отваря от иконата → свързва се', async () => { const s = await make(o); await s.close(); await s.pass(60); s.on = true; await s.pass(15); assert.strictEqual(s.runs, 2); s.sock.close(); });
  }
  await test('отваряне от менюто, инсталация и примерен урок го пускат пак', async () => { const s = await make({ home: true }); await s.close(); s.l.open(); await wait(150); assert.strictEqual(s.runs, 2); await s.close(); s.l.install({ id: 5, type: 'task' }); await wait(150); assert.strictEqual(s.runs, 3); await s.close(); s.l.wake(); await wait(150); assert.strictEqual(s.runs, 4); s.l.wake(); await wait(50); assert.strictEqual(s.runs, 4); s.sock.close(); });
  await test('не се пуска, докато файловете не са сложени докрай', async () => {
    const d = path.join(dir, 'inst'), exe = path.join(d, 'x.exe'), now = () => real(); assert.strictEqual(learn.whole(exe, now()), 'none'); fs.mkdirSync(path.join(d, 'resources'), { recursive: true }); fs.writeFileSync(exe, ''); assert.strictEqual(learn.whole(exe, now() + 60000), 'part');
    for (const f of ['ffmpeg.dll', 'icudtl.dat', 'resources.pak', 'v8_context_snapshot.bin', 'vulkan-1.dll', 'resources/app.asar']) fs.writeFileSync(path.join(d, f), ''); assert.strictEqual(learn.whole(exe, now()), 'part'); assert.strictEqual(learn.whole(exe, now() + 60000), 'ok');
  });
  fs.rmSync(dir, { recursive: true, force: true }); console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
})();
