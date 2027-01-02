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
  if (!c || c.admin) return { ok: false, error: 'no-such-computer' };
  if (store.computers.ADMIN && isFixed(c) && kind !== 'office') return { ok: false, error: 'office-only' };
  if (kind === 'office') {
    const occupied = new Set(Object.values(store.computers).filter(x => x.code !== code && x.kind === 'office' && !x.virtual).map(x => x.slot));
    let s = Number(slot);
    if (!Number.isInteger(s) || s < 1 || occupied.has(s)) {
      // авто-слот: най-малкият свободен номер ≥1 (без таван — важното е да е уникален)
      s = 1; while (occupied.has(s)) s++;
    }
    const v = Object.values(store.computers).find(x => x !== c && x.virtual && x.kind === 'office' && x.slot === s);
    if (v) return takePlace(store, code, v.code);
    c.kind = 'office'; c.slot = s; if (store.computers.ADMIN) c.seq = s;
  } else if (kind === 'home') {
    c.kind = 'home'; c.slot = null;
  } else if (kind === 'unassigned') {
    c.kind = 'unassigned'; c.slot = null;
  } else {
    return { ok: false, error: 'bad-kind' };
  }
  return { ok: true, computer: c };
}

/* ─────────────────────────── Местата в клуба ───────────────────────────
 * №1 е компютърът на администратора: никога не се заключва; може да се плати за него, но не е място за курсист. №1–7 са само офис.
 * Мястото съществува и преди компютърът да се свърже (virtual); свързаният компютър го заема. */
const FIXED = 7, CLUB_ID = 1000000;                       // записванията и курсовете на клуба са с номера от 1 000 000 нагоре, на Install-n-Learn — под него
const isFixed = (c) => !!c && c.kind === 'office' && c.slot >= 1 && c.slot <= FIXED;
function setupPlaces(store) {
  ensureStore(store); const C = store.computers, at = (n) => Object.values(C).find(c => c.kind === 'office' && Number(c.slot) === n);
  const was = at(1); if (was && !was.admin) { was.kind = 'unassigned'; was.slot = null; }
  if (!C.ADMIN) C.ADMIN = { code: 'ADMIN', seq: 1, name: '', host: '', kind: 'office', slot: 1, admin: true };
  for (let n = 2; n <= FIXED; n++) if (!at(n)) C['PC-' + n] = { code: 'PC-' + n, seq: n, name: '', host: '', kind: 'office', slot: n, virtual: true };
  if (was && !was.admin) assignComputer(store, was.code, 'office');
  store.nextSeq = Math.max(store.nextSeq, FIXED); store.enrollSeq = Math.max(store.enrollSeq, CLUB_ID); store.groupSeq = Math.max(store.groupSeq || 0, CLUB_ID);
  return store;
}
// Ново място, преди самият компютър да се е свързал: офис (№8 нагоре) или домашен.
function addComputer(store, { kind, name } = {}) {
  ensureStore(store); if (kind !== 'office' && kind !== 'home') return { ok: false, error: 'bad-kind' };
  let slot = null, seq;
  if (kind === 'office') { const used = new Set(Object.values(store.computers).filter(c => c.kind === 'office').map(c => Number(c.slot))); slot = FIXED + 1; while (used.has(slot)) slot++; seq = slot; } else seq = ++store.nextSeq;
  let n = seq; const pre = kind === 'office' ? 'PC-' : 'HOME-'; while (store.computers[pre + n]) n++;
  const c = store.computers[pre + n] = { code: pre + n, seq, name: String(name || '').trim().slice(0, 60), host: '', kind, slot, virtual: true };
  return { ok: true, computer: c };
}
// Свързан компютър заема обявено място (името и ползвателят му се запазват).
function takePlace(store, code, place) {
  const c = store.computers[code], v = store.computers[place];
  if (!c || c.virtual || c.admin || !v || !v.virtual) return { ok: false, error: 'no-such-computer' };
  delete store.computers[place]; Object.assign(c, { kind: v.kind, slot: v.slot, seq: v.seq, name: v.name || c.name, user: v.user || c.user });
  return { ok: true, computer: c };
}

// Двата компютъра в залата си сменят номерата: резервациите и курсистите са по номер и остават на мястото си.
function swapPlaces(store, code, other) {
  const a = store.computers[code], b = store.computers[other];
  if (!a || !b || a === b || [a, b].some(x => x.admin || x.virtual || x.kind !== 'office')) return { ok: false, error: 'no-such-computer' };
  [a.slot, b.slot] = [b.slot, a.slot]; [a.seq, b.seq] = [b.seq, a.seq]; return { ok: true, computer: a, other: b };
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
// Цени — от документите в docs/12-dokumenta (сом), 25.12.2026. Операторът може да ги редактира (store.pricelist).
// При нова наредба на цените v се увеличава: старите записани цени се пазят настрана и важат тези.
const DEFAULT_PRICELIST = {
  v: 3,
  laundry: { base: 150, repeat: 100, softener: 30, hot90: 50 },               // hot90: 90° или над 3 часа
  // Обучение: [на място, от вкъщи]; null = не се предлага.
  trainingPeriods: {
    programming: { m3: [null, 27600], m6: [null, 47200], y2: [182350, 160000] },
    english:     { m3: [null, 12400], m6: [null, 20000], y1: [70000, 40100] },
    italian:     { m3: [null, 25500], m6: [null, 48000], y1: [96000, 80000] },
    bulgarian:   { m3: [null, 75000], m6: [null, 110000], y1: [200000, 170000] },
    typing:      { m1: [10000, null] },
    ai:          { m1: [10500, 8400] },
    aiPlatformSetup: 3000,                                                     // само курсът по ИИ, на компютъра вкъщи
  },
  computerTime: { hour: 80, pack3: 200, pack5: 500, day: 700 },                // ден = до 10 часа
  appService: { easy: 100, medium: 200, heavy: 1000, veryHeavy: 2000, configure: 100 },   // инсталирането включва и настройване
  pcService: { windows: 500, linux: 700, assembly: 500, inspection: 300, callout: 500 },
  room3: {                                                                     // стая 3, по брой хора (p2 = 1–2)
    hour: { p2: 80, p3: 150, p4: 300, p5: 500, p6: 800 },
    evening: { p2: 200, p3: 400, p4: 500, p5: 500, p6: 700 },                  // 18–22
    holidayEvening: { p2: 1000, p3: 2000, p4: 2000, p5: 3500, p6: 5000 },      // 18–24, терасата с уредите за готвене е включена
    terrace: 500,                                                              // терасата с уредите в обикновена вечер, допълнително
  },
  ps5: { p1: 150, p2: 250, p3: 300, p4: 350, pack3h: 700, pack5h: 1000 },      // пакетите са общо за 2 души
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
function trainingPeriodPrice(pricelist, course, periodKey, place) {                     // трите курса по машинопис са на една цена
  const p = (((pricelist || DEFAULT_PRICELIST).trainingPeriods || {})[/^typing/.test(course) ? 'typing' : course] || {})[periodKey];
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

// PS5 на час по брой играчи; пакет 3 или 5 часа е само за 2 души, цената е обща (иначе null).
function ps5Price(pricelist, players, pack) {
  const p = (pricelist || DEFAULT_PRICELIST).ps5, n = Math.max(1, Math.min(4, Number(players) || 1));
  if (pack) return n === 2 ? p[Number(pack) === 5 ? 'pack5h' : 'pack3h'] : null;
  return byPeople(p, n, 1, 4);
}

// Друго плащане на място: пералня, печат, компютърни услуги или свободна сума. null = няма такава цена.
function payPrice(pricelist, o = {}) {
  const pl = pricelist || DEFAULT_PRICELIST, own = (t, k) => (Object.prototype.hasOwnProperty.call(t || {}, k) ? t[k] : null);
  if (o.item === 'laundry') return laundryPrice(pl, o);
  if (o.item === 'time') return Number(o.hours) >= 1 ? timePrice(pl, o.hours) : null;
  if (o.item === 'pcService') return Number(own(pl.pcService, o.type)) || null;
  if (o.item === 'other') return Number(o.amount) > 0 ? Math.round(Number(o.amount)) : null;
  if (o.item === 'printer') {
    const n = Math.floor(Number(o.pages)), t = own(pl.printer, o.type); if (!(n >= 1) || !t || typeof t !== 'object') return null;
    return Math.max(Number(pl.printer.minOrder) || 0, n * Number(n <= 20 ? t.t20 : n <= 100 ? t.t100 : t.more)) || null;
  }
  return null;
}

// Наем на компютър: най-големият побран пакет + останалите часове по единичната цена, но не повече от цял ден.
// Обикновени часове; пакетите (3 ч, 5 ч, цял ден) се избират отделно — виж PACKS.
function timePrice(pricelist, hours) { return Math.max(1, Math.floor(Number(hours) || 1)) * Number((pricelist || DEFAULT_PRICELIST).computerTime.hour); }

/* ─────────────────────────── Залата и отговорите на курсистите ─────────────────────────── */
// Слотовете на РЕАЛНО съществуващите офис машини (възходящо). Без фиктивни номера.
// №1 (администраторът) не е за курсове, но се дава под наем: withAdmin.
function officeSlots(store, withAdmin) {
  ensureStore(store);
  return Object.values(store.computers).filter(c => c.kind === 'office' && c.slot != null && (withAdmin || !c.admin))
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
    enroll: a.enroll || null, audio: a.audio || null, score: a.score || null, exam: !!a.exam, grade: null, note: '',
  };
  store.answers.push(rec);
  return rec;
}

/* ─────────────────────────── Счетоводство (САМО предплатено, Р5) ─────────────────────────── */
// Записва реално ПОСТЪПИЛА (предплатена) сума. Няма вземания/кредит/отложено.
function recordPayment(store, { ts, item, amount, slot, room, name, from, hours, ref } = {}) {
  ensureStore(store);
  const e = {
    ts: ts || Date.now(),
    item: String(item || 'other'),
    amount: Number(amount) || 0,
    slot: slot == null ? null : Number(slot),
    room: room == null ? null : String(room),
    name: name ? String(name) : null,
  };
  if (from) { e.from = Number(from); e.hours = Number(hours) || 0; }   // заетост: от кога и колко часа
  if (ref) e.ref = ref;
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
const ROOMS = { hall: { max: 1, hours: 10, open: 10 }, room3: { max: 6 }, ps5: { max: 4, open: 10 } };   // open: залата и PlayStation работят от 10
const ROOM_OPEN = 8, ROOM_CLOSE = 22, openHour = (room) => (ROOMS[room] || {}).open || ROOM_OPEN;                     // работно време; до 24 е само пакетът „празнична вечер“ за стаята за отдих
// Специалните празници от документ 3; Орозо Айт и Курман Айт се местят — администраторът ги въвежда (store.feasts).
const FEASTS = ['12-31', '01-01', '03-08', '03-21', '05-01', '05-05', '05-09', '08-31', '11-07', '11-08'];
const isFeast = (store, ts) => { const d = CRS.dateKey(new Date(ts)); return FEASTS.includes(d.slice(5)) || (store.feasts || []).includes(d); };
// Пакетите са отделно от обикновените часове: с твърда цена и твърдо време.
const PACKS = {
  pack3: { room: 'hall', hours: 3, price: (pl) => pl.computerTime.pack3 }, pack5: { room: 'hall', hours: 5, price: (pl) => pl.computerTime.pack5 }, day: { room: 'hall', hours: 10, price: (pl) => pl.computerTime.day },
  pack3h: { room: 'ps5', hours: 3, max: 2, price: (pl, n) => ps5Price(pl, n, 3) }, pack5h: { room: 'ps5', hours: 5, max: 2, price: (pl, n) => ps5Price(pl, n, 5) },
  evening: { room: 'room3', from: 18, to: 22, price: (pl, n) => byPeople(pl.room3.evening, n, 2, 6) }, eveningTerrace: { room: 'room3', from: 18, to: 22, price: (pl, n) => byPeople(pl.room3.evening, n, 2, 6) + (Number(pl.room3.terrace) || 0) },
  holidayEvening: { room: 'room3', from: 18, to: 24, feast: true, price: (pl, n) => byPeople(pl.room3.holidayEvening, n, 2, 6) },
};
// Обикновени часове, без пакет.
function roomPrice(pricelist, { room, people, hours } = {}) {
  const pl = pricelist || DEFAULT_PRICELIST, n = Number(people), h = Number(hours);
  return room === 'hall' ? timePrice(pl, h) : (room === 'ps5' ? ps5Price(pl, n) : room3HourPrice(pl, n)) * h;
}
const hourAt = (ts, h) => new Date(ts).setHours(h, 0, 0, 0);
// Докога е свободно от даден момент: следващото записване, курс или краят на работното време.
function freeUntil(store, room, slot, from, name, close) {
  const end = close || hourAt(from, ROOM_CLOSE); if (from >= end) return from;
  const all = [...roomList(store, room).filter(x => room !== 'hall' || (x.slot === slot && x.name !== name)), ...(room === 'hall' ? trainingsOn(store, slot, from, end) : [])].filter(x => overlaps(x, from, end));
  return Math.max(from, Math.min(end, ...all.map(x => x.fromTs)));
}
// Какво може да се плати от даден момент: обикновените часове отделно, пакетите отделно. Само каквото се побира.
// now = човекът е тук (вечерният пакет може да се плати и преди 18, и след като е започнал).
function offers(store, { room, slot, people, from, name, now, limitless } = {}) {
  ensureStore(store); const pl = currentPricelist(store), n = Number(people) || 1, hours = [], packs = []; slot = slot == null ? null : Number(slot);
  const until = limitless ? from + 10 * HOUR_MS : freeUntil(store, room, slot, from, name), max = Math.min(ROOMS[room].hours || 24, Math.floor((until - from) / HOUR_MS + 1e-6));
  for (let h = 1; h <= max; h++) hours.push({ hours: h, from, end: from + h * HOUR_MS, amount: roomPrice(pl, { room, people: n, hours: h }) });
  for (const key of Object.keys(PACKS)) {
    const P = PACKS[key]; if (P.room !== room || (P.max && n > P.max)) continue; let a = from, b;
    if (P.hours) { b = from + P.hours * HOUR_MS; if (b > until) continue; } else {
      if (!!P.feast !== isFeast(store, from)) continue;
      const s = hourAt(from, P.from); b = hourAt(from, P.to); if (now ? from > b - HOUR_MS : from !== s) continue; a = Math.max(s, from);
      if (freeUntil(store, room, slot, a, name, b) < b) continue;
    }
    const amount = Number(P.price(pl, n)) || 0; if (amount > 0) packs.push({ pack: key, hours: (b - a) / HOUR_MS, from: a, end: b, amount });
  }
  return { from, until, hours, packs };
}
const roomList = (store, room) => (room === 'hall' ? store.reservations : store.roomBookings.filter(b => b.room === room));
const overlaps = (x, from, to) => x.fromTs < to && from < x.fromTs + x.hours * HOUR_MS;
// Резервира се най-много AHEAD дни напред (всички услуги).
const AHEAD = 5, tooFar = (from, now) => { const d = new Date(now || Date.now()); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + AHEAD + 1); return from >= d.getTime(); };
// Часът на курсист в деня dk. Курс в клуба, който още събира хора, също пази часа си: от първия платил, все едно тръгва утре.
function lessonHour(store, e, dk) {
  const s = CRS.sessionOn(e, dk, store.holidays); if (s || e.place !== 'club' || e.groupStart || !e.from) return s;
  const c = CRS.calendar(e.course, e.period, CRS.addDays(CRS.dateKey(new Date()), 1), store.holidays);
  return c && c.dates.includes(dk) ? { fromTs: new Date(dk + 'T' + e.from + ':00').getTime(), toTs: new Date(dk + 'T' + e.to + ':00').getTime() } : null;
}
// Обученията, които заемат компютър `slot` в [from, to) на един ден — по датите и часа на всеки отделен курс.
function trainingsOn(store, slot, from, to) {
  ensureStore(store); const out = [], dk = CRS.dateKey(new Date(from));
  for (const e of store.enrollments) {
    const mine = e.slot != null && Number(e.slot) === Number(slot);
    if (!mine && e.place !== 'club') continue;                               // курс в клуба освобождава цялата зала за своя час още от първия платил
    const s = lessonHour(store, e, dk);
    if (s && s.fromTs < to && s.toTs > from) out.push({ kind: 'training', slot: Number(slot), name: mine ? e.name : '', whole: !mine, waiting: !e.go, course: e.course, due: mine ? e.due || 0 : 0, fromTs: s.fromTs, hours: (s.toTs - s.fromTs) / HOUR_MS });
  }
  return out.filter((x, i) => !x.whole || !out.some((y, k) => overlaps(y, x.fromTs, x.fromTs + x.hours * HOUR_MS) && (!y.whole || k < i)));
}
const currentIn = (store, room, now) => roomList(store, room).find(x => overlaps(x, now, now + 1)) || null;
// Откога стаята е свободна: сега или след края на поредните записвания, които вървят в момента.
function freeFrom(store, room, now) {
  let t = Math.floor((now || Date.now()) / 60000) * 60000, x;
  for (let i = 0; i < 50 && (x = roomList(store, room).find(b => overlaps(b, t, t + 60000))); i++) t = Math.ceil((x.fromTs + x.hours * HOUR_MS) / 60000) * 60000;
  return t;
}
/* ───────────── Перални ─────────────
 * Плаща се предварително, времето е предположение (по подразбиране 2 часа) и администраторът го коригира.
 * Който чака за същата пералня, се мести заедно с края на предишния. */
const washers = (store) => Math.max(1, Math.floor(Number(store.washers) || 2));
const washList = (store, machine) => (store.washes = store.washes || []).filter(w => w.machine === Number(machine) && !w.done).sort((a, b) => a.fromTs - b.fromTs);
const washMin = (m) => { m = Math.round(Number(m)); return m >= 1 && m <= 600 ? m * 60000 : 0; };
function washShift(store, machine, now) { let end = 0; for (const w of washList(store, machine)) { if (w.fromTs > now || end > w.fromTs) { const len = w.until - w.fromTs; w.fromTs = Math.max(end, now); w.until = w.fromTs + len; } end = w.until; } }
// Резервациите за пералня са при другите (roomBookings, room 'wash'); щом дойде часът, стават пране (washId).
const washBooked = (store, machine) => store.roomBookings.filter(b => b.room === 'wash' && b.machine === Number(machine) && !b.washId).sort((a, b) => a.fromTs - b.fromTs);
const washBusy = (store, machine, from, len, now, onlyBooked) => washBooked(store, machine).some(b => overlaps(b, from, from + len)) || (!onlyBooked && washList(store, machine).some(w => w.until > now && w.fromTs < from + len && from < w.until));
// Може ли сега пране от толкова минути: null = може.
function washCheck(store, { machine, minutes } = {}, now) {
  ensureStore(store); now = now || Date.now(); const last = washList(store, machine).pop();
  return washBusy(store, machine, last && last.until > now ? last.until : now, washMin(minutes), now, true) ? { ok: false, error: 'busy' } : null;
}
function quoteWash(store, o, now) {
  const machine = Number(o.machine), len = washMin(o.minutes), from = Number(o.fromTs), d = new Date(from), name = String(o.name || '').trim().slice(0, 80);
  if (!Number.isInteger(machine) || machine < 1 || machine > washers(store) || !name || !len) return { ok: false, error: 'bad-booking' };
  if (!(from > 0) || d.getMinutes() || d.getSeconds() || d.getMilliseconds() || d.getHours() < ROOM_OPEN || from + len > hourAt(from, ROOM_CLOSE)) return { ok: false, error: 'bad-time' };
  if (from <= now) return { ok: false, error: 'past' }; if (tooFar(from, now)) return { ok: false, error: 'far' };
  if (washBusy(store, machine, from, len, now)) return { ok: false, error: 'busy' };
  const amount = laundryPrice(currentPricelist(store), o); if (!(amount > 0)) return { ok: false, error: 'no-price' };
  return { ok: true, booking: { room: 'wash', machine, name, people: 1, note: String(o.note || '').trim().slice(0, 120), fromTs: from, hours: len / HOUR_MS, amount } };
}
function startBooked(store, now) {
  ensureStore(store); now = now || Date.now(); let n = 0;
  for (const b of store.roomBookings) {
    if (b.room !== 'wash' || b.washId || b.fromTs > now || b.fromTs + b.hours * HOUR_MS <= now) continue;
    const last = washList(store, b.machine).pop(), len = b.hours * HOUR_MS; let from = b.fromTs; if (last && last.until > now) from = Math.max(from, last.until); else if (last) last.done = true;
    b.washId = store.washSeq = (store.washSeq || 0) + 1; n++;
    store.washes.push({ id: b.washId, machine: b.machine, name: b.name, note: b.note || '', fromTs: from, until: from + len, done: false, booking: b.id });
  }
  return n;
}
function startWash(store, { machine, name, minutes, note } = {}, now) {
  ensureStore(store); now = now || Date.now(); machine = Number(machine); const len = washMin(minutes); name = String(name || '').trim().slice(0, 80);
  if (!Number.isInteger(machine) || machine < 1 || machine > washers(store) || !name || !len) return { ok: false, error: 'bad-booking' };
  const last = washList(store, machine).pop(); let from = now;
  if (washBusy(store, machine, last && last.until > now ? last.until : now, len, now, true)) return { ok: false, error: 'busy' };
  if (last && last.until > now) from = last.until; else if (last) last.done = true;   // времето му е минало и идва следващият
  const w = { id: (store.washSeq = (store.washSeq || 0) + 1), machine, name, note: String(note || '').slice(0, 120), fromTs: from, until: from + len, done: false };
  store.washes.push(w); return { ok: true, wash: w };
}
// Още колко минути от сега (и след като предположеното време е изтекло).
function setWash(store, { id, minutes } = {}, now) {
  ensureStore(store); now = now || Date.now(); const w = (store.washes || []).find(x => x.id === Number(id) && !x.done), len = washMin(minutes);
  if (!w || !len) return { ok: false, error: 'bad-time' };
  w.until = Math.max(now, w.fromTs) + len; washShift(store, w.machine, now); return { ok: true, wash: w };
}
function endWash(store, { id } = {}, now) {
  ensureStore(store); now = now || Date.now(); const w = (store.washes || []).find(x => x.id === Number(id) && !x.done); if (!w) return { ok: false, error: 'no-booking' };
  w.done = true; w.until = Math.min(w.until, now); washShift(store, w.machine, now); return { ok: true, wash: w };
}
function washState(store) { return Array.from({ length: washers(store) }, (_, i) => ({ machine: i + 1, next: washBooked(store, i + 1).find(b => b.fromTs > Date.now()) || null, list: washList(store, i + 1) })); }

/* ───────────── Сервиз: инсталиране и ремонт ─────────────
 * Работят хора (засега един, администраторът добавя още). Времето е предположение и се коригира.
 * Започнатата работа държи човека, докато не се маркира „приключено", дори времето да е изтекло; следващите се местят след нея. */
const workersOf = (store) => { if (!store.workers || !store.workers.length) { store.workers = [{ id: 1, name: '' }]; store.workerSeq = Math.max(1, store.workerSeq || 0); } return store.workers; };
const jobMin = (m) => { m = Math.round(Number(m)); return m >= 5 && m <= 60 * 24 * 30 ? m * 60000 : 0; };
const jobEnd = (j, now) => (j.fromTs <= now ? Math.max(j.until, now) : j.until);
function jobList(store, worker, now) {
  const list = (store.jobs = store.jobs || []).filter(j => j.worker === Number(worker) && !j.done).sort((a, b) => a.fromTs - b.fromTs || a.id - b.id); let end = 0;
  list.forEach((j, i) => {
    if (i || j.fromTs > now) { const from = Math.max(j.plan || 0, end, now); j.until += from - j.fromTs; j.fromTs = from; }
    end = jobEnd(j, now);
  });
  return list;
}
function jobStart(list, len, plan, now) {
  if (plan > now) return list.some(j => j.fromTs < plan + len && jobEnd(j, now) > plan) ? 0 : plan;
  let t = now; for (const j of list) if (j.fromTs < t + len && jobEnd(j, now) > t) t = jobEnd(j, now); return t;
}
function startJob(store, { worker, name, phone, what, device, minutes, fromTs, amount } = {}, now) {
  ensureStore(store); now = now || Date.now(); const len = jobMin(minutes), w = workersOf(store).find(x => x.id === Number(worker)); name = String(name || '').trim().slice(0, 80);
  if (!w || !len || !name) return { ok: false, error: 'bad-booking' };
  if (tooFar(Number(fromTs), now)) return { ok: false, error: 'far' };
  const plan = Number(fromTs) > now ? Number(fromTs) : 0, from = jobStart(jobList(store, w.id, now), len, plan, now); if (!from) return { ok: false, error: 'busy' };
  const j = { id: (store.jobSeq = (store.jobSeq || 0) + 1), worker: w.id, name, phone: String(phone || '').trim().slice(0, 40), what: String(what || ''), device: String(device || '').trim().slice(0, 160), plan, fromTs: from, until: from + len, amount: Number(amount) || 0, done: false };
  store.jobs.push(j); return { ok: true, job: j };
}
// minutes = още колко от сега (за незапочната: колко ще трае); worker = даване на друг човек.
// Поръчка за определен час с платена половина: същото правило — доплаща се до час преди часа, иначе пропада.
function payJob(store, { id, sum } = {}, now) {
  ensureStore(store); now = now || Date.now(); const j = (store.jobs || []).find(x => x.id === Number(id) && !x.done); if (!j) return { ok: false, error: 'no-booking' };
  if (!(j.due > 0) || Number(sum) !== j.due) return { ok: false, error: 'not-paid' }; if (!keeps(j.amount) && j.plan - DUE_MS <= now) return { ok: false, error: 'late' };
  recordPayment(store, { ts: now, item: jobItem(j.what), amount: j.due, name: j.name }); j.due = 0; return { ok: true, job: j };
}
function lapseJobs(store, now) {
  ensureStore(store); now = now || Date.now(); const out = (store.jobs || []).filter(j => j.due > 0 && !j.done && !keeps(j.amount) && j.plan - DUE_MS <= now);
  for (const j of out) (store.lapsed = store.lapsed || []).push({ room: 'service', id: j.id, name: j.name, what: j.what, fromTs: j.plan, paid: j.amount - j.due, due: j.due, lapsedAt: now });
  if (out.length) store.jobs = store.jobs.filter(j => !out.includes(j)); return out;
}
const jobItem = (what) => (what === 'app:configure' ? 'configure' : /^app:/.test(what) ? 'install' : 'pcService');
function setJob(store, { id, minutes, worker } = {}, now) {
  ensureStore(store); now = now || Date.now(); const j = (store.jobs || []).find(x => x.id === Number(id) && !x.done), len = jobMin(minutes);
  if (!j || !len || (worker != null && !workersOf(store).some(x => x.id === Number(worker)))) return { ok: false, error: 'bad-time' };
  jobList(store, j.worker, now);
  if (worker != null && Number(worker) !== j.worker) {
    const from = jobStart(jobList(store, worker, now), len, j.plan > now ? j.plan : 0, now); if (!from) return { ok: false, error: 'busy' };
    j.worker = Number(worker); j.fromTs = from; j.until = from + len;
  } else j.until = Math.max(now, j.fromTs) + len;
  jobList(store, j.worker, now); return { ok: true, job: j };
}
function endJob(store, { id } = {}, now) {
  ensureStore(store); now = now || Date.now(); const j = (store.jobs || []).find(x => x.id === Number(id) && !x.done); if (!j) return { ok: false, error: 'no-booking' };
  if (j.due > 0) return { ok: false, error: 'not-paid' };   // първо остатъкът
  j.done = true; j.doneAt = now; jobList(store, j.worker, now); return { ok: true, job: j };
}
function setWorker(store, { id, name, remove } = {}) {
  ensureStore(store); const W = workersOf(store), w = W.find(x => x.id === Number(id)); name = String(name || '').trim().slice(0, 60);
  if (id == null) { if (!name) return { ok: false, error: 'bad-booking' }; W.push({ id: (store.workerSeq = Math.max(store.workerSeq || 0, ...W.map(x => x.id)) + 1), name }); return { ok: true }; }
  if (!w) return { ok: false, error: 'bad-booking' };
  if (remove) { if (W.length < 2 || (store.jobs || []).some(j => j.worker === w.id && !j.done)) return { ok: false, error: 'has-jobs' }; store.workers = W.filter(x => x !== w); return { ok: true }; }
  if (!name) return { ok: false, error: 'bad-booking' }; w.name = name; return { ok: true };
}
function serviceState(store, now) {
  ensureStore(store); now = now || Date.now(); const W = workersOf(store).map((w, i) => ({ ...w, no: i + 1, list: jobList(store, w.id, now) }));
  return { workers: W, done: store.jobs.filter(j => j.done).sort((a, b) => b.doneAt - a.doneAt).slice(0, 15) };
}
// Цена на работата: от ценоразписа; ремонтът е по договаряне (сумата се въвежда).
function jobPrice(pricelist, { what, amount } = {}) {
  const [t, k] = String(what || '').split(':'), pl = pricelist || DEFAULT_PRICELIST;
  if (t === 'repair') return payPrice(pl, { item: 'other', amount });
  const tab = t === 'app' ? pl.appService : t === 'pc' ? pl.pcService : null; return tab && Object.prototype.hasOwnProperty.call(tab, k) ? Number(tab[k]) || null : null;
}

// Колко минути може да се удължи записването: до следващото за същата стая (компютър) или до затваряне.
function gapAfter(store, room, b) {
  const end = b.fromTs + b.hours * HOUR_MS, close = new Date(end - 1).setHours(ROOM_CLOSE, 0, 0, 0);
  const next = Math.min(close, ...roomList(store, room).filter(x => x !== b && x.slot === b.slot && x.fromTs >= end - 1000).map(x => x.fromTs)); return Math.max(0, Math.floor((next - end) / 60000));
}
// Човекът си тръгна по-рано: стаята се освобождава, платеното остава.
function endRoom(store, { room } = {}, now) {
  ensureStore(store); now = now || Date.now(); const b = room !== 'hall' && currentIn(store, room, now);
  if (!b) return { ok: false, error: 'no-booking' };
  b.paidHours = b.hours; b.hours = Math.max(1, Math.floor((now - b.fromTs) / 1000)) * 1000 / HOUR_MS;
  postEndedRooms(store, now + 1000); return { ok: true, booking: b };
}
// Проверка + цена, без да записва нищо. usedUntil = докога компютърът е платен от човека, който е на него сега.
// walkIn = човекът е тук и плаща сега: започва веднага (или щом си тръгне сегашният).
function quoteRoom(store, { room, slot, name, people, fromTs, hours, walkIn, pack } = {}, now, usedUntil) {
  ensureStore(store); now = now || Date.now(); if (room === 'wash') return quoteWash(store, arguments[1], now);
  if (walkIn && room !== 'hall') fromTs = Math.max(freeFrom(store, room, now), hourAt(now, openHour(room)));
  const b = { room: String(room || ''), name: String(name || '').trim().slice(0, 80), people: Number(people), fromTs: Number(fromTs), hours: Number(hours) };
  if (b.room === 'hall') { b.slot = Number(slot); b.people = 1; if (!officeSlots(store, true).includes(b.slot)) return { ok: false, error: 'bad-booking' }; }
  const R = Object.prototype.hasOwnProperty.call(ROOMS, b.room) ? ROOMS[b.room] : null, d = new Date(b.fromTs);
  if (!R || !b.name || !Number.isInteger(b.people) || b.people < 1 || b.people > R.max) return { ok: false, error: 'bad-booking' };
  if (!(b.fromTs > 0) || (!walkIn && d.getMinutes()) || d.getSeconds() || d.getMilliseconds() || d.getHours() < openHour(b.room)) return { ok: false, error: 'bad-time' };
  if (tooFar(b.fromTs, now)) return { ok: false, error: 'far' };
  if (pack) {
    const p = offers(store, { ...b, name: null, from: b.fromTs, now: walkIn }).packs.find(x => x.pack === pack); if (!p) return { ok: false, error: 'bad-time' };
    if (b.room === 'hall' && usedUntil > p.from) return { ok: false, error: 'busy' };
    return { ok: true, booking: { ...b, pack, fromTs: p.from, hours: p.hours, amount: p.amount } };
  }
  const end = b.fromTs + b.hours * HOUR_MS;
  if (!Number.isInteger(b.hours) || b.hours < 1 || b.hours > (R.hours || 24) || end > hourAt(b.fromTs, ROOM_CLOSE)) return { ok: false, error: 'bad-time' };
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
  // За по-късен час стига поне половината (deposit); остатъкът стои в due, докато се доплати. Който започва сега, плаща всичко.
  const total = q.booking.amount, dep = o.deposit == null ? total : Number(o.deposit);
  if (!halfOk(total, dep, q.booking.fromTs, now || Date.now())) return { ok: false, error: 'not-paid' };
  if (dep < total) q.booking.due = total - dep;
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
// Администраторът поправя записване (бъдещо или започнало): име, начало, край, цена и колко е платено. Застъпване с друг човек не се допуска.
// Влязлото вече в счетоводството се поправя само в Pupikes-Accounting. hold: остатък, който администраторът е оставил нарочно, не проваля записването.
function editBooking(store, { room, id, name, fromTs, endTs, amount, paid } = {}, now, usedUntil) {
  ensureStore(store); now = now || Date.now(); const b = roomList(store, String(room || '')).find(x => x.id === Number(id)); if (!b || b.posted) return { ok: false, error: 'no-booking' };
  name = String(name || '').trim().slice(0, 80); fromTs = Number(fromTs); endTs = Number(endTs); amount = Number(amount); paid = Number(paid); const len = endTs - fromTs;
  if (!name || ![amount, paid].every(Number.isInteger) || amount < 0 || amount > 1e6 || paid < 0 || paid > amount) return { ok: false, error: 'bad-sum' };
  if (!(fromTs > 0) || (fromTs % 60000 && fromTs !== b.fromTs) || (endTs % 60000 && Math.abs(endTs - b.fromTs - b.hours * HOUR_MS) >= 1000) || !(len >= 300000 && len <= 24 * HOUR_MS) || endTs <= now || tooFar(fromTs, now)) return { ok: false, error: 'bad-time' };
  const moved = fromTs !== b.fromTs || Math.abs(len - b.hours * HOUR_MS) >= 1000;
  if (moved && (roomList(store, b.slot != null ? 'hall' : b.room).some(x => x !== b && !x.posted && (b.slot == null || x.slot === b.slot) && (b.room !== 'wash' || x.machine === b.machine) && overlaps(x, fromTs, endTs))
    || (b.slot != null && (trainingsOn(store, b.slot, fromTs, endTs).length || (fromTs > now && usedUntil > fromTs)))
    || (b.room === 'wash' && (store.washes || []).some(w => !w.done && w.machine === b.machine && w.id !== b.washId && w.until > now && w.fromTs < endTs && fromTs < w.until)))) return { ok: false, error: 'busy' };
  const was = { name: b.name, fromTs: b.fromTs, hours: b.hours, amount: b.amount, paid: b.amount - (b.due || 0) };
  if (moved) { b.fromTs = fromTs; b.hours = len / HOUR_MS; delete b.pack; } b.name = name; b.amount = amount; b.due = amount - paid; if (b.due) b.hold = true; else { delete b.due; delete b.hold; }
  const w = b.washId && (store.washes || []).find(x => x.id === b.washId && !x.done); if (w) { w.name = name; if (moved) { w.fromTs = fromTs; w.until = endTs; } }
  return { ok: true, booking: b, was };
}
const unposted = (store) => [...store.reservations, ...store.roomBookings].filter(b => b.amount != null && !b.posted);
const bookRef = (b) => (b.slot != null ? 'hall' : b.room) + ':' + b.id + ':' + b.fromTs;
const bookEntry = (b) => ({ item: b.slot != null ? 'reservation' : b.room === 'wash' ? 'laundry' : b.room, slot: b.slot, room: b.slot != null || b.room === 'wash' ? null : b.room, name: b.name });
// Капаро: остатъкът се плаща най-късно час преди началото, иначе резервацията пропада и часът се освобождава.
const DUE_MS = HOUR_MS, BIG = 1000, keeps = (total) => Number(total) > BIG;
const halfOk = (total, dep, from, now) => dep === total || (dep >= Math.ceil(total / 2) && dep < total && (from == null || from - DUE_MS > now));
// Връщане на пазено капаро: отрицателен запис в същото перо, веднъж.
function refundLapsed(store, { room, id, fromTs } = {}, now) {
  ensureStore(store); const b = (store.lapsed || []).find(x => x.room === room && x.id === Number(id) && (x.fromTs || 0) === (Number(fromTs) || 0)); if (!b) return { ok: false, error: 'no-booking' };
  if (!b.refund || b.refunded || !(b.paid > 0)) return { ok: false, error: 'not-paid' };
  recordPayment(store, { ts: now || Date.now(), item: room === 'course' ? 'training:' + b.course : b.room, amount: -b.paid, name: b.name }).refund = true;
  b.refunded = now || Date.now(); return { ok: true, lapsed: b };
}
function payRest(store, { room, id, sum } = {}, now) {
  ensureStore(store); now = now || Date.now(); const b = roomList(store, room).find(x => x.id === Number(id)); if (!b || b.posted) return { ok: false, error: 'no-booking' };
  if (!(b.due > 0) || Number(sum) !== b.due) return { ok: false, error: 'not-paid' };
  if (!keeps(b.amount) && !b.hold && b.fromTs - DUE_MS <= now) return { ok: false, error: 'late' };
  b.due = 0; return { ok: true, booking: b };
}
// Пропадналите излизат от записванията (и по-стара версия вижда часа свободен) и остават в lapsed. Платеното капаро е приход.
// Общо правило за всички услуги: над BIG сом резервацията не пропада. Ако и след края не е доплатена, капарото се пази (refund) и може да се върне.
function lapseUnpaid(store, now) {
  ensureStore(store); now = now || Date.now(); const out = [...store.reservations, ...store.roomBookings].filter(b => b.due > 0 && !b.posted && !b.hold && (keeps(b.amount) ? b.fromTs + b.hours * HOUR_MS : b.fromTs - DUE_MS) <= now);
  for (const b of out) {
    const ref = bookRef(b); if (!store.ledger.some(e => e.ref === ref)) recordPayment(store, { ...bookEntry(b), ts: keeps(b.amount) ? b.fromTs + b.hours * HOUR_MS - 1 : b.fromTs - DUE_MS, amount: b.amount - b.due, ref }).lapsed = true;
    (store.lapsed = store.lapsed || []).push({ ...b, room: b.slot != null ? 'hall' : b.room, paid: b.amount - b.due, lapsedAt: now, ...(keeps(b.amount) ? { refund: true } : {}) });
  }
  if (out.length) { store.reservations = store.reservations.filter(b => !out.includes(b)); store.roomBookings = store.roomBookings.filter(b => !out.includes(b)); }
  return out;
}
// Минал час → в дневника, веднъж. Датата е денят на ползването (и когато свършва точно в полунощ).
function postEndedRooms(store, now) {
  ensureStore(store); now = now || Date.now();
  const done = unposted(store).filter(b => b.fromTs + b.hours * HOUR_MS <= now);
  for (const b of done) { const ref = bookRef(b); if (!store.ledger.some(e => e.ref === ref)) recordPayment(store, { ...bookEntry(b), from: b.fromTs, hours: b.hours, ref, ts: b.fromTs + b.hours * HOUR_MS - 1, amount: b.amount - (b.due || 0) }); b.posted = true; }
  return done;
}
const roomsPending = (store) => unposted(ensureStore(store)).reduce((s, b) => s + b.amount - (b.due || 0), 0);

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
  FIXED, CLUB_ID, isFixed, setupPlaces, addComputer, takePlace, swapPlaces, currentIn, freeFrom, endRoom, payPrice, gapAfter, startWash, setWash, endWash, washState, washCheck, payJob, lapseJobs, jobItem, startBooked, payRest, refundLapsed, lapseUnpaid, halfOk, keeps, DUE_MS, startJob, setJob, endJob, setWorker, serviceState, jobPrice,
  overlaps, trainingsOn, ROOMS, AHEAD, tooFar, openHour, ROOM_OPEN, ROOM_CLOSE, PACKS, isFeast, freeUntil, offers, roomPrice, quoteRoom, bookRoom, editBooking, cancelRoom, postEndedRooms, roomsPending,
  setNote, getNote,
  addTask, setTaskStatus, tasksForSlot, tasksForComputer,
  DEFAULT_PRICELIST, currentPricelist, setPricelist, laundryPrice, room3HourPrice, ps5Price, appServicePrice, timePrice,
  appInstallDir, appInstallMinFreeGB, driveOf, diskFreeGB,
  trainingPeriodPrice, courseNeedsClientAI,
  officeSlots, releaseEndedOffice, recordAnswer,
  recordPayment, report, reportByPeriod,
  HOUR_MS,
};
