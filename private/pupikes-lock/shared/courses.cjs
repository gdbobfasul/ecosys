// Version: 1.0253
// Pupikes-Club-Manager / Pupikes-Install-n-Learn — курсов слой: правила за всеки курс и кой урок е на коя дата.
// Датите НЕ са записани предварително: смятат се от началото на всеки отделен курс, затова едновременно могат
// да вървят колкото трябва курсове с различни начала. Уроците са в courses.json (прави го docs/platform/build.py).
'use strict';

const fs = require('fs'), path = require('path');
let BUNDLED = null;
function loadBundled() {
  if (BUNDLED) return BUNDLED;
  try { BUNDLED = require('./courses.json'); } catch (_) { BUNDLED = { courses: [] }; }
  // Пълните уроци (час и десет минути материал, снимки, схеми, въпроси) са по един файл: lessons-full/<курс>/<id на урока>.json. Заменят кратките.
  // PL_LESSONS: папката на проекта; нов урок влиза в -admin с ново пускане, без нов инсталатор.
  const dirs = [process.env.PL_LESSONS, path.join(__dirname, 'lessons-full')].filter((d) => d && fs.existsSync(d));
  const read = (key, id) => { for (const d of dirs) { const f = path.join(d, key, id + '.json'); if (!fs.existsSync(f)) continue; try { const x = JSON.parse(fs.readFileSync(f, 'utf8')); if (Array.isArray(x.slides) && x.slides.length) return { slides: x.slides, ...(x.task && { task: x.task }), full: true }; } catch {} } return null; };
  for (const c of dirs.length ? BUNDLED.courses : []) {
    // <урок>-sat и <урок>-sun: частта на урока в съботния практикум и в неделните упражнения; <курс>-w<месец>-<номер>: готово занятие от плана
    c.parts = {};
    for (const l of c.lessons) { const x = read(c.key, l.id), sat = read(c.key, l.id + '-sat'), sun = read(c.key, l.id + '-sun'); if (x) Object.assign(l, x); if (sat || sun) c.parts[l.n] = { sat, sun }; }
    for (const m in c.weekendLessons) c.weekendLessons[m].forEach((l, j) => Object.assign(l, read(c.key, c.key + '-w' + m + '-' + (j + 1))));
  }
  return BUNDLED;
}

/* ───────────── Правила (Tsenorazpisi_Bishkek, 23.12.2026) ───────────── */
const COURSES = ['programming', 'english', 'italian', 'bulgarian', 'typing_bg', 'typing', 'typing_en', 'ai'];   // typing = руската подредба
const PERIODS = { programming: ['m3', 'm6', 'y2'], english: ['m3', 'm6', 'y1'], italian: ['m3', 'm6', 'y1'], bulgarian: ['m3', 'm6', 'y1'], typing_bg: ['m1'], typing: ['m1'], typing_en: ['m1'], ai: ['m1'] };
const MONTHS = { m1: 1, m3: 3, m6: 6, y1: 12, y1m3: 15, y1m6: 18, y2: 24 };
// places = къде може; min = от колко души тръгва; quarter = тръгва само на 13-о (яну/апр/юли/окт), иначе щом се съберат;
// alone = в клуба иска час без друг курс.
function rule(course, period) {
  if (!(PERIODS[course] || []).includes(period)) return null;
  if (/^typing/.test(course)) return { places: ['club'], min: 5, quarter: false, alone: false };
  if (course === 'ai') return { places: ['home', 'club'], min: 6, quarter: false, alone: true };
  if (period === 'm3' || period === 'm6') return { places: ['home'], min: 5, quarter: false, alone: false };
  return { places: ['home', 'club'], min: 6, quarter: true, alone: false };
}
// Кои уроци: кратките курсове по програмиране имат своя програма; при езиците 3/6 месеца са началото на годишната.
const contentKey = (course, period) => (course === 'programming' && (period === 'm3' || period === 'm6') ? course + '_' + period : course);

/* ───────────── Дати ───────────── */
const DAY = 24 * 3600 * 1000;
const WD = ['неделя', 'понеделник', 'вторник', 'сряда', 'четвъртък', 'петък', 'събота'];
function dateKey(d) {
  if (d == null) return '';
  if (typeof d === 'string') return d.slice(0, 10);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
// Сметките с дни са в UTC, за да не ги мести лятното време.
const utc = (dk) => Date.UTC(+dk.slice(0, 4), +dk.slice(5, 7) - 1, +dk.slice(8, 10));
const addDays = (dk, n) => new Date(utc(dk) + n * DAY).toISOString().slice(0, 10);
const weekday = (dk) => new Date(utc(dk)).getUTCDay();
const isDate = (dk) => /^\d{4}-\d\d-\d\d$/.test(dk) && !isNaN(utc(dk)) && new Date(utc(dk)).toISOString().slice(0, 10) === dk;

function quarterlyStarts(year) { return ['01', '04', '07', '10'].map(m => year + '-' + m + '-13'); }
// Следващото предстоящо 13-о (или днешното).
function nextStart(fromTs) {
  const now = new Date(fromTs || Date.now()), today = dateKey(now), y = now.getFullYear();
  return [...quarterlyStarts(y), ...quarterlyStarts(y + 1)].find(s => s >= today);
}

function courseByKey(key, data) { return ((data || loadBundled()).courses || []).find(c => c.key === key) || null; }
function courseTime(course) { const c = courseByKey(course); return c ? c.time : null; }

// Събота = практикум върху уроците от седмицата, неделя = преговор (същото като weekend_lessons в build.py).
function weekendLesson(c, core, saturday, month, T) {
  T = T || require('./lesson-templates.cjs').templates('bg');
  const exam = core.find(l => l.type === 'exam'), some = core.filter(l => l.type !== 'exam'), study = some.length ? some : core;
  const nums = core.map(l => l.n), rng = nums.length > 1 ? nums[0] + '–' + nums[nums.length - 1] : String(nums[0]);
  const bullets = (title, items) => ({ title, blocks: [{ type: 'bullets', items }] });
  const titles = (f) => study.flatMap(l => l.slides.filter(s => s.title).map(s => f(s, l) + ' (' + T('lesson', { n: l.n }) + ')')).slice(0, 8);
  const line = (l, x) => T('Lesson', { n: l.n }) + ': ' + x;
  const out = (title, type, slides, task) => ({ title, type, slides, task, month, monthTitle: core[core.length - 1].monthTitle, sources: nums });
  // Пълните части към уроците от седмицата; има ли урок без такава част, цялото занятие остава кратко
  const own = study.map(l => ((c.parts || {})[l.n] || {})[saturday ? 'sat' : 'sun']), full = own.every(Boolean), parts = full ? own.flatMap(p => p.slides) : [], tasks = own.map((p, k) => p && p.task && line(study[k], p.task)).filter(Boolean).join('\n'), whole = (x) => ({ ...x, full: true });
  if (saturday && exam && full) return whole(out(T('br', { t: exam.title.replace(/^[^:：]*[:：]\s*/, '') }), 'practice', [bullets(T('breakdown'), [T('br1'), T('br2'), T('br3')]), ...exam.slides, ...parts], tasks));
  if (saturday && full) return whole(out(T('practicum', { t: study.map(l => l.title).join('; ') }), 'practice', [bullets(T('week'), core.map(l => line(l, l.title))), ...parts], tasks));
  if (full) return whole(out(T(c.language ? 'revision' : 'exercises', { n: rng }), 'review', parts, tasks));
  if (saturday && exam) return out(T('br', { t: exam.title.replace(/^[^:：]*[:：]\s*/, '') }), 'practice',
    [bullets(T('breakdown'), [T('br1'), T('br2'), T('br3')]), ...exam.slides], T('brtask'));
  if (saturday) {
    const last = study[study.length - 1], slides = [bullets(T('week'), core.map(l => line(l, l.title)))];
    for (const l of study) {
      const s = l.slides.find(x => x.blocks.some(b => b.type === 'code')) || l.slides.find(x => x.blocks.length);
      if (s) slides.push({ title: T('repeat', { t: l.title }), blocks: s.blocks });
    }
    slides.push(bullets(T('practice'), study.filter(l => l.task).map(l => line(l, l.task))));
    return out(T('practicum', { t: study.map(l => l.title).join('; ') }), 'practice', slides, c.practiceTask.replace('{n}', last.n).replace('{t}', () => last.title));
  }
  if (!c.language) return out(T('exercises', { n: rng }), 'review', [
    bullets(T('todo'), titles((s, l) => T(l.hard || l.title.startsWith('Хардуер') ? 'describe' : 'example', { t: s.title }))),
    bullets(T('homework'), [T('hw1'), T('hw2'), T('hw3')])], c.reviewTask);
  return out(T('revision', { n: rng }), 'review', [
    bullets(T('questions'), titles((s) => T('explain', { t: s.title }))),
    bullets(T('consult'), [T('co1'), T('co2'), T('co3')])], c.reviewTask);
}

// Целият календар на един курс от началната му дата: [{date, kind, no, i | lesson, homework, reviewText}].
// Учебен ден, който падне на празник, се отлага за следващия.
const CACHE = new Map();
function calendar(course, period, start, holidays, data) {
  const D = data || loadBundled(), c = courseByKey(contentKey(course, period), D);
  if (!c || !isDate(String(start))) return null;
  const id = [course, period, start, (holidays || []).join()].join('|');
  const kept = data ? data.cache : CACHE; if (kept && kept.has(id)) return kept.get(id);
  const off = new Set([...(D.extraHolidays || []), ...(holidays || [])]), yearly = new Set(D.holidays || []);
  const isOff = (dk) => off.has(dk) || yearly.has(dk.slice(5));
  const core = c.lessons.filter(l => l.month <= (MONTHS[period] || 99)), days = c.weekdays.map(w => WD.indexOf(w)), wk = (c.weekend || []).map(w => WD.indexOf(w));
  const hw = {}, own = {}; for (const m in c.homework) hw[m] = c.homework[m].slice(); for (const m in c.weekendLessons) own[m] = c.weekendLessons[m].slice();
  const entries = []; let i = 0;
  for (let week = addDays(start, -((weekday(start) + 6) % 7)); i < core.length; week = addDays(week, 7)) {
    const first = i, dayOf = (n) => addDays(week, (n + 6) % 7), sorted = (a) => a.map(dayOf).sort();
    for (const date of sorted(days)) {
      if (date < start || isOff(date) || i >= core.length) continue;
      const les = core[i];
      entries.push({ date, kind: 'core', i, homework: weekday(date) === 4 && (hw[les.month] || []).length ? hw[les.month].shift() : null, reviewText: null });
      i++;
    }
    if (i === first || i >= core.length) continue;
    const week3 = core.slice(first, i), month = core[i - 1].month;
    for (const date of sorted(wk)) {
      if (isOff(date)) continue;
      const lesson = (own[month] || []).length ? { ...own[month].shift(), month, monthTitle: core[i - 1].monthTitle } : weekendLesson(c, week3, weekday(date) === 6, month, D.T);
      entries.push({ date, kind: 'weekend', lesson, homework: null, reviewText: null });
    }
  }
  // Домашни, за които месецът не е имал достатъчно четвъртъци → към последното домашно до този месец.
  for (const m in hw) {
    if (!hw[m].length) continue;
    const e = entries.filter(x => x.homework && core[x.i].month <= m).pop();
    if (e) e.homework += (D.T ? '\n+ ' : ' Допълнително: ') + hw[m].join(' ');
  }
  let pending = null;
  for (const e of entries) if (e.kind === 'core') { e.reviewText = pending; pending = e.homework; }
  entries.forEach((e, n) => { e.no = n + 1; });
  const res = { course, period, start, entries, lessons: core, dates: entries.map(e => e.date), last: entries.length ? entries[entries.length - 1].date : start };
  if (kept) { if (kept.size > 300) kept.delete(kept.keys().next().value); kept.set(id, res); }
  return res;
}

// Урокът за дата dk: броят учебни дни от началото на ТОЗИ курс. Почивен ден → null.
// Пропуснатият ден не се връща: всяка дата има точно един свой урок.
function lessonOn(cal, dk) {
  const e = cal && cal.entries.find(x => x.date === dk);
  if (!e) return null;
  return { no: e.no, kind: e.kind, date: dk, lesson: e.kind === 'core' ? cal.lessons[e.i] : e.lesson, homework: e.homework, reviewText: e.reviewText };
}
const nextDate = (cal, dk) => (cal && cal.entries.find(e => e.date > dk) || {}).date || null;
// Денят е в срока на записването (endTs липсва = няма край).
const paidThrough = (e, dk) => !!e && (e.endTs == null || dk <= dateKey(new Date(e.endTs)));
// До коя поредна лекция е стигнал курсът към деня dk (0 = още не е започнал).
const lessonNo = (cal, dk) => (cal ? cal.dates.filter(d => d <= dk).length : 0);

// Часът на записан курсист в деня dk: {fromTs, toTs} или null. e.dates идва готово при клиента на клуба.
function sessionOn(e, dk, holidays) {
  const t = e.from ? [e.from, e.to] : courseTime(e.course);
  if (!e.groupStart || !t) return null;
  const dates = e.dates || (calendar(e.course, e.period, e.groupStart, holidays) || { dates: [] }).dates;
  if (!dates.includes(dk)) return null;
  const s = { fromTs: new Date(dk + 'T' + t[0] + ':00').getTime(), toTs: new Date(dk + 'T' + t[1] + ':00').getTime() };
  return e.endTs != null && e.endTs < s.fromTs ? null : s;
}

module.exports = {
  loadBundled, sessionOn, COURSES, PERIODS, MONTHS, rule, contentKey, dateKey, addDays, isDate, quarterlyStarts, nextStart,
  courseByKey, courseTime, calendar, lessonOn, nextDate, lessonNo, paidThrough,
};
