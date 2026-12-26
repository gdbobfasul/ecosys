/* Клубът: места 1–7, нови компютри, плащане на място, стаи, перални, курс в цялата зала. Пусни: node test/places.test.cjs */
'use strict';
const assert = require('assert'), M = require('../shared/model.cjs'), T = require('../shared/trainings.cjs'), LOGIN = require('../shared/login.cjs'), { LockServer } = require('../master/server.cjs'), { link } = require('../master/learn-link.cjs');
const fs = require('fs'), os = require('os'), path = require('path');
{ const noon = new Date().setHours(11, 0, 0, 0), real = Date.now, t0 = real(); Date.now = () => noon + real() - t0; }   // проверките не зависят от часа, в който се пускат
let passed = 0, failed = 0; const H = M.HOUR_MS, MIN = 60000;
const test = (n, f) => { try { f(); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + e.message); } };
const club = (store = {}) => new LockServer({ store, lessons: false, places: true });
const pc = (s, code) => { const sent = []; M.registerComputer(s.store, { code, host: code }); s.live.set(code, { ws: { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} }, online: true, status: 'waiting' }); return sent; };
const row = (s, code) => s.list().find(c => c.code === code), by = (s, slot) => Object.values(s.store.computers).find(c => c.slot === slot);
const at = (d, h, m = 0) => { const x = new Date(); x.setHours(h, m, 0, 0); x.setDate(x.getDate() + d); return x.getTime(); };

console.log('\n== Компютри ==');
test('седем места от самото начало; №1 е на администратора и не се дава на клиенти', () => {
  const s = club(); assert.deepStrictEqual(s.list().map(c => [c.slot, c.status]), [[1, 'admin'], ...[2, 3, 4, 5, 6, 7].map(n => [n, 'empty'])]);
  assert.deepStrictEqual(M.officeSlots(s.store), [2, 3, 4, 5, 6, 7]);
  for (const c of [{ action: 'forget', code: 'ADMIN' }, { action: 'assign', code: 'ADMIN', kind: 'home' }, { action: 'forget', code: 'PC-3' }, { action: 'assign', code: 'PC-3', kind: 'home' }]) assert.strictEqual(s.cmd(c).ok, false, JSON.stringify(c));
  assert(!s._hall().seats.includes(1), 'не е място за курсист'); });
test('№1 се плаща: брои до кога, стои след рестарт, удължава се, освобождава се, не се заключва', () => {
  const real = Date.now; let T = at(1, 12); Date.now = () => T; try {
    let s = club(); const r = () => row(s, 'ADMIN'); assert(s.cmd({ action: 'buyTime', code: 'ADMIN', hours: 2, name: 'Бек' }).ok); assert.deepStrictEqual([r().status, r().remainingSec, r().user, s.accounting().total], ['active', 7200, 'Бек', 160]);
    T += 90 * MIN; s = club(JSON.parse(JSON.stringify(s.store))); assert.strictEqual(r().remainingSec, 1800); s.cmd({ action: 'buyTime', code: 'ADMIN', hours: 1 }); assert.deepStrictEqual([r().remainingSec, r().user], [5400, 'Бек']);
    assert.strictEqual(M.quoteRoom(s.store, { room: 'hall', slot: 1, name: 'А', fromTs: at(1, 14), hours: 1 }, T, s._usedUntil(1)).error, 'busy'); assert(s.rooms({ from: at(1, 0), to: at(2, 0) }).bookings.some(b => b.slot === 1 && b.kind === 'now' && b.name === 'Бек'));
    T += 91 * MIN; assert.strictEqual(r().status, 'over'); assert(s.cmd({ action: 'extend', payload: { code: 'ADMIN', min: 10, reason: 'довършва' } }, 'mod').ok); assert.strictEqual(r().remainingSec, 600); s.cmd({ action: 'lock', code: 'ADMIN' }); assert.deepStrictEqual([r().status, r().remainingSec, r().user], ['admin', 0, null]);
    M.addReservation(s.store, { slot: 1, name: 'Ева', fromTs: T, hours: 1, amount: 80 }); assert.deepStrictEqual([r().status, r().remainingSec, r().user], ['active', 3600, 'Ева']); assert.strictEqual(s.cmd({ action: 'buyTime', code: 'ADMIN', hours: 1, name: 'Друг' }).error, 'taken');
  } finally { Date.now = real; } });
test('свързан компютър заема избраното място с името и ползвателя му', () => {
  const s = club(); s.cmd({ action: 'rename', code: 'PC-4', value: 'До прозореца' }); pc(s, 'K'); assert(s.cmd({ action: 'assign', code: 'K', kind: 'office', slot: 4 }).ok);
  assert.strictEqual(s.list().length, 7); assert.strictEqual(row(s, 'K').slot, 4); assert.strictEqual(row(s, 'K').name, 'До прозореца'); assert.strictEqual(row(s, 'K').seq, 4);
  assert.strictEqual(s.cmd({ action: 'assign', code: 'K', kind: 'home' }).error, 'office-only'); assert(s.cmd({ action: 'forget', code: 'K' }).ok); assert(by(s, 4).virtual, 'мястото остава'); });
test('без номер → първото свободно; №1 не може да се вземе', () => { const s = club(); pc(s, 'A'); pc(s, 'B'); s.cmd({ action: 'assign', code: 'A', kind: 'office' }); s.cmd({ action: 'assign', code: 'B', kind: 'office', slot: 1 }); assert.deepStrictEqual([row(s, 'A').slot, row(s, 'B').slot], [2, 3]); });
test('два компютъра си разменят номерата; курсистът и резервацията остават на мястото; докато тече време — не', () => {
  const s = club(), a = pc(s, 'A'), b = pc(s, 'B'); s.cmd({ action: 'assign', code: 'A', kind: 'office' }); s.cmd({ action: 'assign', code: 'B', kind: 'office' }); assert.deepStrictEqual([row(s, 'A').slot, row(s, 'B').slot], [2, 3]);
  M.addReservation(s.store, { slot: 2, name: 'Ева', fromTs: at(1, 12), hours: 1, amount: 80 }); assert(s.cmd({ action: 'assign', code: 'A', payload: { place: 'B' } }).ok);
  assert.deepStrictEqual([row(s, 'A').slot, row(s, 'A').seq, row(s, 'B').slot, row(s, 'B').seq, row(s, 'B').reservations[0].name], [3, 3, 2, 2, 'Ева']);
  assert.strictEqual(a.filter(m => m.type === 'assign').pop().slot, 3); assert.strictEqual(b.filter(m => m.type === 'assign').pop().slot, 2);
  s.live.get('B').status = 'active'; for (const [x, y] of [['A', 'B'], ['B', 'A'], ['B', 'PC-7']]) assert.strictEqual(s.cmd({ action: 'assign', code: x, payload: { place: y } }).error, 'busy');
  assert.strictEqual(s.cmd({ action: 'assign', code: 'A', payload: { place: 'ADMIN' } }).ok, false); assert.strictEqual(s.list().length, 7); });
test('добавяне: офис №8, №9 и домашен; свързване; премахване', () => {
  const s = club(), add = (kind, name) => s.cmd({ action: 'addComputer', kind, name }).computer; assert.strictEqual(add('office').slot, 8); assert.strictEqual(add('office').slot, 9); const h = add('home', 'Лаптоп Иван'); assert.strictEqual(h.slot, null);
  assert.strictEqual(s.cmd({ action: 'addComputer', kind: 'x' }).ok, false); pc(s, 'L'); assert(s.cmd({ action: 'assign', code: 'L', payload: { place: h.code } }).ok); assert.deepStrictEqual([row(s, 'L').kind, row(s, 'L').name], ['home', 'Лаптоп Иван']);
  assert(s.cmd({ action: 'forget', code: 'PC-8' }).ok); assert.strictEqual(add('office').slot, 8); });
test('стари данни: клиент на №1 се мести, другите остават', () => { const s = club({ computers: { X: { code: 'X', seq: 1, kind: 'office', slot: 1 }, Y: { code: 'Y', seq: 2, kind: 'office', slot: 2 } }, nextSeq: 2 }); assert.deepStrictEqual([row(s, 'X').slot, row(s, 'Y').slot, by(s, 1).code], [3, 2, 'ADMIN']); club(JSON.parse(JSON.stringify(s.store))); assert.strictEqual(s.list().length, 7); });
test('час не се продава на несвързан компютър, нито върху чуждо записване', () => {
  const s = club(); assert.strictEqual(s.cmd({ action: 'buyTime', code: 'PC-2', hours: 1, name: 'А' }).error, 'offline'); const sent = pc(s, 'K'); s.cmd({ action: 'assign', code: 'K', kind: 'office', slot: 2 });
  M.addReservation(s.store, { slot: 2, name: 'Мария', fromTs: Date.now() + 90 * MIN, hours: 1, amount: 80 }); const r = s.cmd({ action: 'buyTime', code: 'K', hours: 2, name: 'А' }); assert.deepStrictEqual([r.error, r.name], ['taken', 'Мария']); assert.strictEqual(s.store.ledger.length, 0);
  assert(s.cmd({ action: 'buyTime', code: 'K', hours: 1, name: 'А' }).ok); assert(s.cmd({ action: 'buyTime', code: 'K', hours: 2, name: 'Мария' }).ok); assert.strictEqual(sent.filter(m => m.type === 'grant').length, 2); });

test('№1: администраторът или модераторът решава дали се дава, или на него се работи', () => { const s = club(), busy = (value) => s.cmd({ action: 'ownBusy', value }, 'mod'), buy = () => s.cmd({ action: 'buyTime', code: 'ADMIN', hours: 1, name: 'Бек' });
  assert(busy(true).ok); assert(row(s, 'ADMIN').busy); assert.strictEqual(buy().error, 'work'); assert.strictEqual(s.cmd({ action: 'quotePay', payload: { item: 'time', code: 'ADMIN', hours: 1 } }).error, 'work'); assert.strictEqual(s.store.ledger.length, 0); assert(busy(false).ok); assert(buy().ok); assert.strictEqual(busy(true).ok, false, 'докато човек играе, не'); });

test('предлага се само каквото се побира до 22:00 и до следващия човек; пакетите отделно', () => {
  const real = Date.now; let T = at(1, 16); Date.now = () => T; try {
    const s = club(); pc(s, 'K'); s.cmd({ action: 'assign', code: 'K', kind: 'office', slot: 2 }); const of = (o) => s.cmd({ action: 'offers', payload: { code: 'K', ...o } }, 'mod'), hrs = (o) => of(o).hours.length, packs = (o) => of(o).packs.map(p => p.pack);
    assert.strictEqual(hrs(), 6, 'от 16 до 22'); assert.deepStrictEqual(packs(), ['pack3', 'pack5'], 'цял ден вече не се побира'); T = at(1, 10); assert.deepStrictEqual(packs(), ['pack3', 'pack5', 'day']); T = at(1, 16);
    M.addReservation(s.store, { slot: 2, name: 'Мария', fromTs: at(1, 19), hours: 1, amount: 80 }); assert.strictEqual(hrs(), 3); assert.strictEqual(of().next.name, 'Мария'); assert.deepStrictEqual(packs(), ['pack3']);
    const b = s.cmd({ action: 'buyTime', code: 'K', name: 'Бек', payload: { pack: 'pack3' } }); assert(b.ok); assert.strictEqual(b.hours, 3); assert.strictEqual(s.accounting().total, 200);
    s.live.get('K').status = 'active'; const o = of({ name: 'Олег' }); assert.deepStrictEqual([o.mode, o.busy.name, o.from >= at(1, 20), o.hours.length], ['after', 'Бек', true, 2], 'заетият компютър се вижда; друг човек е след всички');
    assert(s.cmd({ action: 'bookRoom', payload: { room: 'hall', slot: 2, name: 'Олег', people: 1, walkIn: true, fromTs: o.from, hours: 1, paid: true, amount: 80 } }).ok);
    T = at(1, 21, 30); s.live.get('K').status = 'waiting'; s.live.get('K').remainingSec = 0; assert.strictEqual(hrs({ code: 'ADMIN' }), 0); assert.strictEqual(s.cmd({ action: 'buyTime', code: 'ADMIN', hours: 1, name: 'А' }).error, 'closed'); assert.strictEqual(s.accounting().total, 200 + 80 + 80);
  } finally { Date.now = real; } });
test('преди 10:00 не се продава време за сега, а се записва от 10:00', () => { const real = Date.now, T = at(1, 9, 15); Date.now = () => T; try { const s = club(); pc(s, 'K'); s.cmd({ action: 'assign', code: 'K', kind: 'office', slot: 2 });
  assert.strictEqual(s.cmd({ action: 'buyTime', code: 'K', hours: 1, name: 'А' }).error, 'closed'); for (const p of [{ code: 'K' }, { room: 'ps5', people: 1 }]) { const o = s.cmd({ action: 'offers', payload: p }); assert.strictEqual(o.from, at(1, 10)); assert.strictEqual(o.hours[0].from, at(1, 10)); } assert.strictEqual(s.cmd({ action: 'offers', payload: { room: 'room3', people: 1 } }).from, T); } finally { Date.now = real; } });
test('стая за отдих: вечерният пакет се предлага и през деня, празничният — само на празник', () => {
  const real = Date.now, f = new Date(2027, 2, 8, 16).getTime(); let T = f; Date.now = () => T; try { const s = club(), of = () => s.cmd({ action: 'offers', payload: { room: 'room3', people: 2 } }), p = () => of().packs.map(x => [x.pack, new Date(x.from).getHours(), x.hours, x.amount]);
    assert.deepStrictEqual(p(), [['holidayEvening', 18, 6, 1000]]); assert.strictEqual(of().hours.length, 6); T += 2.5 * H; assert.deepStrictEqual(p(), [['holidayEvening', 18, 5.5, 1000]]); T += 21.5 * H; assert.deepStrictEqual(p(), [['evening', 18, 4, 200], ['eveningTerrace', 18, 4, 700]]);
    assert(s.cmd({ action: 'bookRoom', payload: { room: 'room3', name: 'Е', people: 2, walkIn: true, pack: 'evening', paid: true, amount: 200 } }).ok); assert.deepStrictEqual(p(), []); assert.strictEqual(of().hours.length, 2, 'до вечерта'); assert.strictEqual(of().next.name, 'Е');
    assert.strictEqual(s.cmd({ action: 'setFeasts', value: ['2027-03-10', 'x'] }).feasts.length, 1); T += 24 * H; assert.deepStrictEqual(p().map(x => x[0]), ['holidayEvening']); } finally { Date.now = real; } });

console.log('\n== Стаи, плащане веднага ==');
const T0 = new Date(2027, 0, 11, 10, 37, 20).getTime(), walk = (s, o, now = T0) => { const p = { room: 'room3', name: 'Елена', people: 3, hours: 2, walkIn: true, ...o }, q = M.quoteRoom(s, p, now); return q.ok ? M.bookRoom(s, { ...p, paid: true, amount: q.booking.amount }, now) : q; };
test('започва сега и важи точно толкова часа', () => { const s = {}, b = walk(s, {}).booking; assert.strictEqual(new Date(b.fromTs).getMinutes(), 37); assert.strictEqual(b.amount, 300); assert.strictEqual(M.currentIn(s, 'room3', T0 + H).name, 'Елена'); assert.strictEqual(M.currentIn(s, 'room3', T0 + 2 * H), null); assert.strictEqual(M.currentIn(s, 'ps5', T0 + H), null); });
test('следващият започва, щом свърши сегашният; върху записан час не може', () => { const s = {}, a = walk(s, {}).booking, b = walk(s, { name: 'Олег', hours: 1 }).booking; assert.strictEqual(b.fromTs, a.fromTs + 2 * H); const s2 = {}; const p = { room: 'ps5', name: 'Б', people: 1, fromTs: new Date(2027, 0, 11, 12).getTime(), hours: 1 }; M.bookRoom(s2, { ...p, paid: true, amount: 150 }, T0); assert.strictEqual(walk(s2, { room: 'ps5' }).error, 'busy'); assert(walk(s2, { room: 'ps5', hours: 1 }).ok); });
test('освобождаване по-рано: стаята е свободна, парите остават', () => { const s = {}; walk(s, {}); assert(M.endRoom(s, { room: 'room3' }, T0 + 30 * MIN).ok); assert.strictEqual(M.currentIn(s, 'room3', T0 + 31 * MIN), null); assert.strictEqual(M.report(s).byItem.room3, 300); assert(walk(s, {}, T0 + 32 * MIN).ok); assert.strictEqual(M.endRoom(s, { room: 'ps5' }, T0).ok, false); });
test('не минава 22:00', () => assert.strictEqual(walk({}, { hours: 2 }, new Date(2027, 0, 11, 22, 30).getTime()).error, 'bad-time'));

console.log('\n== Перални ==');
const W = (s, o, now) => M.startWash(s, { machine: 1, name: 'Иван', minutes: 120, ...o }, now), st = (s, m = 1) => M.washState(s)[m - 1].list;
test('две перални; времето се коригира нагоре и надолу, и след като е изтекло', () => { const s = {}, w = W(s, {}, T0).wash; assert(W(s, { machine: 2 }, T0).ok); assert.strictEqual(W(s, { machine: 3 }, T0).ok, false);
  assert(M.setWash(s, { id: w.id, minutes: 150 }, T0 + 60 * MIN).ok); assert.strictEqual(w.until, T0 + 210 * MIN); M.setWash(s, { id: w.id, minutes: 5 }, T0 + 60 * MIN); assert.strictEqual(w.until, T0 + 65 * MIN); assert(M.setWash(s, { id: w.id, minutes: 20 }, T0 + 80 * MIN).ok); assert.strictEqual(w.until, T0 + 100 * MIN);
  for (const minutes of [0, -5, 'x', 5000]) assert.strictEqual(M.setWash(s, { id: w.id, minutes }, T0).ok, false); });
test('чакащият се мести с края на предишния', () => { const s = {}, a = W(s, {}, T0).wash, b = W(s, { name: 'Олег', minutes: 60 }, T0).wash; assert.strictEqual(b.fromTs, a.until); M.setWash(s, { id: a.id, minutes: 180 }, T0); assert.deepStrictEqual([b.fromTs, b.until], [T0 + 180 * MIN, T0 + 240 * MIN]); M.endWash(s, { id: a.id }, T0 + 30 * MIN); assert.deepStrictEqual([b.fromTs, b.until, st(s).length], [T0 + 30 * MIN, T0 + 90 * MIN, 1]); });
test('изтекло пране стои, докато дойде следващото', () => { const s = {}; W(s, {}, T0); assert.strictEqual(st(s).length, 1); const b = W(s, { name: 'Б' }, T0 + 5 * H).wash; assert.strictEqual(b.fromTs, T0 + 5 * H); assert.deepStrictEqual(st(s).map(x => x.name), ['Б']); });
test('плащането на пране записва и парите, и пералнята; без плащане — нищо', () => { const s = club(), p = { item: 'laundry', name: 'Иван', machine: 2, minutes: 120, softener: true }; const q = s.cmd({ action: 'quotePay', payload: p }); assert.strictEqual(q.amount, 180);
  assert.strictEqual(s.cmd({ action: 'pay', payload: p }).error, 'not-paid'); assert.strictEqual(s.cmd({ action: 'pay', payload: { ...p, machine: 5, paid: true, sum: 180 } }).ok, false); assert.strictEqual(s.store.ledger.length, 0);
  assert(s.cmd({ action: 'pay', payload: { ...p, paid: true, sum: 180 } }).ok); assert.strictEqual(s.accounting().byItem.laundry, 180); assert.strictEqual(s.rooms({ from: at(0, 0), to: at(1, 0) }).wash[1].list[0].name, 'Иван'); });
test('цени: печат по брой страници, услуги, свободна сума', () => assert.deepStrictEqual([{ item: 'printer', type: 'copy', pages: 1 }, { item: 'printer', type: 'copy', pages: 50 }, { item: 'printer', type: 'color', pages: 200 }, { item: 'pcService', type: 'windows' }, { item: 'other', amount: 70 }, { item: 'other', amount: -5 }, { item: 'printer', type: 'minOrder', pages: 3 }, { item: 'pcService', type: 'constructor' }, { item: 'time', hours: 3 }].map(o => M.payPrice(null, o)), [15, 650, 4600, 500, 70, null, null, null, 240]));

console.log('\n== Курсове в клуба ==');
const pay = (s, i, o = {}) => s.cmd({ action: 'enroll', name: 'Курсист ' + i, payload: { course: 'typing', period: 'm1', place: 'club', user: 'u' + i, pass: 'parola' + i, ...o } });
test('при петима курсът тръгва и заема цялата зала за своя час, и №1', () => {
  const s = club(); for (let i = 1; i <= 4; i++) assert(pay(s, i).ok, 'записване ' + i); assert(!s.groups()[0].go); pay(s, 5); assert(s.cmd({ action: 'setGroup', payload: { id: s.groups()[0].id, from: '11:00' } }).ok); const g = s.groups()[0]; assert(g.go && g.count === 5 && g.next.length && g.id >= M.CLUB_ID);
  const h = Number(g.from.slice(0, 2)), from = new Date(g.next[0] + 'T' + g.from).getTime(), slots = s.store.enrollments.map(e => e.slot); assert(!slots.includes(1)); const free = [2, 3, 4, 5, 6, 7].find(n => !slots.includes(n));
  assert.strictEqual(M.quoteRoom(s.store, { room: 'hall', slot: free, name: 'Б', fromTs: from, hours: 1 }).error, 'busy'); assert(M.quoteRoom(s.store, { room: 'hall', slot: free, name: 'Б', fromTs: from + H, hours: 1 }).ok, h);
  const day = new Date(g.next[0] + 'T00:00').getTime(), list = s.rooms({ from: day, to: day + 24 * H }).bookings.filter(b => b.kind === 'training'); assert.strictEqual(list.length, 7); assert.strictEqual(list.filter(b => b.whole).length, 2); assert.strictEqual(s.accounting().byItem['training:typing'], 50000); });
test('от първия платил часът на курса е затворен за игра на всички компютри; като се откаже, се освобождава', () => {
  const s = club(), r = pay(s, 1); assert(r.ok); assert(!s.groups()[0].go); assert(s.cmd({ action: 'setGroup', payload: { id: r.group.id, from: '15:00' } }).ok);
  const day = s.groups()[0], dates = new Set(require('../shared/courses.cjs').calendar('typing', 'm1', require('../shared/courses.cjs').addDays(new Date(at(0, 12)).toLocaleDateString('sv'), 1)).dates), d = [1, 2, 3, 4, 5].find(n => dates.has(new Date(at(n, 12)).toLocaleDateString('sv'))); assert(d && !day.go);
  const q = (slot, h, hours = 1) => M.quoteRoom(s.store, { room: 'hall', slot, name: 'Играч', fromTs: at(d, h), hours });
  for (const slot of [1, 2, 7]) { assert.strictEqual(q(slot, 15).error, 'busy', '№' + slot); assert.strictEqual(q(slot, 13, 3).error, 'busy'); assert(q(slot, 14).ok && q(slot, 16).ok); }
  assert.strictEqual(M.offers(s.store, { room: 'hall', slot: 3, from: at(d, 13) }).hours.length, 2); assert(M.quoteRoom(s.store, { room: 'ps5', name: 'И', people: 1, fromTs: at(d, 15), hours: 1 }).ok, 'другите услуги не пречат');
  const list = s.rooms({ from: at(d, 0), to: at(d + 1, 0) }).bookings; assert.strictEqual(list.filter(b => b.kind === 'training' && b.waiting).length, 7);
  assert(s.cmd({ action: 'removeEnroll', id: r.enrollment.id }).ok); assert(q(2, 15).ok); });
test('показва кои платени записвания пречат на курса', () => { const s = club(); for (let i = 1; i <= 4; i++) pay(s, i); const e = s.store.enrollments[0]; for (let d = 1; d < 8; d++) M.addReservation(s.store, { slot: 7, name: 'Тимур', fromTs: at(d, Number(e.from.slice(0, 2))), hours: 1, amount: 80 }); pay(s, 5); const g = s.groups()[0]; assert(g.go); assert(g.busy.length >= 1 && g.busy[0].name === 'Тимур'); });
test('компютърът получава курсиста си веднага и забравя премахнатия', () => { const s = club(), sent = pc(s, 'K'); s.cmd({ action: 'assign', code: 'K', kind: 'office', slot: 2 }); const r = pay(s, 1); assert.strictEqual(r.enrollment.slot, 2); assert(sent.some(m => m.type === 'enroll' && m.enrollment.id === r.enrollment.id)); s.cmd({ action: 'removeEnroll', id: r.enrollment.id }); assert(sent.some(m => m.type === 'enroll-remove' && m.id === r.enrollment.id)); });
test('клубът и Install-n-Learn: общи курсисти, един общ курс, всеки променя само своите', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-learn-')), f = path.join(dir, 'learn.json'), C = club(), L = new LockServer({ store: {}, club: () => JSON.parse(JSON.stringify(C.store)) }), sync = link(C, f); let n = 0;
  const both = () => { L._clubAt = 0; L.list(); fs.writeFileSync(f, JSON.stringify(L.store)); fs.utimesSync(f, new Date(), new Date(Date.now() + ++n * 5000)); sync(); C.list(); };
  const home = { course: 'english', period: 'm3', place: 'home' }; for (let i = 1; i <= 3; i++) assert(pay(C, i, home).ok); both(); assert.strictEqual(L.store.enrollments.length, 3); assert(LOGIN.find(L.store.students, 'u1'), 'влиза с потребителя от клуба');
  for (let i = 4; i <= 5; i++) assert(L.cmd({ action: 'enroll', name: 'Курсист ' + i, payload: { ...home, user: 'u' + i, pass: 'parola' + i } }).ok); both(); both(); assert.strictEqual(C.store.enrollments.length, 5); assert.strictEqual(C.groups().length, 1); assert(C.groups()[0].go && L.groups()[0].go, 'събраха се петима от двете програми');
  const his = L.store.enrollments.find(e => e.id >= M.CLUB_ID), mine = C.store.enrollments.find(e => e.id < M.CLUB_ID); assert.strictEqual(L.cmd({ action: 'removeEnroll', id: his.id }).error, 'foreign'); assert.strictEqual(C.cmd({ action: 'removeEnroll', id: mine.id }).error, 'foreign');
  C.cmd({ action: 'removeEnroll', id: his.id }); both(); assert.strictEqual(L.store.enrollments.length, 4); L.cmd({ action: 'removeEnroll', id: mine.id }); both(); assert.strictEqual(C.store.enrollments.length, 3);
  fs.rmSync(dir, { recursive: true, force: true }); });
console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
