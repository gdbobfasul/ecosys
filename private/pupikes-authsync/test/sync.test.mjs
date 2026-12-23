// Version: 1.0252
// Два истински клиента + истинският препращач на този компютър. node test/sync.test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '../../..');
// кодът на приложението е ES модул без "type" в някои папки → зареждаме през временно копие .mjs
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'authsync-'));
for (const f of ['sync', 'sync-merge']) fs.writeFileSync(path.join(tmp, f + '.mjs'), fs.readFileSync(path.join(root, 'rustore/authenticator/src/core', f + '.js'), 'utf8').replace(/'\.\/sync-merge\.js'/, "'./sync-merge.mjs'"));
const { SyncClient, newIdentity } = await import(pathToFileURL(path.join(tmp, 'sync.mjs')));
const { mergeVault, valuesOf } = await import(pathToFileURL(path.join(tmp, 'sync-merge.mjs')));
const { start } = require('../server.cjs');

let n = 0, bad = 0;
const ok = (c, what) => { n++; if (!c) { bad++; console.log('✗ ' + what); } };
const J = (x) => JSON.stringify(x);
const empty = () => ({ entries: [], collection: [], passwords: [], seeds: [], ssh: [], networks: [], tokens: [] });
const pw = (id, url, login, password, more) => ({ id, title: url, url: 'https://' + url, login, password, note: '', otherCode: '', ...more });

// ── сливане ──
{
  const a = empty(), b = empty();
  a.passwords.push(pw('1', 'site.com', 'ivan', 'A1'), pw('2', 'only-a.com', 'x', 'p'));
  b.passwords.push(pw('1', 'www.site.com/login', 'Ivan', 'B1', { email: 'i@b.c', alts: { password: ['B2', 'A1'] } }), pw('9', 'site.com', 'petar', 'Z'), { ...pw('s', 's.com', 's', 's'), sample: true });
  b.entries.push({ id: 'e', type: 'hotp', secret: 'ABCD EF', counter: 7, issuer: 'Git' }); a.entries.push({ id: 'k', type: 'hotp', secret: 'abcdef', counter: 3, issuer: 'Git' });
  a.seeds.push({ id: 's1', wallet: 'ledger', label: 'main', seedPhrase: 'one two', addressPairs: [{ label: 'bnb', address: '0x1' }] });
  b.seeds.push({ id: 's1', wallet: 'ledger', label: 'main', seedPhrase: 'three four' }, { id: 's2', wallet: 'ledger', label: 'main', seedPhrase: 'one  two', addressPairs: [{ label: 'eth', address: '0x2' }] });
  const a0 = J(a), b0 = J(b);
  const A = JSON.parse(a0), B = JSON.parse(b0);
  const r = mergeVault(A, b); mergeVault(B, a);
  const s = A.passwords.find((p) => p.id === '1');
  ok(s.password === 'A1' && J(s.alts.password) === '["B1","B2"]', 'различните пароли са предложения, първата си остава: ' + J(s));
  ok(s.email === 'i@b.c', 'празно поле се попълва');
  ok(A.passwords.length === 3 && !A.passwords.some((p) => p.sample), 'друг потребител = отделен запис, примерите не идват');
  ok(A.passwords.filter((p) => p.id === '1').length === 1 && new Set(A.seeds.map((x) => x.id)).size === A.seeds.length, 'без повторени id');
  ok(A.entries.length === 1 && A.entries[0].counter === 7, 'HOTP брояч напред');
  ok(A.seeds.length === 2 && A.seeds.some((x) => x.seedPhrase === 'three four'), 'друга seed фраза = отделен портфейл');
  ok(A.seeds[0].addressPairs.length === 2, 'адресите се събират');
  ok(r.added === 2 && r.updated === 3, 'брой ' + J(r));
  const once = J(A); ok(mergeVault(A, B).updated === 0 && J(A) === once, 'второто синхронизиране не променя нищо');
  const set = (v) => J(v.passwords.map((p) => [p.login.toLowerCase(), valuesOf(p, 'password').sort()]).filter((x) => x[0] !== 's').sort());
  ok(set(A) === set(B), 'двете страни имат едни и същи пароли');
}

// ── мрежа ──
const dataFile = path.join(tmp, 'numbers.json');
const srv = await start({ port: 0, dataFile });
const url = 'ws://127.0.0.1:' + srv.port;
const spy = [];
class SpyWS extends WebSocket { send(x) { spy.push(x); super.send(x); } }
async function device(vault, over = {}) {
  const d = { vault, me: over.me || await newIdentity(), asked: [], results: [], yes: true };
  d.c = new SyncClient({ me: d.me, url, WebSocket: SpyWS, save: async () => {}, getData: () => d.vault, merge: async (r) => mergeVault(d.vault, r),
    confirm: async (q) => { d.asked.push(q); return d.yes; }, onResult: (r) => { d.results.push(r); if (d.wake) d.wake(r); }, ...over });
  d.result = () => new Promise((r) => { d.wake = r; setTimeout(() => r({ ok: false, error: 'TEST-TIMEOUT' }), 8000); });
  await new Promise((r) => { d.c.onState = (s) => s === 'online' && r(); d.c.start(); });
  return d;
}
const va = empty(), vb = empty();
va.passwords.push(pw('1', 'site.com', 'ivan', 'SECRET-A')); vb.passwords.push(pw('1', 'site.com', 'ivan', 'SECRET-B'));
vb.collection.push({ id: 'q', title: 'камера', content: 'QR', image: 'data:' + 'x'.repeat(700000) });
const A = await device(va), B = await device(vb);
ok(/^[1-9]\d{9}$/.test(A.me.id) && A.me.id !== B.me.id, 'уникален 10-цифрен номер');
let w = [A.result(), B.result()]; await A.c.syncWith(B.me.id); let [ra, rb] = await Promise.all(w);
ok(ra.ok && rb.ok, 'синхронизиране ' + J([ra, rb]));
ok(A.asked.length === 1 && B.asked.length === 1 && A.asked[0].code === B.asked[0].code && /^\d{6}$/.test(A.asked[0].code), 'еднакъв код на двете');
ok(J(valuesOf(va.passwords[0], 'password')) === '["SECRET-A","SECRET-B"]' && J(valuesOf(vb.passwords[0], 'password')) === '["SECRET-B","SECRET-A"]', 'двете имат двете пароли');
ok(va.collection[0].image.length === 700005, 'голяма картинка на части');
ok(!spy.some((x) => /SECRET|камера|site\.com/.test(x)), 'през сървъра не минава нищо четимо');
w = [A.result(), B.result()]; await B.c.syncWith(A.me.id); [ra, rb] = await Promise.all(w);
ok(ra.ok && rb.ok && ra.added + ra.updated === 0 && A.asked.length === 1, 'втори път: без въпрос и без промени');

// отказ → нищо не се предава
const C = await device({ ...empty(), passwords: [pw('c', 'c.com', 'c', 'C')] }); C.yes = false;
const before = J(va); w = [A.result(), C.result()]; await A.c.syncWith(C.me.id); [ra, rb] = await Promise.all(w);
ok(!ra.ok && ra.error === 'refused' && !rb.ok && J(va) === before && C.vault.passwords.length === 1, 'отказът спира всичко ' + J([ra.error, rb.error]));
w = A.result(); await A.c.syncWith('1000000001'); ok((await w).error === 'unreachable', 'несъществуващ номер');
for (const [x, e] of [[A.me.id, 'self'], ['123', 'bad_number']]) ok(await A.c.syncWith(x).then(() => 0, (er) => er.code === e), e);

// чужд ключ не може да вземе номера; подменен ключ на познат номер пита пак
const thief = await newIdentity(); thief.id = B.me.id; const T = await device(empty(), { me: thief });
ok(T.me.id !== B.me.id, 'зает номер → друг номер');
A.me.peers[C.me.id] = { pub: B.me.pub }; C.yes = true; w = [A.result(), C.result()]; await A.c.syncWith(C.me.id); await Promise.all(w);
ok(A.asked.at(-1).changed === true, 'сменен ключ → предупреждение');

// подменен препращач (сменя ключа по пътя) → спира, без данни
{
  const M = await device(empty()), real = A.c._peer.bind(A.c); let hit = 0;
  A.c._peer = (f, d) => { if (d.s === 'ans') { hit++; d = { ...d, h: { ...d.h, eph: d.h.pub } }; } return real(f, d); };
  const v0 = J(va); w = [A.result(), M.result()]; await A.c.syncWith(M.me.id); const r = await Promise.all(w);
  ok(hit === 1 && !r[0].ok && !r[1].ok && J(va) === v0 && !M.vault.passwords.length, 'подмяна по пътя → спира ' + J(r)); M.c.stop();
}
await new Promise((r) => setTimeout(r, 700));
const disk = fs.readFileSync(dataFile, 'utf8'); ok(disk.includes(A.me.id) && !disk.includes(A.me.pub), 'на диска са само номер и отпечатък');
for (const d of [A, B, C, T]) d.c.stop(); srv.stop(); fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? '✗ ' + bad + ' от ' + n + ' провалени' : '✓ ' + n + ' проверки'); process.exit(bad ? 1 : 0);
