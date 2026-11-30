/* Тестове за курсовия слой + новите модел-функции (авто-презентация/правила). Пусни: node test/courses-training.test.cjs */
'use strict';
const assert = require('assert');
const M = require('../shared/model.cjs');
const C = require('../shared/courses.cjs');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + e.message); } }

const DAY = 24 * 3600 * 1000;
const G = '2027-01-13';
const baseTs = new Date(G + 'T00:00:00').getTime();

console.log('\n== Курсов слой (courses.cjs) ==');
test('quarterlyStarts — точно 13-то, 4 броя', () => {
  assert.deepStrictEqual(C.quarterlyStarts(2027), ['2027-01-13', '2027-04-13', '2027-07-13', '2027-10-13']);
});
test('nextStart от 2027-02-01 → 2027-04-13', () => {
  assert.strictEqual(C.nextStart(new Date('2027-02-01T00:00:00').getTime()), '2027-04-13');
});
test('lessonForDate: програмиране 13.01.2027 → урок №1 (core)', () => {
  const lf = C.lessonForDate('programming', G, '2027-01-13');
  assert.ok(lf, 'има урок'); assert.strictEqual(lf.no, 1); assert.strictEqual(lf.kind, 'core');
  assert.ok(lf.lesson && lf.lesson.slides && lf.lesson.slides.length > 0, 'урокът има слайдове');
});
test('lessonForDate: почивен ден (вторник 2027-01-12) → null', () => {
  assert.strictEqual(C.lessonForDate('programming', G, '2027-01-12'), null);
});
test('paidThrough: 1-месечен период покрива втората седмица, но не третия месец', () => {
  const e = { endTs: baseTs + 30 * DAY };
  assert.strictEqual(C.paidThrough(e, '2027-01-20'), true);
  assert.strictEqual(C.paidThrough(e, '2027-03-20'), false);
});
test('subsetFor: машинопис → курс с уроци + група с entries', () => {
  const sub = C.subsetFor('typing', G);
  assert.ok(sub && sub.course.lessons.length === 20);
  assert.ok(sub.group.entries.length === 20 && sub.group.start === G);
});

console.log('\n== Запис, група, освобождаване, смяна (model.cjs) ==');
test('enrollStudent: записва groupStart; endTs се мери от началото на групата', () => {
  const s = M.ensureStore({});
  const r = M.enrollStudent(s, { name: 'Пешо', course: 'programming', period: 'm1', groupStart: G, slot: 1 });
  assert.ok(r.ok);
  assert.strictEqual(r.enrollment.groupStart, G);
  const expected = baseTs + Math.round(1 * 30.44 * DAY);
  assert.strictEqual(r.enrollment.endTs, expected);
});
test('groupActive: <6 → false, ≥6 → true, пада пак под 6 след премахване', () => {
  const s = M.ensureStore({});
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push(M.enrollStudent(s, { name: 'у' + i, course: 'english', period: 'y1', groupStart: G, slot: i + 1 }).enrollment.id);
  assert.strictEqual(M.groupActive(s, 'english', G, baseTs), false);
  ids.push(M.enrollStudent(s, { name: 'у6', course: 'english', period: 'y1', groupStart: G, slot: 6 }).enrollment.id);
  assert.strictEqual(M.groupActive(s, 'english', G, baseTs), true);
  // смяна на домашно НЕ намалява групата (курсистът остава записан)
  M.switchEnrollmentToHome(s, ids[0]);
  assert.strictEqual(M.groupActive(s, 'english', G, baseTs), true);
  // премахване намалява → под 6
  M.removeEnrollment(s, ids[1]);
  assert.strictEqual(M.groupActive(s, 'english', G, baseTs), false);
});
test('groupActive брои само неизтекли записи', () => {
  const s = M.ensureStore({});
  for (let i = 0; i < 6; i++) M.enrollStudent(s, { name: 'z' + i, course: 'ai', period: 'm1', groupStart: G, slot: i + 1 });
  const r = s.enrollments[0];
  assert.strictEqual(M.groupActive(s, 'ai', G, r.endTs + DAY), false); // след изтичане вече не е активна
});
test('releaseEndedOffice: изтекъл запис → офис слотът се освобождава', () => {
  const s = M.ensureStore({});
  const r = M.enrollStudent(s, { name: 'Гошо', course: 'typing', period: 'm1', groupStart: G, slot: 2 });
  const after = r.enrollment.endTs + DAY;
  const freed = M.releaseEndedOffice(s, after);
  assert.deepStrictEqual(freed, [2]);
  assert.strictEqual(r.enrollment.slot, null);
});
test('switchEnrollmentToHome: слот→null, офис свободен, дневникът НЕ се променя (цената пази)', () => {
  const s = M.ensureStore({});
  const r = M.enrollStudent(s, { name: 'Иван', course: 'programming', period: 'y1', groupStart: G, slot: 3, pricelist: M.DEFAULT_PRICELIST });
  const ledgerBefore = s.ledger.length;
  const sw = M.switchEnrollmentToHome(s, r.enrollment.id);
  assert.ok(sw.ok); assert.strictEqual(sw.freedSlot, 3);
  assert.strictEqual(r.enrollment.slot, null);
  assert.strictEqual(s.ledger.length, ledgerBefore, 'без нов запис в дневника (цената остава)');
});
test('enrollStudent пази code (доставка по клиент — офис или вкъщи)', () => {
  const s = M.ensureStore({});
  const r = M.enrollStudent(s, { name: 'Вкъщи', course: 'english', period: 'y1', groupStart: G, code: 'PK-HOME-1' });
  assert.strictEqual(r.enrollment.code, 'PK-HOME-1');
});
test('switchEnrollmentToHome задава новия домашен код и нулира слота', () => {
  const s = M.ensureStore({});
  const r = M.enrollStudent(s, { name: 'Иван', course: 'programming', period: 'y1', groupStart: G, slot: 4, code: 'PK-OFFICE-4' });
  const sw = M.switchEnrollmentToHome(s, r.enrollment.id, 'PK-HOME-9');
  assert.ok(sw.ok); assert.strictEqual(sw.freedSlot, 4);
  assert.strictEqual(r.enrollment.slot, null);
  assert.strictEqual(r.enrollment.code, 'PK-HOME-9');
});
test('клиентски ИИ е нужен само за курса по ИИ', () => {
  assert.strictEqual(M.courseNeedsClientAI('ai'), true);
  for (const c of ['programming', 'english', 'bulgarian', 'typing']) assert.strictEqual(M.courseNeedsClientAI(c), false);
});
test('recordAnswer: вписва отговор с курс/дата/урок', () => {
  const s = M.ensureStore({});
  const a = M.recordAnswer(s, { code: 'PK-1', course: 'programming', groupStart: G, dateKey: '2027-01-13', lessonNo: 1, text: 'моят отговор' });
  assert.ok(a.id > 0);
  assert.strictEqual(s.answers.length, 1);
  assert.strictEqual(s.answers[0].text, 'моят отговор');
  assert.strictEqual(s.answers[0].lessonNo, 1);
});

console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`);
process.exit(failed ? 1 : 0);
