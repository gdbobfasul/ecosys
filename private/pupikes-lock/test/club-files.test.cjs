/* Резервациите и счетоводството са в 2 отделни файла. Пусни: node test/club-files.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), M = require('../shared/model.cjs'), { ClubFiles } = require('../shared/club-files.cjs');
let passed = 0, failed = 0; const A = 'schetovodstvo-zaetost.json', R = 'rezervatsii-bron.json', H = M.HOUR_MS, now = new Date(2027, 0, 10, 12).getTime();
const test = (n, f) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'club-files-')); try { f(d); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + e.message); } finally { fs.rmSync(d, { recursive: true, force: true }); } };
const raw = (d, f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')), read = (d, f) => { const j = raw(d, f); return j.data || j; }, put = (d, f, x) => fs.writeFileSync(path.join(d, f), typeof x === 'string' ? x : JSON.stringify(x));
const shop = () => { const s = M.ensureStore({ feasts: ['2027-03-10'] }); M.recordPayment(s, { ts: now, item: 'time', amount: 160, slot: 2, name: 'Бек', from: now, hours: 2 }); const q = { room: 'ps5', name: 'Ани', people: 1, fromTs: now + 2 * H, hours: 1 }; assert(M.bookRoom(s, { ...q, paid: true, amount: 200 }, now).ok); return s; };
console.log('\n== Файлове на клуба ==');
test('резервациите и счетоводството са в 2 отделни файла; след пускане всичко е на място', (d) => {
  const s = shop(); assert(new ClubFiles(d).save(s)); assert.deepStrictEqual(read(d, R).roomBookings.map(b => b.name), ['Ани']); assert.strictEqual(read(d, R).ledger, undefined);
  const e = read(d, A).ledger; assert.deepStrictEqual([e.length, e[0].name, e[0].from, e[0].hours, e[0].amount], [1, 'Бек', now, 2, 160]); assert.strictEqual(read(d, A).roomBookings, undefined);
  const c = read(d, 'clients.json'); assert(!c.ledger && !c.reservations && !c.roomBookings && c.feasts); assert.deepStrictEqual(new ClubFiles(d).load(), JSON.parse(JSON.stringify(s)));
});
test('минал час: влиза в счетоводството веднъж, дори ако вторият файл не е успял да се запише', (d) => {
  const s = shop(), f = new ClubFiles(d); f.save(s); const old = fs.readFileSync(path.join(d, R), 'utf8'); M.postEndedRooms(s, now + 4 * H); f.save(s); put(d, R, old);
  const b = new ClubFiles(d).load(); M.postEndedRooms(b, now + 5 * H); assert.strictEqual(M.report(b).total, 360); const x = b.ledger[1]; assert.deepStrictEqual([x.item, x.from, x.hours], ['ps5', now + 2 * H, 1]); assert.strictEqual(M.roomsPending(b), 0);
});
test('старият общ файл се разделя сам, без загуба', (d) => {
  const s = shop(); put(d, 'clients.json', s); const f = new ClubFiles(d), b = f.load(); assert.strictEqual(M.report(b).total, 160); f.save(b);
  assert.strictEqual(read(d, 'clients.json').ledger, undefined); assert.strictEqual(read(d, 'clients.json.bak').ledger.length, 1); assert.deepStrictEqual(new ClubFiles(d).load(), JSON.parse(JSON.stringify(s)));
});
test('неуспял запис: старият общ файл остава цял и се пробва пак', (d) => {
  const s = shop(); put(d, 'clients.json', s); const f = new ClubFiles(d), b = f.load(), err = console.error; console.error = () => {}; fs.mkdirSync(path.join(d, A + '.tmp'));
  try { assert.strictEqual(f.save(b), false); } finally { console.error = err; } assert.strictEqual(read(d, 'clients.json').ledger.length, 1); fs.rmdirSync(path.join(d, A + '.tmp')); assert(f.save(b)); assert.strictEqual(read(d, A).ledger.length, 1);
});
test('повреден файл: връща се предишният, повреденият се пази', (d) => {
  const s = shop(), f = new ClubFiles(d); f.save(s); M.recordPayment(s, { item: 'printer', amount: 10 }); f.save(s); put(d, A, '{"ledger": [');
  assert.strictEqual(new ClubFiles(d).load().ledger.length, 1); assert(fs.readdirSync(d).some(x => x.startsWith(A + '.broken-')));
});
// ── Съвместимост между версиите ──
test('файл от формат 1 се чете винаги (образецът в test/fixtures не се сменя)', (d) => {
  fs.cpSync(path.join(__dirname, 'fixtures', 'format-1'), d, { recursive: true }); const s = M.ensureStore(new ClubFiles(d).load());
  assert.strictEqual(M.report(s).total, 360); assert.deepStrictEqual(s.ledger.map(e => [e.item, e.name, e.slot, e.amount, e.hours]), [['time', 'Бек', 2, 160, 2], ['laundry', 'Гүлнара', null, 150, undefined], ['printer', 'Анна', null, 50, undefined]]);
  assert.deepStrictEqual(s.reservations.map(b => [b.id, b.slot, b.name, b.hours, b.amount]), [[1, 3, 'Тимур', 2, 160]]); assert.deepStrictEqual(s.roomBookings.map(b => [b.id, b.room, b.pack, b.amount]), [[1, 'room3', 'evening', 500]]); assert.strictEqual(M.roomsPending(s), 660);
});
test('по-стара версия пази непознатите полета на по-нова', (d) => {
  const f = new ClubFiles(d), s = shop(); f.save(s); const j = raw(d, A); j.data.tips = [{ sum: 20 }]; j.data.ledger[0].card = 'visa'; put(d, A, j);
  const g = new ClubFiles(d), b = g.load(); M.recordPayment(b, { item: 'printer', amount: 10 }); g.save(b); const x = read(d, A); assert.deepStrictEqual([x.tips, x.ledger[0].card, x.ledger.length], [[{ sum: 20 }], 'visa', 2]);
});
test('нов формат: старата и новата версия си предават записите в двете посоки', (d) => {
  const F2 = [{ format: 1 }, { format: 2, up: (k, x) => { if (k === 'accounting') for (const e of x.ledger) { e.sum = { som: e.amount }; delete e.amount; } return x; }, down: (k, x) => { if (k === 'accounting') for (const e of x.ledger) { e.amount = e.sum.som; delete e.sum; } return x; } }], V2 = { formats: F2, version: '2.0.0' };
  const s = shop(); new ClubFiles(d).save(s);
  const n = new ClubFiles(d, V2), b = n.load(); assert.deepStrictEqual(b.ledger[0].sum, { som: 160 }); b.ledger.push({ ts: now, item: 'printer', sum: { som: 30 } }); assert(n.save(b));          // новата
  assert.strictEqual(raw(d, 'schetovodstvo-zaetost.f2.json').format, 2); assert.strictEqual(raw(d, A).format, 1);
  const o = new ClubFiles(d), c = o.load(); assert.strictEqual(M.report(c).total, 190, 'старата вижда записаното от новата'); M.recordPayment(c, { item: 'printer', amount: 5 }); o.save(c);          // старата
  assert.deepStrictEqual(new ClubFiles(d, V2).load().ledger.map(e => e.sum.som), [160, 30, 5], 'новата вижда записаното от старата');
});
test('версия до 1.0.14 е работила след разделянето: записите ѝ се добавят, нищо не се повтаря', (d) => {
  const s = shop(), f = new ClubFiles(d); f.save(s); const c = raw(d, 'clients.json'); Object.assign(c, { ledger: [{ ts: now + 1, item: 'printer', amount: 10 }, s.ledger[0]], reservations: [], roomSeq: 1, roomBookings: [{ ...s.roomBookings[0], name: 'Нов', fromTs: now + 9 * H }] }); put(d, 'clients.json', c);
  const g = new ClubFiles(d), b = g.load(); assert.strictEqual(M.report(b).total, 170); assert.deepStrictEqual(b.roomBookings.map(x => [x.id, x.name]), [[1, 'Ани'], [2, 'Нов']]); assert.strictEqual(b.roomSeq, 2); g.save(b); assert.strictEqual(raw(d, 'clients.json').ledger, undefined); assert.strictEqual(new ClubFiles(d).load().ledger.length, 2);
});
console.log('\n== Общо: ' + passed + ' успешни, ' + failed + ' провалени ==\n'); process.exit(failed ? 1 : 0);
