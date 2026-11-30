/* Тестове за чистия модел (shared/model.cjs) — без Electron. Пусни: node test/model.test.cjs */
'use strict';
const assert = require('assert');
const M = require('../shared/model.cjs');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + e.message); } }

console.log('\n== Регистър на машини ==');
test('нова машина → unassigned, пореден № и запазено id', () => {
  const s = M.ensureStore({});
  const c = M.registerComputer(s, { code: 'PK-AAAA-0001', host: 'pc1' });
  assert.strictEqual(c.kind, 'unassigned');
  assert.strictEqual(c.slot, null);
  assert.strictEqual(c.seq, 1);
  assert.strictEqual(c.name, '');            // ново: без име по подразбиране (номерът е отделно)
  assert.strictEqual(c.code, 'PK-AAAA-0001');
});
test('повторно включване НЕ дава нови id/№/име (само се появява пак)', () => {
  const s = M.ensureStore({});
  const a = M.registerComputer(s, { code: 'PK-AAAA-0001', host: 'pc1' });
  M.renameComputer(s, a.code, 'Каса');
  M.assignComputer(s, a.code, 'office', 3);
  const b = M.registerComputer(s, { code: 'PK-AAAA-0001', host: 'pc1-renamed-host' });
  assert.strictEqual(b.seq, a.seq);          // същият пореден №
  assert.strictEqual(b.name, 'Каса');        // запазено име
  assert.strictEqual(b.kind, 'office');      // запазен тип
  assert.strictEqual(b.slot, 3);             // запазен слот
  assert.strictEqual(Object.keys(s.computers).length, 1); // не се дублира
});
test('две машини → различни поредни номера', () => {
  const s = M.ensureStore({});
  const a = M.registerComputer(s, { code: 'A' });
  const b = M.registerComputer(s, { code: 'B' });
  assert.strictEqual(a.seq, 1); assert.strictEqual(b.seq, 2);
});

console.log('\n== Офис/вкъщи назначаване (само на сървъра) ==');
test('офис получава авто-слот при лош номер', () => {
  const s = M.ensureStore({}); M.registerComputer(s, { code: 'A' });
  const r0 = M.assignComputer(s, 'A', 'office', 0); // лош номер → авто
  assert.ok(r0.ok); assert.strictEqual(r0.computer.slot, 1);
  const r1 = M.assignComputer(s, 'A', 'office', 1);
  assert.ok(r1.ok); assert.strictEqual(r1.computer.slot, 1);
});
test('два офис компютъра не може да са на един слот (авто пренасочва)', () => {
  const s = M.ensureStore({}); M.registerComputer(s, { code: 'A' }); M.registerComputer(s, { code: 'B' });
  assert.ok(M.assignComputer(s, 'A', 'office', 2).ok);
  assert.strictEqual(s.computers['A'].slot, 2);
  const r = M.assignComputer(s, 'B', 'office', 2); // зает → авто друг
  assert.ok(r.ok); assert.notStrictEqual(r.computer.slot, 2);
  assert.ok(M.assignComputer(s, 'B', 'office', 4).ok);
  assert.strictEqual(s.computers['B'].slot, 4);
});
test('преназначаване офис→вкъщи освобождава слота', () => {
  const s = M.ensureStore({}); M.registerComputer(s, { code: 'A' }); M.registerComputer(s, { code: 'B' });
  M.assignComputer(s, 'A', 'office', 5);
  M.assignComputer(s, 'A', 'home');
  assert.strictEqual(s.computers['A'].kind, 'home');
  assert.strictEqual(s.computers['A'].slot, null);
  assert.ok(M.assignComputer(s, 'B', 'office', 5).ok); // слот 5 вече свободен
});

console.log('\n== Правило за заключване (SPEC §3, Р5) ==');
const office = { kind: 'office', slot: 1 };
const home = { kind: 'home', slot: null };
const unassigned = { kind: 'unassigned', slot: null };
test('домашен компютър — НИКОГА не се заключва', () => {
  assert.strictEqual(M.shouldLock(home, {}), false);
  assert.strictEqual(M.shouldLock(home, { prepaidActive: false }), false);
});
test('unassigned — не се заключва (още не е офис)', () => {
  assert.strictEqual(M.shouldLock(unassigned, {}), false);
});
test('офис + нищо предплатено/зададено → ЗАКЛЮЧВА', () => {
  assert.strictEqual(M.shouldLock(office, {}), true);
});
test('офис + активно предплатено време → НЕ заключва', () => {
  assert.strictEqual(M.shouldLock(office, { prepaidActive: true }), false);
});
test('офис + поименна предплатена резервация/обучение → НЕ заключва', () => {
  assert.strictEqual(M.shouldLock(office, { reservedNamed: true }), false);
});
test('офис + зададена задача за инсталация/поддръжка → НЕ заключва', () => {
  assert.strictEqual(M.shouldLock(office, { installTask: true }), false);
});

console.log('\n== Ценоразпис ==');
test('пране — базова/със свой препарат/добавки', () => {
  assert.strictEqual(M.laundryPrice(null, {}), 150);
  assert.strictEqual(M.laundryPrice(null, { ownDetergent: true }), 200);
  assert.strictEqual(M.laundryPrice(null, { softener: true, extraRinse: true, hot90: true }), 150 + 30 + 30 + 50);
});
test('обучение 1 час (единично занятие) — на място/от вкъщи (от ценоразписа)', () => {
  assert.strictEqual(M.trainingHourPrice(null, 'programming', null, 'home'), 1800);
  assert.strictEqual(M.trainingHourPrice(null, 'programming', null, 'onsite'), 2000);
  assert.strictEqual(M.trainingHourPrice(null, 'english', null, 'home'), 400);
  assert.strictEqual(M.trainingHourPrice(null, 'typing', null, 'onsite'), 1000);
  assert.strictEqual(M.trainingHourPrice(null, 'typing', null, 'home'), 1000); // машинопис е само на място → пада към „на място"
  assert.strictEqual(M.trainingHourPrice(null, 'ai', null, 'home'), 800);
});
test('стая №3 на час — 200 за 1–2 + 200 за всеки следващ', () => {
  assert.strictEqual(M.room3HourPrice(null, 1), 200);
  assert.strictEqual(M.room3HourPrice(null, 2), 200);
  assert.strictEqual(M.room3HourPrice(null, 3), 400);
  assert.strictEqual(M.room3HourPrice(null, 6), 1000);
});
test('PS5 по брой играчи + пакети (от ценоразписа)', () => {
  assert.strictEqual(M.ps5Price(null, 1), 100);
  assert.strictEqual(M.ps5Price(null, 4), 400);
  assert.strictEqual(M.ps5Price(null, 2, 3), 560); // пакет 3ч, 2 играча × 280
  assert.strictEqual(M.ps5Price(null, 1, 5), 450); // пакет 5ч
});
test('услуга върху приложение: инсталация 200, настройка 100', () => {
  assert.strictEqual(M.appServicePrice(null, 'install'), 200);
  assert.strictEqual(M.appServicePrice(null, 'configure'), 100);
  assert.strictEqual(M.appServicePrice(null, 'maintenance'), 100);
});
test('папка за инсталиране по подразбиране = D:\\Apps + диск/място помощници', () => {
  const s = M.ensureStore({});
  assert.strictEqual(M.appInstallDir(s), 'D:\\Apps');
  assert.strictEqual(M.driveOf('D:\\Apps\\x'), 'D:');
  assert.strictEqual(M.driveOf('няма'), null);
  const disks = [{ drive: 'C:', totalGB: 100, freeGB: 5 }, { drive: 'D:', totalGB: 500, freeGB: 300 }];
  assert.strictEqual(M.diskFreeGB(disks, 'D:'), 300);
  assert.strictEqual(M.diskFreeGB(disks, 'E:'), null);
});

console.log('\n== Счетоводство (само предплатено) ==');
test('запис на плащане и отчет по пера', () => {
  const s = M.ensureStore({});
  M.recordPayment(s, { ts: Date.parse('2027-01-10T10:00:00Z'), item: 'laundry', amount: 150 });
  M.recordPayment(s, { ts: Date.parse('2027-01-10T12:00:00Z'), item: 'training-programming', amount: 350, slot: 1, name: 'Иван' });
  M.recordPayment(s, { ts: Date.parse('2027-02-05T12:00:00Z'), item: 'laundry', amount: 200 });
  const r = M.report(s);
  assert.strictEqual(r.total, 700);
  assert.strictEqual(r.byItem['laundry'], 350);
  assert.strictEqual(r.count, 3);
});
test('отчет по дни/месеци/години', () => {
  const s = M.ensureStore({});
  M.recordPayment(s, { ts: Date.parse('2027-01-10T10:00:00Z'), item: 'laundry', amount: 150 });
  M.recordPayment(s, { ts: Date.parse('2027-01-10T12:00:00Z'), item: 'ps4', amount: 250 });
  M.recordPayment(s, { ts: Date.parse('2027-02-05T12:00:00Z'), item: 'laundry', amount: 200 });
  const byMonth = M.reportByPeriod(s, 'month');
  assert.strictEqual(byMonth['2027-01'].total, 400);
  assert.strictEqual(byMonth['2027-02'].total, 200);
  const byYear = M.reportByPeriod(s, 'year');
  assert.strictEqual(byYear['2027'].total, 600);
  const byDay = M.reportByPeriod(s, 'day');
  assert.strictEqual(byDay['2027-01-10'].total, 400);
});

console.log('\n== Курсов списък (ползвател→машина) + покупка ==');
// помощник: регистрира n РЕАЛНИ офис машини (слотове 1..n)
function withOffice(s, n) { for (let i = 1; i <= n; i++) { M.registerComputer(s, { code: 'O' + i }); M.assignComputer(s, 'O' + i, 'office'); } return s; }
test('записване авто-разпределя машини по ред (Пешо→1, Гошо→2)', () => {
  const s = withOffice(M.ensureStore({}), 6);
  const r1 = M.enrollStudent(s, { name: 'Пешо', course: 'bulgarian' });
  const r2 = M.enrollStudent(s, { name: 'Гошо', course: 'bulgarian' });
  assert.ok(r1.ok && r2.ok);
  assert.strictEqual(r1.enrollment.slot, 1);
  assert.strictEqual(r2.enrollment.slot, 2);
});
test('без офис машини → записът е без машина (slot=null), операторът назначава', () => {
  const s = M.ensureStore({});
  const r = M.enrollStudent(s, { name: 'Пешо', course: 'bulgarian' });
  assert.ok(r.ok); assert.strictEqual(r.enrollment.slot, null);  // няма фиктивна „машина #1"
});
test('записването вписва плащане (само предплатено)', () => {
  const s = M.ensureStore({});
  M.enrollStudent(s, { name: 'Пешо', course: 'bulgarian', period: 'm1' });
  const rep = M.report(s);
  assert.ok(rep.total > 0);
  assert.ok(rep.byItem['training:bulgarian'] > 0);
});
test('цена на обучение по ПЕРИОД × МЯСТО (от ценоразписа)', () => {
  const pl = M.DEFAULT_PRICELIST;
  assert.strictEqual(M.trainingPeriodPrice(pl, 'bulgarian', 'hour', 'onsite'), 2000);
  assert.strictEqual(M.trainingPeriodPrice(pl, 'bulgarian', 'm1', 'home'), 12800);
  assert.strictEqual(M.trainingPeriodPrice(pl, 'bulgarian', 'm3', 'onsite'), 49650);
  assert.strictEqual(M.trainingPeriodPrice(pl, 'bulgarian', 'y1', 'home'), 141300);
  assert.strictEqual(M.trainingPeriodPrice(pl, 'programming', 'y2', 'onsite'), 182350);
  assert.strictEqual(M.trainingPeriodPrice(pl, 'programming', 'm6', 'home'), 36200);
  assert.strictEqual(M.trainingPeriodPrice(pl, 'english', 'y1', 'home'), 47100);
});
test('записване за период пази period + крайна дата; цена по място', () => {
  const s = M.ensureStore({});
  // без слот (домашно) → цена „от вкъщи"
  const r = M.enrollStudent(s, { name: 'Иван', course: 'english', period: 'y1' });
  assert.strictEqual(r.enrollment.period, 'y1');
  assert.ok(r.enrollment.endTs > r.enrollment.ts);
  assert.strictEqual(r.payment.amount, 47100); // english 1 година от вкъщи
  // с офис слот → цена „на място"
  const s2 = M.ensureStore({});
  const r2 = M.enrollStudent(s2, { name: 'Пешо', course: 'english', period: 'y1', slot: 1 });
  assert.strictEqual(r2.payment.amount, 94200); // english 1 година на място
});
test('операторът сменя машината на курсист', () => {
  const s = withOffice(M.ensureStore({}), 6);
  const r = M.enrollStudent(s, { name: 'Пешо', course: 'bulgarian' });
  assert.strictEqual(r.enrollment.slot, 1);
  const rr = M.reassignEnrollment(s, r.enrollment.id, 5);
  assert.ok(rr.ok); assert.strictEqual(s.enrollments[0].slot, 5);
  assert.strictEqual(M.enrollmentForSlot(s, 5).name, 'Пешо');
});
test('различни курсове ползват слотове независимо', () => {
  const s = withOffice(M.ensureStore({}), 6);
  const a = M.enrollStudent(s, { name: 'Пешо', course: 'bulgarian' });
  const b = M.enrollStudent(s, { name: 'Иван', course: 'english' });
  assert.strictEqual(a.enrollment.slot, 1);
  assert.strictEqual(b.enrollment.slot, 1); // друг курс → пак от 1
});
test('премахване на курсист освобождава слота', () => {
  const s = withOffice(M.ensureStore({}), 6);
  const a = M.enrollStudent(s, { name: 'Пешо', course: 'bulgarian' });
  M.enrollStudent(s, { name: 'Гошо', course: 'bulgarian' });
  M.removeEnrollment(s, a.enrollment.id);
  const c = M.enrollStudent(s, { name: 'Мария', course: 'bulgarian' });
  assert.strictEqual(c.enrollment.slot, 1); // слот 1 отново свободен
});
test('записан курсист по време на своя час → НЕ заключва; извън часа → заключва', () => {
  const s = withOffice(M.ensureStore({}), 1);            // офис машина слот 1
  M.enrollStudent(s, { name: 'Пешо', course: 'programming', period: 'y1' }); // → слот 1
  const c = s.computers['O1'];
  // намери понеделник 19:30 (programming 19:00–20:00, дни пн/ср/чт)
  const d = new Date(2026, 10, 2, 19, 30, 0); while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  const ctxIn = M.lockContext(s, c, d.getTime(), { prepaidActive: false });
  assert.strictEqual(ctxIn.trainingNow, true);
  assert.strictEqual(M.shouldLock(c, ctxIn), false);     // обучение тече → не заключва
  const noon = new Date(d); noon.setHours(12, 0, 0, 0);
  const ctxOut = M.lockContext(s, c, noon.getTime(), { prepaidActive: false });
  assert.strictEqual(ctxOut.trainingNow, false);
  assert.strictEqual(M.shouldLock(c, ctxOut), true);     // извън час, без предплащане → заключва
});
test('наем компютър — ПАКЕТИ (1ч 150, 3ч 400, 5ч 600, ден 900)', () => {
  const pl = M.DEFAULT_PRICELIST;
  assert.strictEqual(M.timePrice(pl, 1), 150);
  assert.strictEqual(M.timePrice(pl, 2), 300);
  assert.strictEqual(M.timePrice(pl, 3), 400);   // пакет 3ч
  assert.strictEqual(M.timePrice(pl, 4), 400);   // 4ч → пакет 3ч
  assert.strictEqual(M.timePrice(pl, 5), 600);   // пакет 5ч
  assert.strictEqual(M.timePrice(pl, 8), 900);   // цял ден
});
test('редакция на ценоразписа се пази и ползва', () => {
  const s = M.ensureStore({});
  assert.strictEqual(M.currentPricelist(s).computerTime.hour, M.DEFAULT_PRICELIST.computerTime.hour); // seed
  const pl = JSON.parse(JSON.stringify(M.DEFAULT_PRICELIST)); pl.computerTime.hour = 180;
  M.setPricelist(s, pl);
  assert.strictEqual(M.currentPricelist(s).computerTime.hour, 180);
  assert.strictEqual(M.timePrice(M.currentPricelist(s), 2), 360); // новата цена се ползва
});

console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==\n`);
process.exit(failed ? 1 : 0);
