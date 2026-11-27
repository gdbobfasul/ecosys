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
  const server = new LockServer({ store: {}, saveStore: () => {} }).start(0);
  const port = server.wss.address().port;

  // Агент се свързва (както от реална машина).
  const agent = new WebSocket('ws://127.0.0.1:' + port); const aw = waiter(agent);
  await new Promise(r => agent.on('open', r));
  agent.send(JSON.stringify({ type: 'hello', code: 'PK-AGENT-1', host: 'pc-x', status: 'waiting', remainingSec: 0 }));
  await aw('welcome');

  // Операторски контролен клиент (симулира GUI по интернет).
  const ctrl = new WebSocket('ws://127.0.0.1:' + port); const cw = waiter(ctrl);
  await new Promise(r => ctrl.on('open', r));
  ctrl.send(JSON.stringify({ type: 'control-hello' }));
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

  agent.close(); ctrl.close(); server.stop();
  console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==\n`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ГРЕШКА:', e); process.exit(1); });
