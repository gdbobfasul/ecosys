/* Тестове за резервации/бележки/задачи/контекст за заключване + график. node test/schedule-reservations.test.cjs */
'use strict';
const assert = require('assert');
const M = require('../shared/model.cjs');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + e.message); } }

const H = M.HOUR_MS;

console.log('\n== Резервации + предупреждение 4 часа ==');
test('добавяне и активна резервация в часа ѝ', () => {
  const s = M.ensureStore({}); const now = Date.now();
  const r = M.addReservation(s, { slot: 1, name: 'Иван', fromTs: now, hours: 1 });
  assert.ok(r.ok);
  assert.ok(M.activeReservation(s, 1, now));                 // сега е в резервацията
  assert.ok(M.activeReservation(s, 1, now + 59 * 60000));    // до края
  assert.strictEqual(M.activeReservation(s, 1, now + H + 1), null); // след края
  assert.strictEqual(M.activeReservation(s, 2, now), null);  // друг слот
});
test('предупреждение ≥4ч: резервация след 3ч → ~180 мин; след 5ч → няма', () => {
  const s = M.ensureStore({}); const now = Date.now();
  M.addReservation(s, { slot: 1, name: 'Мария', fromTs: now + 3 * H, hours: 1 });
  const w = M.reservationWarning(s, 1, now);                 // прозорец по подразбиране 4ч
  assert.ok(w); assert.strictEqual(w.name, 'Мария');
  assert.ok(w.minutesLeft >= 179 && w.minutesLeft <= 181);
  const s2 = M.ensureStore({});
  M.addReservation(s2, { slot: 1, name: 'Петър', fromTs: now + 5 * H, hours: 1 });
  assert.strictEqual(M.reservationWarning(s2, 1, now), null); // извън 4ч
});
test('отказ на невалидна резервация', () => {
  const s = M.ensureStore({});
  assert.strictEqual(M.addReservation(s, { slot: 1, name: '', fromTs: Date.now() }).ok, false);
});

console.log('\n== Бележки за деня ==');
test('задаване/четене/триене на бележка по компютър', () => {
  const s = M.ensureStore({});
  M.setNote(s, '2027-01-11', 3, 'Инсталирай Blender за утре');
  assert.strictEqual(M.getNote(s, '2027-01-11', 3), 'Инсталирай Blender за утре');
  M.setNote(s, '2027-01-11', 3, '');
  assert.strictEqual(M.getNote(s, '2027-01-11', 3), null);
});

console.log('\n== Задачи ==');
test('добавяне, статус и филтър по слот', () => {
  const s = M.ensureStore({});
  const t = M.addTask(s, { slot: 1, kind: 'install', payload: { app: 'VLC' } });
  assert.strictEqual(t.status, 'pending');
  M.setTaskStatus(s, t.id, 'approved', 'оператор одобри източника');
  assert.strictEqual(M.tasksForSlot(s, 1, ['approved'])[0].kind, 'install');
  assert.strictEqual(M.tasksForSlot(s, 2).length, 0);
});

console.log('\n== Контекст за заключване (§3 сглобен) ==');
test('офис + активна поименна резервация → НЕ заключва', () => {
  const s = M.ensureStore({}); const now = Date.now();
  const c = M.registerComputer(s, { code: 'A' }); M.assignComputer(s, 'A', 'office', 1);
  M.addReservation(s, { slot: 1, name: 'Иван', fromTs: now, hours: 1 });
  const ctx = M.lockContext(s, s.computers['A'], now, { prepaidActive: false });
  assert.strictEqual(ctx.reservedNamed, true);
  assert.strictEqual(M.shouldLock(s.computers['A'], ctx), false);
});
test('офис + задача за инсталация (pending) → НЕ заключва', () => {
  const s = M.ensureStore({}); const now = Date.now();
  M.registerComputer(s, { code: 'A' }); M.assignComputer(s, 'A', 'office', 2);
  M.addTask(s, { slot: 2, kind: 'install', payload: {} });
  const ctx = M.lockContext(s, s.computers['A'], now, {});
  assert.strictEqual(ctx.installTask, true);
  assert.strictEqual(M.shouldLock(s.computers['A'], ctx), false);
});
test('офис + нищо → ЗАКЛЮЧВА; домашен → не', () => {
  const s = M.ensureStore({}); const now = Date.now();
  M.registerComputer(s, { code: 'A' }); M.assignComputer(s, 'A', 'office', 3);
  const ctx = M.lockContext(s, s.computers['A'], now, {});
  assert.strictEqual(M.shouldLock(s.computers['A'], ctx), true);
  M.registerComputer(s, { code: 'B' }); M.assignComputer(s, 'B', 'home');
  const ctxH = M.lockContext(s, s.computers['B'], now, {});
  assert.strictEqual(M.shouldLock(s.computers['B'], ctxH), false);
});

console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==\n`);
process.exit(failed ? 1 : 0);
