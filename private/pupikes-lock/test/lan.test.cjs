/* Намиране на администратора в мрежата + ключовете. Пусни: node test/lan.test.cjs */
'use strict';
const assert = require('assert'), WebSocket = require('ws'), LAN = require('../shared/lan.cjs'), { LockServer } = require('../master/server.cjs');
const U = 17711, W = 17712, L = ['127.0.0.1']; let passed = 0, failed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + e.message); } };
const hello = (code, pair) => new Promise((ok, no) => { const w = new WebSocket('ws://127.0.0.1:' + W); w.on('open', () => w.send(JSON.stringify({ type: 'hello', code, host: 'x', pair }))); w.on('error', no);
  w.on('message', (b) => { const m = JSON.parse(b); if (m.type === 'welcome') { w.close(); ok(m); } }); });
const find = (pair, udpPort = U) => LAN.find({ pair, udpPort, targets: L, timeout: 700 });
(async () => {
  const s = new LockServer({ lessons: false }).start(W, '127.0.0.1'), a = LAN.announce({ computers: () => s.store.computers, wsPort: W, udpPort: U, host: '127.0.0.1' });
  await new Promise((r) => a.once('listening', r)); let pair;
  await test('нов компютър намира администратора', async () => assert.strictEqual(await find(null), 'ws://127.0.0.1:' + W));
  await test('при първото свързване получава ключ, втори път — не', async () => { pair = (await hello('PK-1', false)).pair; assert(pair && pair.key.length === 48); assert.strictEqual((await hello('PK-1', false)).pair, undefined); });
  await test('всеки компютър има свой ключ', async () => assert.notStrictEqual((await hello('PK-2', false)).pair.key, pair.key));
  await test('ключът не се вижда в списъка на екрана', () => assert(!JSON.stringify(s.list()).includes(pair.key) && !JSON.stringify(s.list()).includes('"pair"')));
  await test('свързан компютър намира своя администратор', async () => assert.strictEqual(await find(pair), 'ws://127.0.0.1:' + W));
  await test('чужда програма с друг ключ не се приема', async () => {
    const f = LAN.announce({ computers: () => ({ a: { pair: { id: pair.id, key: 'друг' } } }), wsPort: 1, udpPort: U + 5, host: '127.0.0.1' }); await new Promise((r) => f.once('listening', r));
    assert.strictEqual(await find(pair, U + 5), null); f.close(); });
  await test('премахнат и върнат компютър получава нов ключ', async () => { s.cmd({ action: 'forget', code: 'PK-1' }); assert.strictEqual(await find(pair), null); const p = (await hello('PK-1', true)).pair; assert(p && p.id !== pair.id); assert(await find(p)); });
  await test('през интернет не се дава ключ', async () => assert.strictEqual((await hello('PK-3', undefined)).pair, undefined));
  await test('домашната програма сама се записва като домашна, офисната чака администратора', async () => {
    const say = (code, want) => new Promise((ok) => { const w = new WebSocket('ws://127.0.0.1:' + W); w.on('open', () => w.send(JSON.stringify({ type: 'hello', code, host: 'x', want }))); w.on('message', (b) => { const m = JSON.parse(b); if (m.type === 'welcome') { w.close(); ok(m.kind); } }); });
    assert.strictEqual(await say('PK-H', 'home'), 'home'); assert.strictEqual(await say('PK-O', 'office'), 'unassigned');
    s.cmd({ action: 'assign', code: 'PK-O', kind: 'office', slot: 3 }); assert.strictEqual(await say('PK-O', 'home'), s.store.computers['PK-O'].kind); assert.notStrictEqual(s.store.computers['PK-O'].kind, 'home'); });
  await test('развалени заявки не спират отговарянето', async () => { const d = require('dgram').createSocket('udp4'); for (const x of ['', 'x', 'null', '[]', '{"q":"pupikes-club"}', '{"q":"pupikes-club","nonce":5}']) d.send(x || ' ', U, '127.0.0.1'); await new Promise((r) => setTimeout(r, 150)); d.close(); assert(await find(null)); });
  await test('няма администратор → null', async () => assert.strictEqual(await find(null, U + 9), null));
  await test('адресите за цялата мрежа', () => assert(LAN.broadcasts({ e: [{ family: 'IPv4', internal: false, address: '192.168.1.19', netmask: '255.255.255.0' }, { family: 'IPv4', internal: false, address: '10.1.2.3', netmask: '255.255.0.0' }] }).join().includes('192.168.1.255,10.1.255.255')));
  a.close(); s.stop(); console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
})();
