/* Pupikes-Club-Manager — ЧИСТ домейн модел (без Electron, без fs) → тестваем headless.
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
  store.reservations = store.reservations || [];   // [{id,slot,name,fromTs,hours,amount,posted}]
  store.roomBookings = store.roomBookings || [];   // [{id,room,name,people,fromTs,hours,amount,posted}]
  store.roomSeq = store.roomSeq || 0;
  store.notes = store.notes || {};                 // {date:{slot:text}}
  store.tasks = store.tasks || [];                 // [{id,slot,kind,payload,status,log}]
  store.taskSeq = store.taskSeq || 0;
  store.resSeq = store.resSeq || 0;
  store.enrollments = store.enrollments || [];     // [{id,name,course,period,slot,groupStart,ts,endTs}]
  store.enrollSeq = store.enrollSeq || 0;
  store.answers = store.answers || [];             // [{id,code,course,groupStart,dateKey,lessonNo,taskId,text,drawing,ts}]
  store.answerSeq = store.answerSeq || 0;
  store.appInstall = store.appInstall || { dir: 'D:\\Apps', minFreeGB: 2 }; // папка по подр. (D:) + мин. свободно
  return store;
}

// Папка по подразбиране за инсталиране на клиентски приложения (конфигуриуема; по подр. D:\Apps).
function appInstallDir(store) {
  const a = (store || {}).appInstall || {};
  return a.dir || 'D:\\Apps';
}
function appInstallMinFreeGB(store) {
  const a = (store || {}).appInstall || {};
  return a.minFreeGB != null ? Number(a.minFreeGB) : 2;
}
// Буквата на диска от път (напр. "D:\\Apps" → "D:"); null ако не е локален път с буква.
function driveOf(dir) {
  const m = /^([A-Za-z]):/.exec(String(dir || ''));
  return m ? (m[1].toUpperCase() + ':') : null;
}
// Свободни ГБ на даден диск по докладваните от клиента дискове; null ако не е известен.
function diskFreeGB(disks, drive) {
  if (!Array.isArray(disks) || !drive) return null;
  const d = disks.find(x => String(x.drive || '').toUpperCase().replace(/\\$/, '') === String(drive).toUpperCase().replace(/\\$/, ''));
  return d ? Number(d.freeGB) : null;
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
// Цени — от docs/Tsenorazpisi_Bishkek.pdf (сом). Админът може да ги редактира (store.pricelist).
const DEFAULT_PRICELIST = {
  laundry: { base: 150, ownDetergent: 200, softener: 30, extraRinse: 30, hot90: 50 },
  // Обучение по ПЕРИОД: [на място, от вкъщи] за всеки курс/период. null = не се предлага
  // (напр. машинопис е САМО на място). 1ч = единично занятие извън курса.
  trainingPeriods: {
    programming: { hour: [2000, 1800], m1: [8650, 6500], m3: [24850, 18600], m6: [48250, 36200], y1: [94200, 70650], y1m3: [117550, 88200], y1m6: [139700, 104750], y2: [182350, 136750] },
    english:     { hour: [500, 400], m1: [8500, 4250], m3: [24850, 12400], m6: [48250, 24150], y1: [94200, 47100] },
    bulgarian:   { hour: [2000, 1800], m1: [17050, 12800], m3: [49650, 37250], m6: [96500, 72400], y1: [188400, 141300] },
    typing:      { hour: [1000, null], m1: [10000, null] },     // само на място
    ai:          { hour: [1000, 800], m1: [10500, 8400] },
    aiPlatformSetup: 3000,     // еднократно на курсист (ИИ-платформата) — отделно от цената
  },
  // Наем на офис компютър — ПАКЕТИ: 1ч, пакет 3ч, пакет 5ч, цял ден (до 8ч).
  computerTime: { hour: 150, pack3: 400, pack5: 600, day: 900 },
  // Подготовка (инсталиране на програми) по сложност.
  appService: { install: 200, configure: 100 },
  room3: { perExtra: 200, eveningFirst2: 700, holidayEveningFirst2: 1000 }, // стая за отдих №3 (на час)
  ps5: { perPlayer: 100, pack3h: 280, pack5h: 450 },           // 100/играч; пакети на играч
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
  { key: 'm6',   label: 'половин година', months: 6 },
  { key: 'y1',   label: '1 година', months: 12 },
  { key: 'y1m3', label: '1 година и 3 месеца', months: 15 },
  { key: 'y1m6', label: '1 година и половина', months: 18 },
  { key: 'y2',   label: '2 години', months: 24 },
];
function trainingPeriod(key) { return TRAINING_PERIODS.find(p => p.key === key) || null; }

// Цена за период обучение по МЯСТО: place 'onsite' = на място, 'home' = от вкъщи. Ако „вкъщи" не се
// предлага (напр. машинопис) → пада към цената „на място". null = периодът липсва за този курс.
function trainingPeriodPrice(pricelist, course, periodKey, place) {
  const tp = ((pricelist || DEFAULT_PRICELIST).trainingPeriods || {})[course];
  if (!tp || !tp[periodKey]) return null;
  const idx = place === 'home' ? 1 : 0;
  const v = tp[periodKey][idx];
  return (v == null ? tp[periodKey][0] : v);
}

// (съвместимост) Цена за 1 час единично занятие извън курса, по място; kind се игнорира.
function trainingHourPrice(pricelist, course, kind, place) {
  return trainingPeriodPrice(pricelist, course, 'hour', place);
}

// Клиентски ИИ нужен ли е за курса? САМО за курса по „изкуствен интелект" — там смисълът е да се
// работи с ИИ инструменти. За останалите (програмиране/английски/български/машинопис) обучението
// се води без ИИ на клиента — сървърът праща уроците/задачите, а ИИ (ако трябва) е само на сървъра.
function courseNeedsClientAI(course) { return String(course || '').trim() === 'ai'; }

// Цена на подготовка (инсталиране) по сложност: easy|medium|heavy|veryHeavy.
// Услуга върху приложение: инсталация (по подр. 200) или настройка/поддръжка (по подр. 100).
function appServicePrice(pricelist, kind) {
  const p = (pricelist || DEFAULT_PRICELIST).appService || {};
  const k = (kind === 'configure' || kind === 'maintenance') ? 'configure' : 'install';
  return p[k] != null ? p[k] : 0;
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

// PS5 — на час: 100/играч (1–4). Пакети: 3ч 280/играч, 5ч 450/играч (pack = 3 или 5).
function ps5Price(pricelist, players, pack) {
  const p = (pricelist || DEFAULT_PRICELIST).ps5;
  const n = Math.max(1, Math.min(4, Number(players) || 1));
  if (Number(pack) === 3) return p.pack3h * n;
  if (Number(pack) === 5) return p.pack5h * n;
  return p.perPlayer * n;
}

// Наем на офис компютър — ПАКЕТИ: 1ч=150, 3ч=400, 5ч=600, ден(≥8ч)=900; 2ч=2×150; 4ч→пакет 3ч.
function timePrice(pricelist, hours) {
  const p = (pricelist || DEFAULT_PRICELIST).computerTime;
  const h = Math.max(1, Math.floor(Number(hours) || 1));
  if (h >= 8) return p.day;
  if (h >= 5) return p.pack5;
  if (h >= 3) return p.pack3;
  return p.hour * h;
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
  // Място за цената: офис (има слот) = „на място"; домашно = „от вкъщи".
  const place = (sl != null) ? 'onsite' : 'home';
  const amount = trainingPeriodPrice(pricelist, course, per.key, place) || 0;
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
function addReservation(store, { slot, name, fromTs, hours, amount } = {}) {
  ensureStore(store);
  const r = { id: ++store.resSeq, slot: Number(slot), name: String(name || '').trim(),
              fromTs: Number(fromTs) || 0, hours: Math.max(1, Math.floor(Number(hours) || 1)) };
  if (!r.slot || !r.name || !r.fromTs) return { ok: false, error: 'bad-reservation' };
  if (amount != null) Object.assign(r, { amount: Number(amount) || 0, posted: false });   // платено; в дневника влиза след часа
  store.reservations.push(r);
  return { ok: true, reservation: r };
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

/* ─────────────────────────── Компютърна зала и стаи: предварително записване с предплащане ───────────────────────────
 * Записва се само платен час. Парите влизат в счетоводния дневник, след като часът мине (postEndedRooms).
 * Залата (hall) пази записванията в store.reservations — по тях компютърът знае да не се заключва; стаите са в roomBookings. */
const ROOMS = { hall: { max: 1, hours: 8 }, room3: { max: 6 }, ps5: { max: 4 } };
const ROOM_OPEN = 8, ROOM_CLOSE = 24;                     // цели часове; вечер до 22, празнична вечер до 24 (DATA-BISHKEK §3)

// Цена за целия престой. Стая 3: 18–22 = вечер, 18–24 = празнична вечер, иначе на час. PS5: най-изгодните пакети.
function roomPrice(pricelist, { room, people, fromTs, hours } = {}) {
  const pl = pricelist || DEFAULT_PRICELIST, n = Number(people), h = Number(hours);
  if (room === 'hall') return timePrice(pl, h);
  if (room === 'ps5') {
    const best = [0];
    for (let i = 1; i <= h; i++) best[i] = Math.min(...[[1, 0], [3, 3], [5, 5]].filter(([k]) => k <= i).map(([k, pack]) => best[i - k] + ps5Price(pl, n, pack)));
    return best[h];
  }
  const groups = Math.max(1, n - 1), evening = new Date(fromTs).getHours() === 18;
  if (evening && h === 4) return pl.room3.eveningFirst2 * groups;
  if (evening && h === 6) return pl.room3.holidayEveningFirst2 * groups;
  return room3HourPrice(pl, n) * h;
}
const roomList = (store, room) => (room === 'hall' ? store.reservations : store.roomBookings.filter(b => b.room === room));
const overlaps = (x, from, to) => x.fromTs < to && from < x.fromTs + x.hours * HOUR_MS;
// Обученията, които заемат компютър `slot` в [from, to) на един ден (платен курс, чиято група е започнала).
function trainingsOn(store, slot, from, to) {
  ensureStore(store); const out = [];
  for (const b of SCH.blocksForDate(store.schedule || SCH.DEFAULT_SCHEDULE, from, new Set(store.holidays || []))) {
    if (b.fromTs >= to || b.toTs <= from) continue;
    for (const e of store.enrollments) if (e.slot === Number(slot) && e.course === b.course && (e.endTs == null || e.endTs >= b.fromTs) && (!e.groupStart || new Date(e.groupStart + 'T00:00:00').getTime() <= b.fromTs))
      out.push({ kind: 'training', slot: Number(slot), name: e.name, course: e.course, fromTs: b.fromTs, hours: (b.toTs - b.fromTs) / HOUR_MS });
  }
  return out;
}
// Проверка + цена, без да записва нищо. usedUntil = докога компютърът е платен от човека, който е на него сега.
function quoteRoom(store, { room, slot, name, people, fromTs, hours } = {}, now, usedUntil) {
  ensureStore(store); now = now || Date.now();
  const b = { room: String(room || ''), name: String(name || '').trim().slice(0, 80), people: Number(people), fromTs: Number(fromTs), hours: Number(hours) };
  if (b.room === 'hall') { b.slot = Number(slot); b.people = 1; if (!officeSlots(store).includes(b.slot)) return { ok: false, error: 'bad-booking' }; }
  const R = Object.prototype.hasOwnProperty.call(ROOMS, b.room) ? ROOMS[b.room] : null, d = new Date(b.fromTs), end = b.fromTs + b.hours * HOUR_MS;
  if (!R || !b.name || !Number.isInteger(b.people) || b.people < 1 || b.people > R.max) return { ok: false, error: 'bad-booking' };
  if (!Number.isInteger(b.hours) || b.hours < 1 || b.hours > (R.hours || 24) || !(b.fromTs > 0) || d.getMinutes() || d.getSeconds() || d.getMilliseconds()
    || d.getHours() < ROOM_OPEN || d.getHours() + b.hours > ROOM_CLOSE) return { ok: false, error: 'bad-time' };
  if (b.fromTs + HOUR_MS <= now) return { ok: false, error: 'past' };
  if (roomList(store, b.room).some(x => (b.room !== 'hall' || x.slot === b.slot) && overlaps(x, b.fromTs, end))
    || (b.room === 'hall' && (trainingsOn(store, b.slot, b.fromTs, end).length || usedUntil > b.fromTs))) return { ok: false, error: 'busy' };
  const amount = roomPrice(store.pricelist, b);
  if (!(amount > 0)) return { ok: false, error: 'no-price' };
  return { ok: true, booking: { ...b, amount } };
}
// amount = сумата, която операторът е видял и взел; ако цената междувременно е сменена → отказ.
function bookRoom(store, o = {}, now, usedUntil) {
  const q = quoteRoom(store, o, now, usedUntil); if (!q.ok) return q;
  if (o.paid !== true || Number(o.amount) !== q.booking.amount) return { ok: false, error: 'not-paid' };
  const hall = q.booking.room === 'hall', b = { id: hall ? ++store.resSeq : ++store.roomSeq, ...q.booking, posted: false };
  (hall ? store.reservations : store.roomBookings).push(b);
  return { ok: true, booking: b };
}
// Отмяна само преди началото (сумата се връща на човека; в счетоводството още не е влизала).
function cancelRoom(store, { room, id } = {}, now) {
  ensureStore(store);
  const b = roomList(store, room).find(x => x.id === Number(id));
  if (!b) return { ok: false, error: 'no-booking' };
  if (b.posted || b.fromTs <= (now || Date.now())) return { ok: false, error: 'started' };
  const k = room === 'hall' ? 'reservations' : 'roomBookings';
  store[k] = store[k].filter(x => x !== b);
  return { ok: true, booking: b };
}
const unposted = (store) => [...store.reservations, ...store.roomBookings].filter(b => b.amount != null && !b.posted);
// Минал час → в дневника, веднъж. Датата е денят на ползването (и когато свършва точно в полунощ).
function postEndedRooms(store, now) {
  ensureStore(store); now = now || Date.now();
  const done = unposted(store).filter(b => b.fromTs + b.hours * HOUR_MS <= now);
  for (const b of done) { recordPayment(store, { ts: b.fromTs + b.hours * HOUR_MS - 1, item: b.slot != null ? 'reservation' : b.room, amount: b.amount, slot: b.slot, room: b.slot != null ? null : b.room, name: b.name }); b.posted = true; }
  return done;
}
const roomsPending = (store) => unposted(ensureStore(store)).reduce((s, b) => s + b.amount, 0);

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
// code = задача за точно този компютър (Install-n-Learn: курсистите нямат офис място)
function addTask(store, { slot, code, kind, payload } = {}) {
  ensureStore(store);
  const t = { id: ++store.taskSeq, slot: slot == null ? null : Number(slot),
              kind: String(kind || ''), payload: payload || {}, status: 'pending', log: '' };
  if (code) t.code = String(code);
  store.tasks.push(t);
  return t;
}
function setTaskStatus(store, id, status, log) {
  ensureStore(store);
  const t = store.tasks.find(x => x.id === Number(id));
  if (!t) return { ok: false, error: 'no-such-task' };
  t.status = status; t.at = Date.now();
  if (log != null) t.log = String(log);
  return { ok: true, task: t };
}
function tasksForSlot(store, slot, statuses) {
  ensureStore(store); slot = Number(slot);
  const set = statuses && statuses.length ? new Set(statuses) : null;
  return store.tasks.filter(t => t.slot === slot && (!set || set.has(t.status)));
}

function tasksForComputer(store, c, statuses) {
  ensureStore(store);
  return store.tasks.filter(t => (t.code ? t.code === c.code : c.kind === 'office' && t.slot === c.slot) && statuses.includes(t.status));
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
  addReservation, activeReservation, upcomingReservation, reservationWarning,
  overlaps, trainingsOn, ROOMS, ROOM_OPEN, ROOM_CLOSE, roomPrice, quoteRoom, bookRoom, cancelRoom, postEndedRooms, roomsPending,
  setNote, getNote,
  addTask, setTaskStatus, tasksForSlot, tasksForComputer,
  DEFAULT_PRICELIST, currentPricelist, setPricelist, trainingHourPrice, laundryPrice, room3HourPrice, ps5Price, appServicePrice, timePrice,
  appInstallDir, appInstallMinFreeGB, driveOf, diskFreeGB,
  TRAINING_PERIODS, trainingPeriod, trainingPeriodPrice, courseNeedsClientAI,
  officeSlots, nextCourseSlot, enrollStudent, reassignEnrollment, removeEnrollment, enrollmentForSlot,
  groupActive, releaseEndedOffice, switchEnrollmentToHome, recordAnswer,
  recordPayment, report, reportByPeriod,
  HOUR_MS,
};
