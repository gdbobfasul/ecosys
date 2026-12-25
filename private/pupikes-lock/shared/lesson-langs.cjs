// Version: 1.0252
/* Уроците на 15-те езика. САМО в програмата на администратора. Преводите са в lesson-texts/<език>.json: { "изречение от урока": "превод" },
   прави ги deploy-scripts/translate-lessons.mjs. Каквото няма превод, остава както е в courses.json.
   Кодът и примерите се превеждат на парчета (само думите на човешки език), за да остане самият код непокътнат. */
'use strict';
const fs = require('fs'), path = require('path'), CRS = require('./courses.cjs'), { templates, CODES, base } = require('./lesson-templates.cjs');
const DIR = path.join(__dirname, 'lesson-texts'), DICT = {}, DATA = {}, ORIG = new WeakMap(), SKIP = new Set(['type', 'id', 'key', 'lang', 'time', 'weekdays', 'weekend']);
const CYR = /[А-Яа-яЁё]{2}/, CUT = /(\n|\s{2,}|\t|\s+[—–=→|]\s+|\/\/\s*|(?:^|\s)#\s+)/;
const dict = (lang) => { const l = base(lang); if (!DICT[l]) { try { DICT[l] = JSON.parse(fs.readFileSync(path.join(DIR, l + '.json'), 'utf8')); } catch { DICT[l] = {}; } } return DICT[l]; };
const tr = (lang, s) => { const d = dict(lang), k = String(s).trim(); return Object.hasOwn(d, k) ? String(s).replace(k, () => d[k]) : s; };
const trCode = (lang, s) => s.split(CUT).map((x) => (CYR.test(x) ? tr(lang, x) : x)).join('');
// Обхожда всичко за четене в един курс: fn(текст, код ли е) → нов текст
function walk(o, fn, k, code) {
  if (typeof o === 'string') return SKIP.has(k) || !CYR.test(o) ? o : fn(o, code);
  if (Array.isArray(o)) return SKIP.has(k) ? o : o.map((x) => walk(x, fn, k, code));
  if (!o || typeof o !== 'object') return o;
  return Object.fromEntries(Object.entries(o).map(([n, x]) => [n, walk(x, fn, n, o.type === 'code' && n === 'text')]));
}
const own = (course, lang) => lang === (course === 'bulgarian' ? 'ru' : 'bg');            // езикът, на който курсът е написан
// Всички изречения за превод на един курс, по реда на уроците
function units(course) { const c = CRS.courseByKey(course), out = new Set(); walk(c, (s, code) => { for (const x of code ? s.split(CUT) : [s]) if (CYR.test(x)) out.add(x.trim()); return s; }); return [...out]; }
function data(lang) {
  const l = base(lang); if (DATA[l]) return DATA[l]; const src = CRS.loadBundled(), T = templates(l);
  const courses = l === 'bg' ? src.courses : src.courses.map((c) => { if (own(c.key, l)) return c; const x = walk(c, (s, code) => (code ? trCode(l, s) : tr(l, s))); x.lessons.forEach((y, i) => { ORIG.set(y, c.lessons[i]); if (/^Хардуер/.test(c.lessons[i].title)) y.hard = true; }); return x; });
  return (DATA[l] = { ...src, courses, T, cache: new Map() });
}
const orig = (l) => ORIG.get(l) || l;
// Колко от курса е преведено, в проценти
const done = (course, lang) => { if (own(course, base(lang))) return 100; const u = units(course), d = dict(lang); return Math.floor(100 * u.filter((x) => Object.hasOwn(d, x)).length / Math.max(1, u.length)); };
module.exports = { data, orig, tr, trCode, units, own, done, dict, DIR, CODES, base, templates };
