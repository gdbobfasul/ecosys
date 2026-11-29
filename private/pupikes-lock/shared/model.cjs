/* Pupikes-Lock — ЧИСТ домейн модел (без Electron, без fs) → тестваем headless.
 * Покрива: регистър на машини (офис/вкъщи), правилото за заключване (SPEC §3, Р5 — само
 * предплатено), ценоразпис (seed от docs/DATA-BISHKEK.md) и предплатен счетоводен дневник.
 * Мастерът и клиентът ползват тези чисти функции; персистенцията/UI са отгоре. */
'use strict';
const SCH = require('./schedule.cjs');
const CRS = require('./courses.cjs');

/* ─────────────────────────── Регистър на машини ─────────────────────────── */
// store = { nextSeq, computers:{ [code]:{code,seq,name,host,kind,slot} } }
// kind: 'unassigned' | 'office' | 'home'; slot: 1..6 за офис, иначе null.
function ensureStore(store) {
  store = store || {};
  store.computers = store.computers || {};
  store.nextSeq = store.nextSeq || 0;
  store.ledger = store.ledger || [];
  store.reservations = store.reservations || [];   // [{id,slot,name,fromTs,hours}]
  store.notes = store.notes || {};                 // {date:{slot:text}}
  store.tasks = store.tasks || [];                 // [{id,slot,kind,payload,status,log}]
  store.taskSeq = store.taskSeq || 0;
  store.resSeq = store.resSeq || 0;
  store.enrollments = store.enrollments || [];     // [{id,name,course,period,slot,groupStart,ts,endTs}]
  store.enrollSeq = store.enrollSeq || 0;
  store.answers = store.answers || [];             // [{id,code,course,groupStart,dateKey,lessonNo,taskId,text,drawing,ts}]
  store.answerSeq = store.answerSeq || 0;
  return store;
}

const HOUR_MS = 3600 * 1000;

function registerComputer(store, { code, host } = {}) {
  ensureStore(store);
  code = String(code || '').trim();
  if (!code) return null;
  if (!store.computers[code]) {
    const seq = (store.nextSeq += 1);
    store.computers[code] = { code, seq, name: '', host: host || '', kind: 'unassigned', slot: null };
  } else if (host) {
    store.computers[code].host = host;
  }
  return store.computers[code];
}

function renameComputer(store, code, name) {
  const c = store.computers && store.computers[code];
  if (!c) return { ok: false, error: 'no-such-computer' };
  c.name = String(name == null ? c.seq : name);
  return { ok: true, computer: c };
}

// Назначаване тип. Офис изисква СВОБОДЕН слот 1..6 (двама не може да са един слот).
function assignComputer(store, code, kind, slot) {
  const c = store.computers && store.computers[code];
  if (!c) return { ok: false, error: 'no-such-computer' };
  if (kind === 'office') {
    const occupied = new Set(Object.values(store.computers).filter(x => x.code !== code && x.kind === 'office').map(x => x.slot));
    let s = Number(slot);
    if (!Number.isInteger(s) || s < 1 || occupied.has(s)) {
      // авто-слот: най-малкият свободен номер ≥1 (без таван — важното е да е уникален)
      s = 1; while (occupied.has(s)) s++;
    }
    c.kind = 'office'; c.slot = s;
  } else if (kind === 'home') {
    c.kind = 'home'; c.slot = null;
  } else if (kind === 'unassigned') {
    c.kind = 'unassigned'; c.slot = null;
  } else {
    return { ok: false, error: 'bad-kind' };
  }
  return { ok: true, computer: c };
}

/* ─────────────────────────── Правило за заключване ───────────────────────────
 * SPEC §3 + Р5: заключва САМО офис машина, която в текущия час НЕ е легитимно заета.
 * Легитимна заетост (всичко ПРЕДПЛАТЕНО): активно платено време ИЛИ поименна платена
 * резервация/обучение ИЛИ зададена задача за инсталация/софтуерна поддръжка.
 * Домашни и unassigned — никога не се заключват. */
function shouldLock(computer, ctx) {
  if (!computer || computer.kind !== 'office') return false;
  ctx = ctx || {};
  const legitimatelyBusy = !!(ctx.prepaidActive || ctx.reservedNamed || ctx.installTask);
  return !legitimatelyBusy;
}

/* ─────────────────────────── Ценоразпис (seed от DATA-BISHKEK) ─────────────────────────── */
const DEFAULT_PRICELIST = {
  laundry: { base: 150, ownDetergent: 200, softener: 30, extraRinse: 30, hot90: 50 },
  training: {
    // цена на 1 час в група: [вкъщи, на място]
    programming: { new: [300, 350], practice: [150, 200] },
    english:     { new: [250, 300], practice: [125, 175] },
    bulgarian:   { new: [250, 300], practice: [125, 175] },
    typing:      { new: [200, 250], practice: [null, null] }, // всички 5 дни са нов материал
    aiPlatformSetup: 3000,   // еднократно на курсист (ИИ-платформата от пренос-бота)
    onsiteSurcharge: 50,     // надбавка „на място" / час
  },
  // Цени на обучение по ПЕРИОД (сом): на час и на месец, по курс (месечните×брой месеци).
  trainingRates: {
    programming: { hour: 350, month: 3000 },
    english:     { hour: 300, month: 2500 },
    bulgarian:   { hour: 300, month: 2500 },
    typing:      { hour: 250, month: 2000 },
  },
  room3: { perExtra: 200, eveningFirst2: 700, holidayEveningFirst2: 1000 }, // стая за отдих №3
  ps4: { 1: 150, 2: 250, 3: 330, 4: 400 },
  computerHour: 60,          // почасов наем на офис компютър — АДМИН задава реалната стойност
};

// Текущ ценоразпис (админ-зададен в store.pricelist, иначе seed DEFAULT_PRICELIST).
function currentPricelist(store) { ensureStore(store); return store.pricelist || DEFAULT_PRICELIST; }
// Админът записва нов ценоразпис (цялата структура от UI).
function setPricelist(store, pl) { ensureStore(store); if (pl && typeof pl === 'object') store.pricelist = pl; return { ok: true, pricelist: store.pricelist }; }

// Периоди на покупка на обучение (ключ, етикет, месеци; 'hour' = 1 час).
const TRAINING_PERIODS = [
  { key: 'hour', label: '1 час', months: 0, hours: 1 },
  { key: 'm1',   label: '1 месец', months: 1 },
  { key: 'm3',   label: '3 месеца', months: 3 },
  { key: 'y1',   label: '1 година', months: 12 },
  { key: 'y1m3', label: '1 година и 3 месеца', months: 15 },
  { key: 'y1m6', label: '1 година и половина', months: 18 },
  { key: 'y2',   label: '2 години', months: 24 },
];
function trainingPeriod(key) { return TRAINING_PERIODS.find(p => p.key === key) || null; }

// Цена за период обучение: на час → rate.hour; за N месеца → rate.month × N.
function trainingPeriodPrice(pricelist, course, periodKey) {
  const r = ((pricelist || DEFAULT_PRICELIST).trainingRates || {})[course];
  const per = trainingPeriod(periodKey);
  if (!r || !per) return null;
  return per.months ? r.month * per.months : r.hour * (per.hours || 1);
}

// (стар) Цена за 1 час обучение: course∈{...}, kind∈{new,practice}, place∈{home,onsite}
function trainingHourPrice(pricelist, course, kind, place) {
  const t = (pricelist || DEFAULT_PRICELIST).training[course];
  if (!t || !t[kind]) return null;
  const idx = place === 'onsite' ? 1 : 0;
  return t[kind][idx];
}

function laundryPrice(pricelist, opts) {
  const p = (pricelist || DEFAULT_PRICELIST).laundry; opts = opts || {};
  let sum = opts.ownDetergent ? p.ownDetergent : p.base;
  if (opts.softener) sum += p.softener;
  if (opts.extraRinse) sum += p.extraRinse;
  if (opts.hot90) sum += p.hot90;
  return sum;
}

// Стая за отдих №3 — на час: 200 за 1–2 души + 200 за всеки следващ.
function room3HourPrice(pricelist, people) {
  const p = (pricelist || DEFAULT_PRICELIST).room3;
  const n = Math.max(1, Math.min(6, Number(people) || 1));
  return p.perExtra * Math.max(1, n - 1);
}

function ps4Price(pricelist, players) {
  const p = (pricelist || DEFAULT_PRICELIST).ps4;
  return p[Math.max(1, Math.min(4, Number(players) || 1))];
}

// Цена за N часа ползване на компютър (почасов наем × часове).
function timePrice(pricelist, hours) {
  const p = (pricelist || DEFAULT_PRICELIST).computerHour;
  return p * Math.max(1, Math.floor(Number(hours) || 1));
}

/* ─────────────────────────── Курсов списък (глобален) ───────────────────────────
 * Записан ползвател за курс → автоматично получава офис-машина (най-малкия свободен
 * слот). Операторът може ръчно да смени машината (за даден час/курсист). */

// Слотовете на РЕАЛНО съществуващите офис машини (възходящо). Без фиктивни номера.
function officeSlots(store) {
  ensureStore(store);
  return Object.values(store.computers).filter(c => c.kind === 'office' && c.slot != null)
    .map(c => Number(c.slot)).sort((a, b) => a - b);
}

// Най-малката свободна РЕАЛНА офис машина за курс (незаета от друг запис в СЪЩИЯ курс).
// Ако няма свободна/няма офис машини → null (операторът назначава после).
function nextCourseSlot(store, course, excludeId) {
  const taken = new Set(store.enrollments
    .filter(e => e.course === course && e.id !== excludeId && e.slot != null)
    .map(e => Number(e.slot)));
  for (const sl of officeSlots(store)) if (!taken.has(sl)) return sl;
  return null;
}

// Записване на ползвател в курс за ПЕРИОД: авто-слот + вписване на плащане (само предплатено, Р5).
function enrollStudent(store, { name, course, period = 'm1', ts, slot, code, groupStart, pricelist } = {}) {
  ensureStore(store);
  name = String(name || '').trim();
  course = String(course || '').trim();
  if (!name || !course) return { ok: false, error: 'bad-enrollment' };
  const per = trainingPeriod(period) || trainingPeriod('m1');
  const sl = (slot != null && Number.isInteger(Number(slot))) ? Number(slot) : nextCourseSlot(store, course);
  const start = ts || Date.now();
  // Групата започва тримесечно (13-то). Платеният прозорец (endTs) се мери от началото на
  // групата, за да съвпада презентацията с платения период, а не от деня на плащане.
  const gStart = groupStart || CRS.nextStart(start);
  const base = new Date(gStart + 'T00:00:00').getTime();
  const endTs = per.months ? base + Math.round(per.months * 30.44 * 24 * 3600 * 1000) : base + (per.hours || 1) * HOUR_MS;
  // code = уникалният код на клиента (офис ИЛИ домашен), на който се доставят уроците. Доставката е
  // по код, за да стигат уроците до всеки — независимо дали е в офиса или вкъщи.
  const e = { id: ++store.enrollSeq, name, course, period: per.key, slot: sl, code: code || null, groupStart: gStart, ts: start, endTs };
  store.enrollments.push(e);
  const amount = trainingPeriodPrice(pricelist, course, per.key) || 0;
  const payment = recordPayment(store, { ts: start, item: 'training:' + course, amount, slot: sl, name });
  return { ok: true, enrollment: e, payment };
}

// Групата е активна (авто-презентацията тръгва) само при ≥6 записани в същия курс+начало, неизтекли.
function groupActive(store, course, startKey, now) {
  ensureStore(store); now = now || Date.now();
  const n = (store.enrollments || []).filter(e =>
    e.course === course && e.groupStart === startKey && (e.endTs == null || e.endTs >= now)).length;
  return n >= 6;
}

// Освобождава офис машини, чийто запис е приключил (endTs < now). При приключил курс всички негови
// офис компютри са свободни от първия ден след края. Връща списък освободени слотове за push.
function releaseEndedOffice(store, now) {
  ensureStore(store); now = now || Date.now();
  const freed = [];
  for (const e of store.enrollments) {
    if (e.slot != null && e.endTs != null && e.endTs < now) { freed.push(Number(e.slot)); e.slot = null; }
  }
  return freed;
}

// Записва отговор на курсист (от обучението). Събиране за v1; оценяването е стъпка 2.
function recordAnswer(store, a = {}) {
  ensureStore(store);
  const rec = {
    id: ++store.answerSeq, code: a.code || null, course: a.course || null,
    groupStart: a.groupStart || null, dateKey: a.dateKey || null,
    lessonNo: (a.lessonNo != null ? a.lessonNo : null), taskId: a.taskId || null,
    text: a.text || '', drawing: a.drawing || null, ts: a.ts || Date.now(),
  };
  store.answers.push(rec);
  return rec;
}

// Смяна офис → домашно обучение: освобождава офис слота; цената НЕ се пипа (без запис в дневника).
// newCode = кодът на домашния клиент, на който занапред се доставят уроците (по избор).
function switchEnrollmentToHome(store, id, newCode) {
  ensureStore(store);
  const e = store.enrollments.find(x => x.id === Number(id));
  if (!e) return { ok: false, error: 'no-enrollment' };
  const freedSlot = e.slot;
  e.slot = null;
  if (newCode) e.code = String(newCode);
  return { ok: true, enrollment: e, freedSlot };
}

// Операторът сменя машината (слота) на даден запис.
function reassignEnrollment(store, id, newSlot) {
  ensureStore(store);
  const e = store.enrollments.find(x => x.id === Number(id));
  if (!e) return { ok: false, error: 'no-enrollment' };
  e.slot = Number(newSlot);
  return { ok: true, enrollment: e };
}

function removeEnrollment(store, id) {
  ensureStore(store);
  const i = store.enrollments.findIndex(x => x.id === Number(id));
  if (i < 0) return { ok: false, error: 'no-enrollment' };
  const [e] = store.enrollments.splice(i, 1);
  return { ok: true, enrollment: e };
}

function enrollmentForSlot(store, slot, course) {
  ensureStore(store); slot = Number(slot);
  return store.enrollments.find(e => e.slot === slot && (course == null || e.course === course)) || null;
}

/* ─────────────────────────── Счетоводство (САМО предплатено, Р5) ─────────────────────────── */
// Записва реално ПОСТЪПИЛА (предплатена) сума. Няма вземания/кредит/отложено.
function recordPayment(store, { ts, item, amount, slot, room, name } = {}) {
  ensureStore(store);
  const e = {
    ts: ts || Date.now(),
    item: String(item || 'other'),
    amount: Number(amount) || 0,
    slot: slot == null ? null : Number(slot),
    room: room == null ? null : String(room),
    name: name ? String(name) : null,
  };
  store.ledger.push(e);
  return e;
}

// Отчет: сума общо и по пера в [from,to] (ms timestamps; по избор). За дни/месеци/години
// повикващият подава съответните граници (виж reportByPeriod).
function report(store, { from, to } = {}) {
  ensureStore(store);
  const lo = from == null ? -Infinity : from;
  const hi = to == null ? Infinity : to;
  const byItem = {}; let total = 0; let count = 0;
  for (const e of store.ledger) {
    if (e.ts < lo || e.ts > hi) continue;
    byItem[e.item] = (byItem[e.item] || 0) + e.amount;
    total += e.amount; count += 1;
  }
  return { total, count, byItem, from: lo, to: hi };
}

// Групиране по период: 'day' | 'month' | 'year' → { 'YYYY-MM-DD'|'YYYY-MM'|'YYYY': {total,byItem} }
function reportByPeriod(store, period) {
  ensureStore(store);
  const key = (ts) => {
    const d = new Date(ts);
    const Y = d.getFullYear(), M = String(d.getMonth() + 1).padStart(2, '0'), D = String(d.getDate()).padStart(2, '0');
    if (period === 'year') return String(Y);
    if (period === 'month') return `${Y}-${M}`;
    return `${Y}-${M}-${D}`;
  };
  const out = {};
  for (const e of store.ledger) {
    const k = key(e.ts);
    (out[k] = out[k] || { total: 0, byItem: {} });
    out[k].total += e.amount;
    out[k].byItem[e.item] = (out[k].byItem[e.item] || 0) + e.amount;
  }
  return out;
}

/* ─────────────────────────── Резервации (поименни, предплатени) ─────────────────────────── */
// Резервация за офис слот: {slot, name, fromTs, hours}. Блокира заключването за часа си (§3).
function addReservation(store, { slot, name, fromTs, hours } = {}) {
  ensureStore(store);
  const r = { id: ++store.resSeq, slot: Number(slot), name: String(name || '').trim(),
              fromTs: Number(fromTs) || 0, hours: Math.max(1, Math.floor(Number(hours) || 1)) };
  if (!r.slot || !r.name || !r.fromTs) return { ok: false, error: 'bad-reservation' };
  store.reservations.push(r);
  return { ok: true, reservation: r };
}
function cancelReservation(store, id) {
  ensureStore(store);
  const n = store.reservations.length;
  store.reservations = store.reservations.filter(r => r.id !== Number(id));
  return { ok: store.reservations.length < n };
}
// Активна резервация за слот в момента `now` (now ∈ [fromTs, fromTs+hours)).
function activeReservation(store, slot, now) {
  ensureStore(store); slot = Number(slot); now = Number(now);
  return store.reservations.find(r => r.slot === slot && now >= r.fromTs && now < r.fromTs + r.hours * HOUR_MS) || null;
}
// Предстояща резервация за слот в рамките на `withinMs` (за предупреждението ≥4ч).
function upcomingReservation(store, slot, now, withinMs) {
  ensureStore(store); slot = Number(slot); now = Number(now);
  const horizon = now + (withinMs == null ? 4 * HOUR_MS : withinMs);
  return store.reservations
    .filter(r => r.slot === slot && r.fromTs > now && r.fromTs <= horizon)
    .sort((a, b) => a.fromTs - b.fromTs)[0] || null;
}
// Предупреждение: ако предстои поименна резервация до 4ч → колко минути остават + името.
function reservationWarning(store, slot, now, withinMs) {
  const r = upcomingReservation(store, slot, now, withinMs);
  if (!r) return null;
  return { reservationId: r.id, name: r.name, fromTs: r.fromTs,
           minutesLeft: Math.max(0, Math.round((r.fromTs - now) / 60000)) };
}

/* ─────────────────────────── Бележки по компютър (за деня) ─────────────────────────── */
function setNote(store, date, slot, text) {
  ensureStore(store); date = String(date); slot = String(Number(slot));
  store.notes[date] = store.notes[date] || {};
  if (text == null || text === '') delete store.notes[date][slot];
  else store.notes[date][slot] = String(text);
  return store.notes[date];
}
function getNote(store, date, slot) {
  ensureStore(store);
  return (store.notes[String(date)] || {})[String(Number(slot))] || null;
}

/* ─────────────────────────── Дистанционни задачи ─────────────────────────── */
// kind: 'install' | 'maintenance' | 'report' | 'lock' | 'unlock' | 'grant' | 'train'
// status: 'pending' | 'approved' | 'running' | 'done' | 'failed' | 'rejected'
function addTask(store, { slot, kind, payload } = {}) {
  ensureStore(store);
  const t = { id: ++store.taskSeq, slot: slot == null ? null : Number(slot),
              kind: String(kind || ''), payload: payload || {}, status: 'pending', log: '' };
  store.tasks.push(t);
  return t;
}
function setTaskStatus(store, id, status, log) {
  ensureStore(store);
  const t = store.tasks.find(x => x.id === Number(id));
  if (!t) return { ok: false, error: 'no-such-task' };
  t.status = status;
  if (log != null) t.log = String(log);
  return { ok: true, task: t };
}
function tasksForSlot(store, slot, statuses) {
  ensureStore(store); slot = Number(slot);
  const set = statuses && statuses.length ? new Set(statuses) : null;
  return store.tasks.filter(t => t.slot === slot && (!set || set.has(t.status)));
}

/* ─────────────────────────── Контекст за заключване (§3) ───────────────────────────
 * Сглобява {prepaidActive, reservedNamed, installTask} за `shouldLock` по състоянието в `now`.
 * prepaidActive се подава (знае го клиентът — активна платена сесия). */
function lockContext(store, computer, now, opts) {
  ensureStore(store); opts = opts || {};
  if (!computer || computer.kind !== 'office') return { prepaidActive: false, reservedNamed: false, installTask: false };
  const slot = computer.slot;
  // Поименна резервация в момента ИЛИ записан курсист, чийто курс тече по график сега.
  const block = SCH.blockAt(store.schedule || SCH.DEFAULT_SCHEDULE, now, new Set(store.holidays || []));
  const trainingNow = !!block && (store.enrollments || []).some(e =>
    e.slot === slot && e.course === block.course && (e.endTs == null || e.endTs >= now));
  const reservedNamed = !!activeReservation(store, slot, now) || trainingNow;
  const installTask = tasksForSlot(store, slot, ['pending', 'approved', 'running'])
    .some(t => t.kind === 'install' || t.kind === 'maintenance');
  return { prepaidActive: !!opts.prepaidActive, reservedNamed, installTask, trainingNow };
}

module.exports = {
  ensureStore, registerComputer, renameComputer, assignComputer,
  shouldLock, lockContext,
  addReservation, cancelReservation, activeReservation, upcomingReservation, reservationWarning,
  setNote, getNote,
  addTask, setTaskStatus, tasksForSlot,
  DEFAULT_PRICELIST, currentPricelist, setPricelist, trainingHourPrice, laundryPrice, room3HourPrice, ps4Price, timePrice,
  TRAINING_PERIODS, trainingPeriod, trainingPeriodPrice,
  officeSlots, nextCourseSlot, enrollStudent, reassignEnrollment, removeEnrollment, enrollmentForSlot,
  groupActive, releaseEndedOffice, switchEnrollmentToHome, recordAnswer,
  recordPayment, report, reportByPeriod,
  HOUR_MS,
};
