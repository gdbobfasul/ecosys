/* Стаи: предварително записване, предплащане, счетоводство след края на часа. Пусни: node test/rooms.test.cjs */
'use strict';
const assert = require('assert');
const M = require('../shared/model.cjs');
const { LockServer } = require('../master/server.cjs');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + e.message); } }
const at = (d, h, m = 0) => new Date(2027, 0, d, h, m).getTime(), NOW = at(10, 12, 30);
const price = (room, people, h, hours) => M.roomPrice(null, { room, people, fromTs: at(11, h), hours });
const pack = (o, s = {}, now) => M.offers(s, { room: 'room3', people: 2, from: at(11, 18), now, ...o }).packs.map(p => [p.pack, p.amount]);
const book = (s, o, now = NOW) => { const p = { room: 'room3', name: 'Анна', people: 2, fromTs: at(11, 10), hours: 1, ...o }, q = M.quoteRoom(s, p, now); return q.ok ? M.bookRoom(s, { ...p, paid: true, amount: q.booking.amount }, now) : q; };

console.log('\n== Стаи ==');
test('стая 3: на час, вечер, празнична вечер', () => {
  assert.deepStrictEqual([1, 2, 3, 6].map(n => price('room3', n, 10, 1)), [80, 80, 150, 800]);
  assert.deepStrictEqual([2, 3, 4, 5, 6].map(n => pack({ people: n })[0]), [200, 400, 500, 500, 700].map(x => ['evening', x]));
  assert.deepStrictEqual([1, 2, 3, 4, 5, 6].map(n => M.offers({}, { room: 'room3', people: n, from: new Date(2027, 2, 8, 18).getTime() }).packs.map(p => p.amount)), [1000, 1000, 2000, 2000, 3500, 5000].map(x => [x]), '8 март');
  assert.strictEqual(price('room3', 2, 18, 4), 320, 'обикновените часове не са пакет'); assert.deepStrictEqual(pack({ from: at(11, 17) }), []);
  assert.strictEqual(price('room3', 2, 17, 4), 320);
  assert.deepStrictEqual(pack({ people: 5 }), [['evening', 500], ['eveningTerrace', 1000]], 'обикновена вечер: терасата е +500; в празнична е включена');
  const s = {}, b = book(s, { people: 5, fromTs: at(11, 18), hours: 4, pack: 'eveningTerrace' }).booking; assert.deepStrictEqual([b.pack, b.hours, b.amount], ['eveningTerrace', 4, 1000]); assert(b.fromTs + b.hours * 3600000 === at(11, 22));
});
test('PlayStation: по брой играчи; пакетите са с обща цена и само за двама', () => {
  assert.deepStrictEqual([1, 2, 3, 4].map(n => price('ps5', n, 10, 1)), [150, 250, 300, 350]);
  assert.deepStrictEqual([1, 2, 3, 4, 5].map(h => price('ps5', 1, 10, h)), [150, 300, 450, 600, 750]);
  assert.deepStrictEqual([1, 2, 3].map(n => pack({ room: 'ps5', people: n, from: at(11, 10) })), [[], [['pack3h', 700], ['pack5h', 1000]], []]);
});
test('администраторът поправя записване: име, часове, цена, платено', () => {
  const s = {}, H = 3600000, b = book(s, { room: 'ps5', people: 2, fromTs: at(11, 10), hours: 2 }).booking, c = book(s, { room: 'ps5', people: 1, fromTs: at(11, 14) }).booking, E = (o, now = NOW) => M.editBooking(s, { room: 'ps5', id: b.id, name: 'Анна', fromTs: b.fromTs, endTs: b.fromTs + b.hours * H, amount: b.amount, paid: b.amount - (b.due || 0), ...o }, now);
  assert(E({ name: 'Борис', fromTs: at(11, 11, 30), endTs: at(11, 13, 45) }).ok); assert.deepStrictEqual([b.name, b.fromTs, b.hours, b.amount], ['Борис', at(11, 11, 30), 2.25, 500]);
  assert.strictEqual(E({ endTs: at(11, 14, 30) }).error, 'busy'); assert.strictEqual(E({ fromTs: at(11, 13), endTs: at(11, 12) }).error, 'bad-time'); assert.strictEqual(E({ fromTs: at(16, 10), endTs: at(16, 11) }).error, 'bad-time');
  for (const o of [{ paid: 501 }, { amount: -1 }, { amount: 1.5 }, { name: ' ' }, { paid: NaN }]) assert.strictEqual(E(o).error, 'bad-sum');
  assert(E({ amount: 400, paid: 100 }).ok); assert.deepStrictEqual([b.amount, b.due], [400, 300]); M.lapseUnpaid(s, at(11, 11, 29)); assert(s.roomBookings.includes(b), 'нарочно оставен остатък не проваля записването');
  assert(M.payRest(s, { room: 'ps5', id: b.id, sum: 300 }, at(11, 12)).ok); assert(E({ amount: 450, paid: 450 }, at(11, 12)).ok, 'и когато вече е започнало'); assert(!b.due && !b.hold);
  M.postEndedRooms(s, at(11, 13, 46)); assert.deepStrictEqual(s.ledger.map(e => [e.item, e.amount, e.name]), [['ps5', 450, 'Анна']]); assert.strictEqual(E({ amount: 1, paid: 1 }, at(11, 13, 46)).error, 'no-booking'); assert(c.fromTs);
});
test('резервира се най-много 5 дни напред', () => {
  for (const o of [{}, { room: 'ps5' }]) { assert(book({}, { ...o, fromTs: at(15, 21) }).ok); assert.strictEqual(book({}, { ...o, fromTs: at(16, 10) }).error, 'far'); }
  const w = { room: 'wash', machine: 1, minutes: 60 }; assert(M.quoteRoom({}, { ...w, name: 'А', fromTs: at(15, 12) }, NOW).ok); assert.strictEqual(M.quoteRoom({}, { ...w, name: 'А', fromTs: at(16, 12) }, NOW).error, 'far');
  const j = { worker: 1, name: 'А', what: 'pc:windows', minutes: 60 }; assert(M.startJob({}, { ...j, fromTs: at(15, 12) }, NOW).ok); assert.strictEqual(M.startJob({}, { ...j, fromTs: at(16, 12) }, NOW).error, 'far');
});
test('един час не се дава два пъти; другата стая и съседният час са свободни', () => {
  const s = {}; assert(book(s, { hours: 3 }).ok);
  for (const o of [{}, { fromTs: at(11, 12) }, { fromTs: at(11, 9), hours: 2 }, { fromTs: at(11, 8), hours: 10 }]) assert.strictEqual(book(s, o).error, 'busy');
  assert(book(s, { fromTs: at(11, 13) }).ok && book(s, { fromTs: at(11, 9) }).ok && book(s, { room: 'ps5' }).ok);
});
test('без плащане или при сменена цена няма записване', () => {
  const s = {}, p = { room: 'ps5', name: 'Б', people: 1, fromTs: at(11, 10), hours: 1 };
  for (const x of [{}, { paid: true }, { paid: true, amount: 50 }, { amount: 200 }]) assert.strictEqual(M.bookRoom(s, { ...p, ...x }, NOW).error, 'not-paid');
  assert.strictEqual(s.roomBookings.length, 0);
});
test('грешни данни', () => {
  for (const o of [{ room: 'x' }, { room: 'toString' }, { name: ' ' }, { people: 7 }, { people: 0 }, { room: 'ps5', people: 5 }, { hours: 0 }, { hours: 1.5 }, { fromTs: at(11, 7) }, { fromTs: at(11, 23), hours: 2 }, { fromTs: at(11, 10, 30) }, { fromTs: NaN }, { fromTs: at(10, 11) }]) assert.strictEqual(book({}, o).ok, false, JSON.stringify(o));
  assert(book({}, { fromTs: at(10, 12) }).ok, 'текущият час може');
  assert.strictEqual(book({}, { fromTs: at(11, 21), hours: 2 }).error, 'bad-time', 'след 22:00 не'); assert(book({}, { fromTs: at(11, 21) }).ok); assert.strictEqual(book({}, { pack: 'holidayEvening', fromTs: at(11, 18) }).error, 'bad-time', 'не е празник');
  const h = book({}, { pack: 'holidayEvening', fromTs: new Date(2027, 2, 8, 18).getTime() }, new Date(2027, 2, 5, 12).getTime()); assert.deepStrictEqual([h.booking.hours, h.booking.amount, h.booking.pack], [6, 1000, 'holidayEvening']); assert(book({ feasts: ['2027-01-11'] }, { pack: 'holidayEvening', fromTs: at(11, 18) }).ok, 'Орозо Айт се въвежда');
});
test('в счетоводството: едва след края, веднъж, в деня на ползването', () => {
  const s = { feasts: ['2027-01-11'] }; book(s, { fromTs: at(11, 18), pack: 'holidayEvening' });
  M.postEndedRooms(s, at(11, 23, 59)); assert.strictEqual(s.ledger.length, 0); assert.strictEqual(M.roomsPending(s), 1000);
  M.postEndedRooms(s, at(12, 0)); M.postEndedRooms(s, at(13, 0));
  assert.deepStrictEqual(M.reportByPeriod(s, 'day'), { '2027-01-11': { total: 1000, byItem: { room3: 1000 } } }); assert.strictEqual(M.roomsPending(s), 0);
  assert.strictEqual(s.roomBookings.length, 1, 'остава в органайзера');
});
test('по-късна смяна на цените не променя платеното', () => {
  const s = {}; book(s, { room: 'ps5', people: 1 }); const pl = JSON.parse(JSON.stringify(M.DEFAULT_PRICELIST)); pl.ps5.p1 = 999; M.setPricelist(s, pl);
  M.postEndedRooms(s, at(12, 0)); assert.strictEqual(M.report(s).total, 150);
});
test('отмяна само преди началото', () => {
  const s = {}, id = book(s, {}).booking.id; assert.strictEqual(M.cancelRoom(s, { room: 'room3', id }, at(11, 10)).error, 'started');
  assert(M.cancelRoom(s, { room: 'room3', id }, at(11, 9)).ok); M.postEndedRooms(s, at(12, 0)); assert.strictEqual(s.ledger.length, 0); assert(book(s, {}).ok);
});
const hallStore = () => { const s = M.ensureStore({}); for (const n of [1, 2]) { M.registerComputer(s, { code: 'K' + n }); M.assignComputer(s, 'K' + n, 'office', n); } return s; };
test('работно време: зала и PlayStation 10–22, стая за отдих от 8', () => {
  const s = hallStore(), hall = { room: 'hall', slot: 1 };
  for (const o of [hall, { room: 'ps5' }]) { assert.strictEqual(book(s, { ...o, fromTs: at(11, 9) }).error, 'bad-time'); assert(book(s, { ...o, fromTs: at(11, 10) }).ok); assert(book(s, { ...o, fromTs: at(11, 21) }).ok); assert.strictEqual(book(s, { ...o, fromTs: at(11, 21), hours: 2 }).error, 'bad-time'); }
  assert(book(s, { fromTs: at(11, 8) }).ok);
});
test('зала: всеки компютър отделно, само съществуващ, до 10 часа, пакетни цени', () => {
  const s = hallStore(), o = { room: 'hall', slot: 1, hours: 3 }, r = book(s, { ...o, pack: 'pack3' }); assert.strictEqual(r.booking.amount, 200);
  assert.strictEqual(book(s, { ...o, fromTs: at(11, 12) }).error, 'busy'); assert(book(s, { ...o, slot: 2 }).ok && book(s, { ...o, fromTs: at(11, 13), hours: 8 }).ok && book(s, { room: 'room3' }).ok);
  assert.strictEqual(book(s, { ...o, slot: 9 }).ok, false); assert.strictEqual(book(s, { ...o, fromTs: at(12, 8), hours: 11 }).error, 'bad-time');
  assert.strictEqual(M.lockContext(s, s.computers.K1, at(11, 11)).reservedNamed, true); assert.strictEqual(M.lockContext(s, s.computers.K1, at(11, 9)).reservedNamed, false);
  M.postEndedRooms(s, at(11, 14)); assert.deepStrictEqual(M.report(s).byItem, { reservation: 440, room3: 80 }); assert.strictEqual(s.ledger[0].slot != null, true);
});
test('зала: часът на платен курс и компютър, на който има човек, са заети', () => {
  const s = hallStore(); s.enrollments.push({ id: 1, name: 'Ива', course: 'programming', slot: 1, groupStart: '2027-01-13', endTs: at(30, 0) });   // пн 19–20
  const o = { room: 'hall', slot: 1, hours: 2 }, N = at(16, 12);
  assert.strictEqual(book(s, { ...o, fromTs: at(18, 18) }, N).error, 'busy'); assert(book(s, { ...o, fromTs: at(18, 20) }, N).ok && book(s, { ...o, slot: 2, fromTs: at(18, 18) }, N).ok);
  assert(book(s, { ...o, fromTs: at(11, 18) }).ok, 'групата още не е започнала');
  assert.strictEqual(M.quoteRoom(s, { ...o, name: 'А', fromTs: at(10, 13) }, NOW, at(10, 14)).error, 'busy'); assert(M.quoteRoom(s, { ...o, name: 'А', fromTs: at(10, 14) }, NOW, at(10, 14)).ok);
});
test('зала: компютърът научава и далечните часове, и отмяната', () => {
  const srv = new LockServer({ store: hallStore(), saveStore() {}, installBridge: {}, aiLauncher: {} }), sent = []; srv._send = (c, m) => sent.push([c, m]);
  const { AgentLogic } = require('../client/agent-logic.cjs'), d = new Date(); d.setHours(10, 0, 0, 0); d.setDate(d.getDate() + 3);
  const p = { room: 'hall', slot: 2, name: 'Б', fromTs: d.getTime(), hours: 1 }, r = srv.cmd({ action: 'bookRoom', payload: { ...p, paid: true, amount: 80 } }); assert(r.ok);
  sent.length = 0; srv._pushStateTo('K2'); const m = sent.find(x => x[1].type === 'reservations'); assert.strictEqual(m[0], 'K2'); assert.strictEqual(m[1].list[0].name, 'Б');
  const g = srv.rooms({ from: d.getTime(), to: d.getTime() + 86400000 }); assert.strictEqual(g.bookings.length, 1); assert.deepStrictEqual(g.computers.map(c => c.slot), [1, 2]);
  sent.length = 0; assert(srv.cmd({ action: 'cancelRoom', payload: { room: 'hall', id: r.booking.id } }).ok); assert.deepStrictEqual(sent.find(x => x[1].type === 'reservations')[1].list, []);
  if (AgentLogic) { const a = new AgentLogic({ code: 'K2' }); a.setReservations([p]); a.setReservations([]); assert.strictEqual(a.store.reservations.length, 0); }
});
test('стари резервации: бъдещите излизат от дневника до часа си, миналите остават', () => {
  const s = hallStore(), H = M.HOUR_MS, now = Date.now(); for (const [n, ts] of [['Стар', now - 9 * H], ['Нов', now + 9 * H]]) { M.addReservation(s, { slot: 1, name: n, fromTs: ts, hours: 1 }); M.recordPayment(s, { ts, item: 'reservation', amount: 150, slot: 1, name: n }); }
  const mk = (st) => new LockServer({ store: st, saveStore() {}, installBridge: {}, aiLauncher: {} }), a = mk(s).accounting(); assert.strictEqual(a.total, 150); assert.strictEqual(a.roomsPending, 150);
  const b = mk(JSON.parse(JSON.stringify(s))).accounting(); assert.strictEqual(b.total, 150); assert.strictEqual(b.roomsPending, 150);
});
test('сървърът: записва на диска, наваксва, ако програмата е била затворена', () => {
  let saved = 0; const d = new Date(); d.setHours(10, 0, 0, 0); d.setDate(d.getDate() + 1);
  const srv = new LockServer({ store: {}, saveStore: () => saved++, installBridge: {}, aiLauncher: {} }), p = { room: 'ps5', name: 'Б', people: 2, fromTs: d.getTime(), hours: 3, pack: 'pack3h' };
  const q = srv.cmd({ action: 'quoteRoom', payload: p }); assert.strictEqual(q.booking.amount, 700); assert.strictEqual(saved, 0);
  assert(srv.cmd({ action: 'bookRoom', payload: { ...p, paid: true, amount: 700 } }).ok); assert.strictEqual(saved, 1);
  assert.strictEqual(srv.accounting().total, 0); assert.strictEqual(srv.accounting().roomsPending, 700);
  const later = JSON.parse(JSON.stringify(srv.store)); later.roomBookings[0].fromTs -= 5 * 24 * 3600 * 1000;
  const again = new LockServer({ store: later, saveStore: () => saved++, installBridge: {}, aiLauncher: {} }); again.list(); again.list();
  assert.strictEqual(saved, 2); assert.strictEqual(again.accounting().byItem.ps5, 700);
});
console.log('\n== Общо: ' + passed + ' успешни, ' + failed + ' провалени ==\n');
process.exit(failed ? 1 : 0);
