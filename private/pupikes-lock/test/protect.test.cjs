// Version: 1.0252
/* Защити срещу кражба/копиране: един курсист — само на един компютър; типът не се сменя щом програмата го подаде;
   office само в мрежата на клуба (чужд компютър → отказ + известие + по избор контакт). Пусни: node test/protect.test.cjs */
'use strict';
const assert = require('assert'), WebSocket = require('ws'), { LockServer } = require('../master/server.cjs'), LOGIN = require('../shared/login.cjs'), G = require('../shared/guard.cjs'), UN = require('../shared/uninstall-check.cjs'), { Hub } = require('../relay/hub.cjs'), { cloud } = require('../master/cloud.cjs');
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

  const home = async (code, host) => { const p = conn(); await p.open; p.say({ type: 'hello', code, host, want: 'home', macs: ['aa:bb:cc:00:00:01'] }); await until(() => p.last('welcome')); return p; };
  await test('Client-home е за един компютър: на втория — отказ, известие и данни за контакт; първият не се изписва', async () => {
    const a = await home('PK-AAAA-0001', 'дом-а'); assert.strictEqual((await login(a, 'ivan', 'parola-ivan')).type, 'login-ok');
    const own = await until(() => { const m = a.last('home-bound'); return m && m.list.length && m; }); assert.strictEqual(own.list[0].user, 'ivan'); assert(!JSON.stringify(own).includes(o.store.students.ivan.key), 'ключът за вход не се праща');
    const b = await home('PK-BBBB-0002', 'дом-б'); assert.strictEqual((await login(b, 'ivan', 'parola-ivan')).error, 'bound'); assert.strictEqual((await until(() => b.last('denied'))).reason, 'reinstall');
    let ev = intr.filter((e) => e.kind === 'home-reinstall'); assert.deepStrictEqual([ev.length, ev[0].info.user, ev[0].info.host, ev[0].info.first], [1, 'ivan', 'дом-б', 'дом-а (PK-AAAA-0001)']);
    b.got.length = 0; await login(b, 'ivan', 'parola-ivan'); assert.strictEqual(intr.filter((e) => e.kind === 'home-reinstall').length, 1, 'повторните опити не пращат ново писмо');
    b.say({ type: 'contact', text: 'Име: Х' }); await until(() => intr.some((e) => e.kind === 'home-reinstall' && e.info.contact)); assert(!a.last('kicked')); assert.strictEqual(o.live.get('PK-AAAA-0001').ws.__user, 'ivan');
    a.w.close(); b.w.close(); });
  await test('деинсталиране с паролата: грешна не става, вярната освобождава курсиста за друг компютър', async () => {
    const f = require('path').join(require('os').tmpdir(), 'pl-owners-' + process.pid + '.json'), s = o.store.students.ivan; require('fs').writeFileSync(f, JSON.stringify({ code: 'PK-AAAA-0001', owners: [{ user: 'ivan', salt: s.salt, ver: G.verifier(s.key) }] }));
    assert.strictEqual(UN.goneMsg(f, 'друга'), null); const m = UN.goneMsg(f, 'parola-ivan'); require('fs').unlinkSync(f); assert(m && !JSON.stringify(m).includes('parola'), 'паролата не пътува');
    o.hubEvent({ kind: 'uninstalled', at: Date.now(), info: { ...m, proof: '0'.repeat(64) } }); assert(o.store.students.ivan.home, 'чуждо съобщение не освобождава');
    o.hubEvent({ kind: 'uninstalled', at: s.home.at - 1, info: m }); assert(o.store.students.ivan.home, 'старо събитие не освобождава');
    o.hubEvent({ kind: 'uninstalled', at: Date.now(), info: m }); assert(!o.store.students.ivan.home); assert(o.list().find((c) => c.code === 'PK-AAAA-0001').gone);
    const b = await home('PK-BBBB-0002', 'дом-б'); assert.strictEqual((await login(b, 'ivan', 'parola-ivan')).type, 'login-ok'); assert.deepStrictEqual(o.list().find((c) => c.code === 'PK-BBBB-0002').bound, ['Иван']);
    assert(o.cmd({ action: 'newPassword', payload: { user: 'ivan', pass: 'nova-parola' } }).ok); assert.strictEqual(o.store.students.ivan.home.code, 'PK-BBBB-0002', 'новата парола не освобождава');
    await until(() => b.last('home-bound').list[0].ver === G.verifier(o.store.students.ivan.key));
    assert(o.cmd({ action: 'freeHome', code: 'PK-BBBB-0002' }).ok); await until(() => b.last('kicked')); assert(!o.store.students.ivan.home);
    const c = await home('PK-AAAA-0001', 'дом-а'); assert.strictEqual((await login(c, 'ivan', 'nova-parola')).type, 'login-ok'); assert.strictEqual(o.list().find((x) => x.code === 'PK-AAAA-0001').gone, null); c.w.close(); b.w.close(); });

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
    f.say({ type: 'contact', text: 'Име: Пешо\nТелефон: 0888' }); const c = await until(() => intr.find((e) => e.kind === 'office-foreign' && e.info.contact));
    assert(c.info.contact.includes('Пешо')); f.w.close();
  });

  await test('office от своята мрежа (локално) влиза нормално', async () => {
    const g = conn({}); await g.open; g.w.send(JSON.stringify({ type: 'hello', code: 'PK-GGGG-0010', host: 'зала-7', want: 'office', pair: false }));
    assert((await until(() => g.last('welcome'))).kind === 'office'); g.w.close();
  });

  // Мостът на сървъра: администраторът и мрежата на клуба
  const PW = 'test-operator-password', file = require('path').join(require('os').tmpdir(), 'pl-hub-' + process.pid + '.json'), mails = [];
  const relay = new LockServer({ store: {}, controlPassword: PW }); let mailOk = true; let hub = new Hub(relay, { file, mail: async (kind, info) => { mails.push({ kind, info }); return { ok: mailOk }; } }); relay.start(0, '127.0.0.1'); await new Promise((r) => relay.wss.once('listening', r));
  const url = 'ws://127.0.0.1:' + relay.wss.address().port, raw = (xrip) => { const w = new WebSocket(url, { headers: { 'x-real-ip': xrip } }), got = []; w.on('message', (b) => got.push(JSON.parse(b))); return { w, say: (m) => w.send(JSON.stringify(m)), last: (t) => got.filter((m) => (m.type || m.t) === t).pop(), all: got, open: new Promise((r) => w.on('open', r)) }; };
  const guard = async (xrip, m) => { const p = raw(xrip); await p.open; p.say({ type: 'guard', ...m }); await until(() => p.last('guard')); return p; };
  const ME = { host: 'СОБСТВЕН', macs: ['AA:AA:AA:AA:AA:01'] };
  await test('преди администраторът да се е свързал, никой не е обвинен', async () => { assert.strictEqual((await guard('9.9.9.9', { what: 'admin', host: 'X' })).last('guard').result, 'free'); assert.strictEqual((await guard('9.9.9.9', { what: 'office', host: 'X' })).last('guard').result, 'ok'); });
  let adm; await test('чиста инсталация на -admin на чужд компютър: отказ и писмо; своят минава', async () => {
    adm = raw('5.5.5.5'); await adm.open; adm.say({ type: 'bridge-hello', password: PW, fp: ME }); await until(() => adm.last('ready'));
    assert.strictEqual((await guard('7.7.7.7', { what: 'admin', host: 'друго-име', macs: ME.macs })).last('guard').result, 'same');
    const t = await guard('7.7.7.7', { what: 'admin', host: 'КРАДЕЦ', macs: ['BB:BB:BB:BB:BB:02'] }); assert.strictEqual(t.last('guard').result, 'foreign'); await until(() => mails.length === 1);
    assert.deepStrictEqual([mails[0].kind, mails[0].info.peer, mails[0].info.host, mails[0].info.macs], ['admin-foreign', '7.7.7.7', 'КРАДЕЦ', ['BB:BB:BB:BB:BB:02']]);
    t.say({ type: 'contact', text: 'Телефон: 0700' }); await until(() => mails.length === 2 && mails[1].info.contact); const ev = await until(() => adm.last('event')); assert.strictEqual(ev.ev.mailed, true);
    await guard('7.7.7.7', { what: 'admin', host: 'КРАДЕЦ' }); await wait(80); assert.strictEqual(mails.length, 2, 'нов опит до час не праща второ писмо'); });
  await test('без паролата никой не се представя за администратора', async () => { const t = raw('7.7.7.7'); await t.open; t.say({ type: 'bridge-hello', password: 'грешна', fp: { host: 'КРАДЕЦ' } }); await until(() => t.last('denied')); assert.strictEqual(hub.d.fp.host, 'СОБСТВЕН'); });
  await test('-office през интернет: от адреса на клуба минава, отвън — отказ и писмо', async () => {
    const n = mails.length, a = raw('5.5.5.5'); await a.open; a.say({ type: 'hello', want: 'office', code: 'PK-IIII-0001', host: 'зала' }); await until(() => a.last('welcome')); assert.strictEqual(mails.length, n);
    const b = raw('8.8.8.8'); await b.open; b.say({ type: 'hello', want: 'office', code: 'PK-IIII-0002', host: 'отвън' }); assert.strictEqual((await until(() => b.last('denied'))).reason, 'foreign'); await until(() => mails.length === n + 1); assert(!relay.store.computers['PK-IIII-0002']);
    assert.strictEqual((await guard('8.8.8.9', { what: 'office', code: 'PK-IIII-0001', host: 'зала' })).last('guard').result, 'foreign'); });
  await test('деинсталиране, докато администраторът е спрян: чака на сървъра и след рестарт, предава се веднъж', async () => {
    for (const e of [...hub.d.events]) adm.say({ t: 'event-ok', id: e.id }); await until(() => !hub.d.events.length); adm.w.close(); await until(() => !hub.admin);
    await G.askHub(url, { what: 'uninstalled', code: 'PK-JJJJ-0001', user: 'ivan', ts: Date.now(), proof: 'a'.repeat(64) }).then((r) => { assert.strictEqual(r.result, 'ok'); r.close(); });
    assert.strictEqual(JSON.parse(require('fs').readFileSync(file, 'utf8')).events.length, 1); assert.strictEqual(new Hub(new LockServer({ store: {} }), { file }).d.fp.host, 'СОБСТВЕН');
    const got = [], net = cloud({ _onConn() {} }, { password: () => PW, url, fp: ME, onEvent: (e) => got.push(e) }); await until(() => got.length === 1); await until(() => !hub.d.events.length); assert.strictEqual(got[0].info.user, 'ivan');
    const n = mails.length; assert.strictEqual(await net.mail('home-reinstall', { user: 'ivan' }), true); assert.strictEqual(mails.length, n + 1, 'писмото на администратора минава през сървъра'); mailOk = false; assert.strictEqual(await net.mail('home-reinstall', {}), false); net.stop(); assert.strictEqual(await net.mail('x', {}), false); });
  await test('IPv6 и смесени адреси не дават лъжлива тревога', async () => { assert(G.sameNet('2a01:1:2:3::5', '2a01:1:2:3:9::1')); assert(!G.sameNet('2a01:1:2:4::5', '2a01:1:2:3::5')); assert(G.sameNet('2a01::1', '5.5.5.5')); assert(!G.sameNet('5.5.5.6', '5.5.5.5')); });
  relay.stop(); try { require('fs').unlinkSync(file); } catch {}

  o.stop(); console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
})();
