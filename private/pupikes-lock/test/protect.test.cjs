// Version: 1.0252
/* Защити срещу кражба/копиране: един курсист — само на един компютър; типът не се сменя щом програмата го подаде;
   office само в мрежата на клуба (чужд компютър → отказ + известие + по избор контакт). Пусни: node test/protect.test.cjs */
'use strict';
const assert = require('assert'), WebSocket = require('ws'), { LockServer } = require('../master/server.cjs'), LOGIN = require('../shared/login.cjs');
let passed = 0, failed = 0; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const test = async (n, f) => { try { await f(); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + e.message); } };
const until = async (f, ms = 2000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(10)) { const v = f(); if (v) return v; } throw new Error('не дойде'); };

(async () => {
  const o = new LockServer({ store: {}, lessons: true, places: true }).start(0, '127.0.0.1');
  await new Promise((r) => o.wss.once('listening', r)); const PORT = o.wss.address().port;
  const intr = []; o.onIntrusion = (kind, info) => intr.push({ kind, info });
  // ws с по избор подменен адрес (X-Real-IP се приема само от локалния адрес — така клиентът идва „отвън")
  const conn = (hello, xrip) => { const w = new WebSocket('ws://127.0.0.1:' + PORT, xrip ? { headers: { 'x-real-ip': xrip } } : {}); const got = []; w.on('message', (b) => got.push(JSON.parse(b))); return { w, got, say: (o2) => w.send(JSON.stringify(o2)), last: (t) => got.filter((m) => m.type === t).pop(), open: new Promise((r) => w.on('open', r)) }; };
  const login = async (p, user, pass) => { p.say({ type: 'login', user }); const c = await until(() => p.last('login-challenge')); p.got.splice(p.got.indexOf(c), 1); p.say({ type: 'login-proof', proof: LOGIN.proof(LOGIN.makeKey(pass, c.salt), c.nonce) }); return until(() => p.last('login-ok') || p.last('login-fail')); };

  assert(o.cmd({ action: 'enroll', name: 'Иван', payload: { course: 'italian', period: 'm3', place: 'home', user: 'ivan', pass: 'parola-ivan' } }).ok);

  await test('един курсист — само на един компютър: вторият вход изхвърля първия', async () => {
    const a = conn({ type: 'hello', code: 'PK-AAAA-0001', host: 'дом-а', want: 'home' }); await a.open; a.say(a); await wait(50);
    a.w.send(JSON.stringify({ type: 'hello', code: 'PK-AAAA-0001', host: 'дом-а', want: 'home' }));
    assert.strictEqual((await login(a, 'ivan', 'parola-ivan')).type, 'login-ok');
    const b = conn({ type: 'hello', code: 'PK-BBBB-0002', host: 'дом-б', want: 'home' }); await b.open; b.w.send(JSON.stringify({ type: 'hello', code: 'PK-BBBB-0002', host: 'дом-б', want: 'home' }));
    assert.strictEqual((await login(b, 'ivan', 'parola-ivan')).type, 'login-ok');
    await until(() => a.last('kicked'));                      // първият компютър е изхвърлен
    a.w.close(); b.w.close();
  });

  await test('типът, щом програмата го подаде, не се сменя', async () => {
    const c = conn({ type: 'hello', code: 'PK-OFFI-0003', host: 'зала-3', want: 'office', pair: false }); await c.open; c.w.send(JSON.stringify({ type: 'hello', code: 'PK-OFFI-0003', host: 'зала-3', want: 'office', pair: false }));
    await until(() => c.last('welcome'));
    assert(o.store.computers['PK-OFFI-0003'].declared, 'подаден тип');
    assert.strictEqual(o.cmd({ action: 'assign', code: 'PK-OFFI-0003', kind: 'home' }).error, 'fixed-type');
    assert.strictEqual(o.store.computers['PK-OFFI-0003'].kind, 'office'); c.w.close();
  });

  await test('office от чужда мрежа: отказ, известие с IP/MAC, не влиза в залата', async () => {
    const f = conn({}, '8.8.8.8'); await f.open; f.w.send(JSON.stringify({ type: 'hello', code: 'PK-FFFF-0009', host: 'крадец', want: 'office', pair: false, macs: ['aa:bb:cc:dd:ee:ff', 'грешен'] }));
    const d = await until(() => f.last('denied')); assert.strictEqual(d.reason, 'foreign');
    const ev = intr.find((e) => e.kind === 'office-foreign'); assert(ev, 'има известие');
    assert.deepStrictEqual([ev.info.peer, ev.info.host, ev.info.macs], ['8.8.8.8', 'крадец', ['AA:BB:CC:DD:EE:FF']]);
    assert(!o.store.computers['PK-FFFF-0009'], 'не се записва като компютър в залата');
    f.say({ type: 'contact', text: 'Име: Пешо\nТелефон: 0888' }); await until(() => intr.some((e) => e.info.contact));
    assert(intr.pop().info.contact.includes('Пешо')); f.w.close();
  });

  await test('office от своята мрежа (локално) влиза нормално', async () => {
    const g = conn({}); await g.open; g.w.send(JSON.stringify({ type: 'hello', code: 'PK-GGGG-0010', host: 'зала-7', want: 'office', pair: false }));
    assert((await until(() => g.last('welcome'))).kind === 'office'); g.w.close();
  });

  o.stop(); console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
})();
