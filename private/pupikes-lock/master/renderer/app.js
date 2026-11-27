'use strict';
/* Мастер интерфейс. Работи и при липсващ window.api (за статичен преглед/снимка). */

const $ = s => document.querySelector(s);
const STNAME = { active: 'активен', expired: 'заключен', waiting: 'чака активиране', unlocked: 'отключен (с ключ)', offline: 'офлайн' };
const KIND = { unassigned: 'незададен', office: 'офис', home: 'домашен' };
const COURSES = [['programming', 'програмиране'], ['english', 'английски'], ['bulgarian', 'български'], ['typing', 'машинопис']];
const COURSE_BG = Object.fromEntries(COURSES);
const PERIODS = [['hour', '1 час'], ['m1', '1 месец'], ['m3', '3 месеца'], ['y1', '1 година'], ['y1m3', '1 година и 3 месеца'], ['y1m6', '1 година и половина'], ['y2', '2 години']];
const PERIOD_BG = Object.fromEntries(PERIODS);

function fmt(sec) {
  if (sec == null) return '—';
  if (sec < 0) return '∞ (с ключ)';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}
function cmd(payload) { if (window.api) window.api.cmd(payload); }

/* ── Модален диалог (Electron НЕ поддържа window.prompt/confirm) ── */
function uiForm(title, fields) {
  return new Promise(resolve => {
    const m = $('#modal'), body = $('#modal-body');
    $('#modal-title').textContent = title; body.innerHTML = '';
    const inputs = {};
    for (const f of fields) {
      const lab = document.createElement('label'); lab.className = 'modal-field'; lab.textContent = f.label || f.key;
      let el;
      if (f.type === 'select') {
        el = document.createElement('select');
        for (const o of f.options) { const op = document.createElement('option'); op.value = o.value; op.textContent = o.label; el.appendChild(op); }
        el.value = f.value != null ? f.value : (f.options[0] && f.options[0].value);
      } else {
        el = document.createElement('input'); el.type = f.type || 'text';
        if (f.value != null) el.value = f.value; if (f.placeholder) el.placeholder = f.placeholder;
        if (f.min != null) el.min = f.min; if (f.max != null) el.max = f.max;
      }
      lab.appendChild(el); body.appendChild(lab); inputs[f.key] = el;
    }
    m.style.display = 'flex';
    const first = body.querySelector('input,select'); if (first) setTimeout(() => first.focus(), 30);
    const done = (val) => { m.style.display = 'none'; $('#modal-ok').onclick = null; $('#modal-cancel').onclick = null; resolve(val); };
    $('#modal-ok').onclick = () => { const out = {}; for (const k in inputs) out[k] = inputs[k].value; done(out); };
    $('#modal-cancel').onclick = () => done(null);
    body.onkeydown = (e) => { if (e.key === 'Enter' && e.target.tagName !== 'SELECT') $('#modal-ok').click(); if (e.key === 'Escape') $('#modal-cancel').click(); };
  });
}
async function uiPrompt(label, def) { const r = await uiForm(label, [{ key: 'v', label, value: def }]); return r ? r.v : null; }
async function uiConfirm(msg) { const r = await uiForm(msg, []); return r !== null; }

// ── Недеструктивен рендер: редът се гради ВЕДНЪЖ, после се обновява на място,
//    без да руши полето, което редактираш (иначе написаното се триеше). ──
const rowCache = {};
function setIfNotFocused(input, val) { if (document.activeElement !== input) input.value = val; }

function buildRow(code) {
  const R = { code, c: null };
  const tr = document.createElement('tr'); R.tr = tr;

  // № — пореден номер (редактируем, отделно от името)
  const tdNum = document.createElement('td');
  R.numInput = document.createElement('input'); R.numInput.type = 'number'; R.numInput.title = 'пореден номер';
  const nrn = document.createElement('button'); nrn.className = 'rn'; nrn.textContent = '⟳';
  const numBox = document.createElement('div'); numBox.className = 'seqcell'; numBox.append(R.numInput, nrn);
  const doSeq = () => cmd({ action: 'setSeq', code: R.code, value: Number(R.numInput.value) });
  nrn.onclick = doSeq; R.numInput.addEventListener('keydown', e => { if (e.key === 'Enter') { doSeq(); R.numInput.blur(); } });
  tdNum.appendChild(numBox);

  // Ползвател — човекът, който ползва машината (редактируем)
  const tdUser = document.createElement('td');
  R.userInput = document.createElement('input'); R.userInput.type = 'text'; R.userInput.placeholder = 'ползвател'; R.userInput.title = 'име на ползвателя (кой ползва машината)';
  const urn = document.createElement('button'); urn.className = 'rn'; urn.textContent = '⟳';
  const userBox = document.createElement('div'); userBox.className = 'seqcell'; userBox.append(R.userInput, urn);
  const doUser = () => cmd({ action: 'setUser', code: R.code, name: R.userInput.value.trim() });
  urn.onclick = doUser; R.userInput.addEventListener('keydown', e => { if (e.key === 'Enter') { doUser(); R.userInput.blur(); } });
  tdUser.appendChild(userBox);

  R.tdCode = document.createElement('td'); R.tdCode.className = 'code';

  // Машина — ИМЕТО на машината (по подр. hostname, напр. ai-agent13), редактируемо
  const tdMachine = document.createElement('td');
  R.nameInput = document.createElement('input'); R.nameInput.type = 'text'; R.nameInput.placeholder = 'име на машината'; R.nameInput.title = 'име на машината (напр. ai-agent13) — редактируемо';
  const rn = document.createElement('button'); rn.className = 'rn'; rn.textContent = '⟳';
  const nameBox = document.createElement('div'); nameBox.className = 'seqcell'; nameBox.append(R.nameInput, rn);
  const doRename = () => { const v = R.nameInput.value.trim(); if (v) cmd({ action: 'rename', code: R.code, value: v }); };
  rn.onclick = doRename; R.nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') { doRename(); R.nameInput.blur(); } });
  tdMachine.appendChild(nameBox);
  R.tdMachine = tdMachine; R.tdUser = tdUser;

  // Тип
  const tdType = document.createElement('td');
  R.sel = document.createElement('select');
  R.sel.onchange = () => { if (R.sel.value !== 'unassigned') cmd({ action: 'assign', code: R.code, kind: R.sel.value }); };
  tdType.appendChild(R.sel);

  R.tdSt = document.createElement('td');
  R.tdRem = document.createElement('td'); R.tdRem.className = 'remain';

  // Часове + Купи
  const tdHours = document.createElement('td');
  R.hoursInput = document.createElement('input'); R.hoursInput.type = 'number'; R.hoursInput.min = 1; R.hoursInput.max = 4; R.hoursInput.step = 1; R.hoursInput.value = 1; R.hoursInput.title = 'часове (1–4)';
  const buy = document.createElement('button'); buy.className = 'p give'; buy.textContent = 'Купи';
  buy.onclick = () => cmd({ action: 'buyTime', code: R.code, hours: Number(R.hoursInput.value), name: (R.c && R.c.user) || '' });
  const hoursBox = document.createElement('div'); hoursBox.className = 'hours'; hoursBox.append(R.hoursInput, buy);
  tdHours.appendChild(hoursBox);

  R.tdActions = document.createElement('td');
  tr.append(tdNum, tdUser, R.tdCode, tdMachine, tdType, R.tdSt, R.tdRem, tdHours, R.tdActions);
  return R;
}

function updateRow(R, c) {
  R.c = c;
  setIfNotFocused(R.numInput, c.seq ?? '');
  setIfNotFocused(R.userInput, c.user || '');
  // име на машината: ако не е зададено — показва hostname (напр. ai-agent13), но е редактируемо
  setIfNotFocused(R.nameInput, (c.name && c.name !== String(c.seq)) ? c.name : (c.host || ''));
  R.tdCode.textContent = c.code;
  if (document.activeElement !== R.sel) {
    const opts = [['home', 'домашен'], ['office', 'офис']];
    if (c.kind !== 'home' && c.kind !== 'office') opts.unshift(['unassigned', '— избери —']);
    const want = opts.map(o => o[0]).join(',');
    if (R.sel.__opts !== want) { R.sel.innerHTML = ''; for (const [v, l] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = l; R.sel.appendChild(o); } R.sel.__opts = want; }
    R.sel.value = c.kind;
  }
  R.tdSt.innerHTML = '<span class="st ' + c.status + '"><span class="dot"></span>' + (STNAME[c.status] || c.status) + '</span>';
  R.tdRem.textContent = fmt(c.remainingSec);
  fillActions(R.tdActions, c);
}

function trainCmd(c) {
  return async () => {
    const topic = await uiPrompt('Тема на урока (празно = примерен урок)', '');
    if (topic === null) return;
    let course, items;
    if (topic) {
      course = topic;
      items = [{ type: 'text', content: topic + '\n\nПрочети и отговори в полето долу.' },
               { type: 'task', taskId: 't' + Date.now(), content: 'Отговори на въпроса по темата „' + topic + '“.' }];
    } else {
      course = 'Клавиатура — урок 1';
      items = [
        { type: 'text', content: 'Основи на клавиатурата\n\nПръстите стоят на средния ред: а с д ф — ж в у и. Не гледай клавиатурата.' },
        { type: 'diagram', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="90"><rect x="4" y="4" width="312" height="82" rx="10" fill="#1b2335"/><g fill="#f7c6d0" font-family="monospace" font-size="20">' + ['а','с','д','ф','ж','в','у','и'].map((k,i)=>'<text x="'+(26+i*36)+'" y="52">'+k+'</text>').join('') + '</g></svg>' },
        { type: 'task', taskId: 't' + Date.now(), content: 'Напиши думата „работа“ без да гледаш клавишите, после начертай стрелка към буквата „р“.' }
      ];
    }
    cmd({ action: 'train', code: c.code, payload: { course, items } });
  };
}

function fillActions(td, c) {
  td.innerHTML = '';
  const wrap = document.createElement('div'); wrap.className = 'acts';
  const mk = (label, cls, fn) => { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; b.onclick = fn; return b; };
  wrap.appendChild(mk('Заключи', 'lock', () => cmd({ action: 'lock', code: c.code })));
  wrap.appendChild(mk('Отключи', 'unlock', () => cmd({ action: 'unlock', code: c.code })));
  if (c.kind === 'office') {
    wrap.appendChild(mk('Бележка', '', async () => {
      const text = await uiPrompt('Бележка за този компютър (за деня)', ''); if (text == null) return;
      const d = new Date(); const date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      cmd({ action: 'note', code: c.code, slot: c.slot, date, text });
    }));
    wrap.appendChild(mk('Инсталирай', '', async () => {
      const app = await uiPrompt('Кое приложение да инсталира ИИ (безплатно)?'); if (!app) return;
      cmd({ action: 'task', code: c.code, slot: c.slot, taskKind: 'install', payload: { app } });
    }));
  }
  wrap.appendChild(mk('Обучение', '', trainCmd(c)));
  wrap.appendChild(mk('Премахни', 'danger', () => cmd({ action: 'forget', code: c.code })));
  td.appendChild(wrap);
  for (const st of (c.students || [])) {
    const d = document.createElement('div'); d.className = 'student';
    d.textContent = '🎓 ' + st.name + ' — ' + (COURSE_BG[st.course] || st.course) + ' (' + (PERIOD_BG[st.period] || st.period) + ')';
    td.appendChild(d);
  }
  if (c.warn) { const w = document.createElement('div'); w.className = 'warn'; w.textContent = '⏳ ' + c.warn.name + ': ~' + c.warn.minutesLeft + ' мин'; td.appendChild(w); }
  for (const t of (c.tasks || [])) {
    if (t.kind === 'install' && t.status === 'pending' && t.proposal) {
      const box = document.createElement('div'); box.className = 'approve';
      box.innerHTML = '<b>Инсталация: ' + (t.app || '') + '</b><br><small>' + (t.proposal.command || '') + '</small>';
      const ap = document.createElement('button'); ap.textContent = 'Одобри'; ap.className = 'ok'; ap.onclick = () => cmd({ action: 'approveTask', id: t.id });
      const rj = document.createElement('button'); rj.textContent = 'Откажи'; rj.className = 'danger'; rj.onclick = () => cmd({ action: 'rejectTask', id: t.id });
      box.append(document.createElement('br'), ap, rj);
      td.appendChild(box);
    } else if (t.kind === 'install') {
      const s = document.createElement('div'); s.className = 'tstat'; s.textContent = 'Инсталация ' + (t.app || '') + ': ' + t.status; td.appendChild(s);
    }
  }
}

function renderClients(list) {
  const rows = $('#rows');
  $('#cnt').textContent = list.filter(c => c.online).length;
  $('#empty').style.display = list.length ? 'none' : 'block';
  const seen = new Set();
  for (const c of list) {
    seen.add(c.code);
    let R = rowCache[c.code];
    if (!R) { R = buildRow(c.code); rowCache[c.code] = R; }
    updateRow(R, c);
  }
  for (const code in rowCache) if (!seen.has(code)) { rowCache[code].tr.remove(); delete rowCache[code]; }
  for (const c of [...list].sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0))) { const R = rowCache[c.code]; if (R) rows.appendChild(R.tr); }
}

async function buyTrainFlow() {
  const r = await uiForm('🎓 Покупка обучение', [
    { key: 'name', label: 'Име на курсиста (задължително)', type: 'text' },
    { key: 'course', label: 'Курс', type: 'select', options: COURSES.map(([v, l]) => ({ value: v, label: l })) },
    { key: 'period', label: 'Период', type: 'select', options: PERIODS.map(([v, l]) => ({ value: v, label: l })) },
  ]);
  if (!r || !r.name.trim()) { if (r) await uiForm('Името е задължително за обучение.', []); return; }
  cmd({ action: 'enroll', name: r.name.trim(), payload: { course: r.course, period: r.period } });
}

function renderRoster(items) {
  const box = $('#roster'); if (!box) return;
  if (!items || !items.length) { box.innerHTML = '<div class="rtitle">Курсисти — няма записани</div>'; return; }
  box.innerHTML = '<div class="rtitle">📋 Курсисти (ползвател → машина)</div>';
  for (const e of items) {
    const row = document.createElement('div'); row.className = 'rrow';
    row.innerHTML = '<b>' + e.name + '</b> — ' + (COURSE_BG[e.course] || e.course) +
      ' <span class="muted">(' + (PERIOD_BG[e.period] || e.period) + ')</span>' +
      (e.slot ? ' → машина <b>#' + e.slot + '</b>' : ' → <span class="warn">няма офис машина — назначи</span>');
    const mv = document.createElement('button'); mv.textContent = 'Смени машина'; mv.className = 'mini';
    mv.onclick = async () => {
      const offices = (await window.api.getClients()).filter(c => c.kind === 'office').sort((a, b) => a.slot - b.slot);
      if (!offices.length) { await uiForm('Няма офис машини — задай тип „офис" на поне една.', []); return; }
      const r = await uiForm('Машина за ' + e.name, [{ key: 'slot', label: 'Офис машина', type: 'select', value: e.slot ? String(e.slot) : undefined, options: offices.map(c => ({ value: String(c.slot), label: '#' + c.slot + (c.name ? ' (' + c.name + ')' : '') })) }]);
      if (r) cmd({ action: 'reassignEnroll', id: e.id, slot: Number(r.slot) });
    };
    const rm = document.createElement('button'); rm.textContent = 'Премахни'; rm.className = 'mini danger';
    rm.onclick = async () => { if (await uiConfirm('Да премахна ' + e.name + ' от списъка?')) cmd({ action: 'removeEnroll', id: e.id }); };
    row.append(' ', mv, ' ', rm);
    box.appendChild(row);
  }
}

async function refreshRoster() { if (window.api && window.api.getEnrollments) renderRoster(await window.api.getEnrollments()); }

// Глобална резервация = предплатени часове ползване за поименен човек. САМО офис машини.
async function reserveFlow() {
  const list = await window.api.getClients();
  const offices = list.filter(c => c.kind === 'office').sort((a, b) => a.slot - b.slot);
  if (!offices.length) { await uiForm('Няма офис машини. Задай тип „офис" на поне една машина.', []); return; }
  const r = await uiForm('🗓 Резервирай (предплатени часове) — само офис', [
    { key: 'name', label: 'Име на резервиралия', type: 'text' },
    { key: 'slot', label: 'Офис машина', type: 'select', options: offices.map(c => ({ value: String(c.slot), label: '#' + c.slot + (c.name ? ' (' + c.name + ')' : '') })) },
    { key: 'dateStr', label: 'Дата (ГГГГ-ММ-ДД, празно = днес)', type: 'text', value: '' },
    { key: 'when', label: 'Начален час (ЧЧ:ММ)', type: 'text', value: '09:00' },
    { key: 'hrs', label: 'Часове', type: 'number', value: 1, min: 1 },
  ]);
  if (!r) return;
  const name = (r.name || '').trim(); const slot = Number(r.slot); const dateStr = r.dateStr || ''; const when = r.when;
  if (!name || !slot || !when || !/^\d{1,2}:\d{2}$/.test(when)) return;
  const hrs = Number(r.hrs) || 1;
  const base = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? new Date(dateStr) : new Date();
  const [h, m] = when.split(':').map(Number); base.setHours(h, m, 0, 0);
  cmd({ action: 'reserve', slot, name, fromTs: base.getTime(), hours: hrs });
}

const DOW = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MONTHS = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];
let schYear = null, schMonth = null;
async function refreshSched() {
  const box = $('#sched'); if (!box || !window.api || !window.api.getSchedule) return;
  const data = await window.api.getSchedule(schYear == null ? {} : { year: schYear, month: schMonth });
  schYear = data.year; schMonth = data.month;
  let html = '<div class="rtitle">📅 График — ' + MONTHS[schMonth] + ' ' + schYear +
    ' <button class="mini" id="schPrev">◀</button> <button class="mini" id="schNext">▶</button></div>';
  if (!data.days.length) html += '<div class="rrow muted">Няма заети часове този месец.</div>';
  for (const day of data.days) {
    const ents = day.entries.map(e => {
      if (e.type === 'training') {
        const who = (e.students || []).length ? ' — ' + e.students.map(st => st.name + (st.slot ? ' (#' + st.slot + ')' : '')).join(', ') : '';
        return '<span class="chip tr">' + e.from + '–' + e.to + ' ' + (COURSE_BG[e.course] || e.course) + who + '</span>';
      }
      return '<span class="chip rv">' + e.from + ' (' + e.hours + 'ч) рез.: ' + e.name + ' · маш.#' + e.slot + '</span>';
    }).join(' ');
    html += '<div class="rrow"><b>' + Number(day.date.slice(8)) + ' ' + DOW[day.dow] + '</b> ' + ents + '</div>';
  }
  box.innerHTML = html;
  const pv = $('#schPrev'), nx = $('#schNext');
  if (pv) pv.onclick = () => { schMonth--; if (schMonth < 0) { schMonth = 11; schYear--; } refreshSched(); };
  if (nx) nx.onclick = () => { schMonth++; if (schMonth > 11) { schMonth = 0; schYear++; } refreshSched(); };
}

const PL_LABELS = {
  laundry: 'Пералня', base: 'основна', ownDetergent: 'свой препарат', softener: 'омекотител', extraRinse: 'доп. изплакване', hot90: 'на 90°',
  trainingRates: 'Обучения (цена по период)', programming: 'програмиране', english: 'английски', bulgarian: 'български', typing: 'машинопис',
  hour: 'на час', month: 'на месец',
  training: 'Обучения (стар — на час)', new: 'нов [вкъщи, на място]', practice: 'практика [вкъщи, на място]', aiPlatformSetup: 'ИИ-платформа (еднократно)', onsiteSurcharge: 'надбавка „на място"/час',
  room3: 'Стая за отдих №3', perExtra: 'на всеки следващ', eveningFirst2: 'вечер 1–2 души', holidayEveningFirst2: 'празник вечер 1–2',
  ps4: 'PS4 (по играчи)', computerHour: 'Час офис компютър',
};
function plNode(obj, path) {
  let h = '';
  for (const key in obj) {
    const val = obj[key]; const p = path.concat(key); const label = PL_LABELS[key] || key;
    if (Array.isArray(val)) {
      h += '<div class="plrow"><span class="pllab">' + label + '</span>';
      val.forEach((v, i) => { h += '<input type="number" class="plin" data-path="' + p.concat(i).join('.') + '" value="' + (v == null ? '' : v) + '" placeholder="' + (i === 0 ? 'вкъщи' : 'на място') + '">'; });
      h += '</div>';
    } else if (val && typeof val === 'object') {
      h += '<div class="plgroup"><div class="plghead">' + label + '</div>' + plNode(val, p) + '</div>';
    } else {
      h += '<div class="plrow"><span class="pllab">' + label + '</span><input type="number" class="plin" data-path="' + p.join('.') + '" value="' + (val == null ? '' : val) + '"></div>';
    }
  }
  return h;
}
async function refreshPrices() {
  const box = $('#prices'); if (!box || !window.api || !window.api.getPricelist) return;
  const data = await window.api.getPricelist();
  box.innerHTML = '<div class="rtitle">💲 Ценоразпис (сом) — админ <button class="mini" id="plSave">Запази</button></div>' + plNode(data.current, []);
  $('#plSave').onclick = savePrices;
}
async function savePrices() {
  const data = await window.api.getPricelist();
  const pl = JSON.parse(JSON.stringify(data.current));
  for (const inp of document.querySelectorAll('#prices .plin')) {
    const path = inp.dataset.path.split('.');
    const v = inp.value.trim() === '' ? null : Number(inp.value);
    let o = pl; for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
    o[path[path.length - 1]] = v;
  }
  cmd({ action: 'setPricelist', payload: pl });
  setTimeout(refreshPrices, 250);
}

const ITEM_BG = { time: 'Време (компютър)', reservation: 'Резервации', laundry: 'Пералня', ps4: 'PS4', room3: 'Стая №3', other: 'Друго' };
function itemLabel(k) {
  if (ITEM_BG[k]) return ITEM_BG[k];
  if (k.startsWith('training:')) return 'Обучение — ' + (COURSE_BG[k.slice(9)] || k.slice(9));
  return k;
}
function acctTable(title, byPeriod) {
  const keys = Object.keys(byPeriod).sort().reverse();
  if (!keys.length) return '';
  let h = '<div class="plghead">' + title + '</div>';
  for (const k of keys) h += '<div class="plrow"><span class="pllab">' + k + '</span><b>' + byPeriod[k].total + ' сом</b></div>';
  return '<div class="plgroup">' + h + '</div>';
}
async function refreshAcct() {
  const box = $('#acct'); if (!box || !window.api || !window.api.getAccounting) return;
  const a = await window.api.getAccounting();
  let h = '<div class="rtitle">📊 Счетоводство — общо ' + a.total + ' сом (само предплатено)</div>';
  const items = Object.keys(a.byItem || {});
  if (items.length) { h += '<div class="plgroup"><div class="plghead">По пера</div>'; for (const it of items) h += '<div class="plrow"><span class="pllab">' + itemLabel(it) + '</span><b>' + a.byItem[it] + ' сом</b></div>'; h += '</div>'; }
  else h += '<div class="rrow muted">Няма вписани плащания още.</div>';
  h += acctTable('По дни', a.byDay) + acctTable('По месеци', a.byMonth) + acctTable('По години', a.byYear);
  box.innerHTML = h;
}

async function init() {
  if (!window.api) return;                     // статичен режим (без Electron)
  const info = await window.api.getInfo();
  $('#srv').textContent = (info.ips[0] ? info.ips.join(', ') : 'localhost') + ':' + info.port;
  renderClients(await window.api.getClients());
  window.api.onClients(renderClients);   // недеструктивен — не трие активно поле
  window.api.onServerError(msg => { $('#srv').textContent = 'ГРЕШКА: ' + msg; });
  const bt = $('#buyTrain'); if (bt) bt.onclick = buyTrainFlow;
  const rb = $('#reserveBtn'); if (rb) rb.onclick = reserveFlow;
  const sr = $('#showRoster'); if (sr) sr.onclick = () => { const box = $('#roster'); box.style.display = box.style.display === 'none' ? 'block' : 'none'; refreshRoster(); };
  const ss = $('#showSched'); if (ss) ss.onclick = () => { const box = $('#sched'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshSched(); };
  const sp = $('#showPrices'); if (sp) sp.onclick = () => { const box = $('#prices'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshPrices(); };
  const sa = $('#showAcct'); if (sa) sa.onclick = () => { const box = $('#acct'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshAcct(); };
  setInterval(async () => {
    if (window.__paused) return;
    renderClients(await window.api.getClients());   // недеструктивен
    const modalOpen = $('#modal') && $('#modal').style.display !== 'none';
    if (!modalOpen && $('#roster').style.display !== 'none') refreshRoster();
    if (!modalOpen && $('#sched').style.display !== 'none') refreshSched();
    if (!modalOpen && $('#acct').style.display !== 'none') refreshAcct();
  }, 1000);
}
init();
