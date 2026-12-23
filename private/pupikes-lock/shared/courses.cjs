'use strict';
/* Pupikes-Club-Manager — курсов слой. Чете генерирания от учебната платформа courses.json
 * (lessons[] + groups[].entries[]) и дава: кой урок пада на дадена дата за дадена група,
 * кога започват групите (тримесечно, 13-то) и дали датата е в платения период.
 * Работи headless (тестваем). Мастерът ползва вградения courses.json; клиентът подава
 * подмножеството, което сървърът му е качил (course + group). */

let BUNDLED = null;
function loadBundled() {
  if (BUNDLED) return BUNDLED;
  try { BUNDLED = require('./courses.json'); } catch (_) { BUNDLED = { courses: [] }; }
  return BUNDLED;
}

function dateKey(d) {
  if (d == null) return '';
  if (typeof d === 'string') return d.slice(0, 10);
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

// Тримесечни начала — ТОЧНО 13-то (без отлагане при празник/уикенд).
function quarterlyStarts(year) { return ['01', '04', '07', '10'].map(m => year + '-' + m + '-13'); }

// Следващото предстоящо 13-то (или текущото, ако днес е ≥ 13-то на тримесечния месец).
function nextStart(fromTs) {
  const now = new Date(fromTs || Date.now());
  const todayKey = dateKey(now);
  const y = now.getFullYear();
  for (let yy = y; yy <= y + 1; yy++) for (const s of quarterlyStarts(yy)) if (s >= todayKey) return s;
  return quarterlyStarts(y)[0];
}

function courseByKey(key, data) { data = data || loadBundled(); return (data.courses || []).find(c => c.key === key) || null; }
function groupFor(course, startKey) { return course ? (course.groups || []).find(g => g.start === startKey) || null : null; }
function courseTime(key, data) { const c = courseByKey(key, data); return c ? c.time : null; }

// Урокът за дата dk в дадена група: за core — от course.lessons[e.i]; за weekend/exam — e.lesson.
function lessonForGroup(course, group, dk) {
  if (!course || !group) return null;
  const e = (group.entries || []).find(x => x.date === dk);
  if (!e) return null;
  const lesson = e.kind === 'core' ? course.lessons[e.i] : e.lesson;
  if (!lesson) return null;
  return { no: e.no, kind: e.kind, course: course.key, date: dk, lesson, homework: e.homework || null, reviewText: e.reviewText || null };
}
function lessonForDate(courseKey, startKey, dk, data) {
  const c = courseByKey(courseKey, data); if (!c) return null;
  return lessonForGroup(c, groupFor(c, startKey), dk);
}

// Платеният прозорец: денят dk е ≤ деня на изтичане (endTs). Ако endTs липсва → неограничено.
function paidThrough(enrollment, dk) {
  if (!enrollment) return false;
  if (enrollment.endTs == null) return true;
  return dateKey(dk) <= dateKey(new Date(enrollment.endTs));
}

// Мастерът гради малкия пакет за клиента: един курс (с уроците) + една група (с entries).
function subsetFor(courseKey, startKey, data) {
  const c = courseByKey(courseKey, data); if (!c) return null;
  const g = groupFor(c, startKey); if (!g) return null;
  return {
    course: { key: c.key, title: c.title, time: c.time, weekdays: c.weekdays, weekend: c.weekend, lessons: c.lessons },
    group: { name: g.name, start: g.start, entries: g.entries },
  };
}

module.exports = {
  loadBundled, dateKey, quarterlyStarts, nextStart,
  courseByKey, groupFor, courseTime, lessonForGroup, lessonForDate, paidThrough, subsetFor,
};
