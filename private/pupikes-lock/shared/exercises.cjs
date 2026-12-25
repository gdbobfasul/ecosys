// Version: 1.0252
/* Упражненията и тестовете към уроците, заедно с верните отговори. Правят се от самите уроци (думи с превод, термини, код) и винаги са едни и същи
   за един урок. САМО в програмата на администратора: към курсистите тръгват разбъркани и подписани с урока (seal.cjs).
   Машинописът е от typing-texts.cjs. Проверката е в grade.cjs. */
'use strict';
const CRS = require('./courses.cjs'), { norm } = require('./grade.cjs'), TYPING = require('./typing-texts.cjs');

function random(seed) { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mix = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const uniq = (a, key = norm) => { const s = new Set(); return a.filter((x) => { const k = key(x); return k && !s.has(k) && s.add(k); }); };
const blocks = (l) => (l.slides || []).flatMap((s) => (s.blocks || []).map((b) => ({ ...b, title: s.title })));
const lat = (s) => (s.match(/[A-Za-zÀ-ÿ]/g) || []).length, cyr = (s) => (s.match(/[А-Яа-яЁё]/g) || []).length;
const once = (o, k, f) => { if (!o.has(k)) o.set(k, f()); return o.get(k); };

// ── езици ──
const LANG = { english: { voice: 'en', bg: 'английски' }, italian: { voice: 'it', bg: 'италиански' }, bulgarian: { voice: 'bg' } };
const clean = (s) => s.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').replace(/^[-•\d.)\s]+/, '').trim();
const segments = (l) => blocks(l).flatMap((b) => (b.type === 'code' ? b.text.split('\n') : [])).flatMap((x) => x.split(/\s{2,}|\t|\s\|\s/)).map((x) => x.trim()).filter((x) => x && !/[✗×_]|\.\.|…/.test(x));
const foreign = (course, s) => (course === 'bulgarian' ? cyr(s) >= 2 && !/[ыэё]/i.test(s) && !lat(s) : lat(s) >= 2 && !cyr(s));
const PAIRS = new WeakMap(), SENT = new WeakMap();
function pairs(course, l) {                                 // „Come ti chiami? — Как се казваш?“ → [чуждо, превод]
  return once(PAIRS, l, () => uniq(segments(l).map((x) => x.split(/\s+[—–=]\s+/)).filter((p) => p.length === 2).map(([a, b]) => [clean(a), clean(b)])
    .filter(([a, b]) => a.length > 1 && a.length < 60 && b.length > 1 && b.length < 70 && foreign(course, a) && cyr(b) >= 2 && !lat(b) && !/[→+:]/.test(a + b) && norm(a) !== norm(b)), (p) => norm(p[0])));
}
function sentences(course, l) {
  return once(SENT, l, () => uniq([...pairs(course, l).map((p) => p[0]), ...(course === 'bulgarian' ? [] : segments(l).flatMap((x) => x.split(/\s+[—–=→]\s+/)).map(clean).filter((x) => foreign(course, x) && /^[A-ZÀ-Ý]/.test(x) && /[.!?]$/.test(x)))]
    .filter((x) => !/[\/+:()→]/.test(x)).filter((x) => { const n = x.split(' ').length; return n >= 3 && n <= 9; })));
}
const GAPS = [['am', 'is', 'are'], ['was', 'were'], ['do', 'does'], ["don't", "doesn't"], ['have', 'has'], ["haven't", "hasn't"], ["isn't", "aren't"], ["wasn't", "weren't"], ['a', 'an'], ['much', 'many']];
function language(course, own, pool, r, n, exam) {
  const L = LANG[course], ru = course === 'bulgarian', mine = mix(own.flatMap((l) => pairs(course, l)), r), all = mine.concat(mix(pool.flatMap((l) => pairs(course, l)), r)), said = mix(uniq(own.flatMap((l) => sentences(course, l))), r), more = said.concat(mix(uniq(pool.flatMap((l) => sentences(course, l))), r));
  const words = uniq(all, (p) => norm(p[0])), Q = { to: (b) => (ru ? 'Как по-болгарски: «' + b + '»?' : 'Как е на ' + L.bg + ': „' + b + '“?'), from: (a) => (ru ? 'Что значит «' + a + '»?' : 'Какво значи „' + a + '“?'), write: (b) => (ru ? 'Напиши по-болгарски: «' + b + '»' : 'Напиши на ' + L.bg + ': „' + b + '“'), order: ru ? 'Составь предложение' : 'Подреди думите в изречение', dict: ru ? 'Послушай и запиши' : 'Чуй и запиши', gap: ru ? 'Выбери пропущенное слово' : 'Избери липсващата дума' };
  const four = (p, k) => { const o = uniq([p[k], ...mix(words.filter((x) => norm(x[1 - k]) !== norm(p[1 - k])).slice(0, 30), r).map((x) => x[k])]).slice(0, 4); return o.length === 4 ? mix(o, r) : null; };
  const out = [], w = words.slice(), s = more.slice(); let turn = 0, dry = 0;
  const kinds = [() => { const p = w.shift(), o = p && four(p, 0); return o && { type: 'choice', q: Q.to(p[1]), o, a: p[0] }; },
    () => { const x = s.shift(); return x && { type: 'order', q: Q.order, a: x }; },
    () => { const p = w.shift(), o = p && four(p, 1); return o && { type: 'choice', q: Q.from(p[0]), o, a: p[1] }; },
    () => { const x = s.shift(); return x && { type: 'dict', lang: L.voice, q: Q.dict, a: x }; },
    () => { const i = w.findIndex((p) => p[0].split(' ').length <= 5 && !/[\/(]/.test(p[0] + p[1])); if (i < 0) return null; const [p] = w.splice(i, 1); return { type: 'write', q: Q.write(p[1]), a: p[0] }; },
    () => { if (course !== 'english') return null; for (let i = 0; i < s.length; i++) for (const g of GAPS) { const t = s[i].split(' '), k = t.findIndex((x) => g.includes(x.toLowerCase())); if (k < 0) continue; const a = t[k].toLowerCase(); s.splice(i, 1); t[k] = '____'; return { type: 'choice', q: Q.gap + ': ' + t.join(' '), o: g, a }; } return null; }];
  while (out.length < n && dry < kinds.length) { const x = kinds[turn++ % kinds.length](); if (x) { out.push(x); dry = 0; } else dry++; }
  return exam ? mix(out, r) : out;
}

// ── програмиране и изкуствен интелект ──
const KEYS = 'const let var function return if else for while break continue class new this true false null async await import export def print range len in not and or begin end writeln readln echo foreach array select from where insert into values update set delete join order group by create table extends implements interface type string number boolean map filter reduce push append split join'.split(' ');
const codes = (l) => blocks(l).filter((b) => b.type === 'code' && b.text.split('\n').length <= 16);
function gaps(l) {
  const out = [];
  for (const b of codes(l)) b.text.split('\n').forEach((line, i, all) => {
    if (line.length > 100 || /[А-Яа-я]{3,}.*[А-Яа-я]{3,}.*[А-Яа-я]{3,}/.test(line)) return;
    const bare = line.replace(/(["'`]).*?\1/g, (x) => ' '.repeat(x.length)).replace(/(\/\/|#|--\s|\{\s|<!--).*$/, (x) => ' '.repeat(x.length));
    for (const m of bare.matchAll(/[A-Za-z_]\w{1,}/g)) if (KEYS.includes(m[0].toLowerCase()) || bare[m.index + m[0].length] === '(') out.push({ a: m[0], code: all.map((x, k) => (k === i ? x.slice(0, m.index) + '____' + x.slice(m.index + m[0].length) : x)).join('\n') });
  });
  return out;
}
const terms = (l) => blocks(l).flatMap((b) => (b.type === 'bullets' ? b.items : [])).map((x) => x.match(/^([^—=→:;,.!?„“"]{2,45}?)\s+[—=]\s+([^→=]{12,160})$/)).filter(Boolean).map((m) => [m[1].trim(), m[2].trim()]).filter((p) => !p[1].toLowerCase().includes(p[0].toLowerCase()));
const facts = (l) => blocks(l).filter((b) => b.type === 'bullets').flatMap((b) => b.items.filter((x) => x.length > 18 && x.length < 170 && !/^(Част|Максимум|Пример|Напр)/.test(x)).map((x) => ({ title: b.title || l.title, lesson: l.title, x })));
const bool = (b) => (b ? '1' : '0');
function logic(r) {
  const v = () => r() < 0.5, A = v(), B = v(), C = v(), given = 'A = ' + bool(A) + ', B = ' + bool(B) + ', C = ' + bool(C);
  const F = [['(A И B) ИЛИ НЕ C', (A && B) || !C], ['НЕ (A ИЛИ B)', !(A || B)], ['A XOR B', A !== B], ['(A ИЛИ B) И C', (A || B) && C], ['НЕ A И B', !A && B], ['НЕ (A И C)', !(A && C)], ['(A XOR B) XOR C', (A !== B) !== C]], [f, x] = F[Math.floor(r() * F.length)];
  return { type: 'choice', q: given + '. Колко е ' + f + '?', o: ['0', '1'], a: bool(x) };
}
const morgan = (r) => mix([['НЕ (A И B)', 'НЕ A ИЛИ НЕ B'], ['НЕ (A ИЛИ B)', 'НЕ A И НЕ B']], r).map(([q, a]) => ({ type: 'choice', q: 'Де Морган: на какво е равно ' + q + '?', o: mix(['НЕ A ИЛИ НЕ B', 'НЕ A И НЕ B', 'A ИЛИ B', 'НЕ A И B'], r), a }));
function base(r) {
  const n = 5 + Math.floor(r() * 250), T = [['двоична', 2], ['десетична', 10], ['шестнадесетична', 16]], [x, y] = mix(T, r);
  return { type: 'write', exact: true, q: 'Преобразувай ' + n.toString(x[1]).toUpperCase() + ' от ' + x[0] + ' в ' + y[0] + ' система', a: n.toString(y[1]).toUpperCase() };
}
const about = (ls, re) => ls.some((l) => re.test(l.title));
function technical(own, pool, all, r, n) {
  const near = pool.slice(0, 6), plus = (f) => mix(own.flatMap(f), r).concat(mix(near.flatMap(f), r));      // свърши ли материалът на урока, следва повторение от предишните
  const T = plus(terms), other = uniq(T.concat(pool.flatMap(terms)), (p) => norm(p[0])), G = plus(gaps), F = plus(facts), rest = all.filter((l) => !own.includes(l) && !near.includes(l)).flatMap(facts), far = mix(rest.length > 40 ? rest : all.flatMap(facts), r).slice(0, 300), names = uniq(own.concat(pool).flatMap(gaps).map((g) => g.a).concat(KEYS), (x) => x.toLowerCase());
  const L = about(own, /логич|истинност|Морган|XOR|Логика/i), B = about(own, /двоич|шестнайс|шестнадес|бройн/i) || own.some((l) => l.type === 'exam' && /Логика/.test(l.title)), t = uniq(T, (p) => norm(p[0])), seen = new Set(), out = [], mo = L ? morgan(r) : [];
  const kinds = [() => (L ? logic(r) : null), () => (B ? base(r) : null), () => mo.shift(),
    () => { const p = t.shift(); if (!p) return null; const o = uniq([p[0], ...mix(other.filter((x) => norm(x[1]) !== norm(p[1])), r).map((x) => x[0])]).slice(0, 4); return o.length === 4 ? { type: 'choice', q: 'За какво става дума: „' + p[1] + '“?', o: mix(o, r), a: p[0] } : null; },
    () => { let g; while ((g = G.shift()) && seen.has(g.a.toLowerCase())); if (!g) return null; seen.add(g.a.toLowerCase()); const close = names.filter((x) => x.toLowerCase() !== g.a.toLowerCase()), o = [g.a, ...mix(close.slice(0, 25), r).slice(0, 3)]; return { type: 'choice', q: 'Какво липсва в кода от уроците?', code: g.code, o: mix(o, r), a: g.a }; },
    () => { const f = F.shift(); if (!f) return null; const o = uniq([f.x, ...far.splice(0, 6).filter((x) => x.title !== f.title).map((x) => x.x)]).slice(0, 4); return o.length === 4 ? { type: 'choice', q: 'Кое е вярно за „' + f.title + '“ (' + f.lesson + ')?', o: mix(o, r), a: f.x } : null; }];
  let turn = 0, dry = 0;
  while (out.length < n && dry < kinds.length) { const x = kinds[turn++ % kinds.length](); if (x && !out.some((y) => y.q === x.q && y.code === x.code)) { out.push(x); dry = 0; } else dry++; }
  return out;
}

// Частите на изпита, които са писане, говорене или практика: отделно поле за всяка, оценява ги администраторът.
const AUTO = /въпрос|вопрос|граматик|грамматик|скорост|загрявка|латиниц|преобразуване между|таблици на истинност/i;
const free = (l) => blocks(l).flatMap((b) => (b.type === 'bullets' ? b.items : [])).filter((x) => /^Част[ь]? \d/.test(x) && (/напиши/i.test(x) || !AUTO.test(x))).map((q) => ({ type: 'free', q }));

function make(course, l, all, at, sources, seed) {
  if (!l) return []; const r = random(course + '|' + seed), exam = l.type === 'exam', before = all.slice(0, at), lessons = before.filter((x) => x.type !== 'exam');
  if (course === 'typing') return TYPING(l, sources, exam, r).concat(exam ? free(l) : []);
  let own = sources || [l];
  if (exam) { const from = /^ТЕСТ/.test(l.title) ? before.map((x) => x.type).lastIndexOf('exam') + 1 : 0; own = before.slice(from).filter((x) => x.type !== 'exam'); if (/Логика/.test(l.title)) own = own.concat(l); }
  if (/^(Преговор|Повторение|Обобщение)/i.test(l.title) && !sources) own = lessons.filter((x) => x.month === l.month).concat(l);
  own = own.length ? own : [l]; const pool = lessons.filter((x) => !own.includes(x)).reverse(), n = exam ? (/^ЗАЩИТА/.test(l.title) ? 0 : 20) : sources || own.length > 1 ? 15 : 8;
  return (LANG[course] ? language(course, own, pool, r, n, exam) : technical(own, pool, all, r, n)).concat(exam ? free(l) : []);
}

const DONE = new WeakMap();
// Уроците на курсиста (courseData) с упражнения към всеки. Оригиналите не се променят.
function attach(d) {
  if (!d || !d.course.lessons.length) return d;
  const ls = d.course.lessons, key = d.course.key, put = (l, at, src, seed) => ({ ...l, ex: once(DONE, l, () => make(key, l, ls, at, src, seed)) });
  const lessons = ls.map((l, i) => put(l, i, null, l.n)); let i = 0;
  const entries = d.group.entries.map((e) => {
    if (e.kind === 'core') { i = e.i + 1; return e; }
    const s = e.lesson.sources ? ls.filter((l) => e.lesson.sources.includes(l.n)) : ls.slice(Math.max(0, i - 3), i), study = s.filter((l) => l.type !== 'exam');
    return { ...e, lesson: put({ ...e.lesson }, i, study.length ? study : ls.slice(Math.max(0, i - 4), i).filter((l) => l.type !== 'exam'), 'w' + e.date) };
  });
  return { ...d, course: { ...d.course, lessons }, group: { ...d.group, entries } };
}
module.exports = { attach, make, random };
