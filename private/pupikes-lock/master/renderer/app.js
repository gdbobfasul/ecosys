'use strict';
/* Мастер интерфейс. Работи и при липсващ window.api (за статичен преглед/снимка).
 * Текстовете са през i18n (window.PLI18N) — 15 езика; избор на език горе вдясно. */

const $ = s => document.querySelector(s);
// Същият екран служи и на Pupikes-Install-n-Learn (копира се при билд): там са обученията, в клуба — всичко останало.
const LEARN = document.body.dataset.app === 'learn';
const T = (k, p) => (window.PLI18N ? window.PLI18N.t(k, p) : k);
const LANGCUR = () => (window.PLI18N ? window.PLI18N.cur() : 'bg');
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const STKEY = { active: 'stActive', expired: 'stExpired', waiting: 'stWaiting', unlocked: 'stUnlocked', offline: 'stOffline' };
const stName = s => T(STKEY[s] || '') || s;
const COURSE_KEY = { programming: 'cProgramming', english: 'cEnglish', italian: 'cItalian', bulgarian: 'cBulgarian', typing: 'cTyping', ai: 'cAi' };
const courseName = c => T(COURSE_KEY[c] || '') || c;
const PERIOD_KEY = { hour: 'pHour', m1: 'pM1', m3: 'pM3', m6: 'pM6', y1: 'pY1', y1m3: 'pY1m3', y1m6: 'pY1m6', y2: 'pY2' };
const periodName = p => T(PERIOD_KEY[p] || '') || p;
const COURSES = () => Object.keys(COURSE_KEY).map(k => [k, courseName(k)]);
const dowName = i => T('dow' + i);
const monthName = i => T('mon' + i);

function fmt(sec) {
  if (sec == null) return '—';
  if (sec < 0) return T('fmtKey');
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
// Сложност на инсталирането с цената ѝ (точка 12 от ценоразписа).
async function levelOptions() {
  const p = ((await window.api.getPricelist()).current || {}).appService || {};
  return ['easy', 'medium', 'heavy', 'veryHeavy'].map(k => ({ value: k, label: T('lv_' + k) + ' — ' + (p[k] || 0) + ' ' + T('unitSom') }));
}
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
  R.numInput = document.createElement('input'); R.numInput.type = 'number';
  const nrn = document.createElement('button'); nrn.className = 'rn'; nrn.textContent = '⟳';
  const numBox = document.createElement('div'); numBox.className = 'seqcell'; numBox.append(R.numInput, nrn);
  const doSeq = () => cmd({ action: 'setSeq', code: R.code, value: Number(R.numInput.value) });
  nrn.onclick = doSeq; R.numInput.addEventListener('keydown', e => { if (e.key === 'Enter') { doSeq(); R.numInput.blur(); } });
  tdNum.appendChild(numBox);

  // Ползвател — човекът, който ползва машината (редактируем)
  const tdUser = document.createElement('td');
  R.userInput = document.createElement('input'); R.userInput.type = 'text';
  const urn = document.createElement('button'); urn.className = 'rn'; urn.textContent = '⟳';
  const userBox = document.createElement('div'); userBox.className = 'seqcell'; userBox.append(R.userInput, urn);
  const doUser = () => cmd({ action: 'setUser', code: R.code, name: R.userInput.value.trim() });
  urn.onclick = doUser; R.userInput.addEventListener('keydown', e => { if (e.key === 'Enter') { doUser(); R.userInput.blur(); } });
  tdUser.appendChild(userBox);

  R.tdCode = document.createElement('td'); R.tdCode.className = 'code';

  // Машина — ИМЕТО на машината (по подр. hostname, напр. ai-agent13), редактируемо
  const tdMachine = document.createElement('td');
  R.nameInput = document.createElement('input'); R.nameInput.type = 'text';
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
  R.hoursInput = document.createElement('input'); R.hoursInput.type = 'number'; R.hoursInput.min = 1; R.hoursInput.max = 4; R.hoursInput.step = 1; R.hoursInput.value = 1;
  R.buyBtn = document.createElement('button'); R.buyBtn.className = 'p give';
  R.buyBtn.onclick = () => cmd({ action: 'buyTime', code: R.code, hours: Number(R.hoursInput.value), name: (R.c && R.c.user) || '' });
  const hoursBox = document.createElement('div'); hoursBox.className = 'hours'; hoursBox.append(R.hoursInput, R.buyBtn);
  tdHours.appendChild(hoursBox);

  R.tdActions = document.createElement('td');
  tr.append(tdNum, tdUser, R.tdCode, tdMachine, tdType, R.tdSt, R.tdRem, tdHours, R.tdActions);
  applyRowI18n(R);
  return R;
}

// Текстове на реда (placeholder/title/бутон) — през i18n; извиква се и при смяна на езика.
function applyRowI18n(R) {
  R.numInput.title = T('titleSeq');
  R.userInput.placeholder = T('phUser'); R.userInput.title = T('titleUser');
  R.nameInput.placeholder = T('phName'); R.nameInput.title = T('titleName');
  R.hoursInput.title = T('titleHours');
  R.buyBtn.textContent = T('btnBuyTime');
}

function updateRow(R, c) {
  R.c = c;
  applyRowI18n(R);
  setIfNotFocused(R.numInput, c.seq ?? '');
  setIfNotFocused(R.userInput, c.user || '');
  // име на машината: ако не е зададено — показва hostname (напр. ai-agent13), но е редактируемо
  setIfNotFocused(R.nameInput, (c.name && c.name !== String(c.seq)) ? c.name : (c.host || ''));
  R.tdCode.textContent = c.code;
  if (document.activeElement !== R.sel) {
    const opts = [['home', T('kHome')], ['office', T('kOffice')]];
    if (c.kind !== 'home' && c.kind !== 'office') opts.unshift(['unassigned', T('optChoose')]);
    const want = opts.map(o => o[0]).join(',') + '|' + LANGCUR();
    if (R.sel.__opts !== want) { R.sel.innerHTML = ''; for (const [v, l] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = l; R.sel.appendChild(o); } R.sel.__opts = want; }
    R.sel.value = c.kind;
  }
  R.tdSt.innerHTML = '<span class="st ' + c.status + '"><span class="dot"></span>' + stName(c.status) + '</span>';
  R.tdRem.textContent = fmt(c.remainingSec);
  fillActions(R.tdActions, c);
}

function trainCmd(c) {
  return async () => {
    const topic = await uiPrompt(T('promptTopic'), '');
    if (topic === null) return;
    let course, items;
    if (topic) {
      course = topic;
      items = [{ type: 'text', content: topic + '\n\n' + T('lessonReadBelow') },
               { type: 'task', taskId: 't' + Date.now(), content: T('lessonTaskPrompt', { topic }) }];
    } else {
      course = T('lessonKbTitle');
      items = [
        { type: 'text', content: T('lessonKbText') },
        { type: 'diagram', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="90"><rect x="4" y="4" width="312" height="82" rx="10" fill="#1b2335"/><g fill="#f7c6d0" font-family="monospace" font-size="20">' + ['а','с','д','ф','ж','в','у','и'].map((k,i)=>'<text x="'+(26+i*36)+'" y="52">'+k+'</text>').join('') + '</g></svg>' },
        { type: 'task', taskId: 't' + Date.now(), content: T('lessonKbTask') }
      ];
    }
    cmd({ action: 'train', code: c.code, payload: { course, items } });
  };
}

function fillActions(td, c) {
  td.innerHTML = '';
  const wrap = document.createElement('div'); wrap.className = 'acts';
  const mk = (label, cls, fn) => { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; b.onclick = fn; return b; };
  if (!LEARN) wrap.appendChild(mk(T('aLock'), 'lock', () => cmd({ action: 'lock', code: c.code })));
  if (!LEARN) wrap.appendChild(mk(T('aUnlock'), 'unlock', () => cmd({ action: 'unlock', code: c.code })));
  if (LEARN) wrap.appendChild(mk(T('aTrain'), '', trainCmd(c)));
  const office = c.kind === 'office' && !LEARN;
  if (office) {
    wrap.appendChild(mk(T('aNote'), '', async () => {
      const text = await uiPrompt(T('promptNote'), ''); if (text == null) return;
      const d = new Date(); const date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      cmd({ action: 'note', code: c.code, slot: c.slot, date, text });
    }));
  }
  if (office || LEARN) {                        // инсталиране и настройване: и в клуба, и в Install-n-Learn
    wrap.appendChild(mk(T('aInstall'), '', async () => {
      let defDir = 'D:\\Apps';
      if (window.api && window.api.getAppInstall) { try { const ci = await window.api.getAppInstall(); if (ci && ci.dir) defDir = ci.dir; } catch {} }
      const disksHint = (c.disks || []).map(d => d.drive + ' ' + d.freeGB + '/' + d.totalGB + 'GB').join('  ') || '—';
      const r = await uiForm(T('insTitle'), [
        { key: 'app', label: T('promptInstall') },
        { key: 'version', label: T('insVersion'), value: '' },
        { key: 'level', label: T('plAppService'), type: 'select', value: 'medium', options: await levelOptions() },
        { key: 'mode', label: T('insMode'), type: 'select', value: 'auto', options: [{ value: 'auto', label: T('insAuto') }, { value: 'manual', label: T('insManual') }] },
        { key: 'dir', label: T('insDir') + ' — ' + T('insDisks') + ': ' + disksHint, value: defDir },
        { key: 'license', label: T('insLicense'), value: '' },
        ...(LEARN ? [] : [{ key: 'magnet', label: T('insMagnet'), value: '' },
          { key: 'av', label: T('insAvScan'), type: 'select', value: '1', options: [{ value: '1', label: T('insAvOn') }, { value: '0', label: T('insAvOff') }] }]),
      ]);
      if (!r || !r.app.trim()) return;
      cmd({ action: 'task', code: c.code, slot: c.slot, taskKind: 'install', payload: {
        app: r.app.trim(), level: r.level, version: r.version.trim() || null, mode: r.mode,
        dir: r.mode === 'manual' ? (r.dir.trim() || null) : null,
        licenseKey: r.license.trim() || null,
        magnet: r.magnet && /^magnet:/i.test(r.magnet.trim()) ? r.magnet.trim() : null,
        avScan: r.av !== '0',
      } });
    }));
    wrap.appendChild(mk(T('aConfigure'), '', async () => {
      const app = await uiPrompt(T('promptConfigure')); if (!app) return;
      cmd({ action: 'task', code: c.code, slot: c.slot, taskKind: 'maintenance', payload: { app } });
    }));
  }
  if (office) {
    wrap.appendChild(mk(T('aScan'), '', async () => {
      const r = await uiForm(T('scanTitle'), [{ key: 'path', label: T('scanPath'), value: '' }]);
      if (!r) return;
      cmd({ action: 'task', code: c.code, slot: c.slot, taskKind: 'scan', payload: { path: r.path.trim() || null } });
    }));
  }
  wrap.appendChild(mk(T('aRemove'), 'danger', () => cmd({ action: 'forget', code: c.code })));
  td.appendChild(wrap);
  for (const st of (c.students || [])) {
    const d = document.createElement('div'); d.className = 'student';
    d.textContent = '🎓 ' + st.name + ' — ' + courseName(st.course) + ' (' + periodName(st.period) + ')';
    td.appendChild(d);
  }
  if (c.warn) { const w = document.createElement('div'); w.className = 'warn'; w.textContent = '⏳ ' + c.warn.name + ': ~' + c.warn.minutesLeft + ' ' + T('unitMin'); td.appendChild(w); }
  for (const t of (c.tasks || [])) {
    if (t.kind === 'install' && t.status === 'pending' && t.proposal) {
      const box = document.createElement('div'); box.className = 'approve';
      box.innerHTML = '<b>' + T('insWord') + ': ' + esc(t.app) + '</b><br><small>' + esc(t.proposal.command) + '</small>';
      const ap = document.createElement('button'); ap.textContent = T('btnApprove'); ap.className = 'ok'; ap.onclick = () => cmd({ action: 'approveTask', id: t.id });
      const rj = document.createElement('button'); rj.textContent = T('btnReject'); rj.className = 'danger'; rj.onclick = () => cmd({ action: 'rejectTask', id: t.id });
      box.append(document.createElement('br'), ap, rj);
      td.appendChild(box);
    } else if (t.kind === 'install') {
      const s = document.createElement('div'); s.className = 'tstat'; s.textContent = LEARN ? '⏳ ' + T('insWord') + ': ' + (t.app || '') : T('insWord') + ' ' + (t.app || '') + ': ' + t.status; td.appendChild(s);
    } else if (LEARN && t.kind === 'maintenance') {
      const s = document.createElement('div'); s.className = 'tstat'; s.textContent = T('plConfigure') + ': ' + (t.app || '') + ' ';
      const b = document.createElement('button'); b.textContent = '✓'; b.title = T('mOk'); b.onclick = () => cmd({ action: 'finishTask', id: t.id });
      s.appendChild(b); td.appendChild(s);
    }
  }
  if (LEARN) for (const t of (c.ended || [])) {
    const s = document.createElement('div'); s.className = 'tstat';
    s.textContent = (t.status === 'done' ? '✓ ' : '✗ ') + T(t.kind === 'install' ? 'insWord' : 'plConfigure') + ': ' + (t.app || '') + (t.status !== 'done' && t.log ? ' — ' + t.log : '');
    td.appendChild(s);
  }
}

function renderClients(list) {
  window.__lastList = list;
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

function isoDay(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
// Следващите начала на годишните курсове: 13-о на януари, април, юли, октомври.
function quarterStarts() {
  const now = new Date(), y = now.getFullYear(), today = isoDay(now);
  return [y, y + 1, y + 2].flatMap(yy => ['01', '04', '07', '10'].map(m => yy + '-' + m + '-13')).filter(s => s >= today).slice(0, 8);
}
const KINDLBL = () => ({ office: T('kOffice'), home: T('kHome'), unassigned: T('optChoose') });
const trError = (e) => uiForm(T({ 'user-taken': 'tfUserTaken', 'bad-login': 'tfBadLogin', 'no-computer': 'tfNoComputer', 'hour-taken': 'tfHourTaken', 'only-13': 'tfOnly13', 'bad-date': 'tfBadDate', started: 'tfStarted' }[e] || 'rmError'), []);
const placeName = (p) => T(p === 'club' ? 'plcClub' : 'plcHome');
const hourOptions = () => Array.from({ length: 14 }, (_, i) => String(i + 8).padStart(2, '0') + ':00').map(h => ({ value: h, label: h + '–' + String(Number(h.slice(0, 2)) + 1).padStart(2, '0') + ':00' }));
// Записване: кой и какъв курс → срок, място и цена → потребител и парола. Парите се вземат преди записването.
async function buyTrainFlow() {
  const a = await uiForm(T('tfTitle'), [
    { key: 'name', label: T('tfName'), type: 'text' },
    { key: 'course', label: T('tfCourse'), type: 'select', options: COURSES().map(([v, l]) => ({ value: v, label: l })) },
  ]);
  if (!a) return; if (!a.name.trim()) { await uiForm(T('tfNameRequired'), []); return; }
  const ask = (action, payload) => window.api.ask({ action, payload });
  const O = await ask('trainOptions', { course: a.course });
  const som = (n) => n + ' ' + T('unitSom');
  const b = await uiForm(a.name.trim() + ' — ' + courseName(a.course), [
    { key: 'opt', label: T('tfPeriod'), type: 'select', options: O.options.map((o, i) => ({ value: String(i), label: periodName(o.period) + ', ' + placeName(o.place) + ' — ' + som(o.price) + ' · ' + (o.quarter ? T('tfFrom13') : T('tfGather', { min: o.min, n: o.waiting })) })) },
  ]);
  if (!b) return; const o = O.options[Number(b.opt)], ai = a.course === 'ai' && o.place === 'home';
  const setup = ((await window.api.getPricelist()).current.trainingPeriods || {}).aiPlatformSetup || 0;
  const c = await uiForm(courseName(a.course) + ', ' + periodName(o.period) + ', ' + placeName(o.place), [
    ...(o.quarter ? [{ key: 'start', label: T('tfGroupStart'), type: 'select', options: quarterStarts().map(s => ({ value: s, label: s })) }] : []),
    ...(o.place === 'club' ? [{ key: 'from', label: T('tfHour'), type: 'select', value: O.time[0], options: hourOptions() }] : []),
    { key: 'user', label: T('tfUser'), value: a.name.trim().split(/\s+/)[0].toLowerCase() + Math.floor(100 + Math.random() * 900) },
    { key: 'pass', label: T('tfPass'), value: O.pass },
    ...(ai ? [{ key: 'setup', label: T('plAiSetup'), type: 'select', options: [{ value: '1', label: T('mYes') + ' — ' + som(setup) }, { value: '', label: T('mNo') }] }] : []),
  ]);
  if (!c) return; const sum = o.price + (c.setup ? setup : 0);
  if (!(await uiConfirm(T('rmPaid', { name: a.name.trim(), sum })))) return;                            // без плащане няма записване
  const enroll = (pass) => ask('enroll', { name: a.name.trim(), course: a.course, period: o.period, place: o.place, start: c.start, from: c.from, user: c.user, pass, aiSetup: !!c.setup });
  let r = await enroll(c.pass), shown = c.pass;
  if (!r.ok && r.error === 'user-taken') {                                                             // същият човек с втори курс: паролата му остава
    if (!(await uiConfirm(T('tfUserTaken')))) return;
    r = await enroll(''); shown = T('tfOldPass');
  }
  if (!r.ok) { await trError(r.error); return; }
  const e = r.enrollment;
  await uiForm(T('tfReady'), [{ key: 'u', label: T('tfUser'), value: e.user }, { key: 'p', label: T('tfPass'), value: shown },
    { key: 'i', label: placeName(e.place), value: e.place === 'club' ? r.group.from + '–' + r.group.to + ', №' + e.slot : (r.group.start || T('tfGather', { min: o.min, n: r.group.go ? o.min : o.waiting + 1 })) }]);
  refreshRoster();
}

// Списъкът по курсове: кога, колко души, на кой урок е днес, после хората в него.
function renderRoster(items, groups) {
  const box = $('#roster'); if (!box) return;
  if (!items || !items.length) { box.innerHTML = '<div class="rtitle">' + T('rNoneTitle') + '</div>'; return; }
  box.innerHTML = '<div class="rtitle">' + T('rTitle') + ' — ' + groups.filter(g => !g.done).length + '</div>';
  const btn = (label, fn, cls) => { const b = document.createElement('button'); b.textContent = label; b.className = 'mini' + (cls || ''); b.onclick = fn; return b; };
  const ask = async (p) => { const r = await window.api.ask(p); if (!r.ok) await trError(r.error); refreshRoster(); };
  for (const g of groups) {
    const head = document.createElement('div'); head.className = 'rrow'; head.dataset.group = g.id;
    head.innerHTML = '<b>🎓 ' + courseName(g.course) + ', ' + periodName(g.period) + '</b> · ' + g.count + '/' + g.min + ' 👤 · ' +
      (g.done ? '✓ ' + g.last : g.go ? (g.start || '') + ' → ' + g.last + (g.lesson ? ' · <b>' + T('ansLesson') + ' ' + g.lesson + '/' + g.total + '</b>' : '') : '<span class="warn">' + (g.start ? g.start + ' · ' : '') + T('tfWaiting') + '</span>') +
      (g.club ? ' · ' + g.from + '–' + g.to : '');
    if (!g.done) {
      if (!g.go) head.append(' ', btn(T('grGo'), async () => { if (await uiConfirm(T('grGoAsk', { n: g.count, min: g.min }))) ask({ action: 'setGroup', payload: { id: g.id, go: true } }); }));
      if (!g.go || !g.lesson) head.append(' ', btn(T(g.quarter ? 'tfGroupStart' : 'grStart'), async () => {
        const r = await uiForm(T(g.quarter ? 'tfGroupStart' : 'grStart'), [g.quarter ? { key: 'start', label: T('tfGroupStart'), type: 'select', value: g.start, options: quarterStarts().map(s => ({ value: s, label: s })) } : { key: 'start', label: T('grStart'), type: 'date', value: g.start || isoDay(new Date(Date.now() + 864e5)) }]);
        if (r && r.start) ask({ action: 'setGroup', payload: { id: g.id, start: r.start } });
      }));
      if (g.club) head.append(' ', btn(T('tfHour'), async () => { const r = await uiForm(T('tfHour'), [{ key: 'from', label: T('tfHour'), type: 'select', value: g.from, options: hourOptions() }]); if (r) ask({ action: 'setGroup', payload: { id: g.id, from: r.from } }); }));
    }
    box.appendChild(head);
    for (const e of items.filter(x => x.group === g.id)) {
      const row = document.createElement('div'); row.className = 'rrow'; row.style.paddingLeft = '28px';
      row.innerHTML = '<b>' + esc(e.name) + '</b> <span class="muted">' + esc(e.user || e.code || '') + '</span> · ' + (e.place === 'club' ? T('plcClub') + (e.slot ? ', №' + e.slot : ' <span class="warn">' + T('rNoOffice') + '</span>') : T('plcHome')) +
        (e.place !== 'club' && g.go && g.lesson > 2 && !g.done ? ' · ☎ ' + T('grConsult') : '');
      row.append(' ', btn(T('rChangeMachine'), async () => { const r = await uiForm(T('rMachineFor', { name: e.name }), [{ key: 'slot', label: T('rOfficeMachine'), type: 'number', min: 1, value: e.slot || 1 }]); if (r) ask({ action: 'reassignEnroll', id: e.id, slot: Number(r.slot) }); }));
      if (e.place === 'club') row.append(' ', btn(T('rToHome'), async () => { if (await uiConfirm(T('rToHomeConfirm', { name: e.name }))) ask({ action: 'switchToHome', id: e.id }); }));
      if (e.user) row.append(' ', btn(T('tfNewPass'), async () => { const s = await window.api.ask({ action: 'trainOptions', payload: { course: e.course } }), r = await uiForm(e.user, [{ key: 'pass', label: T('tfNewPass'), value: s.pass }]); if (r) ask({ action: 'newPassword', payload: { user: e.user, pass: r.pass } }); }));
      row.append(' ', btn(T('aRemove'), async () => { if (await uiConfirm(T('rRemoveConfirm', { name: e.name }))) ask({ action: 'removeEnroll', id: e.id }); }, ' danger'));
      box.appendChild(row);
    }
  }
}

async function refreshRoster() { if (window.api && window.api.getEnrollments) renderRoster(await window.api.getEnrollments(), window.api.getGroups ? await window.api.getGroups() : []); }

/* ── Записвания: кой кога е записан. Зала = един ден, колона за всеки компютър; стая = седем дни ── */
const ROOM_KEY = { hall: 'rmHall', room3: 'plRoom3', ps5: 'rmPs' };
let rmRoom = 'hall', rmFrom = null, rmPick = 0, rmHtml = '';
const rmDay = (i) => { const d = rmFrom ? new Date(rmFrom) : new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + (i || 0)); return d; };
async function refreshRooms() {
  const box = $('#rooms'); if (!box || !window.api || !window.api.getRooms) return;
  const D = await window.api.getRooms({ from: rmDay(0).getTime(), to: rmDay(7).getTime() }), now = Date.now(), H = 3600 * 1000, today = isoDay(new Date()), hall = rmRoom === 'hall';
  const dayName = d => dowName(d.getDay()) + ' ' + d.getDate() + '.' + (d.getMonth() + 1), tab = (on, data, text) => '<button class="buy' + (on ? ' p' : '') + '" ' + data + '>' + esc(text) + '</button>';
  let h = '<div class="rtitle rooms-h">' + Object.keys(D.rooms).map(k => tab(k === rmRoom, 'data-room="' + k + '"', T(ROOM_KEY[k]))).join('') +
    (D.pending ? '<span>' + esc(T('rmPending')) + ': <b>' + D.pending + ' ' + T('unitSom') + '</b></span>' : '') + '</div><div class="rtitle rooms-h"><button class="mini" data-move="-7">◀</button>' +
    (hall ? [0, 1, 2, 3, 4, 5, 6].map(i => tab(i === rmPick, 'data-day="' + i + '"', dayName(rmDay(i)))).join('') : '<b>' + isoDay(rmDay(0)) + ' – ' + isoDay(rmDay(6)) + '</b>') + '<button class="mini" data-move="7">▶</button></div>';
  // колона = компютър (залата) или ден (стаите)
  const cols = hall ? D.computers.map(c => ({ day: rmPick, slot: c.slot, head: '№' + c.slot + (c.name ? ' ' + c.name : '') }))
    : [0, 1, 2, 3, 4, 5, 6].map(i => ({ day: i, slot: null, head: dayName(rmDay(i)), now: isoDay(rmDay(i)) === today }));
  for (const c of cols) { c.list = D.bookings.filter(b => b.room === rmRoom && (!hall || b.slot === c.slot)); c.skip = 0; }
  const at = (c, hr) => { const d = rmDay(c.day); d.setHours(hr); return d.getTime(); }, hit = (c, ts) => c.list.find(x => x.fromTs < ts + H && ts < x.fromTs + x.hours * H);
  if (!cols.length) h += '<div class="rrow muted">' + esc(T('rvNoOffice')) + '</div>';
  else {
    h += '<table class="rooms-t"><tr><th></th>' + cols.map(c => '<th class="' + (c.now ? 'now' : '') + '">' + esc(c.head) + '</th>').join('') + '</tr>';
    for (let hr = D.open; hr < D.close; hr++) {
      h += '<tr><th>' + String(hr).padStart(2, '0') + ':00</th>';
      for (const c of cols) {
        if (c.skip > 0) { c.skip--; continue; }
        const ts = at(c, hr), b = hit(c, ts);
        if (b) {
          const rows = Math.max(1, Math.min(D.close - hr, Math.ceil((b.fromTs + b.hours * H - ts) / H))); c.skip = rows - 1;
          const extra = b.kind === 'training' ? '🎓 ' + courseName(b.course) : b.kind === 'now' ? T('rmNow') : (hall ? '' : b.people + ' 👤 · ') + b.amount + ' ' + T('unitSom') + (b.posted ? ' ✓' : '');
          h += '<td class="bk' + (b.kind === 'training' ? ' tr' : b.kind === 'now' ? ' use' : b.posted ? ' done' : '') + '" rowspan="' + rows + '"><b>' + esc(b.name) + '</b> · ' + esc(extra) +
            (!b.kind && b.fromTs > now ? ' <button class="mini danger" data-cancel="' + b.id + '" title="' + esc(T('mCancel')) + '">✕</button>' : '') + '</td>';
        } else if (ts + H <= now) h += '<td class="past"></td>';
        else {
          let max = 1; while (hr + max < D.close && max < (D.rooms[rmRoom].hours || 24) && !hit(c, at(c, hr + max))) max++;
          h += '<td class="free"><button data-ts="' + ts + '" data-slot="' + (c.slot || '') + '" data-max="' + max + '" title="' + esc(T('bReserve')) + '">+</button></td>';
        }
      }
      h += '</tr>';
    }
    h += '</table>';
  }
  if (h !== rmHtml || !box.firstChild) { rmHtml = h; box.innerHTML = h; }        // същото → не пипай, за да не бяга бутонът
  box.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.room) rmRoom = b.dataset.room;
    else if (b.dataset.day) rmPick = Number(b.dataset.day);
    else if (b.dataset.move) rmFrom = rmDay(Number(b.dataset.move)).getTime();
    else if (b.dataset.ts) await bookRoomFlow({ room: rmRoom, slot: Number(b.dataset.slot) || null, fromTs: Number(b.dataset.ts) }, Number(b.dataset.max), D.rooms[rmRoom].max);
    else if (b.dataset.cancel) {
      const room = rmRoom, x = D.bookings.find(y => !y.kind && y.room === room && y.id === Number(b.dataset.cancel));
      if (x && await uiConfirm(T('rmCancel', { name: x.name, sum: x.amount }))) { const r = await window.api.ask({ action: 'cancelRoom', payload: { room, id: x.id } }); if (!r.ok) await uiConfirm(T('rmError')); }
    }
    refreshRooms();
  };
}
async function bookRoomFlow({ room, slot, fromTs }, maxHours, maxPeople) {
  const upTo = (n) => Array.from({ length: n }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })), d = new Date(fromTs);
  const r = await uiForm(T(ROOM_KEY[room]) + (slot ? ' №' + slot : '') + ' — ' + isoDay(d) + ' ' + String(d.getHours()).padStart(2, '0') + ':00', [
    { key: 'name', label: T('rvName'), type: 'text' },
    ...(slot ? [] : [{ key: 'people', label: T('rmPeople'), type: 'select', options: upTo(maxPeople) }]),
    { key: 'hours', label: T('rvHours'), type: 'select', options: upTo(maxHours) },
  ]);
  if (!r || !r.name.trim()) return;
  const payload = { room, slot, fromTs, name: r.name, people: Number(r.people || 1), hours: Number(r.hours) };
  const q = await window.api.ask({ action: 'quoteRoom', payload });
  if (!q.ok) { await uiConfirm(T(q.error === 'busy' ? 'rmBusy' : 'rmError')); return; }
  if (!(await uiConfirm(T('rmPaid', { name: q.booking.name, sum: q.booking.amount })))) return;    // без плащане няма записване
  const done = await window.api.ask({ action: 'bookRoom', payload: { ...payload, paid: true, amount: q.booking.amount } });
  if (!done.ok) await uiConfirm(T(done.error === 'busy' ? 'rmBusy' : 'rmError'));
}

let schYear = null, schMonth = null;
async function refreshSched() {
  const box = $('#sched'); if (!box || !window.api || !window.api.getSchedule) return;
  const data = await window.api.getSchedule(schYear == null ? {} : { year: schYear, month: schMonth });
  schYear = data.year; schMonth = data.month;
  let html = '<div class="rtitle">📅 ' + T('schWord') + ' — ' + monthName(schMonth) + ' ' + schYear +
    ' <button class="mini" id="schPrev">◀</button> <button class="mini" id="schNext">▶</button></div>';
  if (!data.days.length) html += '<div class="rrow muted">' + T('schNone') + '</div>';
  for (const day of data.days) {
    const ents = day.entries.map(e => {
      if (e.type === 'training') {
        const who = (e.students || []).length ? ' — ' + e.students.map(st => st.name + (st.slot ? ' (#' + st.slot + ')' : '')).join(', ') : '';
        return '<span class="chip tr">' + e.from + '–' + e.to + ' ' + courseName(e.course) + who + '</span>';
      }
      return '<span class="chip rv">' + e.from + ' (' + e.hours + T('unitH') + ') ' + T('schResAbbr') + ' ' + e.name + ' · ' + T('schMachineAbbr') + e.slot + '</span>';
    }).join(' ');
    html += '<div class="rrow"><b>' + Number(day.date.slice(8)) + ' ' + dowName(day.dow) + '</b> ' + ents + '</div>';
  }
  box.innerHTML = html;
  const pv = $('#schPrev'), nx = $('#schNext');
  if (pv) pv.onclick = () => { schMonth--; if (schMonth < 0) { schMonth = 11; schYear--; } refreshSched(); };
  if (nx) nx.onclick = () => { schMonth++; if (schMonth > 11) { schMonth = 0; schYear++; } refreshSched(); };
}

const PL_KEY = {
  laundry: 'plLaundry', base: 'plBase', repeat: 'plRepeat', softener: 'plSoftener', hot90: 'plHot90',
  easy: 'lv_easy', medium: 'lv_medium', heavy: 'lv_heavy', veryHeavy: 'lv_veryHeavy', pcService: 'plPcService', windows: 'plWindows', linux: 'plLinux', assembly: 'plAssembly', inspection: 'plInspection', callout: 'plCallout',
  printer: 'plPrinter', copy: 'plCopy', print: 'plPrint', scan: 'plScan', color: 'plColor', minOrder: 'plMinOrder',
  trainingPeriods: 'plTrainingRates', aiPlatformSetup: 'plAiSetup',
  programming: 'cProgramming', english: 'cEnglish', italian: 'cItalian', bulgarian: 'cBulgarian', typing: 'cTyping', ai: 'cAi',
  hour: 'pHour', m1: 'pM1', m3: 'pM3', m6: 'pM6', y1: 'pY1', y1m3: 'pY1m3', y1m6: 'pY1m6', y2: 'pY2',
  computerTime: 'plComputerTime', pack3: 'plPack3', pack5: 'plPack5', day: 'plDay',
  appService: 'plAppService', install: 'plInstall', configure: 'plConfigure',
  room3: 'plRoom3', evening: 'plEve', holidayEvening: 'plHolEve',
  ps5: 'plPs5', pack3h: 'plPack3h', pack5h: 'plPack5h',
};
const PL_SIGN = { p1: '1 👤', p2: '2 👤', p3: '3 👤', p4: '4 👤', p5: '5 👤', p6: '6 👤', t20: '1–20', t100: '21–100', more: '101+' };
const plLabel = k => PL_SIGN[k] || (PL_KEY[k] ? T(PL_KEY[k]) : k);
function plNode(obj, path) {
  let h = '';
  for (const key in obj) {
    if (key === 'v') continue;
    const val = obj[key]; const p = path.concat(key); const label = plLabel(key);
    if (Array.isArray(val)) {
      h += '<div class="plrow"><span class="pllab">' + label + '</span>';
      val.forEach((v, i) => { h += '<input type="number" class="plin" data-path="' + p.concat(i).join('.') + '" value="' + (v == null ? '' : v) + '" placeholder="' + (i === 0 ? T('phOnsite') : T('phHome')) + '">'; });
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
  const shown = Object.fromEntries(Object.entries(data.current).filter(([k]) => (k === 'trainingPeriods') === LEARN || k === 'appService'));   // обученията се водят в Pupikes-Install-n-Learn
  box.innerHTML = '<div class="rtitle">' + T('plTitle') + ' <button class="mini" id="plSave">' + T('plSave') + '</button></div>' + plNode(shown, []);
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

const IT_KEY = { install: 'plInstall', configure: 'plConfigure', time: 'itTime', reservation: 'itReservation', laundry: 'plLaundry', room3: 'itRoom3', ps5: 'rmPs', other: 'itOther', aiPlatform: 'plAiSetup' };
function itemLabel(k) {
  if (k === 'ps4') return 'PS4';
  if (IT_KEY[k]) return T(IT_KEY[k]);
  if (k.startsWith('training:')) return T('itTraining') + ' ' + courseName(k.slice(9));
  return k;
}
function acctTable(title, byPeriod) {
  const keys = Object.keys(byPeriod).sort().reverse();
  if (!keys.length) return '';
  let h = '<div class="plghead">' + title + '</div>';
  for (const k of keys) h += '<div class="plrow"><span class="pllab">' + k + '</span><b>' + byPeriod[k].total + ' ' + T('unitSom') + '</b></div>';
  return '<div class="plgroup">' + h + '</div>';
}
async function refreshAcct() {
  const box = $('#acct'); if (!box || !window.api || !window.api.getAccounting) return;
  const a = await window.api.getAccounting();
  let h = '<div class="rtitle">' + T('bAcct') + ' — ' + T('acTotalWord') + ' ' + a.total + ' ' + T('unitSom') + ' (' + T('acPrepaidNote') + ')</div>';
  if (a.roomsPending) h += '<div class="rrow">' + T('rmPending') + ': <b>' + a.roomsPending + ' ' + T('unitSom') + '</b></div>';
  const items = Object.keys(a.byItem || {});
  if (items.length) { h += '<div class="plgroup"><div class="plghead">' + T('acByItemHead') + '</div>'; for (const it of items) h += '<div class="plrow"><span class="pllab">' + itemLabel(it) + '</span><b>' + a.byItem[it] + ' ' + T('unitSom') + '</b></div>'; h += '</div>'; }
  else h += '<div class="rrow muted">' + T('acNone') + '</div>';
  h += acctTable(T('acByDay'), a.byDay) + acctTable(T('acByMonth'), a.byMonth) + acctTable(T('acByYear'), a.byYear);
  box.innerHTML = h;
}

// Събрани отговори от обучението (v1 — само събиране/преглед; оценяването е стъпка 2).
async function refreshAnswers() {
  const box = $('#answers'); if (!box || !window.api || !window.api.getAnswers) return;
  const list = await window.api.getAnswers();
  let h = '<div class="rtitle">' + T('bAnswers') + '</div>';
  if (!list.length) { box.innerHTML = h + '<div class="rrow muted">' + T('ansNone') + '</div>'; return; }
  for (const a of list) {
    const when = new Date(a.ts).toLocaleString(LANGCUR());
    h += '<div class="rrow"><b>' + esc(a.code || '') + '</b>' +
      (a.name ? ' ' + esc(a.name) : '') + (a.course ? ' · ' + esc(courseName(a.course)) : '') +
      (a.lessonNo != null ? ' · ' + T('ansLesson') + ' #' + a.lessonNo : '') +
      (a.dateKey ? ' · ' + esc(a.dateKey) : '') +
      ' <span class="muted">' + esc(when) + '</span>' +
      (a.text ? '<div class="student">' + esc(a.text) + '</div>' : '') +
      (a.drawing ? '<div><img src="' + a.drawing + '" style="max-width:220px;border-radius:6px;background:#fff;margin-top:4px"></div>' : '') +
      '</div>';
  }
  box.innerHTML = h;
}

// Избор на сървърния ИИ (с цензура / без цензура) — един клик, като останалите панели.
// Пресетите сочат двете Ollama инстанции: стандартната (11434, C:) и нецензурираната (11435, E:\uncensored).
const AI_PRESETS = {
  uncensored: { mode: 'uncensored', model: 'dolphin-mixtral:8x7b', ollamaUrl: 'http://127.0.0.1:11435', modelsDir: 'E:\\uncensored' },
  censored:   { mode: 'censored',   model: 'qwen3.5:9b',          ollamaUrl: 'http://127.0.0.1:11434' },
};
async function refreshAI() {
  const box = $('#ai'); if (!box) return;
  let cur = {};
  if (window.api && window.api.getAI) { try { cur = (await window.api.getAI()) || {}; } catch {} }
  let h = '<div class="rtitle">' + T('aiTitle') + '</div>';
  h += '<div class="rrow">' + T('aiCurrent') + ': <b>' +
    (cur.model ? esc(cur.model) + ' <span class="muted">(' + esc(cur.ollamaUrl || '') + ')</span>' : T('aiNone')) +
    '</b></div>';
  const mk = (key, labelKey) => {
    const p = AI_PRESETS[key]; const active = cur.mode === p.mode;
    return '<button class="buy' + (active ? '' : ' ghost') + '" data-ai="' + key + '">' +
      (active ? '✓ ' : '') + esc(T(labelKey)) + ' — ' + esc(p.model) + '</button>';
  };
  h += '<div class="rrow">' + mk('uncensored', 'aiUseUncensored') + ' ' + mk('censored', 'aiUseCensored') + '</div>';
  h += '<div class="rrow muted">' + esc(T('aiNote')) + '</div>';
  box.innerHTML = h;
  box.querySelectorAll('button[data-ai]').forEach(btn => {
    btn.onclick = () => { cmd({ action: 'setAI', payload: AI_PRESETS[btn.getAttribute('data-ai')] }); setTimeout(refreshAI, 150); };
  });
}

function refreshOpenPanels(tick) {
  const modalOpen = $('#modal') && $('#modal').style.display !== 'none';
  if (modalOpen) return;
  if ($('#roster').style.display !== 'none') refreshRoster();
  if ($('#sched') && $('#sched').style.display !== 'none') refreshSched();
  if (!tick && $('#prices').style.display !== 'none') refreshPrices();      // не всяка секунда: триеше цената, докато се пише
  if ($('#rooms') && $('#rooms').style.display !== 'none') refreshRooms();
  if ($('#acct').style.display !== 'none') refreshAcct();
  if ($('#answers') && $('#answers').style.display !== 'none') refreshAnswers();
  if ($('#ai') && $('#ai').style.display !== 'none') refreshAI();
}

async function init() {
  // Език: избор горе вдясно + превод на статичните текстове. Работи и без Electron.
  if (window.PLI18N) {
    window.onI18n = () => { if (window.__lastList) renderClients(window.__lastList); refreshOpenPanels(); };
    window.PLI18N.mountPicker($('#langbox'));
    window.PLI18N.apply(window.PLI18N.cur());
  }
  if (!window.api) return;                     // статичен режим (без Electron)
  const info = await window.api.getInfo();
  $('#srv').textContent = (info.ips[0] ? info.ips.join(', ') : 'localhost') + ':' + info.port;
  renderClients(await window.api.getClients());
  window.api.onClients(renderClients);   // недеструктивен — не трие активно поле
  window.api.onServerError(msg => { $('#srv').textContent = T('errPrefix') + ' ' + msg; });
  const bt = $('#buyTrain'); if (bt) bt.onclick = buyTrainFlow;
  const sr = $('#showRoster'); if (sr) sr.onclick = () => { const box = $('#roster'); box.style.display = box.style.display === 'none' ? 'block' : 'none'; refreshRoster(); };
  const ss = $('#showSched'); if (ss) ss.onclick = () => { const box = $('#sched'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshSched(); };
  const srm = $('#showRooms'); if (srm) srm.onclick = () => { const box = $('#rooms'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshRooms(); };
  const sp = $('#showPrices'); if (sp) sp.onclick = () => { const box = $('#prices'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshPrices(); };
  const sa = $('#showAcct'); if (sa) sa.onclick = () => { const box = $('#acct'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshAcct(); };
  const sn = $('#showAnswers'); if (sn) sn.onclick = () => { const box = $('#answers'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshAnswers(); };
  const sai = $('#showAI'); if (sai) sai.onclick = () => { const box = $('#ai'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshAI(); };
  // В клуба е отворен само един раздел: таблицата със записванията е дълга и би скрила другите под себе си.
  if (!LEARN) document.querySelector('.bar').addEventListener('click', (e) => {
    const id = e.target.id && e.target.id.replace(/^show/, '').toLowerCase(), mine = id && document.getElementById(id);
    if (mine && mine.style.display !== 'none') for (const x of document.querySelectorAll('.roster')) if (x !== mine) x.style.display = 'none';
  });
  setInterval(async () => {
    if (window.__paused) return;
    renderClients(await window.api.getClients());   // недеструктивен
    refreshOpenPanels(true);
  }, 1000);
}
init();
