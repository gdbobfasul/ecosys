// Version: 1.0252
// Обучения: курсове (групи), записване, места в залата. Всеки курс има свое начало и свой час, затова
// вървят колкото трябва курсове едновременно. Правилата кой курс къде и кога може са в courses.cjs.
'use strict';
const M = require('./model.cjs');
const CRS = require('./courses.cjs');
const LOGIN = require('./login.cjs');

const SEATS = [2, 3, 4, 5, 6, 7];                        // залата, ако клубът още не е назначил компютрите си
const hour = (h) => String(h).padStart(2, '0') + ':00';
const meet = (a, b) => a.from < b.to && b.from < a.to;   // часовете се засичат
const people = (store, g) => store.enrollments.filter(e => e.group === g.id);
const inClub = (store, g) => people(store, g).some(e => e.place === 'club');
const today = (now) => CRS.dateKey(new Date(now || Date.now()));
const planned = (g, now) => g.start || CRS.addDays(today(now), 1);   // чакащ курс: смятаме, че тръгва утре
const cal = (store, g, now) => CRS.calendar(g.course, g.period, planned(g, now), store.holidays);
const minOf = (g) => (CRS.rule(g.course, g.period) || { min: 1 }).min;

function ensure(store) {
  M.ensureStore(store);
  store.groups = store.groups || [];                     // [{id,course,period,start|null,from,to,go}] go = тръгнал (събрани хора)
  store.groupSeq = store.groupSeq || 0;
  store.students = store.students || {};                 // {потребител:{name,salt,key}}
  for (const e of store.enrollments) {                   // записи отпреди курсовете да имат свой час
    if (e.group || !e.course || !e.groupStart) continue;
    let g = store.groups.find(x => x.course === e.course && x.period === e.period && x.start === e.groupStart);
    if (!g) { const t = CRS.courseTime(e.course) || ['18:00', '19:00']; g = { id: ++store.groupSeq, course: e.course, period: e.period, start: e.groupStart, from: t[0], to: t[1], go: true }; store.groups.push(g); }
    e.group = g.id; e.place = e.place || (e.slot != null ? 'club' : 'home'); e.go = g.go; e.from = g.from; e.to = g.to;
  }
  return store;
}

// Часът, началото и краят на курса се пазят и при всеки курсист: по тях клубът знае кога компютърът е зает.
function sync(store, g) {
  const c = g.start && cal(store, g);
  for (const e of people(store, g)) {
    e.groupStart = g.start; e.from = g.from; e.to = g.to; e.go = !!g.go;
    e.endTs = g.go && c ? new Date(c.last + 'T23:59:59').getTime() : null;
  }
}

// Щом се съберат хората, курсът тръгва: кратките — от утре, годишните — на своето 13-о.
function tick(store, now) {
  ensure(store); let changed = false;
  for (const g of store.groups) {
    const q = (CRS.rule(g.course, g.period) || {}).quarter, was = JSON.stringify(g);
    if (!g.go && q && g.start < today(now)) g.start = CRS.nextStart(now);          // не са се събрали навреме → следващото 13-о
    if (!g.go && people(store, g).length >= minOf(g)) { g.go = true; if (!g.start || g.start <= today(now)) g.start = q ? g.start : CRS.addDays(today(now), 1); }
    if (JSON.stringify(g) !== was) { sync(store, g); changed = true; }
  }
  const n = store.groups.length; store.groups = store.groups.filter(g => people(store, g).length);
  return changed || n !== store.groups.length;
}

// Кога започва първото занятие на курса (null = още не се знае).
function firstLesson(store, g) { const c = g.start && cal(store, g); return c && c.dates[0] ? new Date(c.dates[0] + 'T' + (g.from || '00:00')).getTime() : null; }
// Платена е само част от курса: до час преди първото занятие се доплаща, иначе мястото се освобождава.
function payRest(store, { id, sum } = {}, now) {
  now = now || Date.now(); const e = byId(ensure(store), id); if (!e) return { ok: false, error: 'no-booking' };
  if (!(e.due > 0) || Number(sum) !== e.due) return { ok: false, error: 'not-paid' };
  const g = store.groups.find(x => x.id === e.group), first = g && g.go ? firstLesson(store, g) : null; if (!M.keeps(e.paid + e.due) && first && first - M.DUE_MS <= now) return { ok: false, error: 'late' };
  const setup = Math.min(e.dueSetup || 0, e.due), main = e.due - setup;
  if (main) M.recordPayment(store, { ts: now, item: 'training:' + e.course, amount: main, slot: e.slot, name: e.name });
  if (setup) M.recordPayment(store, { ts: now, item: 'aiPlatform', amount: setup, name: e.name });
  e.paid = (e.paid || 0) + e.due; e.due = 0; e.dueSetup = 0; return { ok: true, enrollment: e };
}
function lapseUnpaid(store, now) {
  now = now || Date.now(); ensure(store); const out = store.enrollments.filter(e => { const g = e.due > 0 && !M.keeps(e.paid + e.due) && store.groups.find(x => x.id === e.group), first = g && g.go ? firstLesson(store, g) : null; return first && first - M.DUE_MS <= now; });
  for (const e of out) { const g = store.groups.find(x => x.id === e.group); (store.lapsed = store.lapsed || []).push({ room: 'course', id: e.id, name: e.name, course: e.course, period: e.period, fromTs: firstLesson(store, g), paid: e.paid, due: e.due, lapsedAt: now }); }
  if (out.length) { store.enrollments = store.enrollments.filter(e => !out.includes(e)); store.groups = store.groups.filter(g => people(store, g).length); }
  return out;
}

/* ───────────── Места в залата ───────────── */
// Двата курса се засичат, ако часовете им се застъпват и поне част от дните им са едни и същи.
function clash(store, a, b, now) {
  if (!a.from || !b.from || !meet(a, b)) return false;
  const x = cal(store, a, now), y = cal(store, b, now);
  return !!x && !!y && planned(a, now) <= y.last && planned(b, now) <= x.last;
}
// booked = записванията на клуба за залата [{slot, fromTs, hours}]
function seatFree(store, g, seat, { booked, selfId, now } = {}) {
  for (const e of store.enrollments) {
    if (e.id === selfId || e.place !== 'club' || Number(e.slot) !== Number(seat) || (e.endTs != null && e.endTs < (now || Date.now()))) continue;
    const o = store.groups.find(x => x.id === e.group);
    if (o && (o.id === g.id || clash(store, g, o, now))) return false;
  }
  const dates = new Set((cal(store, g, now) || { dates: [] }).dates);
  return !(booked || []).some(r => {
    if (Number(r.slot) !== Number(seat)) return false;
    const d = CRS.dateKey(new Date(r.fromTs)), from = new Date(d + 'T' + g.from).getTime();
    return dates.has(d) && M.overlaps(r, from, from + M.HOUR_MS);
  });
}
const freeSeats = (store, g, o = {}) => (o.seats && o.seats.length ? o.seats : SEATS).filter(s => seatFree(store, g, s, o));
// Часовете на курсовете в клуба не се припокриват: курсът заема цялата зала.
function hourTaken(store, g, now) {
  return store.groups.some(o => o.id !== g.id && inClub(store, o) && clash(store, g, o, now) && people(store, o).some(e => e.endTs == null || e.endTs >= (now || Date.now())));
}

/* ───────────── Записване ───────────── */
function price(store, course, period, place) { return M.trainingPeriodPrice(M.currentPricelist(store), course, period, place === 'home' ? 'home' : 'onsite'); }

// Възможностите за курс: период × място, цена, колко души чакат и от колко тръгва.
function options(store, course, now) {
  tick(store, now); const out = [];
  for (const period of CRS.PERIODS[course] || []) {
    const r = CRS.rule(course, period), waiting = store.groups.filter(g => g.course === course && g.period === period && !g.go);
    for (const place of r.places) out.push({ period, place, price: price(store, course, period, place), min: r.min, quarter: r.quarter, alone: r.alone, waiting: r.quarter ? null : (waiting[0] ? people(store, waiting[0]).length : 0) });
  }
  return out;
}

// o: name, course, period, place, start (13-о, само за годишните), from ('19:00', само в клуба), user, pass, aiSetup, code, slot
// env: seats, booked, now
function enroll(store, o = {}, env = {}) {
  const now = env.now || Date.now(); tick(store, now);
  const name = String(o.name || '').trim().slice(0, 80), course = String(o.course || ''), period = String(o.period || ''), place = o.place === 'club' ? 'club' : 'home', r = CRS.rule(course, period);
  if (!name || !r) return { ok: false, error: 'bad-enrollment' };
  if (!r.places.includes(place)) return { ok: false, error: 'no-place' };
  const user = LOGIN.norm(o.user), known = LOGIN.find(store.students, user), pass = String(o.pass || '').trim();
  if (!user || (!known && pass.length < 6)) return { ok: false, error: 'bad-login' };
  if (known && pass && LOGIN.makeKey(pass, known.salt) !== known.key) return { ok: false, error: 'user-taken' };
  let start = null;
  if (r.quarter) { start = o.start || CRS.nextStart(now); if (!CRS.isDate(start) || !/-(01|04|07|10)-13$/.test(start) || start < today(now)) return { ok: false, error: 'only-13' }; }
  const def = CRS.courseTime(course), from = /^([01]\d|2[0-3]):00$/.test(o.from || '') ? o.from : def[0], to = hour(Number(from.slice(0, 2)) + 1);
  const same = (g) => g.course === course && g.period === period && g.start === start && (place === 'home' || g.from === from);
  let g = store.groups.find(x => same(x) && (r.quarter || !x.go)), fresh = !g;
  if (fresh) g = { id: store.groupSeq + 1, course, period, start, from, to, go: false };
  let seat = null;
  if (place === 'club') {
    if (hourTaken(store, g, now)) return { ok: false, error: 'hour-taken' };
    const free = freeSeats(store, g, { ...env, now });
    seat = free.includes(Number(o.slot)) ? Number(o.slot) : free[0];
    if (!seat) return { ok: false, error: 'no-computer' };
  }
  const amount = price(store, course, period, place);
  if (!(amount > 0)) return { ok: false, error: 'no-price' };
  const setup = course === 'ai' && place === 'home' && o.aiSetup ? Number((M.currentPricelist(store).trainingPeriods || {}).aiPlatformSetup) || 0 : 0, total = amount + setup, dep = o.deposit == null ? total : Number(o.deposit);
  if (!M.halfOk(total, dep, firstLesson(store, g), now)) return { ok: false, error: 'not-paid' };
  if (fresh) { store.groupSeq = g.id; store.groups.push(g); }
  if (!known) LOGIN.setPassword(store.students, user, pass, name);
  const e = { id: ++store.enrollSeq, name, user, course, period, place, group: g.id, slot: seat, code: o.code || null, ts: now, endTs: null, paid: dep, ...(dep < total ? { due: total - dep, dueSetup: Math.min(setup, total - dep) } : {}) };
  store.enrollments.push(e);
  const payment = M.recordPayment(store, { ts: now, item: 'training:' + course, amount: Math.min(amount, dep), slot: seat, name });
  if (setup && dep > amount) M.recordPayment(store, { ts: now, item: 'aiPlatform', amount: dep - amount, name });
  sync(store, g); tick(store, now);
  return { ok: true, enrollment: e, group: g, payment };
}

// Операторът: „започни сега" (и с по-малко хора), друга начална дата, друг час.
function setGroup(store, o = {}, env = {}) {
  const now = env.now || Date.now(); ensure(store);
  const g = store.groups.find(x => x.id === Number(o.id)); if (!g) return { ok: false, error: 'no-group' };
  const next = { ...g }, q = (CRS.rule(g.course, g.period) || {}).quarter, running = g.go && g.start <= today(now);
  if (o.start && o.start !== g.start) {
    if (running) return { ok: false, error: 'started' };
    if (!CRS.isDate(o.start) || o.start < today(now)) return { ok: false, error: 'bad-date' };
    if (q && !/-(01|04|07|10)-13$/.test(o.start)) return { ok: false, error: 'only-13' };
    next.start = o.start;
  }
  if (o.from) { if (!/^([01]\d|2[0-3]):00$/.test(o.from)) return { ok: false, error: 'bad-time' }; next.from = o.from; next.to = hour(Number(o.from.slice(0, 2)) + 1); }
  if (o.go) { next.go = true; next.start = next.start || CRS.addDays(today(now), 1); }
  const club = people(store, g).filter(e => e.place === 'club' && e.slot != null), seats = {};
  if (club.length) {
    if (hourTaken(store, next, now)) return { ok: false, error: 'hour-taken' };
    const used = new Set(), others = { ...store, enrollments: store.enrollments.filter(e => e.group !== g.id) };
    const free = freeSeats(others, next, { ...env, now });
    for (const e of club) { const s = free.includes(e.slot) && !used.has(e.slot) ? e.slot : free.find(x => !used.has(x) && !club.some(c => c !== e && c.slot === x)); if (!s) return { ok: false, error: 'no-computer' }; used.add(s); seats[e.id] = s; }
  }
  Object.assign(g, next); for (const e of club) e.slot = seats[e.id];
  sync(store, g);
  return { ok: true, group: g };
}

const byId = (store, id) => store.enrollments.find(x => x.id === Number(id));
function toHome(store, id, code) {
  const e = byId(ensure(store), id); if (!e) return { ok: false, error: 'no-enrollment' };
  if (!(CRS.rule(e.course, e.period) || { places: ['home'] }).places.includes('home')) return { ok: false, error: 'no-place' };
  const freedSlot = e.slot; e.slot = null; e.place = 'home'; if (code) e.code = String(code);   // цената не се променя
  return { ok: true, enrollment: e, freedSlot };
}
function setSeat(store, id, seat, env = {}) {
  const e = byId(ensure(store), id); if (!e) return { ok: false, error: 'no-enrollment' };
  if (!(CRS.rule(e.course, e.period) || { places: ['club'] }).places.includes('club')) return { ok: false, error: 'no-place' };
  if (env.seats && env.seats.length && !env.seats.includes(Number(seat))) return { ok: false, error: 'no-computer' };
  const g = store.groups.find(x => x.id === e.group);
  if (g && e.place !== 'club' && hourTaken(store, g, env.now)) return { ok: false, error: 'hour-taken' };
  if (g && !seatFree(store, g, seat, { ...env, selfId: e.id })) return { ok: false, error: 'no-computer' };
  e.slot = Number(seat); e.place = 'club';
  return { ok: true, enrollment: e };
}
function remove(store, id, keep) {
  const i = ensure(store).enrollments.findIndex(x => x.id === Number(id)); if (i < 0) return { ok: false, error: 'no-enrollment' };
  const [e] = store.enrollments.splice(i, 1), g = store.groups.find(x => x.id === e.group), first = g && g.go ? firstLesson(store, g) : null;
  if (keep && e.paid > 0 && !(first && first <= Date.now())) (store.lapsed = store.lapsed || []).push({ room: 'course', id: e.id, name: e.name, course: e.course, period: e.period, fromTs: first, paid: e.paid, due: e.due || 0, lapsedAt: Date.now(), refund: true, left: true });   // отказал се е преди началото
  tick(store);
  return { ok: true, enrollment: e };
}

/* ───────────── Какво се показва ───────────── */
// Един ред за всеки курс: кога, колко души, на кой урок е днес, свършил ли е.
function groups(store, now) {
  ensure(store); const dk = today(now);
  return store.groups.map(g => {
    const c = g.start ? cal(store, g) : null, who = people(store, g);
    return { first: g.go ? firstLesson(store, g) : null, id: g.id, course: g.course, period: g.period, start: g.start, from: g.from, to: g.to, go: !!g.go, count: who.length, min: minOf(g), club: who.some(e => e.place === 'club'), quarter: !!(CRS.rule(g.course, g.period) || {}).quarter,
      lesson: g.go ? CRS.lessonNo(c, dk) : 0, total: c ? c.entries.length : 0, today: !!(g.go && c && CRS.lessonOn(c, dk)), last: c ? c.last : null, done: !!(g.go && c && c.last < dk) };
  });
}
// Платени записвания на клиенти, които падат в часа на тръгнал курс в клуба: операторът трябва да ги премести.
function conflicts(store, g, now) {
  if (!inClub(store, g)) return [];
  const dates = new Set((cal(store, g, now) || { dates: [] }).dates);
  return store.reservations.filter(r => { const d = CRS.dateKey(new Date(r.fromTs)), from = new Date(d + 'T' + g.from).getTime(); return r.fromTs + r.hours * M.HOUR_MS > (now || Date.now()) && dates.has(d) && M.overlaps(r, from, from + M.HOUR_MS); })
    .map(r => ({ id: r.id, slot: r.slot, name: r.name, fromTs: r.fromTs }));
}
const nextDates = (store, g, now) => (g.start ? cal(store, g).dates.filter(d => d >= today(now)).slice(0, 8) : []);
// Всичко, което програмата на курсиста трябва да знае за един негов курс.
// data: уроците на езика на курсиста (lesson-langs.cjs); без него — както са написани.
function courseData(store, e, data) {
  const g = ensure(store).groups.find(x => x.id === e.group); if (!g) return null;
  const c = g.start ? (data ? CRS.calendar(g.course, g.period, planned(g), store.holidays, data) : cal(store, g)) : null, src = CRS.courseByKey(CRS.contentKey(g.course, g.period), data);
  if (!src) return null;
  // Само платен и започнал курс получава уроците; останалите: датите и защо чакат.
  const paid = !(e.due > 0), open = paid && !!(g.go && g.start);
  return { type: 'course-data', course: { key: g.course, title: src.title.replace(/\s*\(.*\)$/, ''), lessons: c && open ? c.lessons : [] },
    group: { start: g.start, from: g.from, to: g.to, entries: !c ? [] : open ? c.entries : c.entries.map(x => ({ date: x.date, kind: x.kind, no: x.no })) }, active: open, unpaid: !paid, waiting: g.go ? null : { count: people(store, g).length, min: minOf(g) },
    enrollment: { id: e.id, name: e.name, course: e.course, period: e.period, place: e.place, slot: e.slot, groupStart: e.groupStart || null, endTs: e.endTs } };
}

module.exports = { payRest, lapseUnpaid, firstLesson, SEATS, ensure, tick, options, price, enroll, setGroup, toHome, setSeat, remove, groups, conflicts, nextDates, courseData, freeSeats, hourTaken };
