/* Pupikes-Club-Manager — седмичен график на обученията (seed от docs/DATA-BISHKEK.md).
 * Чист модул: за дадена дата връща планираните блокове (курс, час, нов/практикум).
 * Денят по JS getDay(): 0=нд,1=пн,2=вт,3=ср,4=чт,5=пт,6=сб. Админът може да редактира таблицата.
 * ВАЖНО: дните на програмиране/машинопис са по ценоразписа; английският е РАЗУМЕН ДЕФОЛТ
 * (точните дни идват от учебния план) — отбелязано за редакция. */
'use strict';

// Всеки блок: { course, from:'HH:MM', to:'HH:MM', days:[int], kind:'new'|'practice' }
// Дните покриват ВСИЧКИ учебни дни на курса (нов + уикенд), за да връща blockAt урок и в
// събота/неделя. Почивка: вторник(2) и петък(5). Точните уроци по дата идват от courses.cjs.
const DEFAULT_SCHEDULE = [
  // Програмиране 19:00–20:00 — пн/ср/чт нов, сб практикум, нд задачи.
  { course: 'programming', from: '19:00', to: '20:00', days: [1, 3, 4], kind: 'new' },
  { course: 'programming', from: '19:00', to: '20:00', days: [6, 0], kind: 'practice' },
  // Английски 18:00–19:00 — пн/ср/чт нов, сб/нд преговор.
  { course: 'english', from: '18:00', to: '19:00', days: [1, 3, 4], kind: 'new' },
  { course: 'english', from: '18:00', to: '19:00', days: [6, 0], kind: 'practice' },
  // Български 08:00–09:00 — пн/ср/чт нов, сб/нд преговор.
  { course: 'bulgarian', from: '08:00', to: '09:00', days: [1, 3, 4], kind: 'new' },
  { course: 'bulgarian', from: '08:00', to: '09:00', days: [6, 0], kind: 'practice' },
  // Машинопис 09:00–10:00 — пн/ср/чт/сб/нд, всичко нов материал.
  { course: 'typing', from: '09:00', to: '10:00', days: [1, 3, 4, 6, 0], kind: 'new' },
  // Изкуствен интелект 20:00–21:00 — пн/ср/чт/сб/нд, всичко нов материал.
  { course: 'ai', from: '20:00', to: '21:00', days: [1, 3, 4, 6, 0], kind: 'new' },
];

function _hm(dateLike, hm) {
  const d = new Date(dateLike);
  const [h, m] = String(hm).split(':').map(Number);
  d.setHours(h, m || 0, 0, 0);
  return d.getTime();
}
function _dateKey(dateLike) {
  const d = new Date(dateLike);
  const Y = d.getFullYear(), M = String(d.getMonth() + 1).padStart(2, '0'), D = String(d.getDate()).padStart(2, '0');
  return `${Y}-${M}-${D}`;
}

// Блокове за календарния ден на `dateLike`. holidays = Set от 'YYYY-MM-DD' (почивни/празници → []).
function blocksForDate(schedule, dateLike, holidays) {
  schedule = schedule || DEFAULT_SCHEDULE;
  if (holidays && holidays.has(_dateKey(dateLike))) return [];
  const day = new Date(dateLike).getDay();
  return schedule
    .filter(b => b.days.includes(day))
    .map(b => ({ course: b.course, kind: b.kind, from: b.from, to: b.to,
                 fromTs: _hm(dateLike, b.from), toTs: _hm(dateLike, b.to) }))
    .sort((a, b) => a.fromTs - b.fromTs);
}

// Блокът, който покрива конкретен момент `ts` (или null). Ползва се за ценообразуване/план.
function blockAt(schedule, ts, holidays) {
  const blocks = blocksForDate(schedule, ts, holidays);
  return blocks.find(b => ts >= b.fromTs && ts < b.toTs) || null;
}

// Има ли планирано обучение в този момент (за §4 — плана за заключване на офис машините).
function isTrainingNow(schedule, ts, holidays) {
  return !!blockAt(schedule, ts, holidays);
}

module.exports = { DEFAULT_SCHEDULE, blocksForDate, blockAt, isTrainingNow };
