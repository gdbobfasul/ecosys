/* Тест на контролния канал (операторски GUI по интернет ⇄ relay ⇄ агент). node test/relay-control.test.cjs */
'use strict';
const WebSocket = require('ws');
const { LockServer } = require('../master/server.cjs');

let passed = 0, failed = 0;
const ok = (n, c) => { if (c) { passed++; console.log('  ✓ ' + n); } else { failed++; console.log('  ✗ ' + n); } };

function waiter(ws) {
  const msgs = []; ws.on('message', d => msgs.push(JSON.parse(d)));
  return (type, ms = 2000) => new Promise((res, rej) => { const t0 = Date.now(); (function p() {
    const m = msgs.find(x => x.type === type && !x.__s); if (m) { m.__s = true; return res(m); }
    if (Date.now() - t0 > ms) return rej(new Error('timeout ' + type)); setTimeout(p, 15);
  })(); });
}

(async () => {
  console.log('\n== Relay контролен канал (оператор ⇄ relay ⇄ агент) ==');
  const PW = 'test-operator-password';
  const server = new LockServer({ store: {}, saveStore: () => {}, controlPassword: PW }).start(0);
  const port = server.wss.address().port;

  // Агент се свързва (както от реална машина).
  const agent = new WebSocket('ws://127.0.0.1:' + port); const aw = waiter(agent);
  await new Promise(r => agent.on('open', r));
  agent.send(JSON.stringify({ type: 'hello', code: 'PK-AGENT-1', host: 'pc-x', status: 'waiting', remainingSec: 0 }));
  await aw('welcome');

  // Операторски контролен клиент (симулира GUI по интернет).
  const ctrl = new WebSocket('ws://127.0.0.1:' + port); const cw = waiter(ctrl);
  await new Promise(r => ctrl.on('open', r));
  ctrl.send(JSON.stringify({ type: 'control-hello', password: PW }));
  const list0 = await cw('list');
  ok('контролът получава списъка при включване', Array.isArray(list0.list) && list0.list.length === 1 && list0.list[0].code === 'PK-AGENT-1');

  // Операторът назначава офис слот 3 през контролния канал.
  ctrl.send(JSON.stringify({ type: 'cmd', id: 1, cmd: { action: 'assign', code: 'PK-AGENT-1', kind: 'office', slot: 3 } }));
  const res = await cw('cmd-result');
  ok('cmd през контрола връща ok', res.result && res.result.ok);
  const asg = await aw('assign');
  ok('назначението стига до агента', asg.kind === 'office' && asg.slot === 3);
  const list1 = await cw('list');
  ok('контролът получава обновен списък (офис, слот 3)', list1.list[0].kind === 'office' && list1.list[0].slot === 3);

  // Операторът дава време и заключва през контрола.
  ctrl.send(JSON.stringify({ type: 'cmd', id: 2, cmd: { action: 'hours', code: 'PK-AGENT-1', value: 1 } }));
  await aw('grant'); ok('grant през контрола стига до агента', true);
  ctrl.send(JSON.stringify({ type: 'cmd', id: 3, cmd: { action: 'lock', code: 'PK-AGENT-1' } }));
  await aw('lock'); ok('lock през контрола стига до агента', true);

  // ── Паролата на оператора ──
  // Праща съобщенията по нова връзка; връща отговорите, когато сървърът я затвори (или след 400 ms).
  const attempt = (p, msgs, headers) => new Promise((res, rej) => {
    const w = new WebSocket('ws://127.0.0.1:' + p, { headers }); const got = [];
    w.on('message', d => got.push(JSON.parse(d))); w.on('error', rej); w.on('close', () => res(got));
    w.on('open', () => { msgs.forEach(m => w.send(JSON.stringify(m))); setTimeout(() => w.close(), 400); });
  });
  const lockCmd = { type: 'cmd', id: 9, cmd: { action: 'rename', code: 'PK-AGENT-1', value: 'HACKED' } };
  const denied = (got, error) => got.length === 1 && got[0].type === 'control-denied' && got[0].error === error;
  ok('без парола → отказ и командата не се изпълнява', denied(await attempt(port, [{ type: 'control-hello' }, lockCmd]), 'bad-password'));
  ok('грешна парола → отказ', denied(await attempt(port, [{ type: 'control-hello', password: 'wrong' }, lockCmd]), 'bad-password'));
  ok('команда без вход → без отговор', (await attempt(port, [lockCmd])).length === 0);
  ok('името на машината не е променено', server.store.computers['PK-AGENT-1'].name !== 'HACKED');
  const ip = { 'x-real-ip': '203.0.113.7' };
  for (let i = 0; i < 5; i++) await attempt(port, [{ type: 'control-hello', password: 'wrong' + i }], ip);
  ok('след 5 грешни опита и вярната парола се отказва', denied(await attempt(port, [{ type: 'control-hello', password: PW }], ip), 'too-many-attempts'));
  ok('друг адрес не е засегнат', (await attempt(port, [{ type: 'control-hello', password: PW }], { 'x-real-ip': '203.0.113.8' }))[0].type === 'list');
  for (const weak of [undefined, 'short']) {
    const s2 = new LockServer({ store: {}, saveStore: () => {}, controlPassword: weak }).start(0); const p2 = s2.wss.address().port;
    ok(`парола ${weak || 'липсва'} на сървъра → контролът е изключен`, denied(await attempt(p2, [{ type: 'control-hello', password: weak }]), 'control-disabled'));
    ok('…но агентите се свързват', (await attempt(p2, [{ type: 'hello', code: 'PK-2', host: 'x' }]))[0].type === 'welcome'); s2.stop();
  }

  agent.close(); ctrl.close(); server.stop();
  console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==\n`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ГРЕШКА:', e); process.exit(1); });
