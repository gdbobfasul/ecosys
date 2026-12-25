/* Капаро: поне половината; остатъкът до час преди началото, иначе пропада. Перални с резервации. Пусни: node test/deposit.test.cjs */
'use strict';
const assert = require('assert'), M = require('../shared/model.cjs'), T = require('../shared/trainings.cjs'), { LockServer } = require('../master/server.cjs');
let passed = 0, failed = 0; const H = M.HOUR_MS, MIN = 60000, at = (d, h, m = 0) => new Date(2027, 0, d, h, m).getTime(), real = Date.now; let now = at(11, 10); Date.now = () => now;
const test = (n, f) => { now = at(11, 10); try { f(); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + e.stack.split('\n').slice(0, 3).join(' ')); } };
const club = () => { const s = new LockServer({ store: {}, lessons: false, places: true }); s.do = (action, payload) => s.cmd({ action, payload }, 'mod'); s.view = (d = 0) => s.rooms({ from: at(11 + d, 0), to: at(12 + d, 0) }); return s; };
const pc = (s) => { M.registerComputer(s.store, { code: 'K', host: 'K' }); const sent = []; s.live.set('K', { ws: { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} }, online: true, status: 'waiting', remainingSec: 0 }); s.cmd({ action: 'assign', code: 'K', kind: 'office', slot: 2 }); return sent; };
const wash = (o) => ({ room: 'wash', machine: 1, name: 'Иван', minutes: 120, fromTs: at(11, 14), ...o }), paid = (o, amount, deposit) => ({ ...o, paid: true, amount, deposit });

console.log('\n== Капаро и перални ==');
test('капаро: поне половината; час преди началото вече се плаща всичко', () => {
  const s = club(), p = { room: 'ps5', name: 'Ани', people: 1, hours: 1, fromTs: at(11, 15) }; M.setPricelist(s.store, { ...M.DEFAULT_PRICELIST, ps5: { p1: 200, p2: 300, p3: 400, p4: 400, pack3h: 700, pack5h: 1000 } });   // кръгли цени: тук се проверява капарото
  for (const d of [0, 99, 201, NaN]) assert.strictEqual(s.do('bookRoom', paid(p, 200, d)).error, 'not-paid', String(d));
  assert.strictEqual(s.do('bookRoom', paid({ ...p, fromTs: at(11, 11) }, 200, 100)).error, 'not-paid', 'след час: само цялата сума'); assert(s.do('bookRoom', paid({ ...p, fromTs: at(11, 11) }, 200)).ok);
  const b = s.do('bookRoom', paid(p, 200, 100)).booking; assert.strictEqual(b.due, 100); assert.strictEqual(M.roomsPending(s.store), 300);
  assert.strictEqual(s.do('payRest', { room: 'ps5', id: b.id, sum: 50 }).ok, false); now = at(11, 13, 59); assert(s.do('payRest', { room: 'ps5', id: b.id, sum: 100 }).ok);
  now = at(11, 14, 30); assert.strictEqual(s.view().bookings.length, 2, 'доплатената остава'); now = at(11, 16); assert.strictEqual(s.accounting().total, 400);
});
test('компютър: недоплатено до час преди началото — пропада напълно, компютърът научава, часът е свободен', () => {
  const s = club(), sent = pc(s), p = { room: 'hall', slot: 2, name: 'Бек', fromTs: at(11, 15), hours: 2 }, b = s.do('bookRoom', paid(p, 160, 80)).booking; assert(b);
  now = at(11, 13, 59); assert.strictEqual(s.view().bookings.length, 1); sent.length = 0; now = at(11, 14); const v = s.view(); assert.strictEqual(v.bookings.length, 0); assert.deepStrictEqual(v.lapsed.map(x => [x.room, x.slot, x.name, x.paid]), [['hall', 2, 'Бек', 80]]);
  assert.deepStrictEqual(sent.find(x => x.type === 'reservations').list, []); assert.strictEqual(s.do('payRest', { room: 'hall', id: b.id, sum: 80 }).error, 'no-booking');
  assert.strictEqual(s.accounting().total, 80, 'капарото остава, веднъж'); now = at(11, 18); s.view(); assert.strictEqual(s.accounting().total, 80); now = at(11, 14, 10); assert(s.do('bookRoom', paid({ ...p, name: 'Олег' }, 160)).ok);
});
test('пералня: резервацията не се застъпва, показва се, става пране в часа си и се брои веднъж', () => {
  const s = club(), b = s.do('bookRoom', paid(wash({ softener: true }), M.laundryPrice(null, { softener: true }), undefined)); assert(b.ok, b.error);
  for (const o of [{}, { fromTs: at(11, 13) }, { fromTs: at(11, 15) }]) assert.strictEqual(s.do('quoteRoom', wash(o)).error, 'busy'); for (const o of [{ machine: 2 }, { fromTs: at(11, 16) }, { fromTs: at(11, 12) }]) assert(s.do('quoteRoom', wash(o)).ok);
  for (const o of [{ machine: 3 }, { name: ' ' }, { minutes: 0 }, { fromTs: at(11, 21) }, { fromTs: at(11, 7) }, { fromTs: at(11, 14, 30) }, { fromTs: at(11, 9) }]) assert.strictEqual(s.do('quoteRoom', wash(o)).ok, false, JSON.stringify(o));
  assert.strictEqual(s.view().wash[0].next.name, 'Иван'); assert.strictEqual(s.view().bookings[0].machine, 1);
  const w = { item: 'laundry', name: 'Олег', machine: 1, minutes: 120 }; now = at(11, 12, 30); assert.strictEqual(s.do('quotePay', w).error, 'busy', 'не влиза в резервирания час'); assert(s.do('quotePay', { ...w, minutes: 90 }).ok);
  now = at(11, 14, 5); let v = s.view(); assert.deepStrictEqual(v.wash[0].list.map(x => [x.name, x.until]), [['Иван', at(11, 16)]]); assert.deepStrictEqual(v.bookings.map(x => x.kind), ['wash']); s.view(); assert.strictEqual(s.store.washes.length, 1);
  assert(s.do('endWash', { id: v.wash[0].list[0].id }).ok); assert.strictEqual(s.view().bookings.length, 0); now = at(11, 17); assert.deepStrictEqual(s.accounting().byItem, { laundry: 180 });
});
test('пералня: недоплатена пропада; закъсняло пране измества резервацията, а не я губи', () => {
  const s = club(); assert(s.do('bookRoom', paid(wash(), 150, 75)).ok); now = at(11, 13); assert.strictEqual(s.view().wash[0].next, null); assert.strictEqual(s.accounting().byItem.laundry, 75);
  const t = club(); assert(t.do('bookRoom', paid(wash(), 150)).ok); now = at(11, 12); assert(t.do('pay', { item: 'laundry', name: 'А', machine: 1, minutes: 120, paid: true, sum: 150 }).ok);
  assert(t.do('setWash', { id: t.view().wash[0].list[0].id, minutes: 150 }).ok); now = at(11, 14, 1); assert.deepStrictEqual(t.view().wash[0].list.map(x => x.name), ['А', 'Иван']); assert.strictEqual(t.view().wash[0].list[1].fromTs, at(11, 14, 30));
});
test('курс: половината пази мястото; остатъкът до час преди първото занятие', () => {
  const s = club(), o = { name: 'Ива', user: 'iva1', pass: 'тайна-1', course: 'typing', period: 'm1', place: 'club' }, sum = T.price(s.store, 'typing', 'm1', 'club'), half = Math.ceil(sum / 2);
  assert.strictEqual(s.do('enroll', { ...o, deposit: half - 1 }).error, 'not-paid'); assert.strictEqual(Object.keys(s.store.students).length, 0, 'нищо не е записано');
  const a = s.do('enroll', { ...o, deposit: half }), b = s.do('enroll', { ...o, name: 'Петър', user: 'pet1', deposit: half }); assert(a.ok && b.ok); assert.strictEqual(s.accounting().total, 2 * half); assert.strictEqual(s.enrollments()[0].due, sum - half);
  assert(s.do('setGroup', { id: a.group.id, go: true }).ok); const first = s.groups()[0].first; now = first - H - MIN; assert(s.do('payRest', { room: 'course', id: a.enrollment.id, sum: sum - half }).ok);
  s.view(); assert.strictEqual(s.enrollments().length, 2); now = first - H; s.view(); assert.deepStrictEqual(s.enrollments().map(e => e.name), sum > 1000 ? ['Ива', 'Петър'] : ['Ива']);
  s.store.enrollments[1].paid = s.store.enrollments[1].due = 400; s.view(); assert.deepStrictEqual(s.enrollments().map(e => e.name), ['Ива'], 'курс до 1000 пропада'); assert.strictEqual(s.rooms({ from: now, to: now + 1 }).lapsed[0].name, 'Петър'); assert.strictEqual(s.accounting().total, sum + half);
});
test('сервиз: половината стига за определен час; без доплащане поръчката пропада', () => {
  const s = club(), p = { item: 'service', worker: 1, name: 'Канат', what: 'pc:windows', minutes: 60, paid: true }, sum = s.do('quotePay', p).amount, half = Math.ceil(sum / 2), id = s.service().workers[0].id;
  assert.strictEqual(s.do('pay', { ...p, worker: id, sum, deposit: half }).error, 'not-paid', 'работа сега: всичко');
  const a = s.do('pay', { ...p, worker: id, sum, deposit: half, fromTs: at(12, 12) }), b = s.do('pay', { ...p, worker: id, name: 'Лена', sum, deposit: half, fromTs: at(12, 15) }); assert(a.ok && b.ok);
  assert(s.do('payRest', { room: 'service', id: a.job.id, sum: sum - half }).ok); now = at(12, 14); s.view(); assert.deepStrictEqual(s.store.jobs.map(j => j.name), ['Канат']); assert.strictEqual(s.accounting().total, sum + half);
});
test('над 1000 сом резервацията не пропада, коя и да е услугата; до 1000 пропада напълно', () => {
  const s = club(), back = (x) => s.cmd({ action: 'refundLapsed', payload: { room: x.room, id: x.id, fromTs: x.fromTs } }), names = () => s.view().bookings.map(x => x.name).sort(); s.store.feasts = ['2027-01-11']; M.setPricelist(s.store, { ...M.DEFAULT_PRICELIST, ps5: { p1: 200, p2: 300, p3: 400, p4: 400, pack3h: 700, pack5h: 1000 } });   // кръгли цени: тук се проверява капарото
  assert(s.do('bookRoom', paid({ room: 'ps5', name: 'Точно 1000', people: 1, hours: 5, fromTs: at(11, 12) }, 1000, 500)).ok); const big = s.do('bookRoom', paid({ room: 'ps5', name: 'PS 1200', people: 4, hours: 3, fromTs: at(11, 18) }, 1200, 600)).booking;
  const eve = s.do('bookRoom', paid({ room: 'room3', name: 'Вечер', people: 6, pack: 'holidayEvening', fromTs: at(11, 18) }, 5000, 2500)).booking; now = at(11, 18, 30); assert.deepStrictEqual(names(), ['PS 1200', 'Вечер']); assert.strictEqual(s.view().state.ps5.current.due, 600);
  assert(s.do('payRest', { room: 'ps5', id: big.id, sum: 600 }).ok, 'доплаща и след началото'); assert.deepStrictEqual(s.view().lapsed.map(x => [x.name, !!x.refund]), [['Точно 1000', false]]);
  now = at(12, 0, 1); const x = s.view(1).lapsed.find(y => y.name === 'Вечер'); assert(x.refund && x.paid === 2500, 'недоплатена до края: парите се пазят'); assert.strictEqual(s.accounting().total, 500 + 1200 + 2500); assert(back(x).ok); assert.strictEqual(back(x).ok, false); assert.strictEqual(s.accounting().total, 1700); assert(eve);
  assert.strictEqual(require('../shared/access.cjs').allowed('mod', 'refundLapsed'), false, 'пари връща само администраторът'); assert(require('../shared/access.cjs').allowed('mod', 'payRest'));
});
test('сервиз над 1000: остава, но не се приключва без остатъка', () => {
  const s = club(), id = s.service().workers[0].id, j = s.do('pay', { item: 'service', worker: id, name: 'К', what: 'repair', amount: 3000, sum: 3000, deposit: 1500, minutes: 60, fromTs: at(11, 14), paid: true }); assert(j.ok, j.error); now = at(11, 14, 30); s.view();
  assert.strictEqual(s.do('endJob', { id: j.job.id }).error, 'not-paid'); assert(s.do('payRest', { room: 'service', id: j.job.id, sum: 1500 }).ok); assert(s.do('endJob', { id: j.job.id }).ok); assert.strictEqual(s.accounting().total, 3000);
});
test('обучение: при отказ преди началото парите се пазят и се връщат веднъж', () => {
  const s = club(), e = s.do('enroll', { name: 'Ива', user: 'iva1', pass: 'тайна-1', course: 'typing', period: 'm1', place: 'club' }); assert(e.ok); assert(s.accounting().total > 0); assert(s.cmd({ action: 'removeEnroll', id: e.enrollment.id }).ok);
  const x = s.view(3).lapsed[0]; assert(x.left && x.refund); const p = { room: 'course', id: x.id, fromTs: x.fromTs }; assert(s.cmd({ action: 'refundLapsed', payload: p }).ok); assert.strictEqual(s.cmd({ action: 'refundLapsed', payload: p }).ok, false); assert.strictEqual(s.accounting().total, 0);
});
Date.now = real; console.log('\n== Общо: ' + passed + ' успешни, ' + failed + ' провалени ==\n'); process.exit(failed ? 1 : 0);
