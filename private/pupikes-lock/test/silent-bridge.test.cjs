// Version: 1.0253
// Сървърът се свързва, но не отговаря: компютърът опитва пак веднага, а не след 10 минути (№4 на 02.01.2027). Node test/silent-bridge.test.cjs
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), WebSocket = require('ws'); global.__rq = require;
const src = fs.readFileSync(path.join(__dirname, '../client/main.cjs'), 'utf8'), cut = (x, y) => { const i = src.indexOf(x), j = src.indexOf(y, i); assert(i >= 0 && j > i, x); return src.slice(i, j); };
const fast = (g, ms, ...a) => { const t = setTimeout(g, ms === 30000 ? 300 : ms === 3000 ? 100 : ms === 2500 ? 40 : ms, ...a); return t; }; let ok = 0, bad = 0;
const go = async (HOME, disks) => {
  let n = 0, hellos = 0; const srv = new WebSocket.Server({ port: 0, host: '127.0.0.1' }); await new Promise((r) => srv.once('listening', r)); const RELAY = 'ws://127.0.0.1:' + srv.address().port;
  srv.on('connection', (w) => { const me = ++n; w.on('message', (b) => { if (!['hello', 'office-net'].includes(JSON.parse(b).type)) return; hellos++; if (me > 1) w.send('{"type":"welcome","kind":"x"}'); }); });
  const seen = [], cfg = { code: 'PK-A', pair: { id: 'a', key: 'b' }, lastUrl: 'ws://127.0.0.1:9' };
  const c = new Function('WebSocket', 'LAN', 'RELAY', 'HOME', 'cfg', 'log', 'onRest', 'G', 'setTimeout', 'refreshDisks', `let ws = null, reconnectT = null, learn = null, shots = null, lastDisks = []; const session = { snapshot: () => ({ status: 'waiting', remainingSec: 0 }) }, app = { getVersion: () => '1' }, os = global.__rq('os'), updateLock = () => {}, canRun = () => null, ask = async () => null, saveCfg = () => {}, tell = () => {};
    ${cut('let curUrl = null', '// Отказан компютър')} const foreign = () => {}; function safeSend(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); } ${cut('const netHello', 'function report()')} ${cut('function onMsg(m) {', "  if (m.type === 'programs-ask')")} onRest(m); }
    return { connect, close: () => { clearTimeout(reconnectT); scheduleReconnect = () => {}; ws.close(); } };`)(WebSocket, { find: async () => null, sign: () => '' }, RELAY, HOME, cfg, () => {}, (m) => seen.push(m), { machine: () => ({ macs: [] }), askHub: async () => null }, fast, disks);
  const t = Date.now(); await c.connect(); while (!seen.length && Date.now() - t < 9000) await new Promise((r) => setTimeout(r, 20)); const ms = Date.now() - t; await new Promise((r) => setTimeout(r, 500)); c.close(); srv.close(); return { back: !!seen.length, ms, n, hellos };
};
const test = async (name, f) => { try { await f(); ok++; console.log('  ✓ ' + name); } catch (e) { bad++; console.log('  ✗ ' + name + ': ' + e.message); } };
(async () => {
  for (const HOME of [false, true]) await test((HOME ? 'вкъщи' : 'в залата') + ': мълчащ сървър → пак сървърът, и остава свързан', async () => { const r = await go(HOME, (cb) => cb()); assert(r.back, 'не се върна ' + JSON.stringify(r)); assert.strictEqual(r.n, 2); });
  await test('питането за дисковете е увиснало: компютърът пак се обажда, само веднъж на връзка', async () => { const r = await go(false, () => {}); assert(r.back); assert.strictEqual(r.hellos, r.n); });
  console.log('\n== Общо: ' + ok + ' успешни, ' + bad + ' провалени =='); process.exit(bad ? 1 : 0);
})();
