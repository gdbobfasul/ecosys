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
test('пране — базово, повторно, добавки', () => {
  assert.deepStrictEqual([{}, { repeat: true }, { softener: true, hot90: true }].map(o => M.laundryPrice(null, o)), [150, 100, 230]);
});
test('инсталиране по сложност и настройка (точка 12)', () => {
  assert.deepStrictEqual(['easy', 'medium', 'heavy', 'veryHeavy', undefined].map(l => M.appServicePrice(null, 'install', l)), [100, 200, 1000, 2000, 200]);
  assert.strictEqual(M.appServicePrice(null, 'maintenance'), 100);
});
test('старите записани цени се сменят с новата наредба, но остават във файла', () => {
  const s = M.ensureStore({ pricelist: { computerTime: { hour: 150 } } }); assert.strictEqual(M.currentPricelist(s).computerTime.hour, 80); assert.strictEqual(s.pricelistOld.computerTime.hour, 150);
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
test('цена на обучение по срок × място (от ценоразписа)', () => {
  const p = (...a) => M.trainingPeriodPrice(null, ...a);
  assert.deepStrictEqual([p('bulgarian', 'm3', 'home'), p('bulgarian', 'y1', 'onsite'), p('programming', 'm6', 'home'), p('programming', 'y2', 'onsite'), p('english', 'y1', 'home'), p('ai', 'm1', 'home')], [37250, 188400, 36200, 182350, 47100, 8400]);
  assert.deepStrictEqual([p('english', 'm3', 'onsite'), p('typing', 'm1', 'home'), p('english', 'm1', 'home')], [null, null, null]);
});
test('наем компютър: 80 на час, пакети 3 ч 200, 5 ч 500, цял ден 800', () => {
  assert.deepStrictEqual([1, 2, 3, 4, 5, 6, 8, 9, 10].map(h => M.timePrice(null, h)), [80, 160, 200, 280, 500, 580, 740, 800, 800]);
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
