/* Pupikes-Club-Manager — ЧИСТ домейн модел (без Electron, без fs) → тестваем headless.
 * Покрива: регистър на машини (офис/вкъщи), правилото за заключване (SPEC §3, Р5 — само
 * предплатено), ценоразпис (seed от docs/DATA-BISHKEK.md) и предплатен счетоводен дневник.
 * Мастерът и клиентът ползват тези чисти функции; персистенцията/UI са отгоре. */
'use strict';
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
  store.enrollments = store.enrollments || [];     // курсисти; водят се в shared/trainings.cjs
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
// Цени — от docs/Tsenorazpisi_Bishkek.odt (сом), 23.12.2026. Операторът може да ги редактира (store.pricelist).
// При нова наредба на цените v се увеличава: старите записани цени се пазят настрана и важат тези.
const DEFAULT_PRICELIST = {
  v: 2,
  laundry: { base: 150, repeat: 100, softener: 30, hot90: 50 },               // hot90: 90° или над 3 часа
  // Обучение: [на място, от вкъщи]; null = не се предлага.
  trainingPeriods: {
    programming: { m3: [null, 18600], m6: [null, 36200], y2: [182350, 136750] },
    english:     { m3: [null, 12400], m6: [null, 24150], y1: [94200, 47100] },
    italian:     { m3: [null, 12400], m6: [null, 24150], y1: [94200, 47100] },
    bulgarian:   { m3: [null, 37250], m6: [null, 72400], y1: [188400, 141300] },
    typing:      { m1: [10000, null] },
    ai:          { m1: [10500, 8400] },
    aiPlatformSetup: 3000,                                                     // само курсът по ИИ, на компютъра вкъщи
  },
  computerTime: { hour: 80, pack3: 200, pack5: 500, day: 800 },                // ден = до 10 часа
  appService: { easy: 100, medium: 200, heavy: 1000, veryHeavy: 2000, configure: 100 },   // инсталирането включва и настройване
  pcService: { windows: 500, linux: 700, assembly: 500, inspection: 300, callout: 500 },
  room3: {                                                                     // стая 3, по брой хора (p2 = 1–2)
    hour: { p2: 80, p3: 150, p4: 300, p5: 500, p6: 800 },
    evening: { p2: 200, p3: 400, p4: 500, p5: 500, p6: 700 },                  // 18–22
    holidayEvening: { p2: 1000, p3: 2000, p4: 2000, p5: 2500, p6: 5000 },      // 18–24
  },
  ps5: { p1: 200, p2: 300, p3: 400, p4: 400, pack3h: 400, pack5h: 600 },       // пакетите са на човек, до 2 души
  printer: { copy: { t20: 15, t100: 13, more: 10 }, print: { t20: 15, t100: 13, more: 10 }, scan: { t20: 10, t100: 8, more: 7 }, color: { t20: 30, t100: 27, more: 23 }, minOrder: 15 },
};

// Текущ ценоразпис (админ-зададен в store.pricelist, иначе seed DEFAULT_PRICELIST).
function currentPricelist(store) {
  ensureStore(store);
  if (store.pricelist && store.pricelist.v !== DEFAULT_PRICELIST.v) { store.pricelistOld = store.pricelist; store.pricelist = null; }
  return store.pricelist || DEFAULT_PRICELIST;
}
// Админът записва нов ценоразпис (цялата структура от UI).
function setPricelist(store, pl) { ensureStore(store); if (pl && typeof pl === 'object') store.pricelist = pl; return { ok: true, pricelist: store.pricelist }; }

// Цена за обучение по МЯСТО: 'onsite' = на място, 'home' = от вкъщи. null = не се предлага.
function trainingPeriodPrice(pricelist, course, periodKey, place) {
  const p = (((pricelist || DEFAULT_PRICELIST).trainingPeriods || {})[course] || {})[periodKey];
  return p ? p[place === 'home' ? 1 : 0] : null;
}

// Клиентски ИИ нужен ли е за курса? САМО за курса по „изкуствен интелект" — там смисълът е да се
// работи с ИИ инструменти. За останалите (програмиране/английски/български/машинопис) обучението
// се води без ИИ на клиента — сървърът праща уроците/задачите, а ИИ (ако трябва) е само на сървъра.
function courseNeedsClientAI(course) { return String(course || '').trim() === 'ai'; }

// Инсталиране по сложност: easy | medium | heavy | veryHeavy (по подразбиране medium), или настройка.
function appServicePrice(pricelist, kind, level) {
  const p = (pricelist || DEFAULT_PRICELIST).appService || {};
  return Number(kind === 'install' ? p[['easy', 'medium', 'heavy', 'veryHeavy'].includes(level) ? level : 'medium'] : p.configure) || 0;
}

function laundryPrice(pricelist, opts) {
  const p = (pricelist || DEFAULT_PRICELIST).laundry; opts = opts || {};
  return (opts.repeat ? p.repeat : p.base) + (opts.softener ? p.softener : 0) + (opts.hot90 ? p.hot90 : 0);
}

const byPeople = (table, n, lo, hi) => Number(table['p' + Math.max(lo, Math.min(hi, Number(n) || 1))]) || 0;
const room3HourPrice = (pricelist, people) => byPeople((pricelist || DEFAULT_PRICELIST).room3.hour, people, 2, 6);

// PS5 на час по брой играчи; пакет 3 или 5 часа е на човек и е само до 2 души (иначе null).
function ps5Price(pricelist, players, pack) {
  const p = (pricelist || DEFAULT_PRICELIST).ps5, n = Math.max(1, Math.min(4, Number(players) || 1));
  if (pack) return n <= 2 ? p[Number(pack) === 5 ? 'pack5h' : 'pack3h'] * n : null;
  return byPeople(p, n, 1, 4);
}

// Наем на компютър: най-големият побран пакет + останалите часове по единичната цена, но не повече от цял ден.
function timePrice(pricelist, hours) {
  const p = (pricelist || DEFAULT_PRICELIST).computerTime, h = Math.max(1, Math.floor(Number(hours) || 1));
  const sum = h >= 5 ? p.pack5 + (h - 5) * p.hour : h >= 3 ? p.pack3 + (h - 3) * p.hour : h * p.hour;
  return Math.min(sum, p.day);
}

/* ─────────────────────────── Залата и отговорите на курсистите ─────────────────────────── */
// Слотовете на РЕАЛНО съществуващите офис машини (възходящо). Без фиктивни номера.
function officeSlots(store) {
  ensureStore(store);
  return Object.values(store.computers).filter(c => c.kind === 'office' && c.slot != null)
    .map(c => Number(c.slot)).sort((a, b) => a - b);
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
    id: ++store.answerSeq, code: a.code || null, name: a.name || null, course: a.course || null,
    groupStart: a.groupStart || null, dateKey: a.dateKey || null,
    lessonNo: (a.lessonNo != null ? a.lessonNo : null), taskId: a.taskId || null,
    text: a.text || '', drawing: a.drawing || null, ts: a.ts || Date.now(),
  };
  store.answers.push(rec);
  return rec;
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
const ROOMS = { hall: { max: 1, hours: 10 }, room3: { max: 6 }, ps5: { max: 4 } };
const ROOM_OPEN = 8, ROOM_CLOSE = 24;                     // цели часове; вечер до 22, празнична вечер до 24 (DATA-BISHKEK §3)

// Цена за целия престой. Стая 3: 18–22 = вечер, 18–24 = празнична вечер, иначе на час. PS5: най-изгодните пакети.
function roomPrice(pricelist, { room, people, fromTs, hours } = {}) {
  const pl = pricelist || DEFAULT_PRICELIST, n = Number(people), h = Number(hours);
  if (room === 'hall') return timePrice(pl, h);
  if (room === 'ps5') {
    const best = [0];
    for (let i = 1; i <= h; i++) best[i] = Math.min(...[[1, 0], [3, 3], [5, 5]].filter(([k]) => k <= i && (k === 1 || n <= 2)).map(([k, pack]) => best[i - k] + ps5Price(pl, n, pack)));
    return best[h];
  }
  const evening = new Date(fromTs).getHours() === 18;
  if (evening && h === 4) return byPeople(pl.room3.evening, n, 2, 6);
  if (evening && h === 6) return byPeople(pl.room3.holidayEvening, n, 2, 6);
  return room3HourPrice(pl, n) * h;
}
const roomList = (store, room) => (room === 'hall' ? store.reservations : store.roomBookings.filter(b => b.room === room));
const overlaps = (x, from, to) => x.fromTs < to && from < x.fromTs + x.hours * HOUR_MS;
// Обученията, които заемат компютър `slot` в [from, to) на един ден — по датите и часа на всеки отделен курс.
function trainingsOn(store, slot, from, to) {
  ensureStore(store); const out = [], dk = CRS.dateKey(new Date(from));
  for (const e of store.enrollments) {
    if (e.slot == null || Number(e.slot) !== Number(slot)) continue;
    const s = CRS.sessionOn(e, dk, store.holidays);
    if (s && s.fromTs < to && s.toTs > from) out.push({ kind: 'training', slot: Number(slot), name: e.name, course: e.course, fromTs: s.fromTs, hours: (s.toTs - s.fromTs) / HOUR_MS });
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
  const amount = roomPrice(currentPricelist(store), b);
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
  const trainingNow = (store.enrollments || []).some(e => {
    const s = e.go !== false && Number(e.slot) === Number(slot) && e.slot != null && CRS.sessionOn(e, CRS.dateKey(new Date(now)), store.holidays);
    return !!s && now >= s.fromTs && now < s.toTs;
  });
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
  DEFAULT_PRICELIST, currentPricelist, setPricelist, laundryPrice, room3HourPrice, ps5Price, appServicePrice, timePrice,
  appInstallDir, appInstallMinFreeGB, driveOf, diskFreeGB,
  trainingPeriodPrice, courseNeedsClientAI,
  officeSlots, releaseEndedOffice, recordAnswer,
  recordPayment, report, reportByPeriod,
  HOUR_MS,
};
