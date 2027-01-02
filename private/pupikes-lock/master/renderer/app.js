'use strict';
/* Мастер интерфейс. Работи и при липсващ window.api (за статичен преглед/снимка).
 * Текстовете са през i18n (window.PLI18N) — 15 езика; избор на език горе вдясно. */

const $ = s => document.querySelector(s);
// Същият екран служи и на Pupikes-Install-n-Learn (копира се при билд): там са обученията, в клуба — всичко останало.
const LEARN = document.body.dataset.app === 'learn';
const T = (k, p) => (window.PLI18N ? window.PLI18N.t(k, p) : k);
const LANGCUR = () => (window.PLI18N ? window.PLI18N.cur() : 'bg');
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const STKEY = { active: 'stActive', expired: 'stExpired', waiting: 'stWaiting', unlocked: 'stUnlocked', offline: 'stOffline', admin: 'stAdmin', empty: 'stEmpty', over: 'wsOver' };
const stName = s => T(STKEY[s] || '') || s;
const COURSE_KEY = { programming: 'cProgramming', english: 'cEnglish', italian: 'cItalian', bulgarian: 'cBulgarian', typing_bg: 'cTypingBg', typing: 'cTypingRu', typing_en: 'cTypingEn', ai: 'cAi' };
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
function cmd(payload) { if (payload.action === 'lock') unlockTry.delete(payload.code); if (window.api) window.api.cmd(payload); }

/* ── Модален диалог (Electron НЕ поддържа window.prompt/confirm) ── */
// options и text може да са функция от попълненото: тогава се преизчисляват при всяка промяна (before чете пресните данни).
function uiForm(title, fields, before) {
  return new Promise(resolve => {
    const m = $('#modal'), body = $('#modal-body');
    $('#modal-title').textContent = title; body.innerHTML = '';
    const inputs = {}, live = fields.filter(f => typeof f.options === 'function' || f.type === 'info');
    const fill = (el, list, want) => { el.innerHTML = ''; for (const o of list) { const op = document.createElement('option'); op.value = o.value; op.textContent = o.label; op.disabled = !!o.disabled; el.appendChild(op); } const ok = list.filter(o => !o.disabled); if (el.size > 1 && ok.length !== 1 && !ok.some(o => o.value === want)) el.selectedIndex = -1; else el.value = ok.some(o => o.value === want) ? want : (ok[0] || { value: '' }).value; };      // дълъг списък: нищо не е избрано предварително
    for (const f of fields) {
      const lab = document.createElement('label'); lab.className = 'modal-field'; lab.textContent = f.label || (f.type === 'info' ? '' : f.key);
      let el;
      if (f.type === 'info') { el = document.createElement('div'); el.className = 'modal-info'; el.textContent = f.wait || ''; }
      else if (f.type === 'select') { el = document.createElement('select'); if (f.size) el.size = f.size; if (typeof f.options !== 'function') fill(el, f.options, f.value != null ? f.value : (f.options[0] && f.options[0].value)); }
      else {
        el = document.createElement('input'); el.type = f.type || 'text';
        if (f.value != null) el.value = f.value; if (f.placeholder) el.placeholder = f.placeholder;
        if (f.type === 'checkbox') lab.classList.add('check');
        if (f.min != null) el.min = f.min; if (f.max != null) el.max = f.max;
      }
      lab.appendChild(el); body.appendChild(lab); inputs[f.key] = el;
    }
    const values = () => { const out = {}; for (const k in inputs) out[k] = inputs[k].type === 'checkbox' ? inputs[k].checked : inputs[k].value; return out; };
    let turn = 0, ready = Promise.resolve();
    const refresh = () => { const my = ++turn; ready = (async () => { if (before) await before(values()); if (my !== turn) return ready; for (const f of live) { const el = inputs[f.key]; if (f.type === 'info') el.textContent = f.text(values()); else fill(el, f.options(values()), el.value || f.value); } })(); return ready; };
    if (live.length) refresh(); body.onchange = live.length ? refresh : null; body.oninput = fields.some(f => f.size) ? (e) => { if (e.target.tagName === 'INPUT') refresh(); } : null;
    m.style.display = 'flex';
    const first = body.querySelector('input,select'); if (first) setTimeout(() => first.focus(), 30);
    const done = (val) => { turn++; m.style.display = 'none'; $('#modal-ok').onclick = null; $('#modal-cancel').onclick = null; body.onchange = body.oninput = null; resolve(val); };
    $('#modal-ok').onclick = async () => { let r; do { r = ready; await r; } while (r !== ready); if (m.style.display !== 'none') done(values()); };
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
  // Едър номер: в залата стои вместо полето (там номерът се сменя от „Тип“), а в края на реда се повтаря за всички
  tdNum.className = 'numcell'; R.no = document.createElement('b'); R.no.className = 'no'; R.tdNo2 = document.createElement('td'); R.tdNo2.className = 'numcell no2'; R.no2 = document.createElement('b'); R.no2.className = 'no'; R.tdNo2.appendChild(R.no2);
  tdNum.append(R.no, numBox);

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
  R.sel.onchange = () => {
    setTimeout(() => R.sel.blur(), 0);                                       // докато е на фокус, редът не го обновява
    const [kind, slot] = R.sel.value.split(':');
    if (kind === 'place') { cmd({ action: 'assign', code: R.code, payload: { place: R.sel.value.slice(6) } }); return; }
    if (slot) { cmd({ action: 'assign', code: R.code, kind, slot: Number(slot) }); return; }
    if (R.sel.value !== 'unassigned') cmd({ action: 'assign', code: R.code, kind: R.sel.value });
  };
  tdType.appendChild(R.sel);

  R.tdSt = document.createElement('td');
  R.tdRem = document.createElement('td'); R.tdRem.className = 'remain';

  // Часове + Купи
  const tdHours = document.createElement('td');
  R.hoursInput = document.createElement('input'); R.hoursInput.type = 'number'; R.hoursInput.min = 1; R.hoursInput.max = 4; R.hoursInput.step = 1; R.hoursInput.value = 1;
  R.buyBtn = document.createElement('button'); R.buyBtn.className = 'p give';
  R.buyBtn.onclick = () => (LEARN ? cmd({ action: 'buyTime', code: R.code, hours: Number(R.hoursInput.value), name: (R.c && R.c.user) || '' }) : timeForm({ code: R.code }));
  const hoursBox = document.createElement('div'); hoursBox.className = 'hours'; hoursBox.append(R.hoursInput, R.buyBtn); if (!LEARN) R.hoursInput.style.display = 'none';        // часът се избира при плащането
  tdHours.appendChild(hoursBox);

  R.tdActions = document.createElement('td');
  tr.append(tdNum, tdUser, R.tdCode, tdMachine, tdType, R.tdSt, R.tdRem, tdHours, R.tdActions, R.tdNo2);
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

// Версията на клиентската програма под кода. „Стара версия“ = на сайта има по-нова (само тогава „Обнови“ има какво да сложи) или е отпреди 1.0.51, без версия.
const clientExe = (c) => 'Pupikes-Club-Client-' + (c.kind === 'home' ? 'home' : 'office');
const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
const oldVer = (c) => !c.ver || (!!latest[clientExe(c)] && older(c.ver, latest[clientExe(c)]));
function showVer(td, c) {
  if (c.admin || c.virtual || c.ver == null) return;
  const d = document.createElement('div'), old = oldVer(c); d.className = 'ver' + (old ? ' old' : ''); d.textContent = (old ? '⚠ ' : '') + [clientExe(c) + (c.ver ? ' ' + c.ver : ''), old && T('rnOld')].filter(Boolean).join(' — '); td.appendChild(d);
}
// Иконите на реда: ⟳ обнови програма, 🖥 пусни програма, 📷 скрийншоти. Последната отваря направените; няма ли — прави нов.
function rowIcons(td, c) {
  if (!ADMIN() || c.virtual || c.kind === 'unassigned' || !window.api || !window.api.getLatest) return;
  const box = document.createElement('div'), n = (c.progs || []).filter((p) => isOld(p)).length, w = shotWait.has(c.code); box.className = 'icons';
  const icon = (text, tip, go, off) => { const b = document.createElement('button'); b.className = 'shot-tag upd'; if (text[0] === '⟳') b.append(turning(upGoing(c)), text.slice(1)); else b.textContent = text; b.title = tip; b.setAttribute('aria-label', tip + ': ' + c.code); b.disabled = !!off; b.onclick = go; box.appendChild(b); };
  icon('⟳' + (n ? ' ' + n : ''), T('pgOpen'), () => openProgs(c.code)); icon('🖥', T('poOpen'), () => openProgs(c.code, true));
  icon((w ? '⏳' : '📷') + (c.shots ? ' ' + c.shots : ''), T(c.shots ? 'shOpen' : 'shTake'), () => (c.shots ? openShots(c) : takeShot(c.code)), w || (!c.shots && !c.online)); icon(c.crash && CR_GO.includes(c.crash.s) ? '⏳' : '🩺', T('crBtn'), () => openCrash(c.code)); td.appendChild(box);
}
// Програмите на един компютър. Старата е бутон: натискането я обновява. Какво има и кое е ново се пита при всяко отваряне.
let latest = {}, latestOk = true, progCode = null, progRun = false;      // progRun: същият екран, но натискането пуска програмата
// „-office“ и „-home“ са имена на файлове; на екрана пише за кои компютри е програмата
const pgName = (s) => String(s || '').replace(/Pupikes-Club-Client-(office|home)/g, (_, k) => 'Pupikes-Club · ' + T(k === 'office' ? 'cpOf' : 'cpHm'));
const isOld = (p) => !!latest[p.exe] && (!p.v || older(p.v, latest[p.exe]));
async function askLatest() { if (!window.api || !window.api.getLatest || !ADMIN()) return; const r = await window.api.getLatest(); if (r) { const was = JSON.stringify(latest); latest = r.map; latestOk = r.ok; if (JSON.stringify(latest) !== was) for (const c of window.__lastList || []) if (rowCache[c.code]) updateRow(rowCache[c.code], c); } if (progCode) drawProgs(); }
if (!LEARN) { setTimeout(askLatest, 3000); setInterval(askLatest, 60000); }
const GOING = { wait: ['⏳', 'rnsWait'], need: ['⏳', 'rnsWait'], sent: ['⟳', 'pgNow'], run: ['⟳', 'pgNow'], fail: ['✗', 'rnsFail'], refused: ['✗', 'rnsRefused'] };
// Каква е грешката: познатите — с думи, и винаги точният текст от компютъра.
const errText = (log, exe) => { const l = String(log || '').split('\n').map((x) => x.trim()).filter((x) => x && !/^(exit \d+|OK: .*|DOWNLOAD .*|INSTALL)$/.test(x)), own = l.find((x) => x.startsWith('ERROR: ' + exe + ': ')), raw = (own ? own.slice(exe.length + 9) : l.join(' ')).slice(0, 300), k = /HTTP 40[13]/.test(raw) ? 'erAuth' : /EBUSY|EPERM|EACCES/.test(raw) ? 'erBusy' : /INTERRUPTED/.test(raw) ? 'erStop' : /fetch failed|HTTP \d|ENOTFOUND|ECONN|ETIMEDOUT|terminated/.test(raw) ? 'erNet' : /ENOSPC/.test(raw) ? 'erDisk' : ''; return k ? T(k) + ' (' + raw + ')' : raw; };
const badText = (key, u, exe) => { const e = errText(u.log, exe); return T(key) + (e ? ': ' + e : ''); };
const progState = (c, p) => { const u = (c.upd || {})[p.exe]; if (!u || !isOld(p)) return null; if (u.s === 'done') return Date.now() - u.at < 180000 ? { icon: '⟳', text: T('pgNow'), busy: true } : null; const g = GOING[u.s]; return g && { icon: g[0], text: getText(u.log) || (u.s === 'fail' ? badText(g[1], u, p.exe) : T(g[1])), busy: g[0] !== '✗', log: getText(u.log) || u.log }; };
const runState = (c, p) => { const u = (c.opn || {})[p.exe]; if (!u || Date.now() - u.at > 200000) return null; if (u.s === 'done') return Date.now() - u.at < 15000 ? { icon: '✓', text: T('poDone') } : null; const g = GOING[u.s]; return g && { icon: g[0], text: g[0] === '✗' ? (/OLD VERSION/.test(u.log) ? T('rnOld') : u.s === 'fail' ? badText(g[1], u, p.exe) : T(g[1])) : T('poNow'), busy: g[0] !== '✗', log: u.log }; };
function drawProgs() {
  const c = (window.__lastList || []).find((x) => x.code === progCode); if (!c) return closeProgs();
  $('#pgName').textContent = (progRun ? '🖥 ' : '⟳ ') + (c.kind === 'office' ? '№' + c.slot + ' ' : '') + ((c.name && c.name !== String(c.seq) ? c.name : c.host) || c.code); $('#pgWhen').textContent = c.code + (c.online ? '' : ' · ' + T('stOffline')); $('#pgClose').textContent = T('shClose');
  const list = c.progs || [];
  $('#pgMsg').textContent = [!progRun && !latestOk && T('pgNet'), !c.progs ? T(c.online ? 'pgWait' : 'pgNone') : !c.online ? T(progRun ? 'poOff' : 'pgOff') : ''].filter(Boolean).join(' ');
  const box = $('#pgList'), seen = JSON.stringify([LANGCUR(), progRun, c.online, list.map((p) => [p, latest[p.exe], (progRun ? runState : progState)(c, p)])]); if (box.dataset.seen === seen) return; box.dataset.seen = seen; const at = document.activeElement && document.activeElement.dataset.exe; box.replaceChildren();
  for (const p of list) {
    const b = document.createElement('button'), old = !progRun && isOld(p), s = (progRun ? runState : progState)(c, p), line = (t, x) => { const e = document.createElement('span'); e.className = t; e.textContent = x; b.appendChild(e); };
    b.className = 'pg' + (old ? ' old' : progRun ? ' run' : ''); b.dataset.exe = p.exe; b.disabled = (progRun ? !c.online : !old) || !!(s && s.busy); if (s && s.log) b.title = s.log; b.onclick = () => updateProg(p.exe);
    line('pg-n', pgName(p.exe)); line('pg-v', old ? (p.v || '?') + ' → ' + latest[p.exe] : p.v || '?'); line('pg-s' + (s && s.icon === '✗' ? ' bad' : ''), s ? s.icon + ' ' + s.text : progRun ? '▶ ' + T('poPress') : old ? '⬆ ' + T('pgPress') : latest[p.exe] ? '✓ ' + T('pgLast') : ''); box.appendChild(b); if (p.exe === at) b.focus();
  }
}
async function updateProg(exe) { const r = await window.api.ask({ action: progRun ? 'open' : 'update', code: progCode, payload: { apps: [exe] } }); if (r && !r.ok) $('#pgMsg').textContent = T(r.error === 'offline' ? 'poOff' : RUN_BAD[r.error] || 'rmError'); else drawProgs(); }
// „Update All Office / Home“: всяка стара програма на всеки компютър от групата, със същата команда като единичния бутон.
// Изключеният я получава, щом се включи; -office чака клиентът да си тръгне.
const uaBusy = { office: false, home: false };
// Обновява ли се нещо на този компютър точно сега. Изключен компютър и -office, който чака клиента да си тръгне, не се броят: те само чакат.
const upGoing = (c) => c.online && (c.progs || []).some((p) => { const s = isOld(p) && progState(c, p); return s && s.busy && (s.icon === '⟳' || c.status !== 'active'); });
// Въртящото се кръгче. Редът се чертае наново всяка секунда, затова върви по часовника и не подскача.
const turning = (on) => { const e = document.createElement('span'); e.textContent = '⟳'; if (on) { e.className = 'turn'; e.style.animationDelay = '-' + Date.now() % 1000 + 'ms'; } return e; };
// №1 участва само в обновяването; заключването и рестартът на „всички“ не го засягат
const uaPcs = (kind) => (window.__lastList || []).filter((c) => c.kind === kind && !c.virtual && (!c.admin || c.progs)), uaName = (c) => (c.kind === 'office' && c.slot != null ? '№' + c.slot : c.name && c.name !== String(c.seq) ? c.name : c.host || c.code);
const uaOld = (c) => (c.progs || []).filter((p) => isOld(p)), uaTodo = (c) => uaOld(c).filter((p) => { const s = progState(c, p); return !s || !s.busy; }).map((p) => p.exe);
function drawUpdAll() {
  const box = $('#updAll'); if (!box) return; if (LEARN || !window.api || !window.api.getLatest) { box.style.display = 'none'; return; } const g = { now: [], wait: [], fail: [], none: [] };
  for (const [id, kind, key] of [['#uaOffice', 'office', 'uaOffice'], ['#uaHome', 'home', 'uaHome']]) {
    const pcs = uaPcs(kind), n = pcs.filter((c) => uaTodo(c).length).length, b = $(id), t = ' ' + T(key) + (n ? ' (' + n + ')' : ''), on = uaBusy[kind] || pcs.some(upGoing), key2 = on + t; if (b.dataset.seen !== key2) { b.dataset.seen = key2; b.replaceChildren(turning(on), t); b.setAttribute('aria-busy', on); } b.disabled = uaBusy[kind] || !n;      // няма стара програма или всичко е пратено → изключен
    for (const c of pcs) { if (!c.progs) { g.none.push(uaName(c)); continue; } const st = uaOld(c).map((p) => { const s = progState(c, p); if (s && s.icon === '✗') g.fail.push('✗ ' + uaName(c) + ' ' + pgName(p.exe) + ' — ' + s.text); return s; }).filter(Boolean); if (st.some((s) => s.icon === '⟳')) g.now.push(uaName(c)); else if (st.some((s) => s.busy)) g.wait.push(uaName(c)); }
  }
  const line = (i, k, a) => a.length && i + ' ' + T(k) + ': ' + a.join(', '), all = [...uaPcs('office'), ...uaPcs('home')], m = [!latestOk && '⚠ ' + T('pgNet'), line('⟳', 'pgNow', g.now), line('⏳', 'rnsWait', g.wait), line('⚠', 'uaNone', g.none)].filter(Boolean).join(' · ') + g.fail.map((x) => '\n' + x).join('') || (all.length && Object.keys(latest).length && !all.some((c) => uaOld(c).length) ? '✓ ' + T('pgLast') : '');
  if ($('#uaMsg').textContent !== m) $('#uaMsg').textContent = m;
}
// „Lock/Unlock All“: един бутон за всички включени компютри в залата (домашните не се заключват). Има ли отключен — заключва всички; иначе отключва.
// Платеното време спира при заключване и продължава при отключване, както при единичните бутони.
let laBusy = null;      // 'lock' | 'unlock', докато компютрите отговорят
const laPcs = () => uaPcs('office').filter((c) => c.online && !c.admin), laOpen = (c) => c.status === 'unlocked' || c.status === 'active';
function drawLockAll() {
  const b = $('#laBtn'); if (!b) return; const pcs = laPcs(), open = pcs.filter(laOpen).length, act = laBusy || (open ? 'lock' : 'unlock'), t = (laBusy ? '' : act === 'lock' ? '🔒' : '🔓') + ' ' + T(act === 'lock' ? 'laLock' : 'laUnlock') + ' (' + (act === 'lock' ? open : pcs.length - open) + ')', key = laBusy + t;
  if (b.dataset.seen !== key) { b.dataset.seen = key; b.replaceChildren(...(laBusy ? [turning(true)] : []), t); b.setAttribute('aria-busy', !!laBusy); } b.disabled = !!laBusy || !pcs.length;
}
async function lockAll() {
  if (laBusy) return; let pcs = laPcs(); const act = pcs.some(laOpen) ? 'lock' : 'unlock', paid = pcs.filter((c) => c.status === 'active'); if (!pcs.length) return;
  if (act === 'lock' && paid.length && !await uiConfirm(T('laAsk', { list: paid.map(uaName).join(', ') }))) return; if (laBusy) return;
  laBusy = act; const left = () => laPcs().filter((c) => codes.has(c.code) && laOpen(c) === (act === 'lock')), codes = new Set(laPcs().filter((c) => laOpen(c) === (act === 'lock')).map((c) => c.code)); drawLockAll();
  try { for (const code of codes) cmd({ action: act, code }); for (let i = 0; i < 50 && left().length; i++) await new Promise((r) => setTimeout(r, 200)); } finally { laBusy = null; drawLockAll(); }
  const bad = left(); if (bad.length) await uiConfirm(T('laFail', { list: bad.map(uaName).join(', ') }));
}
if ($('#laBtn')) $('#laBtn').onclick = lockAll;
// „Команда до всички“: екранът с командите, готов за програма на всички компютри
if ($('#caBtn')) $('#caBtn').onclick = () => { runPick = pickOf({ office: true, home: true }); runWant = 'start'; runForm = null; openView('run'); };
async function updateAll(kind) {
  if (uaBusy[kind]) return; uaBusy[kind] = true; drawUpdAll();
  try {
    for (const c of uaPcs(kind)) if (c.online) await window.api.ask({ action: 'programs', code: c.code }); await askLatest(); await new Promise((r) => setTimeout(r, 4000));      // първо пресен списък от всеки компютър
    for (const c of uaPcs(kind)) { const apps = uaTodo(c); if (!apps.length) continue; const r = await window.api.ask({ action: 'update', code: c.code, payload: { apps } }); if (!r || !r.ok) { await uiConfirm(uaName(c) + ': ' + T(RUN_BAD[r && r.error] || 'rmError')); break; } }
  } finally { uaBusy[kind] = false; drawUpdAll(); }
}
// Докато тестваме: кой от трите бутона е натиснат, кога и как (master/press-log.cjs → butoni.log)
if ($('#updAll')) $('#updAll').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || LEARN || !window.api || !window.api.pressed) return;
  Promise.resolve(window.api.pressed({ button: b.id === 'laBtn' ? (laPcs().some(laOpen) ? 'lock' : 'unlock') : b.id, how: !e.isTrusted ? 'code' : e.detail ? 'mouse' : 'key', x: e.clientX, y: e.clientY })).catch(() => {}); }, true);
if ($('#uaOffice')) { $('#uaOffice').onclick = () => updateAll('office'); $('#uaHome').onclick = () => updateAll('home'); }
const progKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeProgs(); } };
function closeProgs() { progCode = null; $('#progs').style.display = 'none'; document.removeEventListener('keydown', progKey, true); }
function openProgs(code, run) { progCode = code; progRun = !!run; delete $('#pgList').dataset.seen; $('#progs').style.display = 'flex'; $('#pgClose').onclick = closeProgs; document.addEventListener('keydown', progKey, true); $('#pgClose').focus(); drawProgs(); cmd({ action: 'programs', code }); askLatest(); }
// Pupikes-Desk на друг компютър: номер, пароли и QR код идват сами оттам и се сменят тук, щом се сменят там.
let dkCode = null, dkSeen = '', dkSay = '', dkBusy = false, dkAt = '';
// „DOWNLOAD 66 78 84 45“ и „INSTALL“ от client/get-learn.cjs → текст на избрания език
const getText = (log) => { const m = /^DOWNLOAD (\d+) (\d+) (\d+) (\d+)$/.exec(log || ''); return m ? T('dlNow', { done: m[1], all: m[2], pct: m[3], left: Math.floor(m[4] / 60) + ':' + String(m[4] % 60).padStart(2, '0') }) : log === 'INSTALL' ? T('dlInst') : ''; };
const dkKey = (e) => { if (e.key === 'Escape' && $('#modal').style.display === 'none') { e.preventDefault(); closeDesk(); } };
function closeDesk() { dkCode = null; $('#desk').style.display = 'none'; $('#dkBody').innerHTML = ''; document.removeEventListener('keydown', dkKey, true); }
function openDesk(code) { dkCode = code; dkSeen = dkSay = ''; $('#desk').style.display = 'flex'; $('#dkClose').onclick = closeDesk; document.addEventListener('keydown', dkKey, true); $('#dkClose').focus(); drawDesk(); }
async function drawDesk() {
  const code = dkCode, c = code && (window.__lastList || []).find(x => x.code === code); if (!code) return; if (!c) return closeDesk();
  const run = c.deskRun || null, going = !!run && ['wait', 'sent', 'run', 'need'].includes(run.s), key = JSON.stringify([code, c.desk, c.online, run, dkSay, dkBusy, dkAt, LANGCUR(), c.name, c.slot]); if (key === dkSeen) return; dkSeen = key;
  const d = c.desk ? await window.api.desk({ do: 'get', code }) : null; if (dkCode !== code || key !== dkSeen) return;
  $('#dkName').textContent = '🖥 Pupikes-Desk · ' + (c.kind === 'office' ? '№' + c.slot + ' ' : '') + ((c.name && c.name !== String(c.seq) ? c.name : c.host) || c.code); $('#dkClose').textContent = T('shClose');
  $('#dkWhen').textContent = c.code + (c.online ? '' : ' · ' + T('stOffline')) + (d && d.until ? ' · ' + T('dkUntil', { time: clock(d.until, true) }) : '');
  $('#dkMsg').innerHTML = dkBusy ? '<i class="spin"></i>' + esc(getText(dkAt) || T('dkOpening')) : going ? '<i class="spin"></i>' + esc(run.s === 'run' && getText(run.log) || T(run.s === 'run' ? 'dkWait' : run.s === 'need' ? 'rnsNeed' : 'rnsWait')) : dkSay ? esc(dkSay) : run && (run.s === 'fail' || run.s === 'refused') && !d ? '✗ ' + esc(run.s === 'refused' ? T('rnsRefused') : /OLD VERSION/.test(run.log) ? T('rnOld') : run.log) : d ? '' : esc(T('dkNone'));
  const row = (k, v) => '<label class="dk-r"><span>' + esc(T(k)) + '</span><input readonly value="' + esc(v) + '"><button class="mini" data-copy>' + esc(T('dkCopy')) + '</button></label>';
  $('#dkBody').innerHTML = (d ? '<div class="dk-qr">' + PSQR.svg(d.id + '\n' + d.full + '\n' + d.view, { ecl: 'M', scale: 7, border: 4, light: '#ffffff', dark: '#000000' }) + '</div>' : '') + '<div class="dk-i">' + (d ? row('dkNo', d.id.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3')) + row('dkFull', d.full) + row('dkView', d.view) + '<button class="buy" id="dkGo"' + (dkBusy || !c.online ? ' disabled' : '') + '>▶ ' + esc(T('dkGo')) + '</button> <button class="buy ghost" id="dkLook"' + (dkBusy || !c.online ? ' disabled' : '') + '>👁 ' + esc(T('dkLook')) + '</button> ' : '') + '<button class="buy ghost" id="dkThere"' + (going ? ' disabled' : '') + '>' + esc(T('dkThere')) + '</button></div>';
  $('#dkBody').onclick = (e) => { const b = e.target.closest('[data-copy]'); if (!b) return; e.preventDefault(); const i = b.previousElementSibling; i.select(); document.execCommand('copy'); b.textContent = '✓'; setTimeout(() => { b.textContent = T('dkCopy'); }, 1200); };
  const go = async (view) => { if (dkBusy) return; dkBusy = true; dkSay = dkAt = ''; drawDesk(); const tick = setInterval(async () => { dkAt = await window.api.desk({ do: 'at' }).catch(() => '') || ''; drawDesk(); }, 1000), r = await window.api.desk({ do: 'open', code, view }).catch(() => null); clearInterval(tick); dkBusy = false; dkAt = ''; dkSay = r && r.ok ? '' : '✗ ' + (r && r.error === 'old' ? T('dkOld') : T('dkBad') + (r && r.log ? ' (' + r.log + ')' : '')); drawDesk(); };
  if (d) { $('#dkGo').onclick = () => go(false); $('#dkLook').onclick = () => go(true); if (c.admin) $('#dkGo').hidden = $('#dkLook').hidden = true; }      // №1 не се свързва сам със себе си: номерът е за телефона
  $('#dkThere').onclick = async () => { if (await uiConfirm(sureText('Pupikes-Desk', [c]))) { dkSay = ''; await runAct('run', { preset: 'desk', codes: [code] }); drawDesk(); } };
}

// 🩺 Логовете при срив на един компютър (master/crash-log.cjs). В залата се взимат наново при всяко отваряне; вкъщи човекът дава съгласие всеки път, затова наново е само с бутона.
const CR_GO = ['wait', 'sent', 'run', 'need'], CR_RANK = { bsod: 0, power: 0, gpu: 0, hw: 0, heat: 0, disk: 0, mem: 0, svc: 1, upd: 1, off: 2, hang: 3, app: 3 };
// Кодът на синия екран → коя част най-често е виновна
const CR_CODE = { gpu: [0x116, 0x117, 0x119, 0x141, 0x10e, 0x113, 0xea], ram: [0x1a, 0x4e, 0x50, 0x12b, 0x2e, 0x19, 0xc5], disk: [0x24, 0x7a, 0x77, 0x7b, 0xed, 0xf4, 0x154], hw: [0x124, 0x9c, 0x101], sys: [0xef, 0xc000021a, 0x74, 0xc0000221], drv: [0xa, 0xd1, 0x9f, 0x3b, 0x7e, 0x1e, 0x133, 0x139, 0xc4, 0xc9, 0xd5] };
const crCause = (e) => (e.k === 'bsod' ? Object.keys(CR_CODE).find((k) => CR_CODE[k].includes(parseInt(e.d, 16))) || 'unk' : { gpu: 'gpu', hw: 'hw', heat: 'hw', disk: 'disk', mem: 'mem', power: 'pwr' }[e.k]);
let crCode = null, crSeen = '', crLast = null, crSay = '';
const crKey = (e) => { if (e.key === 'Escape' && $('#modal').style.display === 'none') { e.preventDefault(); closeCrash(); } };
function closeCrash() { crCode = null; crLast = null; $('#crash').style.display = 'none'; $('#crBody').innerHTML = ''; document.removeEventListener('keydown', crKey, true); }
async function askCrash() { const code = crCode; crSay = ''; const r = await window.api.ask({ action: 'crash', code }); if (crCode !== code) return; if (!r || !r.ok) crSay = T(RUN_BAD[r && r.error] || 'rmError'); drawCrash(); }
function openCrash(code) {
  crCode = code; crSeen = crSay = ''; crLast = null; const c = (window.__lastList || []).find((x) => x.code === code); $('#crash').style.display = 'flex'; $('#crClose').onclick = closeCrash; $('#crNew').onclick = askCrash; document.addEventListener('keydown', crKey, true); $('#crClose').focus(); drawCrash();
  if (c && (c.kind === 'office' || !c.crash)) askCrash();
  $('#crCopy').onclick = () => { if (!crLast) return; const a = document.createElement('textarea'); a.value = crLast.log; $('#crash').appendChild(a); a.select(); document.execCommand('copy'); a.remove(); $('#crCopy').textContent = '✓'; setTimeout(() => { $('#crCopy').textContent = T('dkCopy'); }, 1200); };
}
async function drawCrash() {
  const code = crCode, c = code && (window.__lastList || []).find((x) => x.code === code); if (!code) return; if (!c) return closeCrash();
  const st = c.crash || null, going = !!st && CR_GO.includes(st.s), key = JSON.stringify([code, st, c.online, crSay, LANGCUR(), c.name, c.slot]); if (key === crSeen) return; crSeen = key;
  const r = st && !going ? await window.api.ask({ action: 'crash', code, payload: { read: true } }) : null; if (crCode !== code || key !== crSeen) return; if (r && r.last) crLast = r.last;
  $('#crName').textContent = '🩺 ' + T('crBtn') + ' · ' + (c.kind === 'office' ? '№' + c.slot + ' ' : '') + ((c.name && c.name !== String(c.seq) ? c.name : c.host) || c.code); $('#crClose').textContent = T('shClose'); $('#crNew').textContent = '⟳ ' + T('crNew'); $('#crNew').disabled = going; $('#crCopy').textContent = T('dkCopy'); $('#crCopy').disabled = !crLast;
  $('#crWhen').textContent = (crLast ? clock(crLast.at, true) : c.code) + (c.online ? '' : ' · ' + T('stOffline'));
  $('#crMsg').innerHTML = crSay ? '✗ ' + esc(crSay) : going ? '<i class="spin"></i>' + esc(T(!c.online ? 'crOff' : st.s === 'run' ? 'crRead' : 'rnsWait')) : st && st.s === 'refused' ? '✗ ' + esc(T('rnsRefused')) : '';
  if (!crLast || crLast.s === 'refused') { $('#crBody').innerHTML = ''; return; }
  const L = crLast.log.split('\n'), of = (k) => L.filter((x) => x.startsWith(k + '|')).map((x) => x.slice(2)), ev = of('E').map((x) => { const [k, t, n, a, ...d] = x.split('|'); return { k, t, n: +n, a, d: d.join('|') }; }).filter((e) => e.k in CR_RANK), part = (t, h) => (h ? '<h3>' + esc(t) + '</h3>' + h : '');
  const row = (e) => '<div class="cr-e r' + CR_RANK[e.k] + '"><span>' + esc(e.t) + '</span><b>' + esc(T('cr_' + e.k)) + (e.n > 1 ? ' ×' + e.n : '') + '</b>' + (e.a || e.d ? '<small>' + esc([e.a && T('crAlive', { time: e.a }), e.d].filter(Boolean).join(' · ')) + '</small>' : '') + '</div>';
  if (!of('S').length) { $('#crBody').innerHTML = '<pre>' + esc(crLast.log) + '</pre>'; return; }
  // Вероятната причина: първо сините екрани (най-новият отпред), после другите системни грешки; „угаснал“ е последно, защото там причина не е записана
  const bad = ev.filter((e) => CR_RANK[e.k] < 2), off = ev.filter((e) => CR_RANK[e.k] === 2), prog = ev.filter((e) => CR_RANK[e.k] === 3), sys = ev.filter((e) => CR_RANK[e.k] === 0), ord = (e) => (e.k === 'bsod' ? 0 : e.k === 'power' ? 2 : 1), why = [...new Set(sys.slice().sort((a, b) => ord(a) - ord(b)).map(crCause))];
  const S = of('S'), room = /; \w: (\d+) GB free \/ (\d+) GB/.exec(S.join('\n')); if (!why.includes('disk') && S.some((x) => /^Disk .*: (Warning|Unhealthy)$/.test(x))) why.unshift('disk'); if (room && +room[1] < 10) why.push('full');
  if (/^sfc .*could not repair [1-9]/m.test(S.join('\n')) && !why.includes('sys')) why.push('sys'); if (/^Now: .* busy (8[5-9]|9\d|100) %/m.test(S.join('\n'))) why.push('busy');
  // Часовникът на компютъра спрямо този на администратора; отчетът пристига до минути след като е направен
  const now = /now (\d+)\.(\d+) (\d+):(\d+):(\d+)/.exec(S[0] || ''), at = new Date(crLast.at); if (now && Math.abs(new Date(at.getFullYear(), now[2] - 1, +now[1], +now[3], +now[4], +now[5]) - at) > 1800000) why.push('clock');
  const diag = (why.length ? why : ['none']).map((k) => '<div class="cr-d' + (k === 'none' ? ' ok' : '') + '">' + esc(T('dg_' + k)) + '</div>').join('');
  $('#crBody').innerHTML = part(T('crDiag'), diag) + part(T('crEvents'), bad.map(row).join('') || '<div class="cr-e"><span>✓</span><b>' + esc(T('crNone')) + '</b></div>') + part(T('cr_off'), off.map(row).join('')) + part(T('crState'), '<pre>' + esc(of('S').join('\n')) + '</pre>') + part(T('crLog'), of('L').length ? '<pre>' + esc(of('L').join('\n')) + '</pre>' : '') + (prog.length ? '<details><summary>' + esc(T('crProgs')) + ' (' + prog.length + ')</summary>' + prog.map(row).join('') + '</details>' : '');
}

// Знаците за рестарт и изключване от самия Windows (шрифт Segoe MDL2 Assets: #rnWhat и .pwr в style.css); телефонът го няма и взима обикновените
const PWR = window.parent.PHONE ? { restart: '↻', off: '⏻' } : { restart: '\uE777', off: '\uE7E8' };
// Бутоните за изключване и рестарт в „Инсталирай“ и „Инсталирай всички“: само докато компютърът е включен, иначе няма кой да получи командата
const PW_BTN = [['shutdown', PWR.off, 'inStop', 'rnOff'], ['restart', PWR.restart, 'inRst', 'rnRestart']], pwBusy = (p) => !!p && CR_GO.includes(p.s), pwNew = (p) => (pwBusy(p) || (p && Date.now() - p.at < 300000) ? p : null);      // pwNew: отговор отпреди повече от 5 минути не се показва
const pwText = (p) => (p ? T(p.do === 'shutdown' ? 'inStop' : 'inRst') + ': ' + T({ wait: 'rnsWait', sent: 'rnsRun', run: 'rnsRun', need: 'rnsNeed', done: 'rnsDone', reboot: 'rnsDone', refused: 'rnsRefused', stop: 'rnsStop' }[p.s] || 'rnsFail') : '');
const pwIn = (ic, k) => '<span class="pwr" aria-hidden="true">' + ic + '</span> ' + esc(T(k));
async function pwAsk(l, pre, still = () => true) { if (!l.length || !(await uiConfirm(pre === 'shutdown' ? T('rnOffTo', { to: pcList(l) }) : sureText(T('rnRestart'), l))) || !still()) return false; await runAct('run', { preset: pre, codes: l.map((c) => c.code) }); return true; }
// Бутоните горе са за целия отворен раздел: само включените и без №1, иначе -admin ще спре себе си по средата
const alGroup = () => alPcs().filter((c) => c.online && !c.admin && !pwBusy((alRuns[c.code] || {}).pw));
// „Инсталирай всички“: всички компютри по раздели (офис, домашни по 30) с частите, паметта по плочки, дисковете, Windows и какво работи сега.
// Данните: master/pc-all.cjs; инсталираните приложения са същият списък като в „⚙ Настрой“ (master/has-app.cjs).
const AL_STEP = 30, AL_MAX = 1000; let alTab = 'office', alGot = {}, alOpen = new Set(), alTimer = null, alSeen = '', alRuns = {};
const alKey = (e) => { if (e.key === 'Escape' && $('#modal').style.display === 'none') { e.preventDefault(); closeAll(); } };
const alHomes = () => (window.__lastList || []).filter((c) => c.kind === 'home' && !c.virtual && !c.gone).sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
const alPcs = () => (alTab === 'office' ? (window.__lastList || []).filter((c) => c.kind === 'office' && !c.virtual).sort((a, b) => !!b.admin - !!a.admin || a.slot - b.slot) : alHomes().slice(alTab * AL_STEP, (alTab + 1) * AL_STEP));
const alGo = (r) => !!r && CR_GO.includes(r.s), alMay = (c) => c.online && (c.kind !== 'home' || c.watch > Date.now()), alGb = (n) => (n == null ? '?' : String(n)), alTabName = (i) => (i === 'office' ? T('alOffice') : T('alHome', { a: i * AL_STEP + 1, b: Math.min((i + 1) * AL_STEP, AL_MAX) }));
const alWho = (c) => (c.kind === 'office' ? '№' + c.slot + ' ' : alHomes().indexOf(c) + 1 + '. ') + [c.name && c.name !== String(c.seq) ? c.name : '', c.host].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ');
const alOwner = (c) => (c.kind !== 'home' ? '' : [...new Set([...(c.bound || []), c.student, c.login].filter(Boolean))].join(', ') || '—');
function closeAll() { clearInterval(alTimer); alTimer = null; $('#all').style.display = 'none'; $('#alBody').innerHTML = ''; document.removeEventListener('keydown', alKey, true); }
function openAll() {
  alSeen = ''; $('#all').style.display = 'flex'; document.addEventListener('keydown', alKey, true); $('#alClose').onclick = closeAll; $('#alClose').focus();
  const L = $('#alLang'); L.innerHTML = window.PLI18N.LANGS.map((l) => '<option value="' + l[0] + '">' + esc(l[1]) + '</option>').join(''); L.onchange = () => { window.PLI18N.apply(L.value); drawAll(); };
  $('#alTabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b && !b.disabled) { alTab = b.dataset.t === 'office' ? 'office' : +b.dataset.t; $('#alBody').innerHTML = ''; $('#alBody').scrollTop = 0; alStart(); } };
  $('#alRead').onclick = () => alRead(true); $('#alCopy').onclick = () => copyText(alText(), $('#alCopy'));
  $('#alBody').onclick = alClick;
  clearInterval(alTimer); alTimer = setInterval(alTick, 2000); alStart();
}
// В залата и на №1 се чете само, щом разделът се отвори; вкъщи — с бутона: там всяка команда се показва на човека
async function alStart() { drawAll(); await alTick(); if (alTab === 'office') alRead(false); }
const alClick = (e) => { const b = e.target.closest('[data-al]'); if (!b) return; const code = b.dataset.code, c = (window.__lastList || []).find((x) => x.code === code); if (!c) return; if (b.dataset.al === 'again') return void alApps(c); if (b.dataset.al === 'shutdown' || b.dataset.al === 'restart') return void pwAsk([c], b.dataset.al).then((ok) => ok && alNow()); if (alOpen.has(code)) alOpen.delete(code); else { alOpen.add(code); if (!(alGot[code] || {}).apps) alApps(c); } drawAll(); drawInfo(); };
async function alRead(all, pcs = alPcs()) { const l = pcs.filter((c) => alMay(c) && !alGo((alRuns[c.code] || {}).run) && (all || Date.now() - ((alGot[c.code] || {}).at || 0) > 300000)).map((c) => c.code); if (l.length) { await window.api.ask({ action: 'pcall', payload: { codes: l } }); await alNow(); } }
async function alApps(c) { if (!alMay(c) || alGo((alRuns[c.code] || {}).look)) return; await window.api.ask({ action: 'apps', code: c.code }); await alNow(); }
const alNow = () => Promise.all([alTimer && alTick(), inCode && inInfo()]);
async function alTick() { if (await alPull(alPcs().map((c) => c.code)) && alTimer) drawAll(); }
async function alPull(codes) {
  const seen = {}; for (const c of codes) if (alGot[c]) seen[c] = [alGot[c].at, alGot[c].appsAt];
  const r = codes.length ? await window.api.inst({ do: 'all', codes, seen }).catch(() => null) : { ok: true, map: {} }; if (!r || !r.ok) return false;
  for (const [c, x] of Object.entries(r.map)) { alRuns[c] = { run: x.run, look: x.look, pw: pwNew(x.pw) }; const g = (alGot[c] = alGot[c] || { at: 0, appsAt: 0 }); if (x.d) { g.d = x.d; g.at = x.at; } if (x.apps) { g.apps = x.apps; g.appsAt = x.appsAt; } } return true;
}
// „Инсталирай“ на един компютър: същата информация; в залата се чете сама, вкъщи само с бутона
async function inInfo() { const code = inCode; if (await alPull([code]) && inCode === code) drawInfo(); }
function drawInfo() {
  const c = inCode && inPc(), box = $('#inInfo'); if (!c || !box) return; if (!box.firstChild) { box.innerHTML = '<div class="al-top"><button id="ifCopy" class="buy ghost"></button> <button id="ifRead" class="buy ghost"></button></div><div id="ifBody"></div>'; $('#ifBody').onclick = alClick; $('#ifCopy').onclick = () => { const x = inPc(); if (x) copyText(alPcText(x), $('#ifCopy')); }; $('#ifRead').onclick = () => { const x = inPc(); if (x) alRead(true, [x]); }; }
  if (!$('#ifCopy').textContent.startsWith('✓')) $('#ifCopy').textContent = '📋 ' + T('alCopy'); $('#ifRead').textContent = '⟳ ' + T('alRead'); $('#ifRead').disabled = !alMay(c) || alGo((alRuns[c.code] || {}).run); runPatch($('#ifBody'), [alCard(c)]);
}
// Едно и също за екрана и за „Копирай“: [заглавие, редове]. Ред с AL_RED отпред е червен: свободно е под 5 % от цялото
// Дяловете с буква по азбучен ред (C: D: X:), тези без буква накрая; дисковете — по първата си буква
const alL = (p) => (/^[A-Z]:/i.test(p.l) ? p.l.toUpperCase() : '~'), alParts = (k) => [...k.parts].sort((a, b) => (alL(a) < alL(b) ? -1 : alL(a) > alL(b) ? 1 : 0)), alDisks = (d) => [...d.disk].sort((a, b) => { const [x, y] = [a, b].map((k) => alL(alParts(k)[0] || { l: '' })); return x < y ? -1 : x > y ? 1 : 0; });
const AL_LOW = 5, AL_RED = '\x01', alLow = (f, a) => (a > 0 && f != null && (f / a) * 100 < AL_LOW ? AL_RED : ''), alPct = (f, a) => (a > 0 && f != null ? ' (' + (f > 0 && f / a < 0.01 ? '<1' : Math.floor((f / a) * 100)) + ' %)' : '');
function alRows(c, g) {
  const d = g && g.d, L = []; if (c.kind === 'home') L.push([T('alOwner'), [alOwner(c)]]); if (!d) return L; const J = (...a) => a.filter(Boolean).join(' · '), sn = (x) => x && T('alSn') + ' ' + x, sum = (k) => d.ram.reduce((n, r) => n + (r[k] || 0), 0), free = (a, b) => Math.round((a - b) * 10) / 10;
  L.push([T('alBoard'), [J(d.board.name, d.board.rev && 'rev. ' + d.board.rev, sn(d.board.sn)), d.board.bios && 'BIOS ' + d.board.bios]], [T('alCpu'), d.cpu.map((p) => J(p.name, p.cores && T('alCores', { c: p.cores, t: p.threads }), p.mhz && (p.mhz / 1000).toFixed(1) + ' GHz', p.socket))]);
  L.push([T('alRam'), [d.ram.length && sum('gb') + ' GB = ' + d.ram.map((r) => alGb(r.gb)).join(' + ') + ' GB', T('alSlots', { n: d.ram.length, s: alGb(d.mem.slots), m: alGb(d.mem.max) }), d.mem.all != null && d.mem.used != null && alLow(d.mem.all - d.mem.used, d.mem.all) + T('alUse', { u: alGb(d.mem.used), a: alGb(d.mem.all), f: free(d.mem.all, d.mem.used) }) + alPct(d.mem.all - d.mem.used, d.mem.all), ...d.ram.map((r) => '▪ ' + J(r.slot, alGb(r.gb) + ' GB', [r.type, r.mhz && r.mhz + ' MHz'].filter(Boolean).join(' ') + (r.rated && r.rated !== r.mhz ? ' (' + r.rated + ')' : ''), [r.by, r.part].filter(Boolean).join(' '), sn(r.sn)))]]);
  L.push([T('alGpu'), d.gpu.map((v) => J(v.name, v.gb && v.gb + ' GB', v.drv && T('alDrv') + ' ' + v.drv, v.res))]);
  L.push([T('alDisk'), alDisks(d).flatMap((k) => { const mine = k.parts.filter((p) => p.free != null), f = Math.round(mine.reduce((n, p) => n + p.free, 0) * 10) / 10, a = mine.reduce((n, p) => n + p.gb, 0); return [(mine.length ? alLow(f, a) : '') + '▪ ' + J(k.name, alGb(k.gb) + ' GB', k.type, mine.length && T('alPart', { u: free(a, f), f }) + alPct(f, a), k.health && k.health !== 'Healthy' && '⚠ ' + k.health, sn(k.sn)), ...alParts(k).map((p) => alLow(p.free, p.gb) + '    ' + J((p.l || '—') + (p.name ? ' „' + p.name + '“' : ''), alGb(p.gb) + ' GB', p.fs, p.free != null ? T('alPart', { u: free(p.gb, p.free), f: p.free }) + alPct(p.free, p.gb) : T('alNoL')))]; })]);
  L.push(['Windows', [J([d.os.name, d.os.ver].join(' '), d.os.build, d.os.bits), J(d.os.since && T('alSince') + ' ' + d.os.since, d.os.boot && T('alBoot') + ' ' + d.os.boot)]], [T('alModel'), [J(d.pc.host, d.pc.model, sn(d.pc.sn)), d.pc.id && 'UUID ' + d.pc.id]], [T('alMon'), d.mon.map((m) => J(m.name, sn(m.sn)))], [T('alNet'), d.net.map((n) => J(n.name, 'MAC ' + n.mac, n.ip && 'IP ' + n.ip, n.mb && n.mb + ' Mbit/s'))]);
  const P = (w) => d.run.list.filter((x) => x[2] === w), pr = (l) => (l.length ? [l.map((x) => x[0] + ' ' + x[1] + ' MB').join(', ')] : ['—']), more = d.run.n - d.run.list.length; L.push([T('alRunW') + ' (' + P(true).length + ')', pr(P(true))], [T('alRunB') + ' (' + (P(false).length + more) + ')', [...pr(P(false)), more > 0 && '+ ' + more]]); return L;
}
// Картинки над подробностите: всяка плочка памет с размера ѝ и всеки диск с дяловете му, общо, заето и свободно (лентата е заетото; под 5 % свободно е червено)
const AL_PIC = {
  ram: '<svg viewBox="0 0 120 44" aria-hidden="true"><path d="M2 4h116v10a4 4 0 0 0 0 8v12H2V22a4 4 0 0 0 0-8z" fill="#1f7a4d" stroke="#35b176"/><g fill="#10151f" stroke="#3c4a63">' + [8, 21, 34, 47, 65, 78, 91, 104].map((x) => '<rect x="' + x + '" y="9" width="9" height="15" rx="1"/>').join('') + '</g><path d="M6 31h46M62 31h52" stroke="#e7b93e" stroke-width="5" stroke-dasharray="3 1.6"/></svg>',
  hdd: '<svg viewBox="0 0 84 60" aria-hidden="true"><rect x="2" y="2" width="80" height="56" rx="5" fill="#39455c" stroke="#7d8ca8"/><circle cx="34" cy="30" r="23" fill="#c9d2e0" stroke="#8b99b2"/><circle cx="34" cy="30" r="15" fill="none" stroke="#a7b3c6"/><circle cx="34" cy="30" r="6" fill="#5b6881"/><path d="M71 49 41 25" stroke="#e7b93e" stroke-width="4" stroke-linecap="round"/><circle cx="71" cy="49" r="5" fill="#e7b93e"/></svg>',
  ssd: '<svg viewBox="0 0 84 60" aria-hidden="true"><rect x="2" y="2" width="80" height="56" rx="5" fill="#232c3d" stroke="#7fa8ff"/><g fill="#10151f" stroke="#4a5a78"><rect x="10" y="10" width="19" height="17" rx="2"/><rect x="33" y="10" width="19" height="17" rx="2"/><rect x="56" y="10" width="18" height="17" rx="2"/></g><text x="42" y="48" text-anchor="middle" font-size="15" font-weight="700" fill="#7fa8ff" font-family="Arial">SSD</text></svg>' };
function alArt(g) {
  const d = g && g.d; if (!d) return ''; const r1 = (n) => Math.round(n * 10) / 10, bar = (f, a) => '<i class="al-bar"><i style="width:' + Math.min(100, Math.max(0, Math.round((1 - f / a) * 100))) + '%"></i></i>';
  const box = (pic, top, low, title) => '<div class="al-p' + (low ? ' low' : '') + '" title="' + esc(title) + '"><div class="al-n">' + top + '</div>' + AL_PIC[pic] + '</div>';
  const ram = d.ram.map((r) => box('ram', '<b>' + esc(alGb(r.gb)) + ' GB</b><span>' + esc([r.type, r.mhz && r.mhz + ' MHz'].filter(Boolean).join(' ')) + '</span>', false, [r.slot, r.by, r.part].filter(Boolean).join(' '))).join(''), mf = d.mem.all != null && d.mem.used != null ? d.mem.all - d.mem.used : null;
  // една картинка за всеки физически диск: най-горе общото на диска, а от него с линии слизат дяловете му, с наклонена черта между тях, всеки със своето общо, заето и свободно
  const disks = alDisks(d).map((k) => { const l = alParts(k).filter((p) => alL(p) !== '~'), ssd = /SSD|NVMe/i.test(k.type + ' ' + k.name);
    return '<div class="al-p al-k" title="' + esc(k.name) + '"><div class="al-n"><b>' + esc(alGb(k.gb)) + ' GB</b><span>' + (ssd ? 'SSD' : 'HDD') + '</span></div>' + AL_PIC[ssd ? 'ssd' : 'hdd'] + (l.length ? '<div class="al-d">' + l.map((p) => { const f = p.free == null ? null : r1(p.free), low = !!alLow(p.free, p.gb);
      return '<div class="al-n' + (low ? ' al-low' : '') + '"><strong>' + esc(p.l + ' ' + alGb(p.gb)) + ' GB</strong>' + (p.name ? '<span>' + esc(p.name) + '</span>' : '') + (f != null && p.gb > 0 ? '<span class="al-f">' + esc(T('alPart', { u: r1(p.gb - f), f }) + alPct(f, p.gb)) + '</span>' + bar(f, p.gb) : '') + '</div>'; }).join('<i class="al-sl">/</i>') + '</div>' : '') + '</div>'; }).join('');
  return '<div class="al-g">' + (ram ? '<div><h4>' + esc(T('alRam')) + '</h4><div class="al-ps">' + ram + '</div>' + (mf != null ? '<div class="al-u' + (alLow(mf, d.mem.all) ? ' al-low' : '') + '">' + esc(T('alUse', { u: alGb(d.mem.used), a: alGb(d.mem.all), f: r1(mf) }) + alPct(mf, d.mem.all)) + bar(mf, d.mem.all) + '</div>' : '') + '</div>' : '') + (disks ? '<div><h4>' + esc(T('alDisk')) + '</h4><div class="al-ps">' + disks + '</div></div>' : '') + '</div>';
}
const alState = (c, g) => { const r = (alRuns[c.code] || {}).run; return [c.online ? '● ' + T('alOn') : T('stOffline'), g && g.at ? T('alAt', { t: clock(g.at, true) }) : '', alGo(r) ? T('rnsRun') : '', r && !alGo(r) && r.s !== 'done' && r.at > ((g && g.at) || 0) ? T({ refused: 'rnsRefused', stop: 'rnsStop' }[r.s] || 'rnsFail') : '', c.online && !alMay(c) ? T('alPerm') : ''].filter(Boolean).join(' · '); };
// Копира се целият раздел: и инсталираните приложения, но само на компютрите, на които стрелката е отворена
const alText = () => [T('alBtn') + ' · ' + alTabName(alTab) + ' · ' + clock(Date.now(), true), ...alPcs().map(alPcText)].join('\n\n');
function alPcText(c) {
  const g = alGot[c.code]; return [alWho(c) + ' · ' + c.code + ' · ' + alState(c, g), ...alRows(c, g).map(([k, v]) => { const x = v.filter(Boolean).map((y) => y.replace(AL_RED, '⚠ ')); return k + ':' + (x.length > 1 ? '\n' + x.map((y) => '  ' + y).join('\n') : ' ' + (x[0] || '—')); }), !(g && g.d) && T('alNoData'), alOpen.has(c.code) && g && g.apps && T('alApps') + ' (' + g.apps.length + '):\n  ' + g.apps.join('\n  ')].filter(Boolean).join('\n');
}
function drawAll() {
  if ($('#all').style.display === 'none') return; const n = alHomes().length, tabs = ['office', ...Array.from({ length: Math.ceil(AL_MAX / AL_STEP) }, (_, i) => i)], l = alPcs(), cnt = (i) => (i === 'office' ? (window.__lastList || []).filter((c) => c.kind === 'office' && !c.virtual).length : Math.max(0, Math.min(AL_STEP, n - i * AL_STEP)));
  $('#alName').textContent = T('alBtn'); $('#alClose').textContent = T('shClose'); if (!$('#alCopy').textContent.startsWith('✓')) $('#alCopy').textContent = '📋 ' + T('alCopy'); $('#alRead').textContent = '⟳ ' + T('alRead'); $('#alLang').value = LANGCUR();
  $('#alRead').disabled = !l.some((c) => alMay(c) && !alGo((alRuns[c.code] || {}).run)); $('#alCopy').disabled = !l.length;
  putHtml($('#alTabs'), tabs.map((i) => '<button role="tab" class="mini" data-t="' + i + '" aria-selected="' + (i === alTab) + '"' + (i !== 'office' && i > 0 && !cnt(i) ? ' disabled' : '') + '>' + esc(alTabName(i)) + (cnt(i) ? ' (' + cnt(i) + ')' : '') + '</button>').join(''));
  const grp = alGroup(); for (const [pre, ic, k, full] of PW_BTN) { const b = $(pre === 'shutdown' ? '#alOff' : '#alRst'); putHtml(b, pwIn(ic, k) + ': ' + esc(alTabName(alTab)) + ' (' + grp.length + ')'); b.title = T(full) + (grp.length ? ': ' + pcList(grp) : ''); b.disabled = !grp.length; b.onclick = () => { const t = alTab; pwAsk(alGroup(), pre, () => t === alTab).then((ok) => ok && alNow()); }; }
  const box = $('#alBody'); if (!l.length) return void putHtml(box, '<div class="muted">' + esc(T('alNone')) + '</div>'); if (box.__h) { box.__h = ''; box.innerHTML = ''; }
  runPatch(box, l.map((c) => alCard(c, true)));
}
function alCard(c, pwr) {      // pwr: „Инсталирай всички“; при един компютър бутоните са горе в прозореца
  const g = alGot[c.code], R = alRuns[c.code] || {}, on = alOpen.has(c.code), k = esc(c.code), look = alGo(R.look), apps = g && g.apps;
    return [c.code, '<section class="al-c"><h3>' + (alGo(R.run) ? '<i class="spin"></i>' : '') + esc(alWho(c)) + (c.admin ? ' ★' : '') + ' <small>' + k + '</small></h3>' + (pwr ? '<div class="al-w">' + PW_BTN.map(([pre, ic, t, full]) => '<button class="mini" data-al="' + pre + '" data-code="' + k + '" title="' + esc(T(full)) + '"' + (!c.online || pwBusy(R.pw) ? ' disabled' : '') + '>' + pwIn(ic, t) + '</button>').join(' ') + ' <span class="muted" role="status">' + esc(pwText(R.pw)) + '</span></div>' : '') + '<div class="muted">' + esc(alState(c, g)) + '</div>' + (g && g.d ? '' : '<div class="muted">' + esc(T('alNoData')) + '</div>') + '<div class="al-t">' + '<button class="mini" data-al="apps" data-code="' + k + '" aria-expanded="' + on + '">' + (on ? '▾' : '▸') + ' ' + esc(T('alApps')) + (apps ? ' (' + apps.length + ')' : '') + '</button>' + (on ? ' <button class="mini" data-al="again" data-code="' + k + '"' + (look || !alMay(c) ? ' disabled' : '') + '>⟳ ' + esc(T('alRead')) + '</button>' + (look ? ' <i class="spin"></i>' + esc(T('cfLook')) : R.look && R.look.s === 'fail' ? ' ✗ ' + esc(T('rnsFail')) : '') + (apps ? '<div class="al-a">' + apps.map((x) => '<span>' + esc(x) + '</span>').join('') + '</div><div class="muted">' + esc(T('alAt', { t: clock(g.appsAt, true) })) + '</div>' : look ? '' : '<div class="muted">' + esc(T(alMay(c) ? 'alNoData' : c.online ? 'alPerm' : 'stOffline')) + '</div>') : '') + '</div>' +
      alArt(g) + '<dl>' + alRows(c, g).map(([t, v]) => '<dt>' + esc(t) + '</dt><dd>' + (v.filter(Boolean).map((x) => { const low = x[0] === AL_RED, y = low ? x.slice(1) : x; return '<div dir="auto" class="' + (y.startsWith('    ') ? 'al-s' : '') + (low ? ' al-low' : '') + '">' + esc(y.trim()) + '</div>'; }).join('') || '—') + '</dd>').join('') + '</dl>' +
      '</section>'];
}
if ($('#alBtn')) $('#alBtn').onclick = openAll;
// „Инсталирай“ на един компютър: какво има → търсене → версия → лиценз и команда → пускане. Търси -admin (master/install.cjs), нищо не тръгва без бутона долу.
let inCode = null, inOld = null, inList = null, inPick = null, inSay = '', inBusy = '', inState = null, inSeen = '', inTimer = null, inTurn = 0, inPw = null;      // inPw: докъде е стигнал „Стоп“ или „Рестарт“
const inKey = (e) => { if (e.key === 'Escape' && $('#modal').style.display === 'none') { e.preventDefault(); closeInst(); } };
const inPc = () => (window.__lastList || []).find((x) => x.code === inCode), inGo = () => !!(inState && CR_GO.includes(inState.s));
const inCard = () => (inHas && inHas.card) || null;
let inHas = null, inHwAt = 0, inRead = null, inFinds = [], inFresh = 0;      // inHas: { lines, card, win11, list } от master/quick.cjs
function closeInst() { inCode = null; inTurn++; clearInterval(inTimer); $('#inst').style.display = 'none'; $('#inBody').innerHTML = ''; document.removeEventListener('keydown', inKey, true); }
function openInst(code, old) {
  inCode = code; inPw = null; inOld = old; inEdit = null; inTo = new Set([code]); gdGrp = ((window.__lastList || []).find((x) => x.code === code) || {}).kind === 'home' ? 'home' : 'office'; goodAsk({ do: 'list' }).then(() => { if (inCode) drawTabs(); }); inList = inPick = inState = inHas = inRead = null; inFinds = []; inHwAt = 0; inFresh = Date.now(); inSay = inBusy = inSeen = ''; $('#inst').style.display = 'flex'; $('#inClose').onclick = closeInst; document.addEventListener('keydown', inKey, true); $('#inClose').focus();
  $('#inBody').innerHTML = '<div id="inTop"></div><div id="inInfo"></div><div id="inTabs" role="tablist"></div><div id="inNote" class="muted"></div><div id="inPane"></div><div class="in-find"><input id="inQ" maxlength="80"><button class="buy" id="inFind"></button></div><div id="inList"></div><div id="inOne"></div><button class="mini" id="inOld"></button>';
  $('#inQ').onkeydown = (e) => { if (e.key === 'Enter') $('#inFind').click(); }; $('#inFind').onclick = () => { const q = $('#inQ').value.trim(), g = inCard(); if (q) inDo(/nvidia|geforce/i.test(q) && g ? { kind: 'nvidia', k: 'qkGpu', x: g.name } : { kind: 'find', q }); };
  $('#inTabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { inTab = b.dataset.t; inEdit = null; if (isGood() && !inGood) goodAsk({ do: 'list' }).then(drawTabs); drawTabs(); } };
  $('#inPane').onchange = async (e) => { const m = e.target.dataset.gdtab; if (m) { const v = e.target.value; e.target.blur(); await goodAsk({ do: 'tab', id: m, tab: v }); inTabSeen = ''; return drawTabs(); } const k = e.target.dataset.to; if (k == null) return; for (const c of k ? [k] : goodPcs().map((x) => x.code)) if (e.target.checked) inTo.add(c); else inTo.delete(c); inTabSeen = ''; drawTabs(); };
  $('#inPane').onclick = (e) => { const gd = e.target.closest('[data-gd]'); if (gd) return void goodDo(gd); const b = e.target.closest('[data-i], [data-w], [data-h]'); if (!b) return; if (b.dataset.i) return inDo(inRows[+b.dataset.i]); const r = inRows[+(b.dataset.w || b.dataset.h)]; if (b.dataset.w) return inDo({ kind: 'web', k: r.k, x: r.code || r.x || '', q: r.q }); const p = r.pk[+b.dataset.n]; inDo(p[1] ? { kind: 'winget', id: p[1], title: p[0] } : { kind: 'mfp' }); };
  $('#inOld').onclick = () => { closeInst(); old(); }; clearInterval(inTimer); inTimer = setInterval(() => { inTick(); inInfo(); }, 2000); inTick(); drawInfo(); inInfo().then(() => { const c = inPc(); if (c && inCode === code && c.kind === 'office') alRead(false, [c]); });
}
async function inTick() { const code = inCode, r = code && await window.api.ask({ action: 'instState', code }); if (!r || inCode !== code) return; const c = inPc(); if (!c) return closeInst(); inState = r.last || null; inRead = r.read || null; inFinds = r.finds || []; inPw = pwNew(r.pw); inGoodRun = r.good || null;
  // В залата и на №1 описанието се взима само, ако го няма или е от повече от ден; вкъщи човекът дава съгласие, затова е само с бутона
  if (inFresh && c.online) { const old = (!r.rev || Date.now() - (r.hw || 0) > 86400000) && !inReading(); inFresh = 0; if (old && c.kind === 'office') { await window.api.ask({ action: 'pcinfo', code }); return inTick(); } }
  const at = r.hw && r.hw + '/' + (r.cr || 0); if (at && at !== inHwAt) { const q = await window.api.inst({ do: 'quick', code }).catch(() => null); if (inCode !== code) return; if (q && q.ok) { inHwAt = at; inHas = q.quick; } } drawInst(); }
const inReading = () => !!(inRead && CR_GO.includes(inRead.s));
// Едно търсене: от бързите, от последните или написано. В „Последни търсения“ влиза само това, което го няма в другите табове; връзките (web) се отварят сами
async function inDo(x) {
  if (!x) return; if (x.kind === 'mfp') { if (await uiConfirm(sureText('Media Feature Pack', [inPc()]))) runAct('run', { preset: 'mfp', codes: [inCode] }); return; }
  if (!inKnown(x)) window.api.ask({ action: 'instFind', code: inCode, payload: x }).then(inTick, () => {}); if (x.kind === 'web') return;
  if (x.kind === 'nvidia') { if (inCard()) { await inSearch({ do: 'nvidia' }); $('#inList').scrollIntoView({ block: 'nearest' }); } return; } if (x.kind === 'winget') { inList = null; await inChoose({ kind: 'winget', id: x.id, title: x.title, ver: '' }); return $('#inOne').scrollIntoView({ block: 'nearest' }); }
  $('#inQ').value = x.q; return inSearch({ do: 'find', q: x.q });
}
const inChip = (x, i) => { const name = x.k ? T(x.k) : x.title || x.q, sub = x.have ? '✓ ' + T('qkHave', { v: x.have.replace('✓', '') }).replace(/[:：]\s*$/, '') : x.kind === 'winget' && !x.x ? x.id : x.x || '', t = '<b>' + esc(name) + '</b><span>' + esc(sub) + '</span>'; return x.kind === 'web' ? '<a data-i="' + i + '" target="_blank" rel="noreferrer" href="' + esc('https://www.google.com/search?q=' + encodeURIComponent(x.q)) + '">' + t.replace('</b>', ' ↗</b>') + '</a>' : '<button data-i="' + i + '"' + (x.have ? ' class="have"' : '') + '>' + t + '</button>'; };
// Помощ в „Инсталирай“, обща за всички компютри. [заглавие (ключ или готов текст), път в менютата, команда, пакети за инсталиране]. Менютата са на английски, защото командата отваря същото място на всеки език.
const HP_VC = [['Visual C++ v14 x64', 'Microsoft.VCRedist.2015+.x64'], ['Visual C++ v14 x86', 'Microsoft.VCRedist.2015+.x86']], hpVc = (y) => ['x64', 'x86'].map((b) => ['Visual C++ ' + y + ' ' + b, 'Microsoft.VCRedist.' + y + '.' + b]), HP_DX = [['DirectX 9–11 (June 2010)', 'Microsoft.DirectX']], HP_MFP = [['Media Feature Pack', '']];
// BIOS: [заглавие, как се търси, пътят в менютата по производител]. Имената се менят по модел и версия, затова до всяко има търсене за точната платка.
const BIOS = [
  ['bs1', 'enter BIOS key', { ASUS: 'Del / F2', MSI: 'Del', Gigabyte: 'Del', ASRock: 'F2 / Del', HP: 'Esc › F10', Dell: 'F2', Lenovo: 'F1 / F2 / Enter', Acer: 'F2 / Del' }, 'shutdown /r /fw /t 0'],
  ['bs2', 'boot menu key', { ASUS: 'F8 / Esc', MSI: 'F11', Gigabyte: 'F12', ASRock: 'F11', HP: 'Esc › F9', Dell: 'F12', Lenovo: 'F12', Acer: 'F12' }],
  ['bs3', 'enable XMP EXPO', { ASUS: 'Ai Tweaker › Ai Overclock Tuner › XMP / D.O.C.P. / EXPO', MSI: 'OC › A-XMP / XMP / EXPO', Gigabyte: 'Tweaker › Extreme Memory Profile (X.M.P.) / EXPO', ASRock: 'OC Tweaker › Load XMP Setting' }],
  ['bs4', 'enable virtualization SVM VT-x', { ASUS: 'Advanced › CPU Configuration › SVM Mode / Intel (VMX) Virtualization Technology', MSI: 'OC › CPU Features › SVM Mode / Intel Virtualization Tech', Gigabyte: 'Tweaker › Advanced CPU Settings › SVM Mode / Intel Virtualization Technology', ASRock: 'Advanced › CPU Configuration › SVM Mode / Intel Virtualization Technology' }],
  ['bs5', 'enable Secure Boot', { ASUS: 'Boot › Secure Boot › OS Type: Windows UEFI mode', MSI: 'Settings › Security / Windows OS Configuration › Secure Boot', Gigabyte: 'Boot › CSM Support: Disabled › Secure Boot', ASRock: 'Security › Secure Boot' }],
  ['bs6', 'enable TPM 2.0 fTPM PTT', { ASUS: 'AMD: Advanced › AMD fTPM configuration\nIntel: Advanced › PCH-FW Configuration › PTT', MSI: 'Settings › Security › Trusted Computing › Security Device Support', Gigabyte: 'Settings › AMD CPU fTPM / Intel Platform Trust Technology (PTT)', ASRock: 'AMD: Advanced › CPU Configuration › AMD fTPM switch\nIntel: Security › Intel Platform Trust Technology' }],
  ['bs7', 'disable CSM UEFI mode', { ASUS: 'Boot › CSM › Launch CSM: Disabled', MSI: 'Settings › Advanced › BIOS UEFI/CSM Mode: UEFI', Gigabyte: 'Boot › CSM Support: Disabled', ASRock: 'Boot › CSM: Disabled' }],
  ['bs8', 'enable Resizable BAR Above 4G Decoding', { ASUS: 'Advanced › PCI Subsystem Settings › Above 4G Decoding + Re-Size BAR Support', MSI: 'Settings › Advanced › PCI Subsystem Settings › Above 4G + Re-Size BAR Support', Gigabyte: 'Settings › IO Ports › Above 4G Decoding + Re-Size BAR Support', ASRock: 'Advanced › Chipset Configuration › Above 4G Decoding + Re-Size BAR' }],
  ['bs9', 'boot order', { ASUS: 'Boot › Boot Option Priorities', MSI: 'Settings › Boot › Boot Option', Gigabyte: 'Boot › Boot Option Priorities', ASRock: 'Boot › Boot Option Priorities' }],
  ['bs10', 'fan curve', { ASUS: 'Monitor › Q-Fan', MSI: 'Hardware Monitor', Gigabyte: 'Smart Fan (F6)', ASRock: 'H/W Monitor › Fan Tuning' }],
  ['bs11', 'restore after AC power loss', { ASUS: 'Advanced › APM Configuration › Restore AC Power Loss', MSI: 'Settings › Advanced › Power Management Setup › Restore after AC Power Loss', Gigabyte: 'Settings › Platform Power › AC BACK', ASRock: 'Advanced › Chipset Configuration / Onboard Devices Configuration › Restore on AC/Power Loss' }],
  ['bs12', 'Wake on LAN', { ASUS: 'Advanced › APM Configuration › Power On By PCI-E', MSI: 'Settings › Advanced › Wake Up Event Setup › Resume By PCI-E Device', Gigabyte: 'Settings › Platform Power › Wake on LAN', ASRock: 'Advanced › ACPI Configuration › PCIE Devices Power On' }],
  ['bs13', 'SATA mode AHCI', { ASUS: 'Advanced › SATA Configuration', MSI: 'Settings › Advanced › Integrated Peripherals › SATA Mode', Gigabyte: 'Settings › IO Ports › SATA Configuration', ASRock: 'Advanced › Storage Configuration › SATA Mode' }],
  ['bs14', 'BIOS update', { ASUS: 'Tool › ASUS EZ Flash', MSI: 'M-FLASH', Gigabyte: 'Q-Flash (End / F8)', ASRock: 'Tool › Instant Flash' }],
  ['bs15', 'load BIOS defaults', { ASUS: 'Exit › Load Optimized Defaults (F5)', MSI: 'Settings › Save & Exit › Restore Defaults (F6)', Gigabyte: 'Save & Exit › Load Optimized Defaults (F7)', ASRock: 'Exit › Load UEFI Defaults (F9)' }],
  ['bs16', 'clear CMOS jumper', { '': 'CLR_CMOS / JBAT1 / CLRTC · CR2032' }],
];
const HELP = {
  tbWin: [
    ['hw1', '10: Settings › Apps › Apps & features › Optional features › Add a feature\n11: Settings › System › Optional features › View features (older 11: Settings › Apps)', 'ms-settings:optionalfeatures'],
    ['hw2', '10: Settings › Apps › Apps & features › Optional features › Add a feature › Media Feature Pack\n11: Settings › System › Optional features › View features › Media Feature Pack (older 11: Settings › Apps)', 'ms-settings:optionalfeatures'],
    ['hw3', 'Control Panel › Programs › Turn Windows features on or off › Legacy Components › DirectPlay', 'optionalfeatures'],
    ['hw4', '10: Settings › Update & Security › Windows Update › View optional updates\n11: Settings › Windows Update › Advanced options › Optional updates', 'ms-settings:windowsupdate'],
    ['Device Manager', 'Device Manager › Update driver', 'devmgmt.msc'], ['hw6', 'Settings › System › Display › Advanced display › Refresh rate', 'ms-settings:display'], ['hw7', 'Settings › System › Display › Graphics', 'ms-settings:display-advancedgraphics'],
    ['hw8', 'Control Panel › Power Options › High performance', 'powercfg.cpl'], ['hw9', 'Settings › Apps › Startup', 'ms-settings:startupapps'], ['hw10', 'Settings › Apps › Default apps', 'ms-settings:defaultapps'], ['hw11', 'Settings › Time & language › Language', 'ms-settings:regionlanguage'],
    ['hw12', 'Region › Administrative › Change system locale', 'intl.cpl'], ['hw13', 'Sound › Playback › Set Default', 'mmsys.cpl'], ['hw14', 'Settings › Privacy › Microphone › Let apps access your microphone', 'ms-settings:privacy-microphone'], ['hw15', 'Windows Defender Firewall › Allow an app or feature', 'firewall.cpl'],
    ['hw16', 'Network Connections › Properties › Internet Protocol Version 4 (TCP/IPv4)', 'ncpa.cpl'], ['hw17', 'Disk Management › Initialize Disk › New Simple Volume', 'diskmgmt.msc'], ['hw18', 'Settings › System › Storage › Temporary files', 'ms-settings:storagesense'], ['hw19', 'Control Panel › Programs and Features', 'appwiz.cpl'],
    ['hw20', 'Settings › Time & language › Date & time › Sync now', 'ms-settings:dateandtime'], ['hw21', 'Power Options › Choose what the power buttons do › Turn on fast startup', 'powercfg.cpl'], ['hw22', 'Mouse › Pointer Options › Enhance pointer precision', 'main.cpl'], ['hw23', 'File Explorer Options › View › Hide extensions for known file types', 'control folders'],
    ['hw24', 'System Properties › System Protection › Create', 'SystemPropertiesProtection'], ['hw25', '10: Settings › Update & Security › Activation\n11: Settings › System › Activation', 'ms-settings:activation'],
  ],
  tbDll: [
    ['VCRUNTIME140.dll · VCRUNTIME140_1.dll · MSVCP140.dll · VCOMP140.dll', '', '', HP_VC], ['MSVCR120.dll · MSVCP120.dll', '', '', hpVc('2013')], ['MSVCR110.dll · MSVCP110.dll', '', '', hpVc('2012')], ['MSVCR100.dll · MSVCP100.dll', '', '', hpVc('2010')], ['MSVCR90.dll · “side-by-side configuration is incorrect”', '', '', hpVc('2008')],
    ['d3dx9_43.dll · d3dx11_43.dll · D3DCompiler_43.dll · XINPUT1_3.dll · XAudio2_7.dll', '', '', HP_DX], ['mfplat.dll · MF.dll · MFReadWrite.dll (Windows N)', '', '', HP_MFP], ['PhysXLoader.dll', '', '', [['NVIDIA PhysX', 'Nvidia.PhysX']]], ['OpenAL32.dll', '', '', [['OpenAL', 'CreativeTechnology.OpenAL']]],
    ['hostfxr.dll · “You must install .NET Desktop Runtime”', '', '', [['.NET Desktop Runtime 8', 'Microsoft.DotNet.DesktopRuntime.8'], ['.NET Desktop Runtime 10', 'Microsoft.DotNet.DesktopRuntime.10']]],
    ['he1', 'Turn Windows features on or off › .NET Framework 3.5', 'optionalfeatures', 0, 'mscoree.dll'], ['he2', '', '', 0, 'steam_api64.dll'],
  ],
  hpLin: [
    ['hl1', '', 'sudo apt update && sudo apt full-upgrade'], ['hl2', 'Ubuntu: Additional Drivers · Mint: Driver Manager', 'sudo ubuntu-drivers list\nsudo ubuntu-drivers install'], ['hl3', '', 'Ubuntu: sudo apt install ubuntu-restricted-extras\nMint: sudo apt install mint-meta-codecs'], ['hl4', '', 'sudo dpkg --configure -a\nsudo apt --fix-broken install'],
    ['hl5', '', 'sudo lsof /var/lib/dpkg/lock-frontend', 0, 'Could not get lock'], ['hl6', '', 'rfkill list\nrfkill unblock wifi\nlspci -nnk | grep -iA3 net'], ['hl7', '', 'timedatectl set-local-rtc 1'], ['hl8', '', 'mokutil --sb-state'], ['hl9', 'Disks › ⚙ › Edit Mount Options', 'lsblk -f'], ['hl10', '', 'powercfg /h off'],
    ['hl11', '', 'df -h\nsudo apt autoremove\nsudo journalctl --vacuum-size=200M'], ['hl12', 'Settings › Sound', 'systemctl --user restart pipewire pipewire-pulse wireplumber'], ['hl13', 'Settings › Keyboard', 'sudo dpkg-reconfigure keyboard-configuration'],
    ['hl14', '', 'ldd ./program | grep "not found"\nsudo apt install apt-file && sudo apt-file update\napt-file search libNAME.so', 0, 'error while loading shared libraries'], ['hl15', '', 'chmod +x FILE', 0, 'Permission denied'], ['hl16', '', 'sudo dpkg --add-architecture i386 && sudo apt update\nsudo apt install steam-installer'],
    ['hl17', '', 'Ubuntu 24.04+: sudo apt install libfuse2t64\nUbuntu 22.04: sudo apt install libfuse2'], ['hl18', '/etc/default/grub › GRUB_DISABLE_OS_PROBER=false', 'sudo update-grub'], ['hl19', '', 'journalctl -b -1 -p err'],
  ],
};
// Разделите в „Инсталирай“. inRows: редовете на отворения раздел, за да се знае кое е натиснато.
const IN_TABS = ['tbGood', 'tbBios', 'tbWin', 'tbHw', 'tbSw', 'tbDll', 'tbErr', 'qkLast', 'hpLin'], inUrl = (q) => esc('https://www.google.com/search?q=' + encodeURIComponent(q));
// „+таб“ е допълнителният таб с командите за този раздел; отваря се от плюса в края на заглавието му
const isGood = (k = inTab) => k === 'tbGood' || k[0] === '+', inGoodOf = (k) => (inGood ? inGood.list.filter((x) => k === 'tbGood' || x.tab === k.slice(1)) : []);
const gdTabs = (on, attr) => '<select ' + attr + ' aria-label="' + esc(T('gdTab')) + '"><option value="">' + esc(T('gdTabNo')) + '</option>' + IN_TABS.slice(1).map((k) => '<option value="' + k + '"' + (k === on ? ' selected' : '') + '>' + esc(T(k)) + '</option>').join('') + '</select>';
// Отговорите на всички компютри от една команда като един текст: номерът на компютъра стои над неговия отговор; който още не е отговорил, също се вижда
const ansOf = (t) => (!t.log || !t.log.trim() || getText(t.log) || /^(\{"gpu"|APPS:)/.test(t.log) || STEP.test(t.log) && ['sent', 'run'].includes(t.s) ? '' : runTidy(t.log)), ansBtn = (r, attr) => (r.to.length > 1 && r.title !== '📷' && r.to.some(ansOf) ? '<button class="mini" ' + attr + '>📋 ' + esc(T('cyAll')) + '</button>' : '');
const ansAll = (r, pcs) => { const by = Object.fromEntries(pcs.map((c) => [c.code, c])), no = (t) => { const c = by[t.code]; return c ? (c.kind === 'home' ? 1000 : 0) + Number(c.slot != null ? c.slot : (/^№(\d+)/.exec(c.name || '') || [0, c.seq || 0])[1]) : 9999; };
  return pgName(r.title) + ' · ' + clock(r.at, true) + '\n\n' + r.to.slice().sort((a, b) => no(a) - no(b)).map((t) => { const c = by[t.code], s = { done: 'rnsDone', reboot: 'rnsReboot', fail: 'rnsFail', refused: 'rnsRefused', need: 'rnsNeed', stop: 'rnsStop' }[t.s] || (t.s !== 'wait' && c && c.online ? 'rnsRun' : 'rnsWait'); return '===== ' + (c ? pcTag(c) : t.code) + ' · ' + T(s) + ' · ' + clock(t.at, true) + ' =====\n' + (ansOf(t) || (['done', 'reboot', 'fail'].includes(t.s) ? T('rnNoOut') : '—')); }).join('\n\n') + '\n'; };
let inGoodRun = null, gdGrp = 'office', inTo = new Set();      // към кои компютри: табът -office или -home и отметнатите в него
const goodPcs = (g = gdGrp) => (window.__lastList || []).filter((c) => c.online && c.kind === g && (!c.admin || c.code === inCode)).sort((a, b) => (a.slot || a.seq) - (b.slot || b.seq)), goodTo = () => goodPcs().filter((c) => inTo.has(c.code));
const goodTop = () => { const l = goodPcs(), on = goodTo(), r = inGoodRun, by = Object.fromEntries((window.__lastList || []).map((c) => [c.code, c])), go = (t) => ['wait', 'sent', 'run', 'need'].includes(t.s);
  return '<div class="gd-t"><div class="cp-tabs" role="tablist">' + [['office', '🏢 ' + esc(T('cpOf'))], ['home', '🏠 ' + esc(T('cpHm'))]].map(([g, n]) => '<button role="tab" aria-selected="' + (g === gdGrp) + '" data-gd="grp" data-id="' + g + '">' + n + ' (' + goodPcs(g).length + ')</button>').join('') + '</div><div class="cp-pane gd-p">' + (l.length ? (l.length > 1 ? '<label><input type="checkbox" data-to=""' + (on.length === l.length ? ' checked' : '') + '> ' + esc(T('rnFltAll')) + '</label>' : '') + l.map((c) => '<label class="gd-n"><input type="checkbox" data-to="' + esc(c.code) + '"' + (inTo.has(c.code) ? ' checked' : '') + '> <b>' + esc(pcTag(c)) + '</b></label>').join('') : '<span class="muted">' + esc(T('gdOff')) + '</span>') + '</div>' +
    (r ? '<div class="gd-r"><b>' + esc(r.title) + '</b> <span class="muted">' + clock(r.at, true) + '</span> ' + ansBtn(r, 'data-gd="copyall"') + r.to.map((t) => { const c = by[t.code], bad = ['fail', 'refused'].includes(t.s); return '<div><span class="no">' + esc(c ? pcTag(c) : t.code) + '</span> ' + (go(t) ? '<span class="going">' + (c && c.online && t.s !== 'need' ? '<i class="spin"></i>' : '⏳ ') + esc(T(t.s === 'need' ? 'rnsNeed' : c && c.online ? 'rnsRun' : 'rnsWait')) + '</span>' : '<span class="' + (bad ? 'bad' : 'good') + '">' + (bad ? '✗ ' : '✓ ') + esc(T(bad ? 'rnsFail' : t.s === 'stop' ? 'rnsStop' : 'rnsDone')) + '</span>' + (t.log && t.log.trim() ? cpPre(t.log.trim(), ' dir="ltr"', 'data-gd="copy" data-id="' + esc(t.code) + '"') : '')) + '</div>'; }).join('') + '</div>' : '') + '</div>'; };
let inGood = null, inEdit = null;      // „Добри команди“: списъкът и отвореният за писане запис
const goodAsk = async (q) => { const r = await window.api.ask({ action: 'good', payload: q }); if (r && r.ok) inGood = r; else await uiConfirm(T(RUN_BAD[r && r.error] || 'rmError')); return !!(r && r.ok); }, goodName = (x) => x.name || T(x.k);
const GOOD_LANG = [['ps', 'PowerShell'], ['cmd', 'CMD (.bat)'], ['reg', 'Registry (.reg)'], ['bash', 'Bash (Git Bash)']];
const goodHtml = () => (inEdit ? '<div class="hp gd-e"><input id="gdName" maxlength="80" placeholder="' + esc(T('rnTitle')) + '" value="' + esc(inEdit.id ? goodName(inEdit) : '') + '"><select id="gdLang">' + GOOD_LANG.map(([v, t]) => '<option value="' + v + '"' + (v === inEdit.lang ? ' selected' : '') + '>' + t + '</option>').join('') + '</select><textarea id="gdText" rows="10" spellcheck="false" dir="ltr">' + esc(inEdit.script || '') + '</textarea><label class="in-c"><input type="checkbox" id="gdUser"' + (inEdit.as === 'user' ? ' checked' : '') + '> ' + esc(T('rnUser')) + '</label><label class="gd-s">' + esc(T('gdTab')) + ': ' + gdTabs(inEdit.tab, 'id="gdTab"') + '</label><div class="gd-b"><button class="buy p" data-gd="save">✓ ' + esc(T('gdSave')) + '</button><button class="buy ghost" data-gd="no">' + esc(T('gdNo')) + '</button></div></div>'
  : goodTop() + '<div class="gd-b"><button class="buy p" data-gd="new">➕ ' + esc(T('gdAdd')) + '</button>' + (inTab === 'tbGood' && inGood && inGood.off ? '<button class="mini" data-gd="back">↺ ' + esc(T('gdBack', { n: inGood.off })) + '</button>' : '') + '</div>' + (inGood && !inGoodOf(inTab).length ? '<div class="muted">' + esc(T('gdNone')) + '</div>' : '') + (inGood ? inGoodOf(inTab).map((x) => '<div class="hp gd"><b>' + esc(goodName(x)) + '</b><details><summary>' + esc(T('inWhat')) + '</summary>' + cpPre(x.script, ' dir="ltr"', 'data-gd="copyc" data-id="' + esc(x.id) + '"') + '</details><div class="gd-b"><button class="buy" data-gd="run" data-id="' + esc(x.id) + '"' + (goodTo().length ? '' : ' disabled') + '>▶ ' + esc(T('gdRun') + (goodTo().length ? ' → ' + pcList(goodTo()) : '')) + '</button><button class="mini" data-gd="edit" data-id="' + esc(x.id) + '">✎ ' + esc(T('gdEdit')) + '</button><button class="mini danger" data-gd="drop" data-id="' + esc(x.id) + '">🗑 ' + esc(T('aRemove')) + '</button><label class="gd-s">' + esc(T('gdTab')) + ': ' + gdTabs(x.tab, 'data-gdtab="' + esc(x.id) + '"') + '</label></div></div>').join('') : ''));
async function goodDo(b) {
  const w = b.dataset.gd, x = inGood && inGood.list.find((y) => y.id === b.dataset.id), draw = () => { inTabSeen = ''; drawTabs(); };
  if (w === 'copyall') { if (inGoodRun) copyText(ansAll(inGoodRun, window.__lastList || []), b); return; } if (w === 'copy') { const o = inGoodRun && inGoodRun.to.find((y) => y.code === b.dataset.id); if (o) copyText(o.log.trim(), b); return; } if (w === 'copyc') { if (x) copyText(x.script, b); return; }
  if (w === 'grp') gdGrp = b.dataset.id;
  if (w === 'new') inEdit = { lang: 'ps', as: 'admin', tab: inTab[0] === '+' ? inTab.slice(1) : '' }; if (w === 'edit' && x) inEdit = x; if (w === 'no') inEdit = null; if (w === 'back') await goodAsk({ do: 'back' });
  if (w === 'save') { const q = { do: 'save', id: inEdit.id, name: $('#gdName').value.trim() || $('#gdText').value.trim().split('\n')[0].slice(0, 60), lang: $('#gdLang').value, as: $('#gdUser').checked ? 'user' : 'admin', tab: $('#gdTab').value, script: $('#gdText').value }; if (!(await goodAsk(q))) return; inEdit = null; }
  if (w === 'drop' && x) { if (!(await uiConfirm(T('aRemove') + ': ' + goodName(x)))) return; await goodAsk({ do: 'drop', id: x.id }); }
  if (w === 'run' && x) { const l = goodTo(); if (!l.length) return; b.disabled = true; await runAct('run', { title: goodName(x), script: x.script, lang: x.lang, as: x.as, good: true, codes: l.map((c) => c.code) }); await inTick(); inTabSeen = ''; drawTabs(); const t = $('#inPane .gd-t'); if (t) t.scrollIntoView({ block: 'nearest' }); return; }      // тръгва веднага, без въпрос: компютрите се виждат на бутона
  draw(); if (w === 'new' || w === 'edit') $('#gdName').focus();
}
let inTab = 'tbHw', inTabSeen = '', inTabWas = '', inRows = [];
const inRow = (r, i) => '<div class="hp' + (r.seen || r.miss ? ' hot' : '') + '"><b>' + esc(r.k ? T(r.k) : r.code) + '</b>' + (r.k && r.code ? '<em dir="ltr">' + esc(r.code) + '</em>' : '') + (r.seen ? '<i>⚠ ' + esc(r.seen === '✓' ? T('mkSeen', { v: '' }).replace(/\s*[:：]\s*$/, '') : T('mkSeen', { v: r.seen })) + '</i>' : '') + (r.miss ? '<i>⚠ ' + esc(T('mkMiss')) + '</i>' : '') + (r.path ? '<span dir="ltr">' + esc(r.path) + '</span>' : '') + (r.run ? '<code dir="ltr">Win+R: ' + esc(r.run) + '</code>' : '') + (r.cmd ? '<code dir="ltr">' + (/^(chkdsk|DISM|shutdown|sfc)/.test(r.cmd) ? 'cmd (Run as administrator):\n' : '') + esc(r.cmd) + '</code>' : '') + (r.more ? '<details><summary>' + esc(r.more[0]) + '</summary><span dir="ltr">' + esc(r.more[1]) + '</span></details>' : '') +
  (r.pk || []).map((p, n) => '<button class="mini" data-h="' + i + '" data-n="' + n + '">' + (inHas && (p[1] ? inHas.have.includes(p[1]) : inHas.n === 'ok') ? '✓ ' : '⬇ ') + esc(p[0]) + '</button> ').join('') + (r.q ? '<a data-w="' + i + '" target="_blank" rel="noreferrer" href="' + inUrl(r.q) + '">🔍 ' + esc(T('inFind')) + ' ↗</a>' : '') + '</div>';
// Има ли го вече в някой таб: по номер в каталога, по име на програма, .dll или код (стига една дума, която не е обща) или по надпис на избрания език (поне половината му думи)
const IN_ANY = new Set('driver drivers драйвер драйвери windows microsoft intel amd nvidia game games игра игри app player free pro x64 x86 desktop runtime launcher download install update error грешка the for of на за и'.split(' ')), inWords = (t) => String(t || '').toLowerCase().split(/[^\p{L}\p{N}+#]+/u).filter(Boolean);
function inKnown(x) {
  if (x.kind !== 'find') return true; const q = inWords(x.q), names = [], texts = []; if (!q.length) return true;
  for (const r of [...((inHas && inHas.list) || []), ...((inHas && inHas.errs) || []), ...BIOS.map((b) => ({ k: b[0] })), ...Object.values(HELP).flat().map(([t, , , pk, code]) => (/^h[wel]\d+$/.test(t) ? { k: t, code, pk } : { code: t, pk }))]) { if (r.k) texts.push(T(r.k)); names.push(r.title, r.id, r.code); for (const p of r.pk || []) names.push(...p); }
  const own = q.some((w) => !IN_ANY.has(w)), all = (t) => { const w = inWords(t); return w.length && q.every((y) => w.includes(y)) ? q.length / w.length : 0; };
  return names.some((n) => { const c = all(n); return c && (own || c >= 0.5); }) || texts.some((t) => all(t) >= 0.5);
}
function biosRows() {
  const mk = inHas && inHas.maker, bd = inHas && inHas.board; return BIOS.map(([k, en, m, run]) => { const all = Object.entries(m), txt = (l) => l.map(([a, b]) => (a ? a + ': ' : '') + b).join('\n'), own = m[mk], rest = all.filter(([a]) => a !== mk); return { k, ...(k === 'bs14' && inHas && inHas.bios && { code: inHas.bios }), path: own ? mk + ': ' + own : txt(all), cmd: run, ...(own && rest.length && { more: [rest.map(([a]) => a).join(', '), txt(rest)] }), ...(bd && { q: bd + ' BIOS ' + en, x: bd }) }; });
}
function drawTabs() {
  const key = JSON.stringify([inTab, inHwAt, inHas && [inHas.list, inHas.errs], inTab === 'qkLast' && inFinds, LANGCUR(), inReading(), inGood && inGood.list.map((x) => x.tab), isGood() && [inGood, inEdit, inGoodRun, gdGrp, [...inTo], goodPcs('office').map((c) => c.code), goodPcs('home').map((c) => c.code + c.name)]]); if (isGood() && $('#inTabs').childElementCount && inTabSeen && inTabWas === inTab && (inEdit ? $('#gdText') : picked($('#inPane')) || (document.activeElement && document.activeElement.dataset.gdtab))) return; if (key === inTabSeen && $('#inTabs').childElementCount) return; inTabSeen = key;
  $('#inTabs').innerHTML = IN_TABS.map((k) => { const up = '+' + k, on = inTab === up, n = k === 'tbGood' ? 0 : inGoodOf(up).length, tab = '<button class="buy" role="tab" aria-selected="' + (k === inTab) + '" data-t="' + k + '">' + esc(T(k)) + '</button>'; return k === 'tbGood' ? tab : '<span class="in-tp">' + tab + '<button class="buy in-pl" aria-expanded="' + on + '" data-t="' + (on ? k : up) + '" title="' + esc(T('gdPlus', { t: T(k) })) + '" aria-label="' + esc(T('gdPlus', { t: T(k) })) + '">' + (on ? '−' : '+') + (n ? '<small>' + n + '</small>' : '') + '</button></span>' + (on ? '<button class="buy" role="tab" aria-selected="true" data-t="' + up + '">⚙ ' + esc(T('gdPlus', { t: T(k) })) + '</button>' : ''); }).join('');
  const chips = ['tbHw', 'tbSw', 'qkLast'].includes(inTab), own = ['tbHw', 'tbSw', 'tbErr'].includes(inTab), box = $('#inPane'), y = inTabWas === inTab ? box.scrollTop : 0, open = inTabWas === inTab ? [...box.children].map((d) => !!d.querySelector('details[open]')) : []; inTabWas = inTab; box.className = chips ? 'in-q' : isGood() ? 'in-h in-g' : 'in-h';
  inRows = isGood() ? [] : inTab === 'tbBios' ? biosRows() : inTab === 'qkLast' ? inFinds.filter((x) => !inKnown(x)) : inTab === 'tbErr' ? (inHas ? inHas.errs : []) : own ? (inHas ? inHas.list.filter((x) => x.g === (inTab === 'tbHw' ? 'hw' : 'sw')) : []) : HELP[inTab].map(([t, path, cmd, pk, code]) => ({ ...(/^h[wel]\d+$/.test(t) ? { k: t, code } : { code: t }), path, [inTab === 'hpLin' ? 'cmd' : 'run']: cmd, pk }));
  if (inTab === 'tbDll' && inHas) { const need = ['Microsoft.VCRedist.2015+.x64', 'Microsoft.VCRedist.2015+.x86', 'Microsoft.DirectX']; inRows = inRows.filter((r) => inHas.n || !(r.pk || []).some((p) => !p[1])).map((r) => ({ ...r, miss: (r.pk || []).some((p) => (p[1] ? need.includes(p[1]) && !inHas.have.includes(p[1]) : inHas.n === 'miss')) })); inRows = [...inRows.filter((r) => r.miss), ...inRows.filter((r) => !r.miss)]; }
  $('#inNote').textContent = own && !inHas ? '' : inTab === 'tbErr' ? T('tbErrN') + (inHas.crash ? '' : ' ' + T('tbErrCr')) : inTab === 'tbBios' ? (inHas && inHas.board ? inHas.board + '. ' : '') + T('tbBiosN') : { tbGood: T('gdHint'), tbWin: T('hpWinN'), tbDll: T('hpErrN'), hpLin: T('hpLinN') }[isGood() ? 'tbGood' : inTab] || '';
  box.innerHTML = isGood() ? goodHtml() : own && !inHas ? '<div class="muted">' + esc(T(inReading() ? 'qkRead' : 'qkHint')) + '</div>' : inTab === 'qkLast' && !inRows.length ? '<div class="muted">' + esc(T('qkNone')) + '</div>' : inRows.map(chips ? inChip : inRow).join(''); open.forEach((o, i) => { const d = o && box.children[i] && box.children[i].querySelector('details'); if (d) d.open = true; }); box.scrollTop = y;
}
async function inSearch(q) {
  const me = ++inTurn, g = inCard(); inList = inPick = null; inSay = ''; inBusy = T('inSearch'); drawInst();
  const r = await window.api.inst(q.do === 'nvidia' ? { do: 'nvidia', card: g.name, win11: inHas.win11 } : q).catch(() => null); if (me !== inTurn) return;
  inBusy = ''; if (r && r.ok) { inList = r.list; if (!r.list.length) inSay = T('inNone'); } else inSay = '✗ ' + T('inErr'); drawInst();
}
async function inChoose(x) {
  const me = ++inTurn; inPick = { x: { ...x, clean: true }, d: null, sure: false, free: false }; inSay = ''; inBusy = T('inSearch'); drawInst();
  const d = x.kind === 'nvidia' ? { ok: true, maker: 'NVIDIA', lic: 'NVIDIA GeForce Software License', licUrl: 'https://www.nvidia.com/en-us/drivers/geforce-license/', url: x.url, page: x.page } : await window.api.inst({ do: 'details', id: x.id, ver: x.old ? x.ver : '' }).catch(() => null); if (me !== inTurn) return;
  if (!d || !d.ok) { inBusy = ''; inPick = null; inSay = '✗ ' + T('inErr'); return drawInst(); } if (x.kind === 'winget') Object.assign(inPick.x, { ver: x.old ? x.ver : d.ver || x.ver, lic: d.lic, licUrl: d.licUrl }); d.vers = d.vers || x.vers; inPick.d = d; await inShow(me);
}
async function inShow(me = inTurn) { const p = inPick, r = await window.api.inst({ do: 'preview', item: p.x }).catch(() => null); if (me !== inTurn || p !== inPick) return; inBusy = ''; p.script = r && r.ok ? r.script : ''; if (!p.script) { inPick = null; inSay = '✗ ' + T('rmError'); } drawInst(); }
function drawInst() {
  const c = inPc(); if (!c) return; drawTabs(); const g = inCard(), key = JSON.stringify([c.online, c.name, c.slot, inRead, inHwAt, inState, inPw, inSay, inBusy, inList && inList.length, inTurn, inPick && [inPick.x, inPick.sure, inPick.free, !!inPick.script, !!inPick.d], LANGCUR()]); if (key === inSeen) return; inSeen = key;
  const who = c.kind === 'office' ? '№' + c.slot : (c.name && c.name !== String(c.seq) ? c.name : c.host) || c.code, reading = inReading(), st = inState, link = (u, t) => (u ? '<a href="' + esc(u) + '" target="_blank" rel="noreferrer">' + esc(t || u) + '</a>' : '');
  $('#inName').textContent = '⬇ ' + T('aInstall') + ' · ' + (c.kind === 'office' && c.name && c.name !== String(c.seq) ? who + ' ' + c.name : who); $('#inWhen').textContent = c.code + (c.online ? '' : ' · ' + T('stOffline')); $('#inClose').textContent = T('shClose');
  for (const [pre, ic, k, full] of PW_BTN) { const b = $(pre === 'shutdown' ? '#inOff' : '#inRst'); putHtml(b, pwIn(ic, k)); b.title = T(full); b.disabled = !c.online || pwBusy(inPw); b.onclick = async () => { const code = inCode, x = inPc(); if (x && await pwAsk([x], pre, () => code === inCode)) inTick(); }; }
  $('#inPwr').textContent = pwText(inPw);
  $('#inMsg').innerHTML = inBusy ? '<i class="spin"></i>' + esc(inBusy) : esc(inSay);
  const S = (inHas && inHas.lines) || [];
  $('#inTop').innerHTML = (st ? '<div class="cr-d' + (['done', 'reboot'].includes(st.s) || inGo() ? ' ok' : '') + '">' + (inGo() ? '<i class="spin"></i>' : '') + '<b>' + esc(st.title) + '</b> · ' + clock(st.at, true) + ' · ' + esc(inGo() ? (c.online ? getText(st.log) || T(st.s === 'run' ? 'inRun' : st.s === 'need' ? 'rnsNeed' : 'rnsWait') : T('crOff')) : T({ done: 'rnsDone', reboot: 'inBoot', refused: 'rnsRefused', stop: 'rnsStop' }[st.s] || 'rnsFail')) + (st.s === 'reboot' ? ' <button class="buy" id="inBoot">⟳ ' + esc(T('rnRestart')) + '</button>' : '') + (!inGo() && /^WARNING: (the file is not signed|signed by another)/m.test(st.log || '') ? '<div class="in-w">⚠ ' + esc(T('inSign')) + '</div>' : '') + (!inGo() && st.log ? '<pre>' + esc(st.log.trim()) + '</pre>' : '') + '</div>' : '') +
    '<h3>' + esc(T('inHas')) + '</h3>' + (S.length ? '<pre>' + esc(S.join('\n')) + '</pre>' : '') + '<button class="buy ghost" id="inRead"' + (reading ? ' disabled' : '') + '>' + (reading ? '<i class="spin"></i>' : '⟳ ') + esc(T('inRead')) + '</button> ';
  $('#inRead').onclick = async () => { const r = await window.api.ask({ action: 'pcinfo', code: inCode }); if (!r || !r.ok) { inSay = '✗ ' + T(RUN_BAD[r && r.error] || 'rmError'); drawInst(); } else inTick(); };
  if ($('#inBoot')) $('#inBoot').onclick = async () => { if (await uiConfirm(sureText(T('rnRestart'), [c]))) runAct('run', { preset: 'restart', codes: [inCode] }); };
  $('#inQ').placeholder = T('inHint'); $('#inFind').textContent = '🔍 ' + T('inFind'); $('#inOld').textContent = T('inOther'); $('#inOld').hidden = !inOld;
  const p = inPick; $('#inList').innerHTML = p || !inList ? '' : inList.map((x, i) => '<button class="in-r" data-i="' + i + '"><b>' + esc(x.title) + '</b><span>' + esc(x.kind === 'nvidia' ? x.date + ' · ' + x.size : x.ver + ' · ' + x.id) + (g && x.kind === 'nvidia' && x.ver === g.drv ? ' · ✓ ' + esc(T('inNow', { ver: g.drv })) : '') + '</span>' + (x.url ? '<small>' + esc(x.url) + '</small>' : '') + '</button>').join('');
  for (const b of document.querySelectorAll('.in-r')) b.onclick = () => inChoose(inList[+b.dataset.i]);
  if (!p || !p.d || !p.script) { $('#inOne').innerHTML = ''; return; } const d = p.d, x = p.x, row = (k, h) => (h ? '<div class="in-l"><span>' + esc(T(k)) + '</span><div>' + h + '</div></div>' : '');
  const open = $('#inOne details[open]'), check = (id, on, t) => '<label class="in-c"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + esc(t) + '</label>';
  $('#inOne').innerHTML = '<h3>' + esc(x.title) + '</h3>' + (inList ? '<button class="mini" id="inBack">◂ ' + esc(T('inPick')) + '</button>' : '') + (d.vers && d.vers.length > 1 ? '<label class="in-l"><span>' + esc(T('inPick')) + '</span><select id="inVer">' + d.vers.map((v) => '<option' + (v === x.ver ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select></label>' : '') +
    row('inMaker', esc(d.maker) + (d.page ? ' · ' + link(d.page) : '')) + row('inFrom', d.url ? esc(d.url) : esc(T('inCat', { id: x.id }))) + row('inLic', esc(d.lic || '—') + (d.licUrl ? ' · ' + link(d.licUrl) : '')) + (d.text ? '<details><summary>' + esc(T('inAll')) + '</summary><pre>' + esc(d.text) + '</pre></details>' : '') +
    '<details' + (open ? ' open' : '') + '><summary>' + esc(T('inWhat')) + '</summary><pre>' + esc(p.script) + '</pre></details>' + (x.kind === 'nvidia' ? check('inClean', x.clean, T('inClean')) + '<div class="muted">' + esc(T('inBlink')) + '</div>' : '') + (c.admin ? '<div class="muted">' + esc(T('inUac')) + '</div>' : c.kind === 'office' ? check('inFree', p.free, T('rnFree')) : '<div class="muted">' + esc(T('inHome')) + '</div>') +
    check('inSure', p.sure, T('inAgree')) + '<button class="buy p" id="inRun"' + (p.sure && !inGo() ? '' : ' disabled') + '>⬇ ' + esc(T('inGo', { to: who })) + '</button>';
  if ($('#inBack')) $('#inBack').onclick = () => { inTurn++; inPick = null; drawInst(); }; if ($('#inVer')) $('#inVer').onchange = (e) => inChoose({ ...x, old: true, vers: d.vers, ver: e.target.value });
  if ($('#inClean')) $('#inClean').onchange = (e) => { x.clean = e.target.checked; inShow(); }; if ($('#inFree')) $('#inFree').onchange = (e) => { p.free = e.target.checked; }; $('#inSure').onchange = (e) => { p.sure = e.target.checked; drawInst(); };
  $('#inRun').onclick = async () => { if (!p.sure || inGo()) return; $('#inRun').disabled = true; const r = await window.api.ask({ action: 'run', payload: { preset: 'inst', item: x, codes: [inCode], free: p.free } }); if (r && r.ok) { inPick = null; inList = null; inSay = ''; $('#inBody').scrollTop = 0; } else inSay = '✗ ' + T(RUN_BAD[r && r.error] || 'rmError'); inTick(); drawInst(); };
}
document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('#inst a[href]'); if (a && !document.documentElement.classList.contains('phone') && !document.body.classList.contains('phone')) { e.preventDefault(); window.api.inst({ do: 'link', url: a.getAttribute('href') }); } });

// Unlock: ако до 10 секунди компютърът нито веднъж не се отключи, казва защо. Натиснато след това „Заключи“ (или ново „Отключи“) спира чакането.
const unlockTry = new Map();
async function unlockPc(code) {
  const me = {}; let c = null; unlockTry.set(code, me); cmd({ action: 'unlock', code });
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 200)); if (unlockTry.get(code) !== me) return;
    c = (window.__lastList || []).find((x) => x.code === code); if (!c || c.status === 'unlocked' || c.status === 'active') return void unlockTry.delete(code);
  }
  unlockTry.delete(code);
  await uiConfirm(T(c.online ? 'ulNo' : 'ulOff', { code }));
}

// Скрийншот по искане на администратора: щом снимката дойде, се отваря сама.
const shotWait = new Set();
async function takeShot(code) {
  if (shotWait.has(code)) return; const find = () => (window.__lastList || []).find((x) => x.code === code), r = await window.api.ask({ action: 'shot', code });
  if (!r || !r.ok) return void uiConfirm(T(r && r.error === 'offline' ? 'ulOff' : r && RUN_BAD[r.error] || 'rmError', { code }));
  shotWait.add(code); if (find()) updateRow(rowCache[code] || buildRow(code), find()); let s = null;
  for (const end = Date.now() + (find() && find().kind === 'home' ? 180000 : 45000); Date.now() < end; await new Promise((ok) => setTimeout(ok, 400))) { const c = find(); s = c && c.shot; if (!c || (s && s.id === r.id && !['wait', 'need', 'sent', 'run'].includes(s.s))) break; }
  shotWait.delete(code); const c = find(); if (!c) return; if (rowCache[code]) updateRow(rowCache[code], c);
  if (s && s.id === r.id && s.s === 'done') return void openShots(c);
  await uiConfirm(T(!s || s.id !== r.id || ['wait', 'need', 'sent', 'run', 'stop'].includes(s.s) ? 'shNoAns' : s.s === 'refused' ? 'shNo' : s.log.includes('LOCKED') ? 'shLock' : s.log.includes('OLD VERSION') ? 'rnOld' : 'shBad2'));
}

function updateRow(R, c) {
  R.c = c;
  applyRowI18n(R);
  setIfNotFocused(R.numInput, c.seq ?? '');
  { const hall = c.kind === 'office', n = c.kind === 'unassigned' ? '' : String((hall && c.slot != null ? c.slot : c.seq) ?? ''); if (R.no.textContent !== n) R.no.textContent = R.no2.textContent = n; R.no.hidden = !hall; R.numInput.parentNode.hidden = hall; R.no2.hidden = !n; }
  setIfNotFocused(R.userInput, c.student || c.user || ''); if (!LEARN) R.userInput.disabled = c.kind === 'home';      // вкъщи името идва от входа на курсиста
  // име на машината: ако не е зададено — показва hostname (напр. ai-agent13), но е редактируемо
  setIfNotFocused(R.nameInput, (c.name && c.name !== String(c.seq)) ? c.name : (c.host || ''));
  R.tdCode.textContent = c.code;
  if (document.activeElement !== R.sel) {
    let opts = [['home', T('kHome')], ['office', T('kOffice')]];
    if (c.kind !== 'home' && c.kind !== 'office') opts.unshift(['unassigned', T('optChoose')]);
    if (!LEARN) {                                                          // №1–7 са само офис; новият компютър избира кое място заема
      const moved = c.kind === 'office' && !c.virtual && !c.admin;                                    // номерът се сменя със свободно място или се разменя с друг компютър
      if (moved) opts = [['office', T('kOffice') + ' №' + c.slot], ...(window.__lastList || []).filter(x => x.kind === 'office' && !x.admin && x.code !== c.code && x.status !== 'active').sort((a, b) => a.slot - b.slot).map(x => ['place:' + x.code, '→ №' + x.slot + (x.virtual ? '' : ' ⇄ ' + (x.name || x.host || x.code))])];
      else if (c.fixed || c.virtual || c.kind === 'home') opts = opts.filter(o => o[0] === c.kind);
      else if (c.kind === 'unassigned') {
        const free = (window.__lastList || []).filter(x => x.virtual).map(x => ['place:' + x.code, (x.kind === 'office' ? T('kOffice') + ' №' + x.slot : T('kHome')) + (x.name ? ' ' + x.name : '')]);
        opts = [['unassigned', T('pcConnect')], ...free, ['office:' + (Math.max(7, ...(window.__lastList || []).map(x => x.slot || 0)) + 1), T('kOffice') + ' — ' + T('kNew')], ['home', T('kHome') + ' — ' + T('kNew')]];
      }
      R.sel.disabled = c.admin || c.virtual || c.kind === 'home' || !ADMIN() || (moved && c.status === 'active'); R.nameInput.disabled = !ADMIN(); R.nameInput.nextSibling.style.display = ADMIN() ? '' : 'none';
    }
    const want = opts.map(o => o.join('=')).join(',') + '|' + LANGCUR();
    if (R.sel.__opts !== want) { R.sel.innerHTML = ''; for (const [v, l] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = l; R.sel.appendChild(o); } R.sel.__opts = want; }
    R.sel.value = c.kind;
  }
  R.tdSt.innerHTML = '<span class="st ' + c.status + '"><span class="dot"></span>' + stName(c.status) + (!LEARN && c.status === 'active' && c.remainingSec > 0 ? ' · ' + T('rmUntil', { time: clock(Math.round((Date.now() + c.remainingSec * 1000) / 60000) * 60000) }) : '') + '</span>';
  if (c.gone) R.tdSt.innerHTML += '<div class="st">' + esc(T('hbGone', { day: new Date(c.gone).toLocaleDateString('bg-BG') })) + '</div>';
  else if (c.bound && c.bound.length) R.tdSt.innerHTML += '<div class="st">🔗 ' + esc(T('hbBound', { who: c.bound.join(', ') })) + '</div>';
  if (c.admin && c.status !== 'active') R.tdSt.innerHTML += '<div class="st ' + (c.busy ? 'work' : 'free') + '"><span class="dot"></span>' + esc(T(c.busy ? 'pcWork' : 'pcFree')) + '</div>';
  if (!LEARN) {
    R.numInput.disabled = c.kind === 'office' || !ADMIN(); R.tr.classList.toggle('soon', !!c.virtual); R.tr.classList.toggle('fresh', c.kind === 'unassigned');
    for (const x of [R.hoursInput, R.buyBtn]) x.disabled = !c.online || c.kind === 'unassigned' || (c.busy && c.status !== 'active');
    R.numInput.parentNode.style.visibility = c.kind === 'unassigned' ? 'hidden' : ''; R.numInput.nextSibling.style.visibility = c.kind === 'office' || !ADMIN() ? 'hidden' : '';
    R.tdCode.textContent = c.admin || c.virtual ? '' : c.code; showVer(R.tdCode, c); rowIcons(R.tdCode, c);
  }
  if (c.watch) { const d = document.createElement('div'); d.className = 'st watch'; d.textContent = '👁 ' + T('waOn', { time: clock(c.watch, true) }); R.tdSt.appendChild(d); }
  R.tdRem.textContent = (c.admin && !c.remainingSec) || c.virtual ? '' : fmt(c.remainingSec);
  fillActions(R.tdActions, c);
}

// Скрийншотите на един компютър: стрелките ги сменят, Delete изтрива показания (в кошчето на Windows) и показва следващия, Esc затваря.
async function openShots(c) {
  const box = $('#shots'), img = $('#shImg'), msg = $('#shMsg'), code = c.code; let list = await window.api.shots({ do: 'list', code }) || [], i = 0, turn = 0, busy = false;
  const close = () => { turn++; box.style.display = 'none'; img.removeAttribute('src'); document.removeEventListener('keydown', key, true); };
  const show = async () => {
    const none = !list.length; $('#shSave').disabled = $('#shDel').disabled = none; if (none) { turn++; img.removeAttribute('src'); $('#shWhen').textContent = ''; $('#shPrev').disabled = $('#shNext').disabled = true; msg.textContent = T('shNone'); return; } i = Math.max(0, Math.min(i, list.length - 1)); const my = ++turn, src = await window.api.shots({ do: 'get', code, name: list[i] }); if (my !== turn) return;
    if (typeof src === 'string') { img.src = src; msg.textContent = ''; } else { img.removeAttribute('src'); const left = await window.api.shots({ do: 'list', code }) || []; if (my !== turn) return; if (!left.includes(list[i])) { list = left; return show(); } msg.textContent = T('shBad'); }
    $('#shWhen').textContent = new Date(Number(list[i].slice(0, 13))).toLocaleString('bg-BG') + ' · ' + (i + 1) + ' / ' + list.length; $('#shPrev').disabled = i === 0; $('#shNext').disabled = i === list.length - 1;
  };
  const go = (d) => { if (i + d >= 0 && i + d < list.length) { i += d; show(); } };
  const del = async () => { if (busy || !list.length) return; busy = true; const r = await window.api.shots({ do: 'del', code, name: list[i] }); busy = false; if (r && r.ok) { list = await window.api.shots({ do: 'list', code }) || []; show(); size(); } else msg.textContent = T('shBad'); };
  const save = async () => { const r = await window.api.shots({ do: 'save', code, name: list[i] }); if (r && (r.ok || r.error !== 'cancel')) msg.textContent = T(r.ok ? 'shSaved' : 'shBad'); };
  const key = (e) => { const f = { Escape: close, ArrowLeft: () => go(-1), ArrowRight: () => go(1), Delete: del }[e.key]; if (f) { e.preventDefault(); e.stopPropagation(); f(); } };
  $('#shName').textContent = '📷 ' + (c.kind === 'office' ? '№' + c.slot + ' ' : '') + ((c.name && c.name !== String(c.seq) ? c.name : c.host) || code);
  for (const [id, k, f] of [['shNew', 'shTake', () => { close(); takeShot(code); }], ['shSave', 'shSave', save], ['shDel', 'shDel', del], ['shClose', 'shClose', close]]) { $('#' + id).textContent = T(k); $('#' + id).onclick = f; }
  $('#shNew').textContent = '📷 ' + T('shTake'); $('#shNew').disabled = !c.online;
  const size = async () => { const n = await window.api.shots({ do: 'size' }); $('#shFolder').textContent = T('shFolder') + (n > 0 ? ' (' + (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB)' : ''); };
  size(); $('#shFolder').onclick = () => window.api.shots({ do: 'folder' });
  $('#shPrev').onclick = () => go(-1); $('#shNext').onclick = () => go(1); document.addEventListener('keydown', key, true); box.style.display = 'flex'; $('#shClose').focus(); show();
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

function studentsOf(td, c) {
  for (const st of (c.students || [])) {
    const d = document.createElement('div'); d.className = 'student';
    d.textContent = '🎓 ' + st.name + ' — ' + courseName(st.course) + ' (' + periodName(st.period) + ')' + (LEARN ? '' : ' · ' + (st.due ? '💰 ' + T('hpHalfWhy') + ' (−' + st.due + ' ' + T('unitSom') + ')' : '🔒 ' + T('hpFull')));
    td.appendChild(d);
  }
}
// Примерен урок: показва избран урок веднага, без записване и плащане. Работи и на №1, този компютър.
async function demoFlow(c) {
  // първо курсът, после урокът: номерът е този, който курсистът вижда
  const head = T('aDemo') + (c.slot ? ' — №' + c.slot : ''), PER = { programming: ['y2', 'm6', 'm3'] }, fin = await window.api.ask({ action: 'demoDone' }).catch(() => null), marks = (fin && fin.marks) || {}, TICK = ['', '✅ ', '✅✅ '], ready = (v, p) => TICK[p ? marks[v + '|' + p] || 0 : Math.max(0, ...Object.keys(marks).filter((x) => x.startsWith(v + '|')).map((x) => marks[x]))], opts = COURSES().flatMap(([v, l]) => (PER[v] || ['']).map((p) => ({ value: v + '|' + p, label: ready(v, p) + l + (p ? ', ' + periodName(p) : '') })));
  const a = await uiForm(head, [{ key: 'course', label: T('tfCourse'), type: 'select', value: 'programming|y2', options: opts }, { key: 'i', type: 'info', text: () => T('dmMarks') }]); if (!a) return; const [course, period] = a.course.split('|');
  const all = await window.api.ask({ action: 'demoList', payload: { course, period, lang: LANGCUR() } }); if (!all || !all.ok) return void uiConfirm(T('rmError', { code: c.code }));
  const b = await uiForm(head + ' — ' + opts.find((o) => o.value === a.course).label, [{ key: 'no', label: T('dmLesson'), type: 'select', value: '1', options: all.list.map((x) => ({ value: String(x.no), label: TICK[x.mark || 0] + x.no + ' — ' + x.title })) }, { key: 'i', type: 'info', text: () => T('dmMarks') }]); if (!b) return;
  const r = await window.api.ask({ action: 'demo', code: c.code, payload: { course, period, no: Number(b.no) } }); if (!r || !r.ok) uiConfirm(T(r && r.error === 'offline' ? 'ulOff' : 'rmError', { code: c.code }));
  else if (r.getting) uiConfirm(T('dmGet'));
}

function fillActions(td, c) {
  td.innerHTML = '';
  const wrap = document.createElement('div'); wrap.className = 'acts';
  const MODS = [T('aLock'), T('aNote'), T('xtBtn')];                                  // само това е разрешено на модератора (виж shared/access.cjs)
  const mk = (label, cls, fn) => { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; if (!MODS.includes(label)) b.dataset.adm = ''; b.onclick = fn; return b; };
  const sit = () => { if (['active', 'expired'].includes(c.status)) wrap.appendChild(mk('✎ ' + T('edBtn'), '', () => editSitting(c.code))); };      // час, име и платено на човека сега (само администратор)
  if (c.admin) {                                                          // №1 не се заключва: само още време и освобождаване по-рано
    if (c.status !== 'admin') wrap.appendChild(mk(T('xtBtn'), '', () => moreTime({ code: c.code }))); sit();
    if (c.status !== 'admin') { const b = mk(T('rmEnd'), 'danger', async () => { if (await uiConfirm(T('rmEndAsk'))) cmd({ action: 'lock', code: c.code }); }); delete b.dataset.adm; wrap.appendChild(b); }
    if (c.status !== 'active') { const b = mk(T(c.busy ? 'pcSetFree' : 'pcSetWork'), '', () => cmd({ action: 'ownBusy', value: !c.busy })); delete b.dataset.adm; wrap.appendChild(b); }
    if (!LEARN) wrap.appendChild(mk('🎓 ' + T('aDemo'), '', () => demoFlow(c)));
    if (!LEARN && ADMIN() && window.api.inst) wrap.append(mk(T('aInstall'), '', () => openInst(c.code)), mk(T('aScan'), '', scanAsk(c)), mk('🖥 Pupikes-Desk' + (c.desk ? ' ✓' : ''), '', () => openDesk(c.code)), mk(T('rnOne'), '', () => { runPick = pickOf({ flip: new Set([c.code]) }); runForm = null; openView('run'); }));
    td.appendChild(wrap); taskRows(td, c); return;
  }
  if (c.virtual) { if (!c.fixed) { wrap.appendChild(mk(T('aRemove'), 'danger', () => cmd({ action: 'forget', code: c.code }))); td.appendChild(wrap); } studentsOf(td, c); return; }
  if (!LEARN && c.online && c.kind !== 'unassigned') wrap.appendChild(mk(T('xtBtn'), '', () => moreTime({ code: c.code }))); if (!LEARN && c.online) sit();
  if (!LEARN) {      // един бутон: отключеният се заключва, заключеният се отключва (модераторът само заключва)
    const open = laOpen(c), b = open ? mk(T('aLock'), 'lock', () => cmd({ action: 'lock', code: c.code })) : mk(T('aUnlock'), 'unlock', () => unlockPc(c.code)); b.prepend(open ? '🔒 ' : '🔓 '); wrap.appendChild(b);
  }
  if (LEARN) wrap.appendChild(mk(T('aTrain'), '', trainCmd(c)));
  const office = c.kind === 'office' && !LEARN;
  if (office && c.online) wrap.appendChild(mk('🎓 ' + T('aDemo'), '', () => demoFlow(c)));
  if (office) {
    wrap.appendChild(mk(T('aNote'), '', async () => {
      const text = await uiPrompt(T('promptNote'), ''); if (text == null) return;
      const d = new Date(); const date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      cmd({ action: 'note', code: c.code, slot: c.slot, date, text });
    }));
  }
  if (office || LEARN || c.kind === 'home') {    // инсталиране и настройване: в клуба, на домашните компютри и в Install-n-Learn
    const oldInst = async () => {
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
        ...(LEARN || !office ? [] : [{ key: 'magnet', label: T('insMagnet'), value: '' },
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
    }; wrap.appendChild(mk(T('aInstall'), '', () => (!LEARN && window.api.inst ? openInst(c.code, oldInst) : oldInst())));
    wrap.appendChild(mk(T('aConfigure'), '', async () => {
      const app = String((LEARN ? await uiPrompt(T('promptConfigure')) : await pickApp(c.code)) || '').trim(); if (!app) return;      // без избор нищо не тръгва: екранът не се отключва и нищо не се таксува
      cmd({ action: 'task', code: c.code, slot: c.slot, taskKind: 'maintenance', payload: { app } });
    }));
  }
  if (office) {
    wrap.appendChild(mk(T('aScan'), '', scanAsk(c)));
  }
  if (!LEARN && ADMIN() && c.kind === 'home' && c.bound && c.bound.length) { const b = mk(T('hbFree'), '', () => cmd({ action: 'freeHome', code: c.code })); b.title = T('hbFreeWhy'); wrap.appendChild(b); }      // развален или сменен компютър, който не може да се деинсталира
  if (!LEARN && ADMIN() && c.kind !== 'unassigned' && !c.admin && !c.virtual) wrap.appendChild(mk('🖥 Pupikes-Desk' + (c.desk ? ' ✓' : ''), '', () => openDesk(c.code)));
  if (!LEARN && ADMIN() && c.kind !== 'unassigned') wrap.appendChild(mk(T('rnOne'), '', () => { runPick = pickOf({ flip: new Set([c.code]) }); runForm = null; openView('run'); }));
  wrap.appendChild(mk(T('aRemove'), 'danger', () => cmd({ action: 'forget', code: c.code })));
  td.appendChild(wrap);
  studentsOf(td, c);
  if (c.warn) { const w = document.createElement('div'); w.className = 'warn'; w.textContent = '⏳ ' + c.warn.name + ': ~' + c.warn.minutesLeft + ' ' + T('unitMin'); td.appendChild(w); }
  taskRows(td, c);
}
// „⚙ Настрой“: списък с приложенията, които компютърът казва, че са инсталирани; пише се част от името и се избира едно
async function pickApp(code) {
  let all = null, say = T('cfLook'); const has = (v) => (all || []).filter((x) => x.toLowerCase().includes(String(v.q || '').trim().toLowerCase()));
  const ask = async () => {
    let r = await window.api.ask({ action: 'apps', code }); if (!r || !r.ok) { all = []; say = r && r.error === 'offline' ? T('pyOffline') : T('rnsFail') + ' ' + ((r || {}).error || ''); return; } const id = r.id;
    for (let i = 0; i < 90 && $('#modal').style.display !== 'none'; i++) { await new Promise((ok) => setTimeout(ok, 700)); r = await window.api.ask({ action: 'appsGot', code, payload: { id } }); if (!r || !r.ok || !r.wait) break; }
    all = (r && r.list) || []; say = r && r.list ? T('cfCount', { n: all.length }) : T('rnsFail') + ' ' + (r && !r.wait && r.error ? r.error : '');
  }; let asked = null;
  const r = await uiForm(T('promptConfigure'), [{ key: 'say', type: 'info', wait: say, text: () => say }, { key: 'q', label: T('rnPrFind') }, { key: 'app', label: T('cfApps'), type: 'select', size: 12, options: (v) => has(v).map((x) => ({ value: x, label: x })) }], () => (asked = asked || ask()));
  return r && has({ q: '' }).includes(r.app) ? r.app : null;
}
const scanAsk = (c) => async () => { const r = await uiForm(T('scanTitle'), [{ key: 'path', label: T('scanPath'), value: '' }]); if (r) cmd({ action: 'task', code: c.code, slot: c.slot, taskKind: 'scan', payload: { path: r.path.trim() || null } }); };
// Задачите под бутоните: чакащи, вървящи и току-що свършили
function taskRows(td, c) {
  for (const t of (c.tasks || [])) {
    if (t.kind === 'scan') { const s = document.createElement('div'); s.className = 'tstat'; s.append(turning(true), ' ' + T('aScan') + ': ' + T('scRun')); td.appendChild(s); }
    if (t.kind === 'install' && t.status === 'pending' && t.proposal) {
      const box = document.createElement('div'); box.className = 'approve';
      box.innerHTML = '<b>' + T('insWord') + ': ' + esc(t.app) + '</b><br><small>' + esc(t.proposal.command) + '</small>';
      const ap = document.createElement('button'); ap.textContent = T('btnApprove'); ap.className = 'ok'; ap.dataset.adm = ''; ap.onclick = () => cmd({ action: 'approveTask', id: t.id });
      const rj = document.createElement('button'); rj.textContent = T('btnReject'); rj.className = 'danger'; rj.dataset.adm = ''; rj.onclick = () => cmd({ action: 'rejectTask', id: t.id });
      box.append(document.createElement('br'), ap, rj);
      td.appendChild(box);
    } else if (t.kind === 'install') {
      const s = document.createElement('div'); s.className = 'tstat'; s.textContent = LEARN ? '⏳ ' + T('insWord') + ': ' + (t.app || '') : T('insWord') + ' ' + (t.app || '') + ': ' + t.status; td.appendChild(s);
    } else if (LEARN && t.kind === 'maintenance') {
      const s = document.createElement('div'); s.className = 'tstat'; s.textContent = T('plConfigure') + ': ' + (t.app || '') + ' ';
      const b = document.createElement('button'); b.textContent = '✓'; b.dataset.adm = ''; b.title = T('mOk'); b.onclick = () => cmd({ action: 'finishTask', id: t.id });
      s.appendChild(b); td.appendChild(s);
    } else if (t.kind === 'maintenance') {      // докато тече, екранът в залата е отключен: вижда се и се приключва оттук
      const s = document.createElement('div'); s.className = 'warn'; s.textContent = '🔓 ' + T('plConfigure') + ': ' + (t.app || '') + '. ' + T('tkOpen') + ' ';
      const b = document.createElement('button'); b.textContent = '✓ ' + T('tkEnd'); b.dataset.adm = ''; b.onclick = () => cmd({ action: 'finishTask', id: t.id });
      s.appendChild(b); td.appendChild(s);
    }
  }
  for (const t of (c.ended || [])) {
    const s = document.createElement('div'); s.className = 'tstat';
    if (t.kind === 'scan') { s.textContent = T('aScan') + ': ' + (t.status === 'done' ? '✓ ' + T('scOk') : /^(THREAT|ЗАПЛАХА)/.test(t.log) ? '⚠ ' + T('scBad') + ' ' + t.log.replace(/^THREAT /, '') : '✗ ' + T('scNo') + ' ' + t.log.slice(0, 300)); td.appendChild(s); continue; }
    s.textContent = (t.status === 'done' ? '✓ ' : '✗ ') + T(t.kind === 'install' ? 'insWord' : 'plConfigure') + ': ' + (t.app || '') + (t.status !== 'done' && t.log ? ' — ' + t.log : '');
    td.appendChild(s);
  }
}

function renderClients(list) {
  window.__lastList = list; setTimeout(drawUpdAll, 0); setTimeout(drawLockAll, 0); if (progCode) setTimeout(drawProgs, 0); if (dkCode) setTimeout(drawDesk, 0); if (crCode) setTimeout(drawCrash, 0);
  const rows = $('#rows');
  $('#cnt').textContent = list.filter(c => c.online && !c.admin).length;
  $('#empty').style.display = list.length ? 'none' : 'block';
  const seen = new Set();
  for (const c of list) {
    seen.add(c.code);
    let R = rowCache[c.code];
    if (!R) { R = buildRow(c.code); rowCache[c.code] = R; }
    updateRow(R, c);
  }
  for (const code in rowCache) if (!seen.has(code)) { rowCache[code].tr.remove(); delete rowCache[code]; }
  // Ред се мести само ако мястото му е друго: преместването всяка секунда затваряше отвореното падащо меню.
  let at = rows.firstElementChild;
  for (const c of [...list].sort((a, b) => (LEARN ? 0 : (a.kind === 'unassigned' ? 0 : a.kind === 'office' ? 1 : 2) - (b.kind === 'unassigned' ? 0 : b.kind === 'office' ? 1 : 2)) || (Number(a.seq) || 0) - (Number(b.seq) || 0))) { const R = rowCache[c.code]; if (!R) continue; if (R.tr === at) at = at.nextElementSibling; else rows.insertBefore(R.tr, at); }
}

function isoDay(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
// Следващите начала на годишните курсове: 13-о на януари, април, юли, октомври.
function quarterStarts() {
  const now = new Date(), y = now.getFullYear(), today = isoDay(now);
  return [y, y + 1, y + 2].flatMap(yy => ['01', '04', '07', '10'].map(m => yy + '-' + m + '-13')).filter(s => s >= today).slice(0, 8);
}
const KINDLBL = () => ({ office: T('kOffice'), home: T('kHome'), unassigned: T('optChoose') });
const trError = (e) => uiForm(T({ 'user-taken': 'tfUserTaken', 'bad-login': 'tfBadLogin', 'no-computer': 'tfNoComputer', 'hour-taken': 'tfHourTaken', 'only-13': 'tfOnly13', 'bad-date': 'tfBadDate', started: 'tfStarted', foreign: 'tfForeign' }[e] || 'rmError'), []);
const placeName = (p) => T(p === 'club' ? 'plcClub' : 'plcHome');
const hourOptions = () => Array.from({ length: 14 }, (_, i) => String(i + 8).padStart(2, '0') + ':00').map(h => ({ value: h, label: h + '–' + String(Number(h.slice(0, 2)) + 1).padStart(2, '0') + ':00' }));
// Записване: кой и какъв курс → срок, място и цена → потребител и парола. Парите се вземат преди записването.
async function buyTrainFlow(only) {
  only = COURSE_KEY[only] ? only : null;
  const a = await uiForm(T('tfTitle') + (only ? ' — ' + courseName(only) : ''), [
    { key: 'name', label: T('tfName'), type: 'text' },
    ...(only ? [] : [{ key: 'course', label: T('tfCourse'), type: 'select', options: COURSES().map(([v, l]) => ({ value: v, label: l })) }]),
  ]);
  if (!a) return; if (only) a.course = only; if (!a.name.trim()) { await uiForm(T('tfNameRequired'), []); return; }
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
  let deposit;                                                                                         // без плащане няма записване; в клуба стига половината
  if (LEARN) { if (!(await uiConfirm(T('rmPaid', { name: a.name.trim(), sum })))) return; } else { deposit = await halfPaid(a.name.trim(), sum); if (deposit == null) return; }
  const enroll = (pass) => ask('enroll', { name: a.name.trim(), course: a.course, period: o.period, place: o.place, start: c.start, from: c.from, user: c.user, pass, aiSetup: !!c.setup, deposit });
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
let rsCourse = 'programming', rsJson = '';
function renderRoster(items, groups, lapsed = []) {
  const box = $('#roster'); if (!box) return;
  if (!LEARN) {                                                            // клуб: един таб за всеки курс
    const json = JSON.stringify([items, groups, lapsed, rsCourse, LANGCUR()]); if (json === rsJson && box.firstChild) return; rsJson = json;
    const alive = (k) => items.filter(e => e.course === k && groups.some(g => g.id === e.group && !g.done)).length, all = groups;
    box.innerHTML = '<div class="rtitle rooms-h">' + COURSES().map(([k, l]) => '<button class="buy' + (k === rsCourse ? ' p' : '') + '" data-course="' + k + '">' + esc(l) + (alive(k) ? ' · ' + alive(k) + ' 👤' : '') + (all.some(g => g.course === k && g.busy.length) ? ' ⚠' : '') + '</button>').join('') + '</div>' +
      '<div class="rrow"><button class="buy" data-pay="1">' + esc(T('bPay')) + ' — ' + esc(courseName(rsCourse)) + '</button></div>';
    box.onclick = async (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.rest || b.dataset.back) { await (b.dataset.back ? giveBack(b.dataset.back) : payRest(b.dataset.rest)); refreshRoster(); } else if (b.dataset.course) { rsCourse = b.dataset.course; refreshRoster(); } else if (b.dataset.pay) { await buyTrainFlow(rsCourse); refreshRoster(); } };
    box.insertAdjacentHTML('beforeend', legend() + lapsedHtml(lapsed.filter(b => b.room === 'course' && b.course === rsCourse)));
    groups = groups.filter(g => g.course === rsCourse); items = items.filter(e => e.course === rsCourse);
    const none = document.createElement('div'); none.className = 'rrow muted'; none.textContent = T('rNoneTitle'); if (!items.length) { box.appendChild(none); return; }
  } else {
  if (!items || !items.length) { box.innerHTML = '<div class="rtitle">' + T('rNoneTitle') + '</div>'; return; }
  box.innerHTML = '<div class="rtitle">' + T('rTitle') + ' — ' + groups.filter(g => !g.done).length + '</div>';
  }
  const btn = (label, fn, cls) => { const b = document.createElement('button'); b.textContent = label; b.className = 'mini' + (cls || ''); b.onclick = fn; return b; };
  const ask = async (p) => { const r = await window.api.ask(p); if (!r.ok) await trError(r.error); refreshRoster(); };
  for (const g of groups) {
    const head = document.createElement('div'); head.className = 'rrow'; head.dataset.group = g.id;
    head.innerHTML = '<b>🎓 ' + courseName(g.course) + ', ' + periodName(g.period) + '</b> · ' + g.count + '/' + g.min + ' 👤 · ' +
      (g.done ? '✓ ' + g.last : g.go ? (g.start || '') + ' → ' + g.last + (g.lesson ? ' · <b>' + T('ansLesson') + ' ' + g.lesson + '/' + g.total + '</b>' : '') : '<span class="warn">' + (g.start ? g.start + ' · ' : '') + T('tfWaiting') + '</span>') +
      (g.club ? ' · ' + g.from + '–' + g.to : '');
    if (!g.done && !g.foreign) {
      if (!g.go) head.append(' ', btn(T('grGo'), async () => { if (await uiConfirm(T('grGoAsk', { n: g.count, min: g.min }))) ask({ action: 'setGroup', payload: { id: g.id, go: true } }); }));
      if (!g.go || !g.lesson) head.append(' ', btn(T(g.quarter ? 'tfGroupStart' : 'grStart'), async () => {
        const r = await uiForm(T(g.quarter ? 'tfGroupStart' : 'grStart'), [g.quarter ? { key: 'start', label: T('tfGroupStart'), type: 'select', value: g.start, options: quarterStarts().map(s => ({ value: s, label: s })) } : { key: 'start', label: T('grStart'), type: 'date', value: g.start || isoDay(new Date(Date.now() + 864e5)) }]);
        if (r && r.start) ask({ action: 'setGroup', payload: { id: g.id, start: r.start } });
      }));
      if (g.club) head.append(' ', btn(T('tfHour'), async () => { const r = await uiForm(T('tfHour'), [{ key: 'from', label: T('tfHour'), type: 'select', value: g.from, options: hourOptions() }]); if (r) ask({ action: 'setGroup', payload: { id: g.id, from: r.from } }); }));
    }
    box.appendChild(head);
    if (!LEARN && !g.done && g.next.length) { const n = document.createElement('div'); n.className = 'rrow muted sub'; n.textContent = '📅 ' + T('tcNext') + ': ' + g.next.map(d => d.slice(8) + '.' + d.slice(5, 7)).join(', ') + (g.club ? ' · ' + g.from + '–' + g.to : ''); box.appendChild(n); }
    if (g.busy && g.busy.length) { const w = document.createElement('div'); w.className = 'rrow warn sub'; w.textContent = '⚠ ' + T('tcBusy') + ': ' + g.busy.map(b => '№' + b.slot + ' ' + b.name + ' ' + clock(b.fromTs, true)).join('; '); box.appendChild(w); }
    for (const e of items.filter(x => x.group === g.id)) {
      const row = document.createElement('div'); row.className = 'rrow'; row.style.paddingLeft = '28px';
      row.innerHTML = '<b>' + esc(e.name) + '</b> <span class="muted">' + esc(e.user || e.code || '') + '</span> · ' + (e.place === 'club' ? T('plcClub') + (e.slot ? ', №' + e.slot : ' <span class="warn">' + T('rNoOffice') + '</span>') : T('plcHome')) +
        (e.place !== 'club' && g.go && g.lesson > 2 && !g.done ? ' · ☎ ' + T('grConsult') : '') + (LEARN ? '' : ' · ' + mark(e) + (e.due > 0 && e.id >= 1e6 !== LEARN ? restBtn('course', { ...e, fromTs: g.first }) : ''));
      if (e.id >= 1e6 === LEARN) { box.appendChild(row); continue; }          // платен в другата програма: само се показва
      row.append(' ', btn(T('rChangeMachine'), async () => { const r = await uiForm(T('rMachineFor', { name: e.name }), [{ key: 'slot', label: T('rOfficeMachine'), type: 'number', min: LEARN ? 1 : 2, value: e.slot || 2 }]); if (r) ask({ action: 'reassignEnroll', id: e.id, slot: Number(r.slot) }); }));
      if (e.place === 'club') row.append(' ', btn(T('rToHome'), async () => { if (await uiConfirm(T('rToHomeConfirm', { name: e.name }))) ask({ action: 'switchToHome', id: e.id }); }));
      if (e.user) row.append(' ', btn(T('tfNewPass'), async () => { const s = await window.api.ask({ action: 'trainOptions', payload: { course: e.course } }), r = await uiForm(e.user, [{ key: 'pass', label: T('tfNewPass'), value: s.pass }]); if (r) ask({ action: 'newPassword', payload: { user: e.user, pass: r.pass } }); }));
      row.append(' ', btn(T('aRemove'), async () => { if (await uiConfirm(T('rRemoveConfirm', { name: e.name }))) ask({ action: 'removeEnroll', id: e.id }); }, ' danger')); row.lastChild.dataset.adm = '';
      box.appendChild(row);
    }
  }
}

async function refreshRoster() { if (window.api && window.api.getEnrollments) renderRoster(await window.api.getEnrollments(), window.api.getGroups ? await window.api.getGroups() : [], LEARN ? [] : (await window.api.getRooms({ from: rmDay0(), to: rmDay0() + 864e5 })).lapsed); }

/* ── Записвания: кой кога е записан. Зала = един ден, колона за всеки компютър; стая = седем дни ── */
const ROOM_KEY = { hall: 'rmHall', room3: 'plRoom3', ps5: 'rmPs' }, two = (n) => String(n).padStart(2, '0');
const clock = (ts, day) => { const d = new Date(ts); return (day ? two(d.getDate()) + '.' + two(d.getMonth() + 1) + ' ' : '') + two(d.getHours()) + ':' + two(d.getMinutes()); };
const minsLeft = (ts) => Math.max(0, Math.ceil((ts - Date.now()) / 60000));
let rmRoom = 'hall', rmFrom = null, rmPick = 0, rmHtml = '';
const rmDay = (i) => { const d = rmFrom ? new Date(rmFrom) : new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + (i || 0)); return d; };
async function refreshRooms() {
  const box = $('#rooms'); if (!box || !window.api || !window.api.getRooms) return;
  const D = await window.api.getRooms({ from: rmDay(0).getTime(), to: rmDay(7).getTime() }), now = Date.now(), H = 3600 * 1000, today = isoDay(new Date()), hall = rmRoom === 'hall', wash = rmRoom === 'wash', byDay = hall || wash;   // колона = компютър или пералня; иначе ден
  const dayName = d => dowName(d.getDay()) + ' ' + d.getDate() + '.' + (d.getMonth() + 1), tab = (on, data, text) => '<button class="buy' + (on ? ' p' : '') + '" ' + data + '>' + esc(text) + '</button>';
  let h = '<div class="rtitle rooms-h">' + '<b>' + esc(viewName(rmRoom)) + '</b>' + (D.pending ? '<span>' + esc(T('rmPending')) + ': <b>' + D.pending + ' ' + T('unitSom') + '</b></span>' : '') + '</div>';
  if (rmRoom === 'wash') h += washHtml(D.wash);
  h += '<div class="rtitle rooms-h"><button class="mini" data-move="-7">◀</button>' +
    (byDay ? [0, 1, 2, 3, 4, 5, 6].map(i => tab(i === rmPick, 'data-day="' + i + '"', dayName(rmDay(i)))).join('') : '<b>' + isoDay(rmDay(0)) + ' – ' + isoDay(rmDay(6)) + '</b>') + '<button class="mini" data-move="7">▶</button></div>';
  // колона = компютър (залата) или ден (стаите)
  const cols = hall ? D.computers.map(c => ({ day: rmPick, slot: c.slot, head: '№' + c.slot + (c.name ? ' ' + c.name : '') }))
    : wash ? D.wash.map(m => ({ day: rmPick, slot: null, machine: m.machine, head: T('wsMachine') + ' №' + m.machine }))
    : [0, 1, 2, 3, 4, 5, 6].map(i => ({ day: i, slot: null, head: dayName(rmDay(i)), now: isoDay(rmDay(i)) === today }));
  for (const c of cols) { c.list = D.bookings.filter(b => b.room === rmRoom && (!hall || b.slot === c.slot) && (!wash || b.machine === c.machine)); c.skip = 0; }
  const at = (c, hr) => { const d = rmDay(c.day); d.setHours(hr); return d.getTime(); }, hit = (c, ts) => c.list.find(x => x.fromTs < ts + H && ts < x.fromTs + x.hours * H);
  if (!cols.length) h += '<div class="rrow muted">' + esc(T('rvNoOffice')) + '</div>';
  else {
    h += '<table class="rooms-t"><tr><th></th>' + cols.map(c => '<th class="' + (c.now ? 'now' : '') + '">' + esc(c.head) + '</th>').join('') + '</tr>';
    const last = cols.some(c => c.list.some(x => x.fromTs < at(c, 24) && x.fromTs + x.hours * H > at(c, D.close))) || (rmRoom === 'room3' && D.feasts.length) ? 24 : D.close;
    const far = new Date().setHours(0, 0, 0, 0) + (D.ahead + 1) * 864e5;            // резервира се най-много 5 дни напред
    const open = (D.rooms[rmRoom] || {}).open || D.open, first = Math.min(open, ...cols.flatMap(c => c.list.filter(x => x.fromTs >= at(c, 0) && x.fromTs < at(c, open)).map(x => new Date(x.fromTs).getHours())));   // по-ранен курс също се вижда
    for (let hr = first; hr < last; hr++) {
      h += '<tr><th>' + String(hr).padStart(2, '0') + ':00</th>';
      for (const c of cols) {
        if (c.skip > 0) { c.skip--; continue; }
        const ts = at(c, hr), b = hit(c, ts);
        if (b) {
          const rows = Math.max(1, Math.min(last - hr, Math.ceil((b.fromTs + b.hours * H - ts) / H))); c.skip = rows - 1;
          const extra = b.kind === 'training' ? '🎓 ' + courseName(b.course) + (b.waiting ? ' (' + T('tfWaiting') + ')' : '') + (b.whole ? '' : ' · ' + mark(b)) : b.kind === 'now' ? T('rmNow') + ' · ' + mark(b) : b.kind === 'wash' ? clock(b.fromTs) + '–' + clock(b.fromTs + b.hours * H) + (b.note ? ' · ' + b.note : '') + ' · ' + mark(b) : (wash ? clock(b.fromTs) + '–' + clock(b.fromTs + b.hours * H) + ' · ' + (b.note ? b.note + ' · ' : '') : hall ? '' : b.people + ' 👤 · ') + (b.pack ? plLabel(b.pack) + ' · ' : '') + b.amount + ' ' + T('unitSom') + ' · ' + mark(b) + (b.posted ? ' ✓' : '');
          h += '<td class="bk' + (b.kind === 'training' ? ' tr' : b.kind === 'now' || b.kind === 'wash' ? ' use' : b.posted ? ' done' : b.due > 0 ? ' half' : '') + '" rowspan="' + rows + '"><b>' + esc(b.name) + '</b> · ' + esc(extra) +
            (!b.kind ? restBtn(rmRoom, b) : '') + editBtn(b) + (b.kind === 'now' ? ' <button class="mini" data-adm data-sit="' + b.slot + '" title="' + esc(T('edBtn')) + '">✎</button>' : '') + (!b.kind && b.fromTs > now ? ' <button class="mini danger" data-adm data-cancel="' + b.id + '" title="' + esc(T('mCancel')) + '">✕</button>' : '') + '</td>';
        } else if (ts + H <= now || hr < open || hr >= D.close || ts >= far || (wash && ts <= now)) h += '<td class="past"></td>';
        else {
          h += '<td class="free"><button data-ts="' + ts + '" data-slot="' + (c.slot || '') + '" data-mach="' + (c.machine || '') + '" title="' + esc(T('bReserve')) + '">+</button></td>';
        }
      }
      h += '</tr>';
    }
    h += '</table>'; if (!byDay) h += roomNow(D.state[rmRoom]);
  }
  h += legend() + '<div class="rrow muted">' + esc(T('hpFar')) + '</div>' + lapsedHtml((D.lapsed || []).filter(b => b.room === rmRoom));
  if (h !== rmHtml || !box.firstChild) { rmHtml = h; box.innerHTML = h; }        // същото → не пипай, за да не бяга бутонът
  box.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.now) await timeForm({ room: rmRoom });
    else if (b.dataset.more) await moreTime({ room: rmRoom });
    else if (b.dataset.end) { if (await uiConfirm(T('rmEndAsk'))) await window.api.ask({ action: 'endRoom', payload: { room: rmRoom } }); }
    else if (b.dataset.wash) await washFlow(Number(b.dataset.wash));
    else if (b.dataset.washend) { if (await uiConfirm(T('rmEndAsk'))) await window.api.ask({ action: 'endWash', payload: { id: Number(b.dataset.washend) } }); }
    else if (b.dataset.washtime) {
      const r = await uiForm(T('wsChange'), [{ key: 'm', label: T('wsLeft'), type: 'number', min: 1, max: 600, value: b.dataset.left }]);
      if (r && !(await window.api.ask({ action: 'setWash', payload: { id: Number(b.dataset.washtime), minutes: r.m } })).ok) await uiConfirm(T('rmError'));
    }
    else if (b.dataset.day) rmPick = Number(b.dataset.day);
    else if (b.dataset.move) rmFrom = rmDay(Number(b.dataset.move)).getTime();
    else if (b.dataset.rest) await payRest(b.dataset.rest);
    else if (b.dataset.back) await giveBack(b.dataset.back);
    else if (b.dataset.ts && b.dataset.mach) await washFlow(Number(b.dataset.mach), Number(b.dataset.ts));
    else if (b.dataset.ts) await timeForm({ room: rmRoom, slot: Number(b.dataset.slot) || null, fromTs: Number(b.dataset.ts) });
    else if (b.dataset.edit) { const room = rmRoom, x = [...D.bookings.filter(y => !y.kind && y.room === room), ...Object.values(D.state).flatMap(s => [s.current, s.next]).filter(y => y && y.room === room)].find(y => y.id === Number(b.dataset.edit)); if (x) await editBooking(room, x.id, x); }
    else if (b.dataset.sit) { const c = (await window.api.getClients()).find(x => x.kind === 'office' && x.slot === Number(b.dataset.sit)); if (c) await editSitting(c.code); }
    else if (b.dataset.cancel) {
      const room = rmRoom, x = D.bookings.find(y => !y.kind && y.room === room && y.id === Number(b.dataset.cancel));
      if (x && await uiConfirm(T('rmCancel', { name: x.name, sum: x.amount - (x.due || 0) }))) { const r = await window.api.ask({ action: 'cancelRoom', payload: { room, id: x.id } }); if (!r.ok) await uiConfirm(T('rmError')); }
    }
    refreshRooms();
  };
}
// Платена е само част: колко остава и бутон за доплащане.
const keeps = (sum) => sum > 1000;                          // над 1000 сом резервацията не пропада, без значение от услугата
const restBtn = (room, b) => (b.due > 0 ? ' <button class="mini rest" data-rest="' + esc(JSON.stringify([room, b.id, b.due, b.name])) + '">' + esc(T('hpDue', { sum: b.due }) + (b.fromTs && !b.hold && !keeps(b.amount || (b.paid || 0) + b.due) ? ' ' + T('hpBy', { time: clock(b.fromTs - 3600e3) }) : '')) + '</button>' : '');
const giveBack = async (json) => { const [room, id, fromTs, sum, name] = JSON.parse(json); if (await uiConfirm(T('hpBackAsk', { name, sum })) && !(await window.api.ask({ action: 'refundLapsed', payload: { room, id, fromTs } })).ok) await uiConfirm(T('rmError')); };
const payRest = async (json) => { const [room, id, sum, name] = JSON.parse(json); if (!(await uiConfirm(T('hpPaid', { name, sum })))) return; const r = await window.api.ask({ action: 'payRest', payload: { room, id, sum } }); if (!r.ok) await uiConfirm(T(r.error === 'late' || r.error === 'no-booking' ? 'hpLate' : 'rmError')); };
// Знакът при всяко записване: катинар = платено изцяло, пари = резервирано с част от сумата.
const mark = (b) => (b.due > 0 ? '💰 ' + T('hpHalf') : '🔒 ' + T('hpFull')), legend = () => '<div class="rrow muted">🔒 ' + esc(T('hpFull')) + ' &nbsp; 💰 ' + esc(T('hpHalf') + ' — ' + T('hpHalfWhy')) + '</div>';
const lapsedHtml = (list) => list.map(b => '<div class="rrow warn">⚠ ' + esc(T(b.left ? 'hpLeft' : 'hpLapsed') + ': ' + b.name + ' · ' + (b.slot ? '№' + b.slot + ' · ' : b.machine ? '№' + b.machine + ' · ' : '') + (b.fromTs ? clock(b.fromTs, true) + ' · ' : '') + (b.refunded ? T('hpGiven', { sum: b.paid }) : T('hpPart', { sum: b.paid }) + ' · ' + T(b.refund ? 'hpKept' : 'hpGone'))) + (b.refund && !b.refunded ? ' <button class="mini" data-adm data-back="' + esc(JSON.stringify([b.room, b.id, b.fromTs, b.paid, b.name])) + '">' + esc(T('hpBack', { sum: b.paid })) + '</button>' : '') + '</div>').join('');
const ADMIN = () => document.body.dataset.role !== 'mod';
/* ── Какво става сега: стая или пералня, кой я ползва и докога ── */
function roomNow(s) {
  const c = s.current, n = s.next, end = (b) => b.fromTs + b.hours * 3600e3, card = (cls, t) => '<div class="state ' + cls + '">' + t + '</div>', pay = '<button class="buy p" data-now="1">' + esc(T('bPay')) + '</button>';
  return card(c ? 'taken' : 'open', '<b>' + T(c ? 'rmTaken' : 'rmFree') + '</b>' +
    (c ? '<span class="who">' + esc(c.name) + '</span><span>' + c.people + ' 👤</span><span>' + clock(c.fromTs) + ' — <b>' + T('rmUntil', { time: clock(end(c)) }) + '</b></span><span>' + T('rmLeft', { n: minsLeft(end(c)) }) + '</span><span>' + c.amount + ' ' + T('unitSom') + ' · ' + mark(c) + '</span>' + restBtn(rmRoom, c) : '') + (c ? editBtn(c).replace('✎<', '✎ ' + esc(T('edBtn')) + '<') : '') +
    pay + (c ? '<button class="mini" data-more="1">' + esc(T('xtBtn')) + '</button><button class="mini danger" data-end="1">' + esc(T('rmEnd')) + '</button>' : '')) +
    (n ? '<div class="rrow muted">' + T('rmNext') + ': <b>' + esc(n.name) + '</b> · ' + clock(n.fromTs, isoDay(new Date(n.fromTs)) !== isoDay(new Date())) + '–' + clock(end(n)) + ' · ' + n.people + ' 👤 · ' + mark(n) + restBtn(rmRoom, n) + editBtn(n) + '</div>' : '');
}
function washHtml(list) {
  return list.map(m => {
    const w = m.list[0], left = w ? minsLeft(w.until) : 0, over = w && !left;
    return '<div class="state ' + (!w ? 'open' : over ? 'over' : 'taken') + '"><b>' + T('wsMachine') + ' №' + m.machine + '</b><span>' + T(!w ? 'rmFree' : over ? 'wsOver' : 'rmTaken') + '</span>' +
      (w ? '<span class="who">' + esc(w.name) + '</span>' + (w.note ? '<span>' + esc(w.note) + '</span>' : '') + '<span>' + mark(w) + '</span>' + '<span>' + clock(w.fromTs) + ' — <b>' + T('rmUntil', { time: clock(w.until) }) + '</b></span>' + (over ? '' : '<span>' + T('rmLeft', { n: left }) + '</span>') : '') +
      '<button class="buy p" data-wash="' + m.machine + '">' + esc(T('bPay')) + '</button>' +
      (w ? '<button class="mini" data-washtime="' + w.id + '" data-left="' + Math.max(left, 10) + '">⏱ ' + esc(T('wsChange')) + '</button><button class="mini danger" data-washend="' + w.id + '">' + esc(T('rmEnd')) + '</button>' : '') + '</div>' +
      m.list.slice(1).map(x => '<div class="rrow muted">' + T('rmNext') + ': <b>' + esc(x.name) + '</b> · ' + clock(x.fromTs) + '–' + clock(x.until) + ' · ' + mark(x) + '</div>').join('') +
      (m.next ? '<div class="rrow muted">' + esc(nextText(m.next)) + restBtn('wash', m.next) + '</div>' : '');
  }).join('');
}

/* ── Плащане: първо какво, после подробностите, цената и „плати ли?". Без плащане не се записва нищо. ── */
const paid = (name, sum) => uiConfirm(T('rmPaid', { name, sum }));
// Резервация за по-късно: стига поне половината. Връща платеното или null.
async function halfPaid(name, sum, from) {
  if (from && from - 3600e3 <= Date.now() + 60000) return (await paid(name, sum)) ? sum : null;      // до час преди началото трябва да е платено всичко
  const half = Math.ceil(sum / 2), r = await uiForm(T('bReserve') + ' — ' + name, [{ key: 'info', type: 'info', text: () => T('hpInfo', { sum, half }) + ' ' + (keeps(sum) ? T('hpKeptRule') : (from ? T('hpRule', { time: clock(from - 3600e3, true) }) : T('hpRuleC')) + ' ' + T('hpGoneRule')) },
    { key: 'ok', label: T('hpAsk'), type: 'select', options: [{ value: '', label: T('mNo') }, { value: '1', label: T('mYes') }] }, { key: 'sum', label: T('hpSum'), type: 'number', min: half, max: sum, value: half }]);
  if (!r) return null; const n = Number(r.sum);
  if (!r.ok || !(n >= half && n <= sum)) { await uiConfirm(T(r.ok ? 'hpBad' : 'hpNo', { sum, half })); return null; } return n;
}
const busyText = (b) => T('rmTaken') + ': ' + (b.name || '—') + ' ' + T('rmUntil', { time: clock(b.until) }), nextText = (n) => (n.due > 0 ? '💰 ' : '🔒 ') + T('ofReserved', { time: clock(n.fromTs, isoDay(new Date(n.fromTs)) !== isoDay(new Date())), name: n.name });
const stateText = (busy, next) => [busy ? busyText(busy) : '', next && next.fromTs < rmDay0() + 864e5 ? nextText(next) : ''].filter(Boolean).join('; ');
const rmDay0 = () => new Date().setHours(0, 0, 0, 0);
// Компютрите за избор при плащане: и свободните, и заетите, и резервираните, и несвързаните.
const pcOptions = (list) => list.filter(c => c.kind !== 'unassigned').map(c => {
  const now = Date.now(), res = (c.reservations || []).slice().sort((a, b) => a.fromTs - b.fromTs), cur = res.find(r => r.fromTs <= now), next = res.find(r => r.fromTs > now);
  const until = Math.max(c.status === 'active' ? now + c.remainingSec * 1000 : 0, cur ? cur.fromTs + cur.hours * 3600e3 : 0), busy = until ? { name: c.status === 'active' && c.user ? c.user : cur ? cur.name : '', until } : null;
  return { value: c.code, disabled: !c.online, label: (c.slot ? '№' + c.slot + ' ' : '') + (c.name || c.host || (c.admin ? T('stAdmin') : '')) + ' — ' + (!c.online ? T('stEmpty') : [busy ? '' : T(c.busy ? 'pcWork' : 'pcFree'), stateText(busy, next)].filter(Boolean).join('; ')) };
});
/* Часове за компютър или стая. Обикновените часове и пакетите са отделни; показва се само каквото се побира
   до следващия човек и до края на работното време. where: { pick } | { code } | { room } | { room, slot, fromTs } */
async function timeForm(where) {
  const list = where.pick || where.code ? await window.api.getClients() : [], room = where.room, some = room && room !== 'hall'; let O = null;
  const D = some ? await window.api.getRooms({ from: rmDay0(), to: rmDay0() + 864e5 }) : null;
  const ask = async (v) => { O = await window.api.ask({ action: 'offers', payload: { code: where.code || v.code, room, slot: where.slot, fromTs: where.fromTs, people: Number(v.people || 1), name: v.name } }); };
  const c = list.find(x => x.code === where.code), title = (some || where.slot ? T(ROOM_KEY[room]) : T('ofPc')) + (where.slot || (c && c.slot) ? ' №' + (where.slot || c.slot) : '') + (where.fromTs ? ' — ' + clock(where.fromTs, true) : '');
  const time = (x) => ' (' + clock(x.from) + '–' + (clock(x.end) === '00:00' ? '24:00' : clock(x.end)) + ')', som = ' ' + T('unitSom');
  const r = await uiForm(title, [{ key: 'name', label: T('phUser'), value: c && c.status === 'active' ? c.user || '' : '' },
    ...(where.pick ? [{ key: 'code', label: T('thMachine'), type: 'select', options: pcOptions(list), value: ((pcOptions(list).find(o => !o.disabled && !list.find(x => x.code === o.value).admin && list.find(x => x.code === o.value).status !== 'active')) || {}).value }] : []),
    ...(some ? [{ key: 'people', label: T('rmPeople'), type: 'select', options: Array.from({ length: D.rooms[room].max }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })) }] : []),
    { key: 'info', type: 'info', text: () => (!O || !O.ok ? (O ? T(O.error === 'work' ? 'pcWorkNow' : 'pyOffline') : '') : [stateText(O.busy, O.next) || T('pcFree'), O.hours.length || O.packs.length ? '' : T('ofClosed')].filter(Boolean).join('. ')) },
    { key: 'kind', label: T('ofKind'), type: 'select', options: () => [{ value: 'h', label: T('ofHours') }, { value: 'p', label: T('ofPacks') }] },
    { key: 'v', label: T('xtMuch'), type: 'select', options: (v) => { const L = O && O.ok ? (v.kind === 'p' ? O.packs.map(p => ({ value: p.pack, label: plLabel(p.pack) + time(p) + ' — ' + p.amount + som })) : O.hours.map(h => ({ value: String(h.hours), label: h.hours + ' h' + time(h) + ' — ' + h.amount + som }))) : []; return L.length ? L : [{ value: '', label: T('ofNone') }]; } },
  ], ask);
  if (!r) return; if (!O || !O.ok) return uiConfirm(T(O && O.error === 'work' ? 'pcWorkNow' : 'pyOffline')); if (!r.v) return uiConfirm(T('ofClosed'));
  const x = r.kind === 'p' ? O.packs.find(p => p.pack === r.v) : O.hours.find(h => String(h.hours) === r.v), name = r.name.trim() || (O.busy && O.mode === 'now' ? O.busy.name : ''), pack = r.kind === 'p' ? r.v : undefined;
  if (O.mode !== 'now' && !name) return uiConfirm(T('ofName'));
  let deposit; if (O.mode !== 'now' && x.from > Date.now() + 60000) { deposit = await halfPaid(name, x.amount, x.from); if (deposit == null) return; } else if (!(await paid(name || '—', x.amount))) return;
  const booking = { room: some ? room : 'hall', slot: where.slot || O.slot || null, name, people: Number(r.people || 1), fromTs: O.mode === 'after' ? O.from : where.fromTs, walkIn: O.mode !== 'book', hours: x.hours, pack, paid: true, amount: x.amount, deposit };
  const d = await window.api.ask(O.mode === 'now' ? { action: 'buyTime', code: where.code || r.code, hours: x.hours, name, payload: { pack } } : { action: 'bookRoom', payload: booking });
  if (!d.ok) await uiConfirm(d.error === 'closed' ? T('ofClosed') : d.error === 'offline' ? T('pyOffline') : T(d.error === 'busy' || d.error === 'taken' ? 'rmBusy' : 'rmError'));
}
// Още време: до половин час безплатно (модераторът пише защо), повече — само с отметка „Платено!“. Никога върху следващия човек.
async function moreTime(where) {
  const ask = (action, payload) => window.api.ask({ action, payload: { ...where, ...payload } }), i = await ask('extendInfo');
  if (!i.ok) return uiConfirm(T(i.error === 'offline' ? 'pyOffline' : i.error === 'nobody' ? 'xtNobody' : 'rmError'));
  const mins = [10, 15, 20, 30, 45, 60, 120].filter(m => m <= i.free); if (i.free > 0 && i.free < 30 && !mins.includes(i.free)) mins.push(i.free);
  const options = [...mins.map(m => ({ value: 'm' + m, label: T('xtFree', { n: m }) })), ...Object.keys(i.prices).map(h => ({ value: 'h' + h, label: h + ' h — ' + i.prices[h] + ' ' + T('unitSom') }))];
  if (!options.length) return uiConfirm(T('xtNone'));
  const r = await uiForm(T('xtBtn') + (i.name ? ' — ' + i.name : ''), [{ key: 'v', label: T('xtMuch'), type: 'select', options }, { key: 'reason', label: T('xtWhy') }, { key: 'paid', label: T('xtPaid'), type: 'checkbox' }]);
  if (!r) return; const n = Number(r.v.slice(1)), h = r.v[0] === 'h';
  const d = await ask('extend', h ? { hours: n, paid: r.paid, sum: i.prices[n] } : { min: n, reason: r.reason });
  if (!d.ok) await uiConfirm(T({ reason: 'xtNeedWhy', 'not-paid': 'xtNeedPaid', 'too-long': 'xtNone', busy: 'rmBusy', taken: 'rmBusy' }[d.error] || 'rmError'));
}
// Администраторът променя името, часовете и плащането: на записване (стая, PS5, компютър, пералня) или на човека, който е на компютъра сега
const dtVal = (ts) => { const d = new Date(ts); return isoDay(d) + 'T' + two(d.getHours()) + ':' + two(d.getMinutes()); };
async function editBooking(room, id, b) {
  const end = b.fromTs + b.hours * 3600e3, f0 = dtVal(b.fromTs), e0 = dtVal(end), r = await uiForm('✎ ' + T('edBtn') + ' — ' + b.name, [{ key: 'name', label: T('phUser'), value: b.name }, { key: 'from', label: T('edFrom'), type: 'datetime-local', value: f0 }, { key: 'end', label: T('edEnd'), type: 'datetime-local', value: e0 },
    { key: 'amount', label: T('edSum'), type: 'number', min: 0, value: b.amount }, { key: 'paid', label: T('edPaid'), type: 'number', min: 0, value: b.amount - (b.due || 0) }, { key: 'info', type: 'info', text: () => T('edNote') }]); if (!r) return;
  const d = await window.api.ask({ action: 'editBooking', payload: { room, id, name: r.name, fromTs: r.from === f0 ? b.fromTs : new Date(r.from).getTime(), endTs: r.end === e0 ? end : new Date(r.end).getTime(), amount: Number(r.amount), paid: Number(r.paid) } });
  if (!d.ok) await uiConfirm(T({ busy: 'rmBusy', 'bad-sum': 'edBadSum', 'no-booking': 'edPosted' }[d.error] || 'rmError'));
}
async function editSitting(code) {
  const i = await window.api.ask({ action: 'sitting', code }); if (!i.ok) return uiConfirm(T(i.error === 'offline' ? 'pyOffline' : 'xtNobody')); if (i.booking) return editBooking('hall', i.booking.id, i.booking);
  const e0 = dtVal(i.until), r = await uiForm('✎ ' + T('edBtn') + (i.name ? ' — ' + i.name : ''), [{ key: 'name', label: T('phUser'), value: i.name }, { key: 'end', label: T('edEnd'), type: 'datetime-local', value: e0 }, { key: 'paid', label: T('edPaidNow'), type: 'number', min: 0, value: i.paid }]); if (!r) return;
  const d = await window.api.ask({ action: 'editSitting', code, payload: { name: r.name, until: r.end === e0 ? i.until : new Date(r.end).getTime(), paid: Number(r.paid) } }); if (!d.ok) await uiConfirm(T({ busy: 'rmBusy', 'bad-sum': 'edBadSum' }[d.error] || 'rmError'));
}
const editBtn = (b) => (!b.kind && !b.posted && b.amount != null ? ' <button class="mini" data-adm data-edit="' + b.id + '" title="' + esc(T('edBtn')) + '">✎</button>' : '');
async function payAnd(payload, from) {
  const q = await window.api.ask({ action: 'quotePay', payload }); if (!q.ok) { await uiConfirm(T(q.error === 'far' ? 'hpFar' : q.error === 'busy' ? 'rmBusy' : 'rmError')); return false; }
  let deposit; if (from) { deposit = await halfPaid(payload.name, q.amount, from); if (deposit == null) return false; } else if (!(await paid(payload.name || '—', q.amount))) return false;
  const r = await window.api.ask({ action: 'pay', payload: { ...payload, paid: true, sum: q.amount, deposit } }); if (!r.ok) await uiConfirm(T(r.error === 'busy' ? 'rmBusy' : 'rmError')); return r.ok;
}
// fromTs = резервация за този час; без него — пране сега (или след този, който пере).
async function washFlow(machine, fromTs) {
  const day = new Date(fromTs || Date.now()).setHours(0, 0, 0, 0), D = await window.api.getRooms({ from: day, to: day + 864e5 }), L = (await window.api.getPricelist()).current.laundry, som = (n) => ' (+' + n + ' ' + T('unitSom') + ')', yes = (l) => [{ value: '', label: T('mNo') }, { value: '1', label: T('mYes') + l }];
  const now = Date.now(), end = (m) => { const w = m.list[m.list.length - 1]; return w && w.until > now ? w.until : 0; }, h = (m) => two(Math.floor(m / 60)) + ':' + two(m % 60);
  const start = (k) => fromTs || end(D.wash[k - 1]) || now, limit = (k) => Math.min(...D.bookings.filter(b => b.room === 'wash' && b.machine === k && b.fromTs >= start(k)).map(b => b.fromTs), fromTs ? new Date(fromTs).setHours(D.close, 0, 0, 0) : Infinity);
  const state = (m) => [end(m) ? T('pyFrom', { time: clock(end(m)) }) : T('rmFree'), m.next && isoDay(new Date(m.next.fromTs)) === isoDay(new Date()) ? nextText(m.next) : ''].filter(Boolean).join('; ');
  const r = await uiForm(fromTs ? T('bReserve') + ': ' + T('wsMachine') + ' №' + machine + ' — ' + clock(fromTs, true) : T('plLaundry'), [{ key: 'name', label: T('phUser') },
    ...(fromTs ? [] : [{ key: 'machine', label: T('wsMachine'), type: 'select', value: String(machine || (D.wash.find(m => !end(m)) || D.wash[0]).machine), options: D.wash.map(m => ({ value: String(m.machine), label: '№' + m.machine + ' — ' + state(m) })) }]),
    { key: 'minutes', label: T('wsTime'), type: 'select', value: '120', options: (v) => { const k = Number(v.machine || machine), l = [60, 90, 120, 150, 180].filter(m => start(k) + m * 60000 <= limit(k)).map(m => ({ value: String(m), label: h(m) + ' (' + clock(start(k)) + '–' + clock(start(k) + m * 60000) + ')' })); return l.length ? l : [{ value: '', label: T('ofNone') }]; } },
    { key: 'repeat', label: T('plRepeat'), type: 'select', options: [{ value: '', label: T('mNo') }, { value: '1', label: T('mYes') + ' (' + L.repeat + ' ' + T('unitSom') + ')' }] }, { key: 'softener', label: T('plSoftener'), type: 'select', options: yes(som(L.softener)) }, { key: 'hot90', label: T('plHot90'), type: 'select', options: yes(som(L.hot90)) }]);
  if (!r) return; const name = r.name.trim(); if (!name) return uiConfirm(T('ofName')); if (!r.minutes) return uiConfirm(T('rmBusy'));
  const p = { name, machine: Number(r.machine || machine), minutes: Number(r.minutes), repeat: !!r.repeat, softener: !!r.softener, hot90: !!r.hot90, note: [r.repeat && T('plRepeat'), r.softener && T('plSoftener'), r.hot90 && T('plHot90')].filter(Boolean).join(', ') };
  if (!fromTs) return payAnd({ item: 'laundry', ...p });
  const b = { room: 'wash', fromTs, ...p }, q = await window.api.ask({ action: 'quoteRoom', payload: b }), bad = (e) => uiConfirm(T(e === 'busy' ? 'rmBusy' : 'rmError')); if (!q.ok) return bad(q.error);
  const deposit = await halfPaid(name, q.booking.amount, fromTs); if (deposit == null) return;
  const d = await window.api.ask({ action: 'bookRoom', payload: { ...b, paid: true, amount: q.booking.amount, deposit } }); if (!d.ok) await bad(d.error);
}
async function payFlow() {
  const D = await window.api.getRooms({ from: rmDay0(), to: rmDay0() + 864e5 }), pcs = (await window.api.getClients()).filter(c => c.kind === 'office'), free = pcs.filter(c => c.online && c.status !== 'active' && !c.busy && !(c.reservations || []).some(r => r.fromTs <= Date.now())).length + '/' + pcs.length;
  const rs = (k) => { const s = D.state[k], c = s.current; return ' — ' + (stateText(c && { name: c.name, until: c.fromTs + c.hours * 3600e3 }, s.next) || T('rmFree')); };
  const a = await uiForm(T('bPay'), [{ key: 'w', label: T('pyWhat'), type: 'select', options: [['time', T('ofPc') + ' — ' + T('rmFree').toLowerCase() + ': ' + free], ['room3', T('plRoom3') + rs('room3')], ['ps5', T('rmPs') + rs('ps5')], ['laundry', T('plLaundry')], ...COURSES().map(([k, l]) => ['c:' + k, T('itTraining') + ': ' + l]), ['printer', T('plPrinter')], ['service', T('svTab').replace(/^\S+ /, '') + ': ' + T('plPcService') + ', ' + T('svRepair')], ['other', T('itOther')]].map(([value, label]) => ({ value, label })) }]);
  if (a) await payFor(a.w);
}
async function payFor(w) {
  if (w === 'room3' || w === 'ps5') { openView(w); return timeForm({ room: w }); }
  if (w === 'service') { await serviceFlow(); return openView('service'); }
  if (w === 'laundry') { await washFlow(); return openView('wash'); }
  if (w.startsWith('c:')) { rsCourse = w.slice(2); await buyTrainFlow(rsCourse); return openView('courses'); }
  if (w === 'time') {
    openView('hall'); return timeForm({ pick: true });
  }
  const r = await uiForm(T(w === 'printer' ? 'plPrinter' : 'itOther'), [{ key: 'name', label: T('phUser') },
    ...(w === 'printer' ? [{ key: 'type', label: T('pyNote'), type: 'select', options: ['copy', 'print', 'scan', 'color'].map(k => ({ value: k, label: plLabel(k) })) }, { key: 'pages', label: T('pyPages'), type: 'number', min: 1, value: 1 }] : []),
    ...(w === 'other' ? [{ key: 'note', label: T('pyNote') }, { key: 'amount', label: T('pySum'), type: 'number', min: 1 }] : [])]);
  if (r) await payAnd({ ...r, item: w, name: r.name.trim(), note: w === 'other' ? r.note : plLabel(r.type) + (r.pages ? ' × ' + r.pages : '') });
}
/* ── Сервиз: инсталиране и ремонт. Всеки ред е човек, който работи (както редовете с компютрите). ── */
const jobName = (w) => { const [t, k] = String(w).split(':'); return t === 'repair' ? T('svRepair') : t === 'app' ? (k === 'configure' ? T('plConfigure') : T('aInstall') + ' — ' + T('lv_' + k)) : plLabel(k); };
const workerName = (w) => w.name || T('svWorker') + ' ' + w.no;
const dur = (ts) => { const m = minsLeft(ts), d = Math.floor(m / 1440); return (d ? d + 'd ' : '') + two(Math.floor(m % 1440 / 60)) + ':' + two(m % 60); };
const HOURS = [0.5, 1, 2, 3, 4, 6, 8, 24, 48, 72, 120, 168].map(h => ({ value: String(h * 60), label: h < 1 ? '30 min' : h < 24 ? h + ' h' : h / 24 + ' d (' + h + ' h)' }));
let svHtml = '';
async function refreshService() {
  const box = $('#service'), D = await window.api.getService(); if (!box || !D) return;
  const when = (j) => clock(j.fromTs, true) + ' — ' + clock(j.until, true), about = (j) => '<span class="who">' + esc(j.name) + '</span>' + (j.phone ? '<span>☎ ' + esc(j.phone) + '</span>' : '') + '<span>' + esc(jobName(j.what)) + '</span>' + (j.device ? '<span class="muted">' + esc(j.device) + '</span>' : '') + '<span>' + mark(j) + '</span>' + (j.done ? '' : restBtn('service', { ...j, fromTs: j.plan }));
  const acts = (j) => '<button class="mini" data-jobtime="' + j.id + '">⏱ ' + esc(T('wsChange')) + '</button><button class="mini ok" data-jobend="' + j.id + '">✓ ' + esc(T('svDone')) + '</button>';
  let h = '<div class="rtitle rooms-h"><button class="buy p" data-job="0">' + esc(T('bPay')) + '</button><button class="buy" data-adm data-worker="new">' + esc(T('svAdd')) + '</button></div>';
  for (const w of D.workers) {
    const c = w.list[0] && w.list[0].fromTs <= Date.now() ? w.list[0] : null, over = c && !minsLeft(c.until);
    h += '<div class="state ' + (!c ? 'open' : over ? 'over' : 'taken') + '"><b>№' + w.no + ' ' + esc(workerName(w)) + '</b><span>' + T(!c ? 'svFree' : over ? 'wsOver' : 'svBusy') + '</span>' +
      (c ? about(c) + '<span>' + when(c) + '</span>' + (over ? '' : '<span>⏳ ' + dur(c.until) + '</span>') : '') + '<button class="buy p" data-job="' + w.id + '">' + esc(T('bPay')) + '</button>' + (c ? acts(c) : '') +
      '<button class="mini" data-adm data-worker="' + w.id + '" title="' + esc(T('phName')) + '">✎</button>' + (D.workers.length > 1 ? '<button class="mini danger" data-adm data-fire="' + w.id + '" title="' + esc(T('aRemove')) + '">✕</button>' : '') + '</div>' +
      w.list.filter(j => j !== c).map(j => '<div class="rrow job">🗓 <b>' + when(j) + '</b> ' + about(j) + acts(j) + '</div>').join('');
  }
  h += legend() + lapsedHtml((await window.api.getRooms({ from: rmDay0(), to: rmDay0() + 864e5 })).lapsed.filter(b => b.room === 'service'));
  if (D.done.length) h += '<div class="rtitle">' + esc(T('svDone')) + '</div>' + D.done.map(j => { const w = D.workers.find(x => x.id === j.worker); return '<div class="rrow job muted">✓ ' + clock(j.doneAt, true) + ' ' + about(j) + '<span>' + j.amount + ' ' + T('unitSom') + '</span>' + (w ? '<span>' + esc(workerName(w)) + '</span>' : '') + '</div>'; }).join('');
  if (h !== svHtml || !box.firstChild) { svHtml = h; box.innerHTML = h; }
  box.onclick = async (e) => {
    const d = (e.target.closest('button') || {}).dataset, ask = async (action, payload) => { const r = await window.api.ask({ action, payload }); if (!r.ok) await uiConfirm(T(r.error === 'busy' ? 'rmBusy' : r.error === 'has-jobs' ? 'svHasJobs' : r.error === 'not-paid' ? 'hpFirst' : 'rmError')); }; if (!d) return;
    const job = (id) => D.workers.flatMap(w => w.list).find(j => j.id === Number(id));
    if (d.rest) await payRest(d.rest);
    else if (d.job != null) await serviceFlow(Number(d.job));
    else if (d.jobend) { if (await uiConfirm(T('svDoneAsk', { name: job(d.jobend).name }))) await ask('endJob', { id: Number(d.jobend) }); }
    else if (d.jobtime) {
      const j = job(d.jobtime), r = await uiForm(T('wsChange') + ' — ' + j.name, [{ key: 'h', label: T('svLeft'), type: 'number', min: 0.1, value: Math.max(0.5, Math.round((j.until - Math.max(Date.now(), j.fromTs)) / 360000) / 10) }, { key: 'worker', label: T('svWorker'), type: 'select', value: String(j.worker), options: D.workers.map(w => ({ value: String(w.id), label: workerName(w) })) }]);
      if (r) await ask('setJob', { id: j.id, minutes: Number(r.h) * 60, worker: Number(r.worker) });
    } else if (d.fire) { const w = D.workers.find(x => x.id === Number(d.fire)); if (await uiConfirm(T('rRemoveConfirm', { name: workerName(w) }))) await ask('setWorker', { id: w.id, remove: true }); }
    else if (d.worker) { const w = D.workers.find(x => x.id === Number(d.worker)), name = await uiPrompt(T('phName'), w ? w.name : ''); if (name && name.trim()) await ask('setWorker', { id: w ? w.id : null, name }); }
    refreshService();
  };
}
async function serviceFlow(worker) {
  const D = await window.api.getService(), P = (await window.api.getPricelist()).current, now = Date.now(), som = (n) => ' — ' + n + ' ' + T('unitSom');
  const end = (w) => w.list.length ? Math.max(now, ...w.list.map(j => j.until)) : 0, best = D.workers.reduce((a, b) => (end(b) < end(a) ? b : a));
  const what = [...['easy', 'medium', 'heavy', 'veryHeavy', 'configure'].map(k => ['app:' + k, P.appService[k]]), ...Object.keys(P.pcService).map(k => ['pc:' + k, P.pcService[k]])].map(([v, n]) => ({ value: v, label: jobName(v) + som(n) }));
  const r = await uiForm(T('svTab'), [{ key: 'name', label: T('phUser') }, { key: 'phone', label: T('svPhone') }, { key: 'what', label: T('pyNote'), type: 'select', value: 'app:medium', options: [...what, { value: 'repair', label: T('svRepair') }] }, { key: 'device', label: T('svDevice') },
    { key: 'worker', label: T('svWorker'), type: 'select', value: String(worker || best.id), options: D.workers.map(w => ({ value: String(w.id), label: workerName(w) + ' — ' + (end(w) ? T('svBusy') + ', ' + T('rmUntil', { time: clock(end(w), true) }) : T('svFree')) })) },
    { key: 'minutes', label: T('wsTime'), type: 'select', value: '120', options: HOURS }, { key: 'from', label: T('svWhen'), type: 'datetime-local' }]);
  if (!r || !r.name.trim()) return; let amount;
  if (r.what === 'repair') { amount = Number(await uiPrompt(T('pySum'), '')); if (!(amount > 0)) return; }
  const fromTs = r.from ? new Date(r.from).getTime() : 0;
  await payAnd({ item: 'service', name: r.name.trim(), phone: r.phone, what: r.what, device: r.device.trim(), worker: Number(r.worker), minutes: Number(r.minutes), fromTs, amount, note: jobName(r.what) + (r.device.trim() ? ', ' + r.device.trim() : '') }, fromTs > now ? fromTs : 0);
}
async function passFlow() {
  const r = await uiForm(T('acChange'), [{ key: 'admin', label: T('acAdmin'), type: 'password' }, { key: 'again', label: T('acAgain'), type: 'password' }, { key: 'mod', label: T('acMod'), type: 'password' }]); if (!r || (!r.admin && !r.mod)) return;
  if (r.admin !== r.again) return uiConfirm(T('acDiffer')); const s = await window.api.setAccess(r); await uiConfirm(T(s.ok ? 'acSaved' : s.error === 'weak' ? 'acShort' : 'rmError'));
}
/* ── Копия на данните: диск, офис компютър, връщане ── */
async function backupFlow() {
  const s = await window.api.backup({ do: 'state' }); if (!s) return; const none = { value: '', label: T('bkNone') }, pcs = s.pcs.map(p => ({ value: p.code, label: p.name })); if (s.pc && !s.pcs.some(p => p.code === s.pc)) pcs.push({ value: s.pc, label: s.pc + ' (' + T('stOffline') + ')' });
  const when = (x) => (x && x.ts ? new Date(x.ts).toLocaleString() : '—') + (x && x.error ? ' ⚠ ' + x.error : '');
  const r = await uiForm(T('bkBtn'), [{ key: 'info', type: 'info', text: () => T('bkLast') + ': ' + when(s.local) + (s.local && s.local.path ? ' · ' + s.local.path : '') + (s.pc ? ' · ' + T('kOffice') + ': ' + when(s.net) : '') },
    { key: 'disk', label: T('bkDisk'), type: 'select', value: s.disk, options: s.drives.map(d => ({ value: d.drive, label: d.drive + ' (' + d.freeGB + ' GB)' })) },
    { key: 'pc', label: T('bkPc'), type: 'select', value: s.pc, options: [none, ...pcs] },
    { key: 'do', label: T('bkDo'), type: 'select', options: [{ value: 'now', label: T('bkNow') }, { value: 'restore', label: T('bkBack') }] }]);
  if (!r) return;
  if (r.do === 'now') { const a = await window.api.backup({ do: 'now', disk: r.disk, pc: r.pc }), e = !a.local.ok ? a.local.error : a.net.error; return uiConfirm(a.ok ? T('bkOk') + ' ' + a.local.path : e === 'offline' ? T('bkOk') + ' ' + T('bkWait') : e === 'empty' ? T('bkEmpty') : T('bkBad') + ' (' + e + ')'); }
  const list = await window.api.backup({ do: 'copies' }), opts = [...list.map(c => ({ value: String(c.i), label: c.name + ' — ' + c.where })), { value: 'file', label: T('bkFile') }];
  const w = await uiForm(T('bkBack'), [{ key: 'i', label: T('bkWhich'), type: 'select', options: opts }]); if (!w || !(await uiConfirm(T('bkSure')))) return;
  const x = await window.api.backup({ do: 'restore', i: w.i === 'file' ? 'file' : Number(w.i) }); if (x && !x.ok && x.error !== 'cancel') await uiConfirm(T('bkBad'));
}
/* ── Команди до компютрите: всички офис, всички домашни или избрани. Формата не се преправя, докато се пише; обновяват се само списъците. ── */
// Кои компютри получават командата: отметка за всички офис, всички домашни и №1, а всеки компютър може да се отметне или махне и отделно (flip).
const pickOf = (o) => ({ office: false, home: false, admin: false, flip: new Set(), ...o }), pickKind = (p) => (p.admin ? 'admin' : p.kind), runOn = (p) => runPick[pickKind(p)] !== runPick.flip.has(p.code);
const runGrp = (pcs) => { const k = ['office', 'home', 'admin'].filter((x) => runPick[x]).join(' '); return pcs.some((p) => runPick.flip.has(p.code)) ? 'pick' : { 'office home admin': 'all', 'office home': 'both', office: 'office', home: 'home' }[k] || 'pick'; };
let runPick = pickOf({ office: true }), runAsk = null, runForm = null, runSeen = '', runOpen = new Set(), runAuto = false, runFlt = new Set(), runWant = '', runProg = '';
// Pupikes програмите: каквото е на сайта и каквото вече има по компютрите; клиентските на клуба не се пускат оттук
const myProgs = () => [...new Set([...Object.keys(latest), ...(window.__lastList || []).flatMap((c) => (c.progs || []).map((p) => p.exe))])].filter((x) => !/^Pupikes-Club-/.test(x) && x !== 'PupikesSendTo').sort();
const grpName = (g) => (g === 'both' ? T('rnAllOffice') + ' + ' + T('rnAllHome') : T(g === 'office' ? 'rnAllOffice' : 'rnAllHome'));
// Заготовки: текстът в тях се сменя преди пращане
const RUN_EX = [
  ['Windows: optional feature', 'ps', "# Get-WindowsOptionalFeature -Online | Select-Object FeatureName, State\n$r = Enable-WindowsOptionalFeature -Online -FeatureName 'NetFx3' -All -NoRestart\nif ($r.RestartNeeded) { exit 3010 }"],
  ['Windows: capability', 'ps', "# Get-WindowsCapability -Online | Select-Object Name, State\n$r = Add-WindowsCapability -Online -Name 'Media.MediaFeaturePack~~~~0.0.1.0'\nif ($r.RestartNeeded) { exit 3010 }"],
  ['Program: .exe / .msi from address', 'ps', "$url = 'https://example.com/setup.exe'\n$args1 = '/S'            # .exe: /S  /silent  /quiet     .msi: /qn /norestart\n[Net.ServicePointManager]::SecurityProtocol = 'Tls12'\n$f = Join-Path $PSScriptRoot ([IO.Path]::GetFileName(([Uri]$url).LocalPath))\nInvoke-WebRequest $url -OutFile $f -UseBasicParsing\nif ($f -like '*.msi') { $p = Start-Process msiexec.exe ('/i \"' + $f + '\" ' + $args1) -PassThru } else { $p = Start-Process $f $args1 -PassThru }\n$null = $p.Handle; $p.WaitForExit(); exit $p.ExitCode"],
  ['Registry', 'reg', "[HKEY_LOCAL_MACHINE\\SOFTWARE\\Example]\n\"Name\"=\"text\"\n\"Number\"=dword:00000001"],
  ['Service', 'ps', "Set-Service -Name 'Spooler' -StartupType Automatic\nStart-Service -Name 'Spooler'\nGet-Service -Name 'Spooler'"],
  ['Firewall', 'ps', "New-NetFirewallRule -DisplayName 'Example' -Direction Inbound -Protocol TCP -LocalPort 27015 -Action Allow | Select-Object DisplayName, Enabled"],
  ['Info', 'ps', "Get-ComputerInfo -Property OsName, OsVersion, WindowsEditionId, CsTotalPhysicalMemory\nGet-CimInstance Win32_VideoController | Select-Object Name, DriverVersion"],
];
const RUN_BAD = { nobody: 'rnNobody', 'no-key': 'rnNoKey', 'bad-app': 'rnBadApp', empty: 'rnEmpty' };
// Няма ли изключени, изречението за тях се маха: „Изключени: 0“ се четеше като „компютърът е изключен“
// Въпросът преди пращане казва кои са компютрите, а не само колко са: в залата номерът, вкъщи и името
const pcTag = (p) => { const name = p.name || ''; return p.kind === 'home' ? '🏠 ' + (/^№/.test(name) ? name : '№' + p.seq + ' ' + name).trim() : /^№/.test(name) ? name.split(' ')[0] : '№' + (p.slot != null ? p.slot : p.seq); };
const pcList = (l) => l.slice(0, 40).map(pcTag).join(', ') + (l.length > 40 ? ' … +' + (l.length - 40) : '');
// Ред на един компютър: голям номер отляво, съдържанието в средата, бутоните отдясно; през един ред фонът е по-светъл (style.css .pcr)
const pcRow = (p, main, side = '', pick = '') => { const no = pcTag(p), rest = String(p.name || '').replace(/^№\S+\s*/, ''); return '<div class="pcr' + (p.online ? '' : ' off') + '">' + pick + '<span class="no">' + esc(no) + '</span><div class="pcr-m">' + (rest || !p.online ? '<div><b>' + esc(rest) + '</b>' + (p.online ? '' : ' <span class="muted">' + esc(T('stOffline')) + '</span>') + '</div>' : '') + main + '</div><div class="pcr-a">' + side + '</div></div>'; };
const sureText = (what, to) => { const off = to.filter((p) => !p.online); return T('rnTo', { to: pcList(to), what }) + (off.length ? '\n' + T('rnToOff', { list: pcList(off) }) : ''); };
async function runAct(action, payload) { const r = await window.api.ask({ action, payload }); if (r && !r.ok) await uiConfirm(T(RUN_BAD[r.error] || 'rmError')); refreshRun(); return r && r.ok; }
// ── ИИ без ограничения: всеки компютър казва какъв е и кои модели стават за него (Pupikes-AI), тук се избира модел и диск ──
const aiPick = {}, aiUse = 'see', wkPick = {}, AI_GO = ['wait', 'sent', 'run', 'need'];      // code → { model, drive }; за уроците трябва модел, който и вижда снимки
const aiTo = (pcs) => pcs.filter(runOn);
const isWin = (d, a) => d === 'C:' || ((a || {}).win || []).includes(d), winOk = (d, a) => !isWin(d, a) || uiConfirm('⚠ ' + d + '\n' + T('dkWinSure')), aiDisk = (d, a) => d[0] + (d[2] ? ' „' + d[2] + '“' : '') + (isWin(d[0], a) ? ' ⚠ ' + T('dkWin') : '');      // „D: „games““: буквата и името на дяла (от Pupikes-AI 1.0.16 нататък)
let aiPcs = []; const aiOf = (code) => ((aiPcs.find((p) => p.code === code) || {}).ai || {}).info; const aiChoice = (p) => { const a = p.ai.info; if (!a || !a.models.length) return null; const was = aiPick[p.code] || {}, m = a.models.find((x) => x[0] === was.model) || a.models.find((x) => x[0] === a.best[aiUse]) || a.models[0], free = a.disks.filter((x) => !isWin(x[0], a) && x[1] > m[2] * 1.1 + 5).sort((x, y) => y[1] - x[1])[0], d = a.fixed || (a.disks.some((x) => x[0] === was.drive) ? was.drive : isWin(m[5], a) && free ? free[0] : m[5]); return { model: m[0], drive: d, name: m[1], gb: m[2] }; };
// Команди до ИИ на компютрите в залата: уроци от… до… или каквото му се напише; работният диск се избира за всеки компютър
const wkOf = (p) => ({ kind: 'write', course: (aiCourses[0] || {}).key, from: 1, to: 10, disk: p.work.disk, ...wkPick[p.code] }), wkGo = (w) => ['new', 'wait', 'run'].includes(w.s); let aiCourses = [];
function workHtml(p, ask = false) {
  if (!p.work) return ''; const c = esc(p.code), a = p.ai.info; let h = '';
  for (const w of p.work.list.filter((x) => (x.kind === 'ask') === ask)) {
    const cmd = w.cmd, go = cmd && cmd.s !== 'fail', n = w.kind === 'ask' ? '' : w.done.length + '/' + w.total, btn = (what, t, off) => '<button class="mini" data-wk="' + what + '" data-id="' + esc(w.id) + '" data-code="' + c + '"' + (off ? ' disabled' : '') + '>' + t + '</button>';
    const say = { new: T('wkNew'), wait: T('wkWait'), run: w.kind === 'ask' ? T('rnsRun') : T('wkRun', { n, l: w.now || '…' }), done: w.kind === 'ask' ? T('rnsDone') : T('wkDone', { n }), fail: w.kind === 'ask' ? T('rnsFail') : T('wkFail', { n }), stop: w.kind === 'ask' ? T('rnsStop') : T('wkStop', { n }) }[w.s];
    h += '<div class="wk"><b>🧠 ' + esc(w.title) + '</b> ' + (w.s === 'run' ? '<i class="spin"></i> ' : '') + (w.s === 'fail' ? '<span class="bad">' + esc(say) + '</span>' : esc(say)) + (go ? ' <span class="going">' + esc(getText(cmd.log) || (p.online ? '' : T('rnsWait'))) + '</span>' : cmd ? ' <span class="bad">✗ ' + esc(cmd.log.replace(/^ERROR: /, '').slice(0, 200)) + '</span>' : '') + (w.got ? ' ✓ ' + esc(T(w.kind === 'ask' ? 'wkFiles' : 'wkGot', { n: w.got.n })) : '') + (w.bad.length ? '<div class="bad">' + esc(T('wkBad') + ': ' + w.bad.join(', ')) + '</div>' : '') + (w.answer ? '<div class="wk-a">' + esc(w.answer) + '</div>' : w.line && w.s !== 'done' ? '<div class="muted">' + esc(w.line) + '</div>' : '') +
      '<div class="ai-c">' + (wkGo(w) ? btn('stop', '⏹ ' + esc(T('wkHalt')), go && cmd.do === 'stop') : '') + (w.s !== 'new' && !(w.got && !wkGo(w)) && (w.done.length || w.kind === 'ask') ? btn('take', '⬇ ' + esc(T('wkTake')), go) : '') + (w.got && !window.parent.PHONE ? btn('open', '📂 ' + esc(T('wkOpen'))) : '') + '</div></div>';
  }
  if (ask || !p.work.ready || !a) return h;
  const v = wkOf(p), k = aiCourses.find((x) => x.key === v.course) || {}, opt = (x, t, on) => '<option value="' + esc(x) + '"' + (on ? ' selected' : '') + '>' + esc(t) + '</option>', at = (n) => ' data-wkf="' + n + '" data-code="' + c + '" aria-label="' + esc(T({ kind: 'wkWhat', course: 'wkCourse', from: 'wkFrom', to: 'wkTo', disk: 'wkDir' }[n])) + '"';
  return h + '<div class="ai-c wk-f"><select' + at('kind') + '>' + opt('write', T('wkWrite'), v.kind === 'write') + opt('expand', T('wkLong'), v.kind === 'expand') + '</select><select' + at('course') + '>' + aiCourses.filter((x) => v.kind === 'write' || x.long).map((x) => opt(x.key, x.title, x.key === v.course)).join('') + '</select><label>' + esc(T('wkFrom')) + ' <input type="number" min="1" max="' + (k.n || 999) + '" value="' + esc(v.from) + '"' + at('from') + '></label><label>' + esc(T('wkTo')) + ' <input type="number" min="1" max="' + (k.n || 999) + '" value="' + esc(v.to) + '"' + at('to') + '></label><label>' + esc(T('wkDir')) + ' <select' + at('disk') + '>' + a.disks.map((d) => opt(d[0], aiDisk(d, a) + ' → ' + d[0] + '\\Pupikes-AI · ' + d[1] + ' GB', d[0] === v.disk)).join('') + '</select></label></div>';
}
const wkBad = (e) => uiConfirm({ 'bad-lessons': T('wkNone'), 'no-lessons': T('wkNone'), 'no-model': T('aiNone'), 'no-key': T('rnNoKey'), empty: T('rnEmpty'), nobody: T('rnNobody') }[e] || T('rnsFail') + ' ' + (e || ''));
async function workDo(what, code, id) {
  const p = (await window.api.getRuns()).pcs.find((x) => x.code === code), w = p && p.work && p.work.list.find((x) => x.id === id); if (!p || !p.work) return; let r = { ok: true };
  if (what === 'give') { const v = wkOf(p), q = { ...v, code }, n = await window.api.work({ ...q, do: 'count' }), t = (aiCourses.find((x) => x.key === v.course) || {}).title; if (!n || !n.n) return void wkBad('no-lessons'); if (!(await uiConfirm(pcList([p]) + ': ' + T(v.kind === 'write' ? 'wkWrite' : 'wkLong') + ', ' + t + ' ' + v.from + '–' + v.to + '\n' + T('wkSure', { n: n.n }) + '\n→ ' + v.disk + '\\Pupikes-AI'))) return; r = await window.api.work({ ...q, do: 'give' }); }
  else { if (what === 'stop' && !(await uiConfirm(pcList([p]) + ': ' + (w ? w.title : '') + '\n' + T('wkHalt') + '?'))) return; r = await window.api.work({ do: what, code, id }); }
  if (!r || !r.ok) await wkBad(r && r.error); refreshRun();
}
// ── „Друга команда до ИИ“, без уроци: отбелязваш компютрите, за всеки дял и две папки по избор (чете от / записва копие в) ──
const asAll = (pcs) => pcs.filter((p) => p.kind === 'office' && !p.admin && p.work && p.ai && p.ai.info && p.work.ready), asSt = {}; const asOf = (p) => (asSt[p.code] = asSt[p.code] || { on: true, disk: p.work.disk, read: '', save: '' });
// Папките на този компютър: from = откъде се изпраща (може и нищо), to = къде се получава. Под всеки компютър целият път е написан докрай.
const asHere = { from: '', to: '', att: 0, ready: false }, asHereField = (k, label) => (window.parent.PHONE ? '' : '<div class="cp-in"><span class="cp-say"><span class="cp-way ' + (k === 'from' ? 'from' : 'to') + '">' + esc(T(k === 'from' ? 'cpFrom' : 'cpTo')) + '</span> ' + esc(T(label)) + '</span><input data-as="' + k + '" maxlength="200" spellcheck="false" dir="ltr" placeholder="D:\\..." value="' + esc(asHere[k]) + '" aria-label="' + esc(T(label)) + '"><button class="mini" data-aspick="' + k + '">📂 ' + esc(T('cpPick')) + '</button></div>');
const asWay = (p) => { const v = asOf(p), me = T('cpHere'), no = pcTag(p), root = v.disk + '\\Pupikes-AI\\', from = asHere.from.trim(), read = v.read.trim(), to = asHere.to.trim(), src = [from, asHere.att ? '📎 ' + asHere.att : ''].filter(Boolean).join(' + ');
  return [src ? '⬆ ' + me + ': ' + src + '  →  ' + no + ': ' + (read || root + 'danni') : read ? '📖 ' + T('asOnly', { n: no, p: read }) : '🌐 ' + T('asNone'), '⬇ ' + no + ': ' + (v.save.trim() || root + 'rezultati') + '  →  ' + me + (to ? ': ' + to.replace(/[\\/]+$/, '') + '\\' + no : '')].join('\n'); };
const asWays = () => { for (const x of document.querySelectorAll('#asPcs [data-asway]')) { const p = aiPcs.find((y) => y.code === x.dataset.asway); if (p) x.textContent = asWay(p); } };
const dirField = (k, code, v, label) => '<label>' + esc(label) + ' <input data-f="' + k + '" data-code="' + esc(code) + '" value="' + esc(v) + '" maxlength="190" spellcheck="false" dir="ltr" placeholder="D:\\..."></label>';
const diskOpts = (p, on) => { const a = (p.ai || {}).info, l = a && a.disks.length ? a.disks : [['C:'], ['D:'], ['E:'], ['F:']]; return l.map((d) => '<option value="' + esc(d[0]) + '"' + (d[0] === on ? ' selected' : '') + '>' + esc(aiDisk(d, a || {}) + (d[1] != null ? ' · ' + d[1] + ' GB' : '')) + '</option>').join(''); };
const asN = () => { const n = asAll(aiPcs).filter((p) => asOf(p).on).length, b = $('#wkSend'); if (b) { b.textContent = '🤖 ' + T('wkSend', { n }); b.disabled = !n; } };
function drawAsk(pcs, force) {
  const box = $('#asPcs'); if (!box || $('#rnAskBox').hidden) return; aiPcs = pcs; const l = asAll(pcs), key = JSON.stringify([LANGCUR(), l.map((p) => [p.code, p.name, p.online, p.ai.info.disks, p.work]), l.map((p) => [asOf(p).on, asOf(p).disk])]); asN();
  if (!force && (box.dataset.seen === key || picked(box) || (box.contains(document.activeElement) && ['SELECT', 'INPUT'].includes(document.activeElement.tagName) && document.activeElement.type !== 'checkbox'))) return; box.dataset.seen = key;
  box.innerHTML = l.map((p) => { const v = asOf(p), c = esc(p.code); return pcRow(p, '<div class="ai-c pcr-f"><label>' + esc(T('wkDir')) + ' <select data-f="disk" data-code="' + c + '">' + diskOpts(p, v.disk) + '</select></label>' + dirField('read', p.code, v.read, T('asRead')) + dirField('save', p.code, v.save, T('asSave')) + '</div><div class="as-w" dir="auto" data-asway="' + c + '">' + esc(asWay(p)) + '</div>' + workHtml(p, true), '', '<input type="checkbox" data-f="on" data-code="' + c + '"' + (v.on ? ' checked' : '') + ' aria-label="' + esc(pcTag(p)) + '">'); }).join('') || '<div class="muted">' + esc(T('flNoAi')) + '</div>';
}
function asBind() {
  const box = $('#asPcs'); box.oninput = (e) => { const x = e.target, v = asSt[x.dataset.code]; if (v && ['read', 'save'].includes(x.dataset.f)) v[x.dataset.f] = x.value; asWays(); };
  for (const i of document.querySelectorAll('[data-as]')) i.oninput = () => { asHere[i.dataset.as] = i.value; asWays(); };
  for (const b of document.querySelectorAll('[data-aspick]')) b.onclick = async () => { const k = b.dataset.aspick, r = await window.api.files({ do: 'pick', here: asHere[k] }); if (!r || !r.ok) return; asHere[k] = $('[data-as="' + k + '"]').value = r.here; asWays(); };
  if (!asHere.ready) { asHere.ready = true; window.api.work({ do: 'askCfg' }).then((c) => { if (!c || !c.ok) return; for (const k of ['from', 'to']) { const i = $('[data-as="' + k + '"]'); if (!asHere[k]) { asHere[k] = c[k] || ''; if (i) i.value = asHere[k]; } } asWays(); }); }
  box.onchange = async (e) => { const x = e.target, v = asSt[x.dataset.code]; if (!v) return; if (x.dataset.f === 'on') { v.on = x.checked; asN(); } if (x.dataset.f === 'disk') { if (await winOk(x.value, aiOf(x.dataset.code))) v.disk = x.value; x.blur(); drawAsk(aiPcs, true); } };
  box.onclick = (e) => { const k = e.target.closest('[data-wk]'); if (k) workDo(k.dataset.wk, k.dataset.code, k.dataset.id); };
}
async function workAsk() {
  const l = asAll((await window.api.getRuns()).pcs).filter((p) => asOf(p).on), text = $('#wkText').value.trim(); if (!text) return void wkBad('empty'); if (!l.length) return void wkBad('nobody'); const pcs = l.map((p) => ({ code: p.code, ...asOf(p), on: undefined }));
  if (!(await uiConfirm(text.slice(0, 500) + '\n\n' + l.map(asWay).join('\n\n') + (asHere.from.trim() && l.some((p) => asOf(p).read.trim()) ? '\n\n' + T('cpPutSure') : '')))) return; $('#wkSend').disabled = true;
  const r = await window.api.work({ do: 'give', kind: 'ask', text, pcs, here: { from: asHere.from, to: asHere.to } }); if (r && r.ok) { $('#wkText').value = ''; $('#wkAtt').textContent = ''; asHere.att = 0; } else if (r && ['bad-path', 'no-dir', 'secret', 'too-big', 'from-empty'].includes(r.error)) await uiConfirm(cpErr({ error: r.error === 'from-empty' ? 'empty' : r.error }, asHere.from)); else await wkBad(r && r.error); $('#asPcs').dataset.seen = ''; refreshRun();
}
// ── „Файлове от папка до папка“: папка и дял се избират свободно от двете страни. cp.put = към другите, cp.take = от другите ──
const cp = { dir: 'put', put: { here: '', list: null, sel: new Set() }, take: { here: '' }, pc: {}, busy: false, ready: false, seen: '' };
// Избраните горе компютри (напр. „Команда“ от №2) са отбелязани и тук, в двете посоки; без такъв избор „Изпрати“ е към всички, а „Получи“ от никой
const cpPick = () => { const l = cpPcs(), on = l.filter(runOn); return on.length && on.length < l.length ? on.map((p) => p.code) : null; }, cpFirst = (code) => { const k = cpPick(); return k ? k.includes(code) : cp.dir === 'put'; };
const cpPcs = () => (cp.D ? cp.D.pcs.filter((p) => p.kind === 'office' && !p.admin) : []), cpRow = (p) => { const k = cp.dir + p.code; if (!cp.pc[k]) { const was = ((cp.cfg || {})[cp.dir] || { to: {} }).to[p.code] || '', a = (p.ai || {}).info, l = a ? a.disks : []; cp.pc[k] = { on: cpFirst(p.code), d: was.slice(0, 2).toUpperCase() || (l.find((d) => !isWin(d[0], a)) || l[0] || ['D:'])[0], p: was.slice(3), list: null, sel: new Set(), msg: '' }; } return cp.pc[k]; };
const cpFar = (v) => v.d + '\\' + v.p.trim().replace(/^[\\/]+|[\\/]+$/g, ''), cpErr = (r, p) => ({ 'bad-path': T('cpBad'), 'no-dir': T('cpNo', { p: (r || {}).dir || p || '' }), empty: T('cpEmpty'), 'too-big': T('flBig'), 'too-many': T('cpMany'), secret: T('cpSecret'), nobody: T('rnNobody'), offline: T('stOffline'), 'no-key': T('rnNoKey') }[(r || {}).error] || T('rnsFail') + ' ' + ((r || {}).error || ''));
const cpSize = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(1) + ' MB' : (b / 1073741824).toFixed(1) + ' GB');
const cpTree = (list, sel, code, total) => '<div class="cp-l"><label><input type="checkbox" data-all="' + esc(code) + '"' + (list.length && sel.size === list.length ? ' checked' : '') + '> <b>' + esc(T('cpAll')) + '</b> (' + (total || list.length) + ')</label>' + list.map((x) => '<label><input type="checkbox" data-name="' + esc(x.name) + '" data-in="' + esc(code) + '"' + (sel.has(x.name) ? ' checked' : '') + '> ' + (x.dir ? '📁' : '📄') + ' <span dir="auto">' + esc(x.name) + '</span>' + (x.dir ? '' : ' <span class="muted">' + cpSize(x.size) + '</span>') + '</label>').join('') + '</div>';
async function cpOpen(D) { cp.D = D; if (!cp.ready) { cp.ready = true; cp.cfg = await window.api.files({ do: 'copyCfg' }); for (const k of ['put', 'take']) cp[k].here = ((cp.cfg || {})[k] || {}).here || ''; if (cp.put.here) await cpHere(); } cpDraw(D, true); }
async function cpHere() { const r = await window.api.files({ do: 'lsHere', here: cp.put.here }); cp.put.list = r && r.ok ? r.list : null; cp.put.sel = new Set((cp.put.list || []).map((x) => x.name)); cp.put.msg = r && r.ok ? (r.list.length ? '' : T('cpEmpty')) : cpErr(r, cp.put.here); cp.put.win = !!(r && r.win); }
function cpDraw(D, force) {
  const box = $('#rnCpBox'); if (!box || box.hidden || !D) return; cp.D = D; const pick = JSON.stringify(cpPick()); if (pick !== cp.pick) { const was = cp.dir; cp.pick = pick; force = true; for (const d of ['put', 'take']) { cp.dir = d; for (const p of cpPcs()) if (cp.pc[d + p.code]) cp.pc[d + p.code].on = cpFirst(p.code); } cp.dir = was; } const put = cp.dir === 'put', me = cp[cp.dir], l = cpPcs(), runs = D.runs.filter((r) => r.copy).slice(0, 12);
  const key = JSON.stringify([LANGCUR(), cp.dir, cp.busy, l.map((p) => [p.code, p.name, p.online, ((p.ai || {}).info || {}).disks]), runs.map((r) => r.to), runs.map((r) => r.id)]); if (!force && (key === cp.seen || picked(box) || (box.contains(document.activeElement) && ['SELECT', 'INPUT'].includes(document.activeElement.tagName) && document.activeElement.type !== 'checkbox'))) return; cp.seen = key;
  const tops = [...box.querySelectorAll('.cp-l')].map((x) => x.scrollTop), n = l.filter((p) => cpRow(p).on).length, by = Object.fromEntries(D.pcs.map((p) => [p.code, p]));
  const way = (from) => '<span class="cp-way ' + (from ? 'from' : 'to') + '">' + esc(T(from ? 'cpFrom' : 'cpTo')) + '</span> ';      // „От“ / „Към“ според избрания таб
  const here = '<div class="cp-h">' + way(put) + '<b>' + esc(T('cpHere')) + '</b><div class="cp-in"><span class="cp-say">' + esc(T(put ? 'cpSayPut' : 'cpSayGet')) + '</span><input data-cp="here" maxlength="200" spellcheck="false" dir="ltr" placeholder="D:\\..." value="' + esc(me.here) + '" aria-label="' + esc(T('cpHere')) + '"><button class="mini" data-cpdo="pick">📂 ' + esc(T('cpPick')) + '</button></div>' + (put && me.msg ? '<div class="bad">' + esc(me.msg) + '</div>' : '') + (put && me.list && me.list.length ? cpTree(me.list, me.sel, '') : '') + (put ? '' : '<div class="muted">' + esc(T('cpGetWhy')) + '</div>') + '</div>';
  const far = '<div class="cp-h">' + way(!put) + '<b>' + esc(T('cpThere')) + '</b>' + l.map((p, i) => { const v = cpRow(p), c = esc(p.code); return pcRow(p, '<div class="ai-c pcr-f">' + way(!put) + '<label>' + esc(T('cpDrive')) + ' <select data-cp="d" data-code="' + c + '">' + diskOpts(p, v.d) + '</select></label><label class="wide">\\ <input data-cp="p" data-code="' + c + '" maxlength="190" spellcheck="false" dir="ltr" value="' + esc(v.p) + '" aria-label="' + esc(T('cpThere')) + '"></label></div>' + (v.wait ? '<div class="going"><i class="spin"></i>' + esc(T('rnsRun')) + '</div>' : v.msg ? '<div class="bad">' + esc(v.msg) + '</div>' : '') + (v.list ? (v.list.length ? cpTree(v.list, v.sel, p.code, v.total) : '<div class="muted">' + esc(T('cpEmpty')) + '</div>') : ''), '<button class="mini" data-cpdo="ls" data-code="' + c + '"' + (p.online ? '' : ' disabled') + '>📋 ' + esc(T('cpList')) + '</button>' + (i === 0 && l.length > 1 ? '<button class="mini" data-cpdo="same">⬇ ' + esc(T('cpSame')) + '</button>' : ''), '<input type="checkbox" data-cp="on" data-code="' + c + '"' + (v.on ? ' checked' : '') + ' aria-label="' + esc(pcTag(p)) + '">'); }).join('') + '</div>';
  const go = '<div class="pcr-go"><button class="buy p" data-cpdo="go"' + (n && !cp.busy ? '' : ' disabled') + '>' + (put ? '⬆ ' : '⬇ ') + esc(T(put ? 'cpPutN' : 'cpGetN', { n })) + '</button></div>';
  const ICON = { done: '✓', reboot: '✓', fail: '✗', refused: '✗', stop: '■' }, last = runs.length ? '<div class="cp-h"><b>' + esc(T('cpLast')) + '</b>' + runs.map((r) => '<div class="cp-r"><div><span class="muted">' + clock(r.at, true) + '</span> <span dir="ltr">' + esc(r.title) + '</span></div>' + r.to.map((t) => { const p = by[t.code], on = ['wait', 'sent', 'run', 'need'].includes(t.s), bad = ['fail', 'refused'].includes(t.s); return '<div class="cp-t"><b>' + esc(p ? pcTag(p) : t.code) + '</b> ' + (on ? '<span class="going">' + (p && p.online ? '<i class="spin"></i>' + esc(getText(t.log) || T('rnsRun')) : '⏳ ' + esc(T('rnsWait'))) + '</span>' : '<span class="' + (bad ? 'bad' : 'good') + '">' + (ICON[t.s] || '') + ' ' + esc(bad ? t.log.replace(/^ERROR: /, '').slice(0, 200) : t.s === 'done' ? t.log.replace(/^OK: /, '').slice(0, 200) : T('rnsStop')) + '</span>') + (t.got ? ' <button class="mini" data-cpdo="open" data-id="' + r.id + '" data-code="' + esc(t.code) + '">📂 ' + esc(T('wkOpen')) + ' (' + t.got + ')</button>' : '') + '</div>'; }).join('') + '</div>').join('') + '</div>' : '';
  box.innerHTML = '<div class="muted">' + esc(T('cpHint')) + '</div><div class="cp-tabs" role="tablist"><button role="tab" aria-selected="' + put + '" data-cpdo="put">⬆ ' + esc(T('cpPut')) + '</button><button role="tab" aria-selected="' + !put + '" data-cpdo="take">⬇ ' + esc(T('cpGet')) + '</button></div><div class="cp-pane" role="tabpanel">' + (put ? here + far : far + here) + go + '</div>' + last;
  [...box.querySelectorAll('.cp-l')].forEach((x, i) => { x.scrollTop = tops[i] || 0; }); box.onclick = cpClick; box.oninput = (e) => { const x = e.target, k = x.dataset.cp; if (k === 'here') cp[cp.dir].here = x.value; if (k === 'p') { const v = cp.pc[cp.dir + x.dataset.code]; v.p = x.value; v.list = null; v.sel = new Set(); } }; box.onchange = cpChange;
}
async function cpChange(e) {
  const x = e.target, k = x.dataset.cp, redraw = () => cpDraw(cp.D, true); if (k === 'here') { if (cp.dir === 'put') await cpHere(); return redraw(); } if (k === 'p') return redraw(); if (k === 'on') { cp.pc[cp.dir + x.dataset.code].on = x.checked; return redraw(); }
  if (k === 'd') { const v = cp.pc[cp.dir + x.dataset.code]; if (cp.dir === 'take' || await winOk(x.value, aiOf(x.dataset.code) || ((cp.D.pcs.find((p) => p.code === x.dataset.code) || {}).ai || {}).info)) { v.d = x.value; v.list = null; v.sel = new Set(); } x.blur(); return redraw(); }
  const code = x.dataset.all != null ? x.dataset.all : x.dataset.in, v = code ? cp.pc[cp.dir + code] : cp.put; if (code == null || !v || !v.list) return; if (x.dataset.all != null) v.sel = new Set(x.checked ? v.list.map((y) => y.name) : []); else if (x.checked) v.sel.add(x.dataset.name); else v.sel.delete(x.dataset.name); if (code && v.sel.size) v.on = true; redraw();
}
async function cpLs(code) {
  const dir = cp.dir, v = cp.pc[dir + code], path = cpFar(v), draw = () => cpDraw(cp.D, true); v.wait = true; v.msg = ''; v.list = null; draw(); let r = await window.api.files({ do: 'ls', code, path });
  if (r && r.ok) { const id = r.id; for (let i = 0; i < 90; i++) { await new Promise((ok) => setTimeout(ok, 700)); r = await window.api.files({ do: 'lsGot', id, code }); if (!r || !r.ok || !r.wait) break; } if (r && r.wait) r = { error: 'offline' }; }
  v.wait = false; if (r && r.ok) { v.list = r.list; v.total = r.total; v.sel = new Set(dir === 'take' && r.list.length === r.total ? r.list.map((x) => x.name) : []); if (dir === 'take') v.on = true; } else v.msg = cpErr(r, path); draw();
}
async function cpClick(e) {
  const b = e.target.closest('[data-cpdo]'); if (!b) return; const what = b.dataset.cpdo, me = cp[cp.dir], draw = () => cpDraw(cp.D, true);
  if (what === 'put' || what === 'take') { cp.dir = what; return draw(); } if (what === 'ls') return void cpLs(b.dataset.code); if (what === 'open') return void window.api.files({ do: 'open', id: Number(b.dataset.id), code: b.dataset.code });
  if (what === 'same') { const l = cpPcs(), v = cpRow(l[0]); for (const p of l.slice(1)) { const o = cpRow(p), a = (p.ai || {}).info; if (!a || a.disks.some((d) => d[0] === v.d)) o.d = v.d; o.p = v.p; o.list = null; o.sel = new Set(); o.msg = ''; } return draw(); }
  if (what === 'pick') { const r = await window.api.files({ do: 'pick', here: me.here }); if (!r || !r.ok) return; me.here = r.here; if (cp.dir === 'put') await cpHere(); return draw(); }
  const put = cp.dir === 'put', l = cpPcs().filter((p) => cpRow(p).on), to = Object.fromEntries(l.map((p) => [p.code, cpFar(cpRow(p))])); if (!l.length) return uiConfirm(T('rnNobody'));
  if (put && !me.list) await cpHere(); if (put && !me.list) return draw(); if (put && !me.sel.size) return uiConfirm(T(me.list.length ? 'cpNone' : 'cpEmpty')); if (!put && l.some((p) => { const v = cpRow(p); return v.list && !v.sel.size; })) return uiConfirm(T('cpNone'));
  if (!(await uiConfirm(l.map((p) => pcTag(p) + ': ' + (put ? me.here + ' → ' + to[p.code] : to[p.code] + ' → ' + me.here + '\\' + pcTag(p))).join('\n') + '\n\n' + T(put ? 'cpPutSure' : 'cpGetSure') + (put ? '\n\n' + [...me.sel].slice(0, 15).join(', ') + (me.sel.size > 15 ? ' …' : '') : '')))) return;
  cp.busy = true; draw(); let r; try { r = await window.api.files(put ? { do: 'copyPut', here: me.here, names: [...me.sel], to } : { do: 'copyTake', here: me.here, names: Object.fromEntries(l.map((p) => { const v = cpRow(p); return [p.code, !v.list || v.sel.size === v.total ? [] : [...v.sel]]; })), to }); } finally { cp.busy = false; } if (!r || !r.ok) await uiConfirm(cpErr(r, me.here)); cp.seen = ''; draw(); refreshRun();
}
// Файлове между папките на ИИ: само компютрите в залата с инсталиран ИИ от избора горе
const flTo = (pcs) => pcs.filter((p) => p.kind === 'office' && !p.admin && p.ai && p.ai.info && p.ai.info.have.length && runOn(p)); let flBusy = false;
const flNames = { send: '#flSendN', to: '#flToN', from: '#flFromN', got: '#flGotN' }, flSay = (r) => uiConfirm({ empty: T('flNone', { f: (r || {}).dir || '' }), 'bad-name': T('flBad'), same: T('flSame'), 'bad-path': T('flBad'), 'no-base': T('flNoBase'), 'no-ai': T('flNoAi'), 'too-big': T('flBig'), nobody: T('rnNobody'), 'no-key': T('rnNoKey') }[(r || {}).error] || T('rnsFail') + ' ' + ((r || {}).error || ''));
const flDraw = (c) => { if (!c || !c.ok || !$('#flBase')) return; $('#flBase').textContent = (c.base || '—') + (c.win ? ' ⚠ ' + T('dkWin') : ''); for (const [k, b] of Object.entries(flNames)) $(b).value = c[k]; };
const flSave = async () => { const r = await window.api.files({ do: 'set', ...Object.fromEntries(Object.entries(flNames).map(([k, b]) => [k, $(b).value])) }); if (r && r.ok) { flDraw(r); return r; } await flSay(r); flDraw(await window.api.files({ do: 'cfg' })); return null; };
async function filesDo(what) {
  const l = flTo((await window.api.getRuns()).pcs), put = what === 'put', c = await flSave(); if (!c) return; if (!l.length) return void flSay({ error: 'nobody' });
  const win = l.filter((p) => p.work && isWin(p.work.disk, p.ai.info)); if (!(await uiConfirm(l.map((p) => pcTag(p) + ': ' + ((p.work || {}).disk || '') + '\\Pupikes-AI\\' + (put ? c.to : c.from)).join('\n') + (win.length || c.win ? '\n\n⚠ ' + T('dkWin') + ': ' + [...win.map(pcTag), ...(c.win ? [c.base] : [])].join(', ') : '') + '\n\n' + c.base + '\\' + (put ? c.send + ' →' : c.got + ' ←')))) return;
  flBusy = true; $('#flSend').disabled = $('#flTake').disabled = true; let r; try { r = await window.api.files({ do: what, codes: l.map((p) => p.code) }); } finally { flBusy = false; }
  if (!r || !r.ok) await flSay(r); runSeen = ''; refreshRun();
}
// ИИ на самия компютър на администратора (меню 100) няма задача от -admin: показва се докъде е по файловете му
let aiSelf = false; const lessonT = (t) => (t ? ' „' + t + '“' : '');
const hereHtml = (p) => { const h = p.here; if (!h) return ''; const v = { id: h.now, t: lessonT(h.title), a: h.step === 'write' ? Math.min(h.page + 1, h.pages) : h.page, b: h.pages }; return '<div class="wk"><b>🧠 ' + esc(T('iiHere')) + '</b> ' + (h.on ? '<i class="spin"></i> ' + esc(h.step === 'tr' ? T('iiTr') : !h.now ? T('iiIdle') : T({ write: 'iiWrite', long: 'iiLong', gather: 'iiGather' }[h.step], v)) : '<span class="bad">' + esc(T('iiOff')) + '</span>') + (h.last ? '<div class="muted">' + esc(T('iiDone', { n: h.today, id: h.last.id, t: lessonT(h.last.title), h: clock(h.last.at, true) })) + '</div>' : '') + '</div>'; };
function drawAi(pcs) { aiPcs = pcs;
  const box = $('#rnAiList'); if (!box || $('#rnAiBox').hidden) return; const on = aiTo(pcs), l = [...pcs.filter((p) => p.admin && !on.includes(p) && p.here), ...on], own = l.find((p) => p.admin); if (own && own.online && !own.ai.info && !own.ai.run && !aiSelf) { aiSelf = true; window.api.ask({ action: 'run', payload: { preset: 'aiask', codes: [own.code] } }); }
  const key = JSON.stringify([LANGCUR(), l.map((p) => [p.code, p.name, p.online, p.ai, p.work, p.here]), aiPick, wkPick, aiCourses]); if (box.dataset.seen === key || picked(box) || (document.activeElement && ['SELECT', 'INPUT'].includes(document.activeElement.tagName) && box.contains(document.activeElement) && box.dataset.open)) return; box.dataset.seen = key;
  box.innerHTML = l.map((p) => {
    const a = p.ai.info, r = p.ai.run, go = r && AI_GO.includes(r.s), c = aiChoice(p), opt = (v, t, on) => '<option value="' + esc(v) + '"' + (on ? ' selected' : '') + '>' + esc(t) + '</option>';
    const state = !r ? '' : go ? '<span class="going">' + (p.online ? '<i class="spin"></i>' : '⏳ ') + esc(p.online ? getText(r.log) || T(r.s === 'run' ? (r.do === 'aiask' ? 'aiLook' : 'rnsRun') : 'rnsWait') : T('rnsWait')) + '</span>' : ['fail', 'refused'].includes(r.s) ? '<span class="bad">✗ ' + esc(/OLD VERSION/.test(r.log) ? T('rnOld') : badText(r.s === 'fail' ? 'rnsFail' : 'rnsRefused', r, 'Pupikes-AI')) + '</span>' : r.do === 'aiset' && r.s === 'done' ? '✓ ' + esc(r.title.replace(/^Pupikes-AI · /, '')) : '';
    const facts = a ? esc((a.gpu ? a.gpu + ' ' + a.vram + ' GB' : T('aiNoGpu')) + ' · RAM ' + a.ram + ' GB · ' + T('aiFree') + ': ' + a.disks.map((d) => aiDisk(d, a) + ' ' + d[1] + ' GB').join(', ')) + (a.have.length ? '<br>✓ ' + esc(T('aiHas') + ': ' + a.have.map((id) => (a.models.find((m) => m[0] === id) || [0, id])[1]).join(', ')) : '') : p.here ? '' : esc(T('aiNone'));
    const form = a && c ? '<div class="ai-c"><select data-ai="model" data-code="' + esc(p.code) + '" aria-label="' + esc(T('aiModel')) + '">' + a.models.map((m) => opt(m[0], (a.best[aiUse] === m[0] ? '★ ' : '') + m[1] + ' · ' + m[2] + ' GB · ' + T(m[4] ? 'aiFast' : 'aiSlow') + (a.have.includes(m[0]) ? ' · ✓' : ''), m[0] === c.model)).join('') + '</select><select data-ai="drive" data-code="' + esc(p.code) + '" aria-label="' + esc(T('aiDrive')) + '"' + (a.fixed ? ' disabled' : '') + '>' + a.disks.map((d) => opt(d[0], aiDisk(d, a) + ' ' + d[1] + ' GB', d[0] === c.drive)).join('') + '</select><button class="mini" data-aiset="' + esc(p.code) + '"' + (go || a.have.includes(c.model) ? ' disabled' : '') + '>' + esc(T('aiOne')) + '</button></div>' : a ? '<div class="bad">' + esc(T('aiNoFit')) + '</div>' : '';
    return pcRow(p, '<span class="muted">' + facts + '</span> ' + state + hereHtml(p) + form + workHtml(p), p.work && p.work.ready && a ? '<button class="buy p" data-wk="give" data-code="' + esc(p.code) + '">🧠 ' + esc(T('wkGive')) + '</button>' : '');
  }).join('') || '<div class="muted">' + esc(T('rnNobody')) + '</div>';
  const n = on.filter((p) => { const c = aiChoice(p), r = p.ai.run; return c && !p.ai.info.have.includes(c.model) && !(r && AI_GO.includes(r.s)); }).length; $('#rnAiAll').textContent = T('aiAll', { n }); $('#rnAiAll').disabled = !n;
}
// Един и същ модел на един и същ диск за няколко компютъра е една команда
async function aiInstall(codes) {
  const D = await window.api.getRuns(), l = D.pcs.filter((p) => codes.includes(p.code) && aiChoice(p)), by = {}; for (const p of l) { const c = aiChoice(p), k = c.model + ' ' + c.drive; (by[k] = by[k] || { ...c, pcs: [] }).pcs.push(p); }
  const all = Object.values(by); if (!all.length || !(await uiConfirm(all.map((x) => pcList(x.pcs) + ': ' + x.name + ', ' + x.gb + ' GB → ' + x.drive).join('\n') + '\n' + T('aiSure')))) return;
  for (const x of all) if (!(await runAct('run', { preset: 'aiset', model: x.model, drive: x.drive, codes: x.pcs.map((p) => p.code) }))) return;
}
// Филтри на списъка с команди (отметки): чакащи · с грешка · нито чакащи, нито с грешка · автоматични. „Чакат“ и „с грешка“ заедно показват и двата вида;
// „не чакат и без грешка“ им противоречи и ги изключва. „Автоматични“ стеснява избраното до обновяванията и другите автоматични. Без отметка = всички.
const RUN_FLT = { wait: (r) => r.to.some((t) => ['wait', 'need'].includes(t.s)), bad: (r) => r.to.some((t) => ['fail', 'refused'].includes(t.s)), ok: (r) => !RUN_FLT.wait(r) && !RUN_FLT.bad(r), auto: (r) => !!r.auto };
// Търсене в списъка: всички написани думи или знаци трябва да ги има в името, командата, компютъра или изписаното от нея; runFindPc = само този компютър
let runFind = '', runFindPc = '', runFindT = 0;
const findPass = (r, name) => { if (runFindPc && !r.to.some((t) => t.code === runFindPc) && !r.missing.includes(runFindPc)) return false; const w = runFind.toLowerCase().split(/\s+/).filter(Boolean); if (!w.length) return true; const to = r.to.filter((t) => !runFindPc || t.code === runFindPc), all = [r.title, r.title === 'Restart' ? T('rnRestart') : r.title === 'Shutdown' ? T('rnOff') : '', r.plain, r.script, ...to.map((t) => name(t.code) + ' ' + t.code + ' ' + t.log)].join('\n').toLowerCase(); return w.every((x) => all.includes(x)); };
// Списъкът стои неподвижен: сменя се само редът, в който е излязъл резултат. Процентите се сменят на място; ред с маркиран текст чака, докато се копира.
const STEP = /^(DOWNLOAD \d|INSTALL$)/, noStep = (k, x) => (x && typeof x === 'object' && typeof x.log === 'string' && STEP.test(x.log) ? { ...x, log: '%', at: 0 } : x);
const picked = (x) => { const s = getSelection(); return !!s && !s.isCollapsed && !!x && s.containsNode(x, true); };
const putHtml = (x, h) => { if (x.__h !== h) { x.__h = h; x.innerHTML = h; } };
function runPatch(box, parts) {
  const old = new Map([...box.children].map((x) => [x.__k, x])); let at = box.firstChild, late = false;
  for (const [k, h] of parts) { let x = old.get(k); old.delete(k); if (x && x.__h !== h && picked(x)) late = true; else if (!x || x.__h !== h) { const d = document.createElement('div'); d.innerHTML = h; const y = d.firstElementChild; y.__k = k; y.__h = h; if (x) { x.replaceWith(y); if (at === x) at = y; } else box.insertBefore(y, at); x = y; for (const p of y.querySelectorAll('pre.out')) p.scrollTop = p.scrollHeight; }      // краят е важният
    if (x === at) at = at.nextSibling; else if (x.nextSibling !== at) box.insertBefore(x, at); }
  for (const x of old.values()) { if (picked(x)) late = true; else x.remove(); } return !late;
}
const runTidy = (l) => l.trim().split('\n').filter((x, i, a) => !(/^\s*\[?[=\s]*[\d.]+%[=\s]*\]?\s*$/.test(x) && a.slice(i + 1).some(y => /[\d.]+%/.test(y)))).join('\n').replace(/^\]\s*/, '').replace(/\n\s*\n+/g, '\n');      // от лентата на dism остава само последният ред
function copyText(text, b) {
  const a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;opacity:0'; (b.closest('#inst') || document.body).appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove();
  const was = b.textContent; b.textContent = ok ? '✓ ' + T('cyOk') : '✗'; setTimeout(() => { b.textContent = was; }, 1500); return ok;
}
// Поле с текст и бутон „Копирай“ в самото него
const cpPre = (text, cls, attr) => '<div class="cpw"><pre' + cls + '>' + esc(text) + '</pre><button class="mini cpb" ' + attr + '>📋 ' + esc(T('dkCopy')) + '</button></div>';
// „Пусни на останалите“: компютрите, на които командата може да тръгне; отначало са отбелязани тези, на които още не е станала
const askPcs = (r, D) => D.pcs.filter((p) => r.wide || r.to.some((t) => t.code === p.code) || r.missing.includes(p.code)), askSt = (r, p) => (r.to.find((t) => t.code === p.code) || {}).s || '', askBusy = (s) => ['wait', 'sent', 'run', 'need'].includes(s), askRest = (r, D) => askPcs(r, D).filter((p) => !p.admin && !['done', 'reboot'].includes(askSt(r, p)) && !askBusy(askSt(r, p)));
const askOn = (r, D) => { const l = askRest(r, D); return new Set((l.length ? l : askPcs(r, D).filter((p) => !p.admin && !askBusy(askSt(r, p)))).map((p) => p.code)); };
const runSteps = (D) => { for (const x of document.querySelectorAll('#rnList [data-step]')) { const r = D.runs.find((y) => y.id === Number(x.dataset.step)), t = r && r.to.find((y) => y.code === x.dataset.code), s = (t && getText(t.log)) || T('rnsRun'); if (x.textContent !== s) x.textContent = s; } };
const fltPass = (r) => { const st = ['wait', 'bad', 'ok'].filter((f) => runFlt.has(f)); return (!st.length || st.some((f) => RUN_FLT[f](r))) && (!runFlt.has('auto') || RUN_FLT.auto(r)); };
const fltSet = (f, on) => { if (!f) return runFlt.clear(); if (!on) return void runFlt.delete(f); for (const x of { ok: ['wait', 'bad'], wait: ['ok'], bad: ['ok'] }[f] || []) runFlt.delete(x); runFlt.add(f); };
async function refreshRun() {
  const box = $('#run'), D = await window.api.getRuns(); if (!box || !D) return; aiCourses = D.courses || [];
  if (!runForm || runForm !== LANGCUR() || !box.firstChild) {
    runForm = LANGCUR(); runSeen = '';
    box.innerHTML = '<div class="rtitle"><b>' + esc(T('rnBtn')) + '</b></div><div class="run-f"><div class="run-g" id="rnTo"></div><div id="rnPcs"></div>' +
      '<select id="rnWhat"><option value="own">' + esc(T('rnOwn')) + '</option><option value="start">▶ ' + esc(T('rnProg')) + '</option><option value="ai">🧠 ' + esc(T('rnAi')) + '</option><option value="ask">🤖 ' + esc(T('asName')) + '</option>' + (window.parent.PHONE ? '' : '<option value="copy">📂 ' + esc(T('cpName')) + '</option>') + '<option value="files">📁 ' + esc(T('flName')) + '</option><option value="study">🎓 ' + esc(T('rnStudy')) + '</option><option value="app">' + esc(T('rnApp')) + '</option><option value="desk">🖥 Pupikes-Desk</option><option value="manager">Pupikes-Manager</option><option value="mfp">Media Feature Pack</option><option value="restart">' + PWR.restart + ' ' + esc(T('rnRestart')) + '</option><option value="shutdown">' + PWR.off + ' ' + esc(T('rnOff')) + '</option></select>' +
      '<div id="rnStBox"><label><input type="checkbox" id="rnStAll"> <b>' + esc(T('rnStAll')) + '</b></label><div class="st-g">' + (D.study || []).map((p) => '<label><input type="checkbox" value="' + esc(p.key) + '"> ' + esc(p.title) + ' <span class="muted">' + p.size + ' GB</span></label>').join('') + '</div><b id="rnStSum"></b><div class="muted">' + esc(T('rnStHint')) + '</div></div>' +
      '<div id="rnPrBox"><input id="rnPrFind" type="search" placeholder="🔎 ' + esc(T('rnPrFind')) + '" aria-label="' + esc(T('rnPrFind')) + '" spellcheck="false"><div class="st-g" id="rnPrList"></div><div class="muted">' + esc(T('rnPrHint')) + '</div></div>' +
      '<div id="rnAiBox"><div class="muted">' + esc(T('aiHint')) + '</div><div id="rnAiList"></div><button class="buy ghost" id="rnAiAll"></button></div><div id="rnAskBox"><div class="muted">' + esc(T('asHint')) + '</div>' +
      '<div class="as-s"><b>1. ' + esc(T('asS1')) + '</b><textarea id="wkText" rows="5" maxlength="20000" aria-label="' + esc(T('asS1')) + '" placeholder="' + esc(T('asEx')) + '"></textarea></div>' +
      '<div class="as-s"><b>2. ' + esc(T('asS2')) + '</b>' + asHereField('from', 'asFrom') + '<div><button class="mini" id="wkAdd">📎 ' + esc(T('wkAdd')) + '</button> <span class="muted" id="wkAtt"></span></div><div class="muted">' + esc(T('asNoF')) + '</div></div>' +
      '<div class="as-s"><b>3. ' + esc(T('asS3')) + '</b><div id="asPcs"></div></div>' +
      '<div class="as-s"><b>4. ' + esc(T('asS4')) + '</b>' + asHereField('to', 'asTo') + '<div class="muted">' + esc(T('cpGetWhy')) + '</div></div>' +
      '<div class="pcr-go"><button class="buy p" id="wkSend"></button></div></div><div id="rnCpBox"></div>' +
      '<div id="rnFlBox"><div class="muted">' + esc(T('flHint')) + '</div><p>' + esc(T('flBase')) + ': <b id="flBase" dir="ltr"></b> <button class="mini" data-pc id="flBaseB">📂 ' + esc(T('flChange')) + '</button></p><div id="flPcs"></div>' +
      [['flSend', 'flSendN', 'flToN', 'send', '→'], ['flTake', 'flGotN', 'flFromN', 'got', '←']].map(([b, here, there, w, arrow]) => '<div class="wk-q fl-r"><label>' + esc(T('flHere')) + '<input id="' + here + '" maxlength="100" spellcheck="false" dir="ltr"></label><b>' + arrow + '</b><label>' + esc(T('flThere')) + '<input id="' + there + '" maxlength="100" spellcheck="false" dir="ltr"></label><button class="buy p" id="' + b + '"></button><button class="mini" data-pc data-flshow="' + w + '">📂 ' + esc(T('flShow')) + '</button></div>').join('') + '</div>' +
      '<div id="rnAppBox"><input id="rnApp" placeholder="VideoLAN.VLC" spellcheck="false"><div class="muted">' + esc(T('rnAppHint')) + '</div></div>' +
      '<div id="rnOwnBox"><input id="rnTitle" maxlength="80" placeholder="' + esc(T('rnTitle')) + '"><div class="run-2"><select id="rnLang"><option value="ps">PowerShell</option><option value="cmd">CMD (.bat)</option><option value="reg">Registry (.reg)</option><option value="bash">Bash (Git Bash)</option></select><select id="rnEx"><option value="">📋 …</option>' + RUN_EX.map((x, i) => '<option value="' + i + '">' + esc(x[0]) + '</option>').join('') + '</select></div><textarea id="rnScript" rows="9" spellcheck="false"></textarea><label><input type="checkbox" id="rnUser"> ' + esc(T('rnUser')) + '</label></div>' +
      '<label id="rnFreeL"><input type="checkbox" id="rnFree"> ' + esc(T('rnFree')) + '</label><div class="muted" id="rnHomeT">' + esc(T('rnHome')) + '</div><button class="buy p" id="rnGo">' + esc(T('rnSend')) + '</button></div><div class="rn-find"><input type="search" id="rnFind" maxlength="100" spellcheck="false" placeholder="🔍 ' + esc(T('rnFind')) + '" aria-label="' + esc(T('rnFind')) + '" value="' + esc(runFind) + '"><select id="rnFindPc" aria-label="' + esc(T('rnFindAll')) + '"></select></div><div id="rnList"></div>';
    const show = () => { const w = $('#rnWhat').value; $('#rnAppBox').hidden = w !== 'app'; $('#rnStBox').hidden = w !== 'study'; $('#rnPrBox').hidden = w !== 'start'; $('#rnAiBox').hidden = w !== 'ai'; $('#rnAskBox').hidden = w !== 'ask'; $('#rnCpBox').hidden = w !== 'copy'; $('#rnTo').hidden = $('#rnPcs').hidden = $('#rnHomeT').hidden = w === 'ask' || w === 'copy'; $('#rnGo').textContent = T(w === 'ai' ? 'aiAsk' : 'rnSend'); $('#rnFreeL').hidden = ['ai', 'files', 'ask', 'copy'].includes(w); $('#rnFlBox').hidden = w !== 'files'; $('#rnGo').hidden = ['files', 'ask', 'copy'].includes(w); if (w === 'ai') drawAi(D.pcs); if (w === 'ask') drawAsk(D.pcs, true); if (w === 'copy') cpOpen(D); $('#rnOwnBox').hidden = w !== 'own'; $('#rnFree').checked = w === 'restart' || w === 'shutdown'; }; $('#rnWhat').onchange = show; if (runWant) { $('#rnWhat').value = runWant; runWant = ''; } show();
    const drawPr = () => { const q = $('#rnPrFind').value.toLowerCase().replace(/[\s-]/g, ''), l = myProgs().filter((x) => x.toLowerCase().replace(/-/g, '').includes(q)); if (l.length === 1 && q) runProg = l[0]; else if (!l.includes(runProg)) runProg = ''; $('#rnPrList').innerHTML = l.map((x) => '<label><input type="radio" name="rnPr" value="' + esc(x) + '"' + (x === runProg ? ' checked' : '') + '> ' + esc(x) + '</label>').join('') || '<div class="muted">' + esc(T('rnPrNo')) + '</div>'; };
    $('#rnPrFind').oninput = drawPr; $('#rnPrList').onchange = (e) => { runProg = e.target.value; if (runProg === 'Pupikes-AI') toAi(); };
    // Pupikes-AI се вика с отговор: първо казва какво става за компютъра
    const toAi = () => { runProg = ''; $('#rnPrFind').value = ''; $('#rnWhat').value = 'ai'; show(); };
    $('#rnAiList').onfocusin = (e) => { if (['SELECT', 'INPUT'].includes(e.target.tagName)) $('#rnAiList').dataset.open = '1'; }; $('#rnAiList').addEventListener('focusout', () => { delete $('#rnAiList').dataset.open; });
    $('#rnAiList').onchange = async (e) => { const s = e.target, c = s.dataset.code; if (!c) return; if ((s.dataset.wkf === 'disk' || s.dataset.ai === 'drive') && !(await winOk(s.value, aiOf(c)))) { s.blur(); delete $('#rnAiList').dataset.seen; return void refreshRun(); } if (s.dataset.wkf) { wkPick[c] = { ...wkPick[c], [s.dataset.wkf]: s.value }; if (s.dataset.wkf === 'kind' && s.value === 'expand' && !(aiCourses.find((x) => x.key === (wkPick[c].course || (aiCourses[0] || {}).key)) || {}).long) wkPick[c].course = (aiCourses.find((x) => x.long) || {}).key; if (s.tagName === 'SELECT') { s.blur(); refreshRun(); } return; } aiPick[c] = { ...aiPick[c], [s.dataset.ai]: s.value }; if (s.dataset.ai === 'model') delete aiPick[c].drive; s.blur(); refreshRun(true); };
    $('#rnAiList').onclick = (e) => { const b = e.target.closest('[data-aiset]'); if (b) aiInstall([b.dataset.aiset]); const k = e.target.closest('[data-wk]'); if (k) workDo(k.dataset.wk, k.dataset.code, k.dataset.id); }; $('#wkSend').onclick = workAsk; asBind(); $('#wkAdd').hidden = !!window.parent.PHONE; $('#wkAdd').onclick = async () => { const x = await window.api.work({ do: 'files' }); $('#wkAtt').textContent = x && x.ok ? x.files.join(', ') : ''; asHere.att = x && x.ok ? x.files.length : 0; asWays(); }; $('#rnAiAll').onclick = async () => { const P = (await window.api.getRuns()).pcs; aiInstall(aiTo(P).filter((p) => { const c = aiChoice(p), r = p.ai.run; return c && !p.ai.info.have.includes(c.model) && !(r && AI_GO.includes(r.s)); }).map((p) => p.code)); }; drawPr(); askLatest().then(() => { if ($('#rnPrList')) drawPr(); }); $('#rnEx').onchange = (e) => { const x = RUN_EX[e.target.value]; e.target.value = ''; if (x) { $('#rnLang').value = x[1]; $('#rnScript').value = x[2]; $('#rnScript').focus(); } };
    for (const b of Object.values(flNames)) $(b).onchange = flSave; $('#flBaseB').onclick = async () => { const r = await window.api.files({ do: 'base' }); if (!r || !r.ok) return; if (r.win && !(await uiConfirm('⚠ ' + r.base + '\n' + T('dkWinSure')))) return; const c = await window.api.files({ do: 'set', base: r.base }); if (c && c.ok) flDraw(c); else flSay(c); };
    $('#flPcs').onchange = async (e) => { const s = e.target, code = s.dataset.code; if (await winOk(s.value, aiOf(code))) { const r = await window.api.files({ do: 'disk', code, drive: s.value }); if (!r || !r.ok) await flSay(r); else delete (wkPick[code] || {}).disk; } s.blur(); $('#flPcs').dataset.seen = ''; refreshRun(); }; for (const b of document.querySelectorAll('[data-flshow]')) b.onclick = async () => { const r = await window.api.files({ do: 'show', which: b.dataset.flshow }); if (!r || !r.ok) flSay({ error: 'no-base' }); };
    for (const b of document.querySelectorAll('#rnFlBox [data-pc]')) b.hidden = !!window.parent.PHONE; $('#flSend').onclick = () => filesDo('put'); $('#flTake').onclick = () => filesDo('take'); window.api.files({ do: 'cfg' }).then(flDraw);
    // Пакети за програмиране: отметка пред всеки, отгоре за всички; показва колко място ще заемат
    const stBoxes = () => [...document.querySelectorAll('#rnStBox .st-g input')], stSum = () => { const on = stBoxes().filter((x) => x.checked).map((x) => D.study.find((p) => p.key === x.value)); $('#rnStAll').checked = on.length > 0 && on.length === stBoxes().length; $('#rnStSum').textContent = T('rnStSum', { n: on.length, gb: on.reduce((a, p) => a + p.size, 0).toFixed(1) }); }; $('#rnStBox').onchange = (e) => { if (e.target.id === 'rnStAll') for (const x of stBoxes()) x.checked = e.target.checked; stSum(); }; stSum();
    $('#rnTo').onchange = (e) => { const g = e.target.value, all = e.target.checked; runPick[g] = all; refreshPick((p) => pickKind(p) === g); };
    const refreshPick = async (mine) => { for (const p of (await window.api.getRuns()).pcs) if (mine(p)) runPick.flip.delete(p.code); runSeen = ''; refreshRun(); };
    $('#rnTo').onclick = (e) => { const b = e.target.closest('[data-g]'); if (b) { const all = b.dataset.g === 'all'; runPick = pickOf({ office: all, home: all, admin: all }); runSeen = ''; refreshRun(); } };
    $('#rnPcs').onchange = (e) => { const c = e.target.value; if (!runPick.flip.delete(c)) runPick.flip.add(c); runSeen = ''; refreshRun(); };
    $('#rnGo').onclick = async () => {
      const S = (await window.api.getRuns()).pcs, keys = stBoxes().filter((x) => x.checked).map((x) => x.value), to = S.filter(runOn), grp = runGrp(S), w = $('#rnWhat').value, off = to.filter(p => !p.online).length, on = to.length - off;
      if (!to.length || (w === 'shutdown' && !on)) return uiConfirm(T(to.length ? 'rnOffNone' : 'rnNobody')); if (w === 'study' && !keys.length) return uiConfirm(T('rnStNone')); if (w === 'start' && runProg === 'Pupikes-AI') return toAi(); if (w === 'start' && !runProg) return uiConfirm(T('rnPrNone')); if (w === 'ai') return void runAct('run', { preset: 'aiask', group: grp, codes: to.map((p) => p.code) }); const what = w === 'start' ? '▶ ' + runProg : w === 'study' ? D.study.filter((p) => keys.includes(p.key)).map((p) => p.title).join(', ') : w === 'app' ? $('#rnApp').value.trim() : w === 'own' ? $('#rnTitle').value.trim() || $('#rnScript').value.trim().split('\n')[0].slice(0, 60) : $('#rnWhat').selectedOptions[0].textContent.replace(/^[\uE000-\uF8FF↻⏻]\s*/, '');
      if (!(await uiConfirm(w === 'shutdown' ? T('rnOffTo', { to: pcList(to.filter((p) => p.online)) }) : sureText(what, to)))) return;
      if (await runAct('run', { preset: w === 'own' ? null : w, keys, ...(w === 'start' && { apps: [runProg] }), app: $('#rnApp').value, title: $('#rnTitle').value, script: $('#rnScript').value, lang: $('#rnLang').value, as: $('#rnUser').checked ? 'user' : 'admin', free: $('#rnFree').checked, group: grp, codes: to.map((p) => p.code) })) { $('#rnApp').value = $('#rnTitle').value = $('#rnScript').value = ''; }
    };
    $('#rnFind').oninput = (e) => { runFind = e.target.value; clearTimeout(runFindT); runFindT = setTimeout(refreshRun, 150); }; $('#rnFindPc').onchange = (e) => { runFindPc = e.target.value; refreshRun(); };
    $('#rnList').onchange = async (e) => {
      const { f, ag, ac } = e.target.dataset; if (runAsk && (ag || ac)) { const on = e.target.checked, D = await window.api.getRuns(), r = D.runs.find((x) => x.id === runAsk.id); for (const c of ac ? [ac] : r ? askPcs(r, D).filter((p) => pickKind(p) === ag && !askBusy(askSt(r, p))).map((p) => p.code) : []) if (on) runAsk.on.add(c); else runAsk.on.delete(c); runSeen = ''; return refreshRun(); }
      if (f == null) return; fltSet(f, e.target.checked); runSeen = ''; refreshRun(); };
    $('#rnList').onclick = async (e) => {
      const b = e.target.closest('[data-do]'); if (!b) return; const id = Number(b.dataset.id), code = b.dataset.code;
      if (b.dataset.do === 'edit') { const r = (await window.api.getRuns()).runs.find(x => x.id === id); if (r) { $('#rnWhat').value = 'own'; show(); $('#rnTitle').value = r.title; $('#rnLang').value = r.lang; $('#rnScript').value = r.plain; $('#rnUser').checked = r.as === 'user'; $('#rnFree').checked = !!r.free; scrollTo(0, 0); } return; }
      if (b.dataset.do === 'clear') { const auto = !!b.dataset.auto; if (auto || await uiConfirm(T('rnClearSure'))) runAct('runClear', { auto }); return; }
      if (b.dataset.do === 'dropf') { const ids = b.dataset.ids.split(',').map(Number); if (await uiConfirm(T('rnFltSure', { n: ids.length }))) runAct('runDropMany', { ids }); return; }
      if (b.dataset.do === 'auto') { runAuto = !runAuto; runSeen = ''; return refreshRun(); }
      if (b.dataset.do === 'open') { if (!runOpen.delete(id)) runOpen.add(id); runSeen = ''; return refreshRun(); }
      if (b.dataset.do === 'copyall') { const D = await window.api.getRuns(), r = D.runs.find((x) => x.id === id); if (r) copyText(ansAll(r, D.pcs), b); return; }
      if (b.dataset.do === 'copyc' || b.dataset.do === 'copyo') { const r = (await window.api.getRuns()).runs.find((x) => x.id === id), t = r && r.to.find((x) => x.code === code); if (r) copyText(b.dataset.do === 'copyc' ? (r.own ? r.plain : r.script) : runTidy((t || {}).log || ''), b); return; }
      if (b.dataset.do === 'ask') { const D = await window.api.getRuns(), r = D.runs.find((x) => x.id === id); runAsk = r && !(runAsk && runAsk.id === id) ? { id, on: askOn(r, D) } : null; runSeen = ''; return refreshRun(); }
      if (b.dataset.do === 'askgo') { const D = await window.api.getRuns(), r = D.runs.find((x) => x.id === id), codes = r && runAsk ? askPcs(r, D).filter((p) => runAsk.on.has(p.code) && !askBusy(askSt(r, p))).map((p) => p.code) : []; if (!codes.length) return; runAsk = null; runSeen = ''; return void runAct('runAgain', { id, codes }); }
      if (b.dataset.do === 'good') { const r = (await window.api.getRuns()).runs.find((x) => x.id === id); if (r && await goodAsk({ do: 'save', name: r.title, lang: r.lang, as: r.as, script: r.plain })) { runSeen = ''; refreshRun(); } return; }      // влиза в „Инсталирай“ → „Добри команди“, списъкът е общ за всички компютри
      if (b.dataset.do === 'got') return void window.api.files({ do: 'open', id, code });
      runAct({ stop: 'runStop', drop: 'runDrop' }[b.dataset.do], { id, ...(code && { codes: [code] }) });
    };
  }
  drawAi(D.pcs); drawAsk(D.pcs); cpDraw(D); { const l = flTo(D.pcs), n = l.length, box = $('#flPcs'), seen = JSON.stringify([LANGCUR(), l.map((p) => [p.code, p.name, p.ai.info.disks, p.work && p.work.disk])]);
    if (box.dataset.seen !== seen && !box.contains(document.activeElement)) { box.dataset.seen = seen; box.innerHTML = l.map((p) => pcRow(p, '<label>' + esc(T('flDrive')) + ' <select data-code="' + esc(p.code) + '">' + p.ai.info.disks.map((d) => '<option value="' + esc(d[0]) + '"' + (p.work && d[0] === p.work.disk ? ' selected' : '') + '>' + esc(aiDisk(d, p.ai.info) + ' · ' + d[1] + ' GB') + '</option>').join('') + '</select></label> <span class="muted" dir="ltr">' + esc((p.work || {}).disk || '') + '\\Pupikes-AI</span>')).join('') || '<div class="muted">' + esc(T('flNoAi')) + '</div>'; }
    for (const [b, k] of [['#flSend', 'flSend'], ['#flTake', 'flTake']]) { $(b).textContent = T(k, { n }); $(b).disabled = !n || flBusy; } }
  const key = JSON.stringify([{ ...D, rev: 0, pcs: D.pcs.map((p) => [p.code, p.kind, p.name, p.online, p.admin, p.run, p.fresh]) }, [runPick.office, runPick.home, runPick.admin, ...runPick.flip], runAsk && [runAsk.id, ...runAsk.on], [...runOpen], runAuto, [...runFlt], runFind, runFindPc, LANGCUR()], noStep); if (key === runSeen) return runSteps(D); runSeen = key;
  const by = Object.fromEntries(D.pcs.map(p => [p.code, p])), pcName = (c) => (by[c] ? by[c].name : c), found = D.runs.filter((r) => findPass(r, pcName)), narrow = !!(runFlt.size || runFind.trim() || runFindPc); { const s = $('#rnFindPc'), h = '<option value="">' + esc(T('rnFindAll')) + '</option>' + D.pcs.map((p) => '<option value="' + esc(p.code) + '">' + esc(p.name) + '</option>').join(''); if (s.dataset.seen !== h) { s.dataset.seen = h; s.innerHTML = h; s.value = runFindPc; if (s.selectedIndex < 0) s.value = runFindPc = ''; } }
  const some = (k) => { const l = D.pcs.filter((p) => pickKind(p) === k), on = l.filter(runOn).length; return { n: l.length, on, all: l.length ? on === l.length : runPick[k] }; }, top = $('#rnList').scrollTop;
  putHtml($('#rnTo'), [['office', 'rnAllOffice'], ['home', 'rnAllHome']].map(([g, l]) => { const s = some(g); return '<label class="rn-all"><input type="checkbox" value="' + g + '"' + (s.all ? ' checked' : '') + ' data-some="' + (!s.all && s.on ? 1 : 0) + '"> ' + esc(T(l)) + ' (' + (s.on && !s.all ? s.on + '/' : '') + s.n + ')</label>'; }).join('') + [['all', T('rnAllMe') + ' (' + D.pcs.length + ')', D.pcs.every(runOn)], ['pick', T('rnPick'), !some('office').all && !some('home').all]].map(([g, l, on]) => '<button class="buy' + (on ? ' on' : ' ghost') + '" data-g="' + g + '">' + esc(l) + '</button>').join(''));
  for (const x of document.querySelectorAll('#rnTo input')) x.indeterminate = x.dataset.some === '1';      // избрани са само някои
  // Върти се, докато командата работи на включен компютър; щом свърши, изчезва и остава ✓ или ✗
  const SPIN = '<i class="spin"></i>', goes = (t) => ['sent', 'run'].includes(t.s) && !!(by[t.code] && by[t.code].online);
  const state = (p) => (!p.online ? T('stOffline') : p.run === 'need' ? '⚠ ' + T('rnsNeed') : p.run === 'old' ? '⚠ ' + T('rnOld') : '●');
  putHtml($('#rnPcs'), D.pcs.map(p => '<label class="rrow"><input type="checkbox" value="' + esc(p.code) + '"' + (runOn(p) ? ' checked' : '') + '> <b>' + esc(p.name) + '</b> <span class="muted">' + esc(p.code) + ' · ' + esc(T(p.kind === 'office' ? 'kOffice' : 'kHome')) + ' · ' + esc(state(p)) + (D.runs.some(r => r.to.some(t => t.code === p.code && goes(t))) ? ' <span class="going">' + SPIN + esc(T('rnsRun')) + '</span>' : '') + (p.fresh && p.fresh > Date.now() - 30 * 86400000 ? ' · ' + esc(T('rnFresh', { day: new Date(p.fresh).toLocaleDateString('bg-BG') })) : '') + '</span></label>').join('') || '<div class="muted">' + esc(T('rnNobody')) + '</div>');
  const ST = { wait: ['⏳', 'rnsWait'], sent: ['⏳', 'rnsRun'], run: ['▶', 'rnsRun'], done: ['✓', 'rnsDone'], reboot: ['✓', 'rnsReboot'], fail: ['✗', 'rnsFail'], refused: ['✗', 'rnsRefused'], need: ['⚠', 'rnsNeed'], stop: ['■', 'rnsStop'] };
  const btn = (d, id, label, code) => '<button class="mini" data-do="' + d + '" data-id="' + id + '"' + (code ? ' data-code="' + esc(code) + '"' : '') + '>' + esc(label) + '</button>';
  const step = (id, code) => '<span data-step="' + id + '" data-code="' + esc(code) + '">' + esc(T('rnsRun')) + '</span>';
  // Менюто на „Пусни на останалите“: всички офис, всички домашни и списъкът под тях
  const askHtml = (r) => {
    const l = askPcs(r, D), can = (p) => !askBusy(askSt(r, p)), on = l.filter((p) => can(p) && runAsk.on.has(p.code)), grp = (k) => l.filter((p) => pickKind(p) === k && can(p));
    const box = ([k, t]) => { const g = grp(k), m = g.filter((p) => runAsk.on.has(p.code)).length; return g.length ? '<label class="rn-all"><input type="checkbox" data-ag="' + k + '"' + (m === g.length ? ' checked' : '') + ' data-some="' + (m && m < g.length ? 1 : 0) + '"> ' + esc(T(t)) + ' (' + (m && m < g.length ? m + '/' : '') + g.length + ')</label>' : ''; };
    return '<div class="run-ask"><b>' + esc(T('rnAskTo')) + '</b><div class="run-g">' + [['office', 'rnAllOffice'], ['home', 'rnAllHome']].map(box).join('') + '</div><div class="run-al">' + l.map((p) => { const s = askSt(r, p), [i, k] = ST[s] || ['○', 'rnsNew']; return '<label class="rrow"><input type="checkbox" data-ac="' + esc(p.code) + '"' + (can(p) && runAsk.on.has(p.code) ? ' checked' : '') + (can(p) ? '' : ' disabled') + '> <b>' + esc(p.name) + '</b> <span class="muted">' + i + ' ' + esc(T(k)) + (p.online ? '' : ' · ' + esc(T('stOffline'))) + '</span></label>'; }).join('') + '</div><button class="buy p" data-do="askgo" data-id="' + r.id + '"' + (on.length ? '' : ' disabled') + '>▶ ' + esc(T('rnGoSel', { n: on.length })) + '</button> <button class="buy ghost" data-do="ask" data-id="' + r.id + '">' + esc(T('gdNo')) + '</button></div>';
  };
  const row = r => {
    const good = r.to.filter(t => t.s === 'done' || t.s === 'reboot').length, open = runOpen.has(r.id), wait = r.to.some(t => t.s === 'wait' || t.s === 'need'), going = r.to.some(t => t.s === 'sent' || t.s === 'run'), bad = r.to.some(t => t.s === 'fail' || t.s === 'refused'), live = r.to.some(goes), title = r.title === 'Restart' ? T('rnRestart') : r.title === 'Shutdown' ? T('rnOff') : pgName(r.title);
    const rest = r.missing.filter(c => !r.to.some(t => t.code === c));
    // Какво е изписала командата на другия компютър: вижда се веднага, без да се отваря редът
    const tidy = runTidy;
    const out = (t) => (getText(t.log) ? '' : t.log && t.log.trim() && r.title !== '📷' && !/^(\{"gpu"|APPS:)/.test(t.log) ? cpPre(tidy(t.log), ' class="out"', 'data-do="copyo" data-id="' + r.id + '" data-code="' + esc(t.code) + '"') : r.own && ['done', 'reboot', 'fail'].includes(t.s) ? '<div class="muted">' + esc(T('rnNoOut')) + '</div>' : ''), seen = r.to.filter(t => !['wait', 'sent', 'run', 'need', 'stop'].includes(t.s) && out(t));
    const came = window.parent.PHONE ? '' : r.to.filter(t => t.got).map(t => ' ' + btn('got', r.id, '📂 ' + T('wkOpen') + ' (' + t.got + ')', t.code)).join('');
    return '<div class="run-r cmd-r"><div><button class="mini" data-do="open" data-id="' + r.id + '">' + (open ? '▾' : '▸') + '</button> <b>' + esc(title) + '</b> <span class="muted">' + clock(r.at, true) + ' · ' + esc(r.group ? grpName(r.group) : r.to.map(t => by[t.code] ? by[t.code].name : t.code).join(', ')) + '</span> · ' + good + '/' + (r.to.length + rest.length) + ' ✓ ' + (live ? '<span class="going">' + SPIN + step(r.id, (r.to.find(t => goes(t) && getText(t.log)) || r.to.find(goes)).code) + '</span>' : bad ? '<span class="bad">✗ ' + esc(T('rnsFail')) + '</span>' : '') + ' ' + (!r.auto && askPcs(r, D).some((p) => !askBusy(askSt(r, p))) ? btn('ask', r.id, '▶ ' + (askRest(r, D).length ? T('rnRest', { n: askRest(r, D).length }) : T('rnAgn'))) : '') + ' ' + (wait ? btn('stop', r.id, T('rnStop')) : '') + ' ' + (r.own ? (r.saved ? '<span class="good">✓ ' + esc(T('gdIn')) + '</span>' : btn('good', r.id, '➕ ' + T('gdPut'))) + ' ' + btn('edit', r.id, '✎') : '') + ' ' + (going ? '' : btn('drop', r.id, T('aRemove'))) + came + '</div>' + (runAsk && runAsk.id === r.id ? askHtml(r) : '') +
      (!open && !r.auto ? '<div class="cpw"><button class="run-c" data-do="open" data-id="' + r.id + '">' + esc((r.plain && r.own ? r.plain : r.script).split('\n').map(x => x.trim()).find(Boolean) || '') + '</button><button class="mini cpb" data-do="copyc" data-id="' + r.id + '">📋 ' + esc(T('dkCopy')) + '</button></div>' : '') +
      (open ? cpPre(r.own ? r.plain : r.script, '', 'data-do="copyc" data-id="' + r.id + '"') : '') + ansBtn(r, 'data-do="copyall" data-id="' + r.id + '"') + (open ? r.to.map(t => { const [i, k] = ST[t.s] || ['', 'rnsWait']; return '<div class="rrow">' + (goes(t) ? SPIN : ['sent', 'run'].includes(t.s) ? '⏳' : i) + ' <b>' + esc(by[t.code] ? by[t.code].name : t.code) + '</b> — ' + (STEP.test(t.log) && ['sent', 'run'].includes(t.s) ? step(r.id, t.code) : esc(T(['sent', 'run'].includes(t.s) && !goes(t) ? 'rnsWait' : k)) + ' <span class="muted">' + clock(t.at, true) + '</span>') + ' ' + out(t) + '</div>'; }).join('') + rest.map(c => '<div class="rrow">○ <b>' + esc(by[c] ? by[c].name : c) + '</b> — ' + esc(T('rnsNew')) + '</div>').join('') : seen.map(t => '<div class="rrow">' + (ST[t.s] || [''])[0] + ' <b>' + esc(by[t.code] ? by[t.code].name : t.code) + '</b> <span class="muted">' + clock(t.at, true) + '</span>' + out(t) + '</div>').join('')) + '</div>';
  }, shut = (r) => !r.to.some(t => ['wait', 'need', 'sent', 'run'].includes(t.s)), wipe = (l, a) => (l.some(shut) ? ' <button class="mini" data-do="clear"' + (a ? ' data-auto="1"' : '') + '>🧹 ' + esc(T('rnClear')) + '</button>' : ''), seenRuns = found.filter(fltPass), mine = seenRuns.filter(r => !r.auto), auto = seenRuns.filter(r => r.auto), autoOn = runAuto || narrow;
  // С филтър се виждат и обновяванията: трие се точно това, което е на екрана
  const parts = D.runs.length ? [['flt', '<div class="run-r run-flt">' + [['', 'rnFltAll'], ['wait', 'rnFltWait'], ['bad', 'rnFltBad'], ['ok', 'rnFltOk'], ['auto', 'rnAuto']].map(([f, l]) => '<label class="rn-all"><input type="checkbox" data-f="' + f + '"' + ((f ? runFlt.has(f) : !runFlt.size) ? ' checked' : '') + '> ' + esc(T(l)) + ' (' + found.filter(RUN_FLT[f] || (() => true)).length + ')</label>').join('') + (narrow && seenRuns.length ? '<button class="mini danger" data-do="dropf" data-ids="' + seenRuns.map(r => r.id).join(',') + '">🗑 ' + esc(T('rnFltDrop', { n: seenRuns.length })) + '</button>' : '') + '</div>']] : []; if (D.runs.length && !seenRuns.length) parts.push(['none', '<div class="muted">' + esc(T('rnFltNone')) + '</div>']);
  // Командите на човека са отгоре, с първия си ред; обновяванията и другите автоматични — под една стрелка
  const rows = (l) => l.map((r) => ['r' + r.id, row(r)]); if (mine.length) parts.push(['mine', '<div class="run-r"><b>' + esc(T('rnMine')) + '</b> <span class="muted">(' + mine.length + ')</span>' + (narrow ? '' : wipe(mine)) + '</div>'], ...rows(mine)); if (auto.length) parts.push(['auto', '<div class="run-r">' + (narrow ? '' : '<button class="mini" data-do="auto">' + (runAuto ? '▾' : '▸') + '</button> ') + '<b>' + esc(T('rnAuto')) + '</b> <span class="muted">(' + auto.length + ')</span>' + (narrow ? '' : wipe(auto, 1)) + '</div>'], ...(autoOn ? rows(auto) : []));
  const al = $('#rnList .run-al'), at = al ? al.scrollTop : 0; if (!runPatch($('#rnList'), parts)) runSeen = ''; $('#rnList').scrollTop = top; if ($('#rnList .run-al')) $('#rnList .run-al').scrollTop = at; for (const x of document.querySelectorAll('#rnList [data-ag]')) x.indeterminate = x.dataset.some === '1'; runSteps(D);
}
async function showNew() { const v = await window.api.getNew(), b = $('#newver'); if (!b) return; b.style.display = v ? '' : 'none'; if (v) b.textContent = '⬆ ' + T('upNew', { v }); }
/* ── Менюто: всички услуги са наравно и винаги се виждат (курсовете са подменю на „Обучения“).
      Натискането само отваря раздела — второ натискане не го затваря. ── */
const VIEWS = { hall: ['rooms', '🖥', 'rmHall'], room3: ['rooms', '🛋', 'plRoom3'], ps5: ['rooms', '🎮', 'rmPs'], wash: ['rooms', '🧺', 'plLaundry'], printer: ['printer', '🖨', 'plPrinter'], courses: ['roster', '', 'bCourses'], service: ['service', '', 'svTab'] };
const viewName = (v) => (VIEWS[v][1] + ' ' + T(VIEWS[v][2]).replace(/\s*[(（].*$/, '')).trim();
let view = 'hall';
function renderMenu() { $('#menu').innerHTML = Object.keys(VIEWS).map(v => '<button class="buy" data-view="' + v + '">' + esc(viewName(v)) + '</button>').join(''); for (const b of document.querySelectorAll('[data-view]')) b.classList.toggle('on', b.dataset.view === view); }
function openView(v) {
  view = v; const id = VIEWS[v] ? VIEWS[v][0] : v; if (id === 'rooms') rmRoom = v;
  for (const x of document.querySelectorAll('.roster')) x.style.display = x.id === id ? 'block' : 'none';
  $('main').style.display = v === 'hall' ? '' : 'none'; renderMenu(); refreshOpenPanels(); scrollTo(0, 0);
}
let prHtml = '';
async function refreshPrinter() {
  const box = $('#printer'), D = await window.api.getPrinted(); if (!box || !D) return; const P = D.prices, k = ['copy', 'print', 'scan', 'color'], som = ' ' + T('unitSom');
  const h = '<div class="rtitle rooms-h"><b>' + esc(viewName('printer')) + '</b><button class="buy p">' + esc(T('bPay')) + '</button></div><table class="rooms-t print-t"><tr><th>' + esc(T('pyPages')) + '</th><th>1–20</th><th>21–100</th><th>100+</th></tr>' +
    k.map(x => '<tr><th>' + esc(plLabel(x)) + '</th><td>' + P[x].t20 + som + '</td><td>' + P[x].t100 + som + '</td><td>' + P[x].more + som + '</td></tr>').join('') + '</table>' +
    D.list.map(x => '<div class="rrow">' + clock(x.ts, true) + ' · <b>' + esc(x.name || '—') + '</b> · ' + x.amount + som + ' ✓</div>').join('');
  if (h !== prHtml || !box.firstChild) { prHtml = h; box.innerHTML = h; } box.onclick = async (e) => { if (e.target.closest('button')) { await payFor('printer'); refreshPrinter(); } };
}
// 📱 -admin на телефона: два QR кода (програмата и връзката) и списък на свързаните телефони
let phT = null, phSeen = '';
const phKey = (e) => { if (e.key === 'Escape' && $('#modal').style.display === 'none') { e.preventDefault(); closePhones(); } };
function closePhones() { clearInterval(phT); $('#phones').style.display = 'none'; $('#phBody').innerHTML = ''; document.removeEventListener('keydown', phKey, true); window.api.phones({ do: 'done' }); }
async function openPhones() {
  $('#phones').style.display = 'flex'; $('#phName').textContent = T('phBtn'); $('#phClose').textContent = T('shClose'); $('#phClose').onclick = closePhones; document.addEventListener('keydown', phKey, true); $('#phClose').focus();
  const qr = (t, scale) => '<div class="dk-qr">' + PSQR.svg(t, { ecl: 'M', scale, border: 4, light: '#ffffff', dark: '#000000' }) + '</div>', step = (h, p, body) => '<section class="ph-s"><h3>' + esc(T(h)) + '</h3><p>' + esc(T(p)) + '</p>' + body + '</section>';
  const fresh = async () => { const r = await window.api.phones({ do: 'pair' }); if (!r) return; $('#phMsg').textContent = r.net === 'on' ? '' : '⚠ ' + T('phNet'); $('#phBody').innerHTML = step('ph1', 'ph1h', r.app ? qr(r.app, 5) + '<small>' + esc(r.app) + '</small>' : '<p class="warn">⚠ ' + esc(T('phNoApp')) + '</p>') + step('ph2', 'ph2h', qr(r.code, 5)); };
  const draw = async () => {
    const r = await window.api.phones({ do: 'list' }); if (!r) return; const h = '<h3>' + esc(T('phAll')) + '</h3>' + (r.list.length ? r.list.map((p) => '<div class="rrow">📱 <b>' + esc(p.name) + '</b> · ' + (p.online ? '<span class="st free">● ' + esc(T('phOn')) + '</span>' : esc(new Date(p.seen).toLocaleString(LANGCUR()))) + ' <button class="mini danger" data-ph="' + esc(p.id) + '">' + esc(T('phDel')) + '</button></div>').join('') : '<div class="rrow muted">—</div>');
    if (h !== phSeen || !$('#phList').firstChild) { phSeen = h; $('#phList').innerHTML = h; } if (!r.waiting && $('#phones').style.display !== 'none') await fresh();      // кодът е използван → нов за следващия телефон
  };
  $('#phList').onclick = async (e) => { const b = e.target.closest('[data-ph]'); if (b && await uiConfirm(T('phDel') + '?')) { await window.api.phones({ do: 'remove', id: b.dataset.ph }); draw(); } };
  await fresh(); await draw(); clearInterval(phT); phT = setInterval(draw, 2000);
}
async function addPcFlow() {
  const r = await uiForm(T('bAddPc'), [{ key: 'kind', label: T('thType'), type: 'select', options: [{ value: 'office', label: T('kOffice') }, { value: 'home', label: T('kHome') }] }, { key: 'name', label: T('phName') }, { key: 'code', label: '🌐 ' + T('thCode') + ' (PK-…)' }]);
  if (!r) return; const a = await window.api.ask({ action: 'addComputer', kind: r.kind, name: r.name, code: r.code }); if (!a.ok) await uiConfirm(T('rmError') + ' ' + T('thCode') + ': ' + r.code);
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
  room3: 'plRoom3', evening: 'plEve', eveningTerrace: 'plEveTer', terrace: 'plTerrace', holidayEvening: 'plHolEve',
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
  const shown = Object.fromEntries(Object.entries(data.current).filter(([k]) => !LEARN || k === 'trainingPeriods' || k === 'appService'));
  box.innerHTML = '<div class="rtitle">' + T('plTitle') + ' <button class="mini" id="plSave">' + T('plSave') + '</button>' + (LEARN ? '' : ' <button class="mini" id="plFeast">📅 ' + T('ofFeast') + '</button>') + '</div>' + plNode(shown, []);
  $('#plSave').onclick = savePrices;
  if ($('#plFeast')) $('#plFeast').onclick = async () => {                 // Орозо Айт и Курман Айт: датите се обявяват всяка година
    const D = await window.api.getRooms({ from: rmDay0(), to: rmDay0() + 864e5 }), v = await uiPrompt(T('ofFeastHint'), D.feastDates.map(d => d.split('-').reverse().join('.')).join(', ')); if (v == null) return;
    const parts = v.split(/[,;\s]+/).filter(Boolean), out = parts.map(x => { const m = x.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/), k = m && m[3] + '-' + two(m[2]) + '-' + two(m[1]); return m && isoDay(new Date(Number(m[3]), m[2] - 1, Number(m[1]))) === k ? k : null; });
    if (out.includes(null)) return uiConfirm(T('ofFeastBad', { d: parts[out.indexOf(null)] })); await window.api.ask({ action: 'setFeasts', value: out });
  };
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

const IT_KEY = { install: 'plInstall', configure: 'plConfigure', time: 'itTime', reservation: 'itReservation', laundry: 'plLaundry', printer: 'plPrinter', pcService: 'plPcService', room3: 'itRoom3', ps5: 'rmPs', other: 'itOther', aiPlatform: 'plAiSetup' };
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
  if ((a.extra || []).length) h += '<div class="plgroup"><div class="plghead">' + T('xtLog') + '</div>' + a.extra.map(x => '<div class="rrow">' + clock(x.ts, true) + ' · <b>' + esc(x.name || '—') + '</b> · ' + (x.room ? T(ROOM_KEY[x.room]) : '№' + (x.slot || '—')) + ' · +' + x.min + ' min · ' + T(x.by === 'mod' ? 'acRoleMod' : 'stAdmin') + (x.reason ? ' · ' + esc(x.reason) : '') + '</div>').join('') + '</div>';
  box.innerHTML = h;
}

// Събрани отговори от обучението (v1 — само събиране/преглед; оценяването е стъпка 2).
const scoreOf = (a) => (a.score && a.score.percent != null ? ' · <b class="' + (a.score.percent >= 60 ? 'ok' : 'low') + '">' + a.score.right + '/' + a.score.total + ' = ' + a.score.percent + '%</b>' + (a.score.cpm != null ? ' · ' + a.score.cpm + ' ' + T('exCpm') + ', ' + a.score.acc + '%' : '') + (a.score.skipped ? ' · ' + T('exSkip') + ' ' + a.score.skipped : '') : '');
async function refreshAnswers() {
  const box = $('#answers'); if (box && box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;   // пише се оценка if (!box || !window.api || !window.api.getAnswers) return;
  const list = await window.api.getAnswers();
  const times = (window.api.getTrainTime && await window.api.getTrainTime()) || [];                   // времето за обучение го мерят клиентските програми
  let h = times.length ? '<div class="rtitle">⏱ ' + T('bCourses').replace(/^\W+/u, '') + '</div>' + times.slice(0, 60).map(t => '<div class="rrow">' + esc(t.date.split('-').reverse().join('.')) + ' · <b>' + esc(t.name) + '</b> · ' + esc(courseName(t.course)) + (t.no ? ' · ' + T('ansLesson') + ' #' + Number(t.no) : '') + ' · <b>' + Math.max(1, Math.round(t.sec / 60)) + ' ' + T('unitMin') + '</b></div>').join('') : '';
  // Напредък: по човек и курс — направени тестове, среден резултат, изпити.
  const by = {}; for (const a of list) if (a.score && a.score.percent != null) (by[(a.name || '—') + '|' + a.course] = by[(a.name || '—') + '|' + a.course] || []).push(a);
  if (Object.keys(by).length) h += '<div class="rtitle">📈 ' + T('exProgress') + '</div>' + Object.values(by).map(v => { const e = v.filter(a => a.exam); return '<div class="rrow"><b>' + esc(v[0].name || '—') + '</b> · ' + esc(courseName(v[0].course)) + ' · ' + T('exTests') + ' ' + v.length + ' · ' + T('exAvg') + ' <b>' + Math.round(v.reduce((s, a) => s + a.score.percent, 0) / v.length) + '%</b>' + (e.length ? ' · ' + T('exExams') + ': ' + e.map(a => (a.grade != null ? '★ ' + a.grade : a.score.percent + '%')).join(', ') : '') + '</div>'; }).join('');
  h += '<div class="rtitle">' + T('bAnswers') + '</div>';
  if (!list.length) { delete box.dataset.h; box.innerHTML = h + '<div class="rrow muted">' + T('ansNone') + '</div>'; return; }
  for (const a of list) {
    const when = new Date(a.ts).toLocaleString(LANGCUR());
    h += '<div class="rrow"><b>' + esc(a.code || '') + '</b>' +
      (a.name ? ' ' + esc(a.name) : '') + (a.course ? ' · ' + esc(courseName(a.course)) : '') +
      (a.lessonNo != null ? ' · ' + T('ansLesson') + ' #' + a.lessonNo : '') +
      (a.dateKey ? ' · ' + esc(a.dateKey) : '') +
      (a.exam ? ' · 🎓 ' + T('exExam') : '') + scoreOf(a) + ' <span class="muted">' + esc(when) + '</span>' +
      (a.score && a.score.wrong.length ? '<details data-w="' + Number(a.id) + '"' + (openW.has(String(a.id)) ? ' open' : '') + '><summary>' + T('exWrong') + ': ' + a.score.wrong.length + '</summary>' + a.score.wrong.map(w => '<div class="student">' + esc(w.q) + '<br>✗ ' + esc(w.v == null ? '—' : w.v) + '<br>✓ ' + esc(w.a) + '</div>').join('') + '</details>' : '') +
      (a.text ? '<div class="student">' + esc(a.text) + '</div>' : '') +
      (/^data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+$/.test(a.drawing || '') ? '<div><img src="' + a.drawing + '" style="max-width:220px;border-radius:6px;background:#fff;margin-top:4px"></div>' : '') +
      (/^data:audio\/webm;base64,[A-Za-z0-9+/=]+$/.test(a.audio || '') ? '<div><audio controls src="' + a.audio + '"></audio></div>' : '') +
      '<div>★ <input type="number" min="0" max="100" style="width:70px" data-g="' + Number(a.id) + '" value="' + (a.grade != null ? Number(a.grade) : '') + '" placeholder="0–100"> <input data-n="' + Number(a.id) + '" style="width:320px" value="' + esc(a.note || '') + '" placeholder="' + T('exNote') + '"> <button class="buy ghost" data-gs="' + Number(a.id) + '">' + T('exSave') + '</button></div>' +
      '</div>';
  }
  if (box.dataset.h === h) return; box.dataset.h = h;       // записът на глас да не спира при всяко опресняване
  box.innerHTML = h;
  box.querySelectorAll('details[data-w]').forEach(d => { d.ontoggle = () => { openW[d.open ? 'add' : 'delete'](d.dataset.w); }; });
  box.querySelectorAll('[data-gs]').forEach(b => { b.onclick = async () => { const id = b.dataset.gs, r = await window.api.ask({ action: 'gradeAnswer', id, value: box.querySelector('[data-g="' + id + '"]').value, text: box.querySelector('[data-n="' + id + '"]').value }); b.textContent = r && r.ok ? '✓' : '✗ 0–100'; }; });
}
const openW = new Set();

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
  if ($('#printer') && $('#printer').style.display !== 'none') refreshPrinter();
  if ($('#service') && $('#service').style.display !== 'none') refreshService();
  if ($('#acct').style.display !== 'none') refreshAcct();
  if ($('#answers') && $('#answers').style.display !== 'none') refreshAnswers();
  if ($('#ai') && $('#ai').style.display !== 'none') refreshAI();
  if ($('#run') && $('#run').style.display !== 'none') refreshRun();
}

async function init() {
  // Език: избор горе вдясно + превод на статичните текстове. Работи и без Electron.
  if (window.PLI18N) {
    window.onI18n = () => { if (!LEARN) renderMenu(); if (window.__lastList) renderClients(window.__lastList); refreshOpenPanels(); };
    window.PLI18N.mountPicker($('#langbox'));
    if (!LEARN) document.querySelector('[data-i18n=thCode]').dataset.i18n = 'thCodeClub';           // в клуба кодът прескача заключването и разрешава деинсталиране
    window.PLI18N.apply(window.PLI18N.cur());
  }
  if (!window.api) return;                     // статичен режим (без Electron)
  const info = await window.api.getInfo(); if (!info) return;
  if (!LEARN) { document.body.dataset.role = info.role; $('#who').textContent = T(info.role === 'mod' ? 'acRoleMod' : 'stAdmin'); $('#logout').onclick = () => window.api.logout(); $('#passes').onclick = passFlow; $('#ver').textContent = info.version || ''; $('#copies').onclick = backupFlow; $('#newver').onclick = async () => { const r = await window.api.installNew(); if (r && !r.ok) uiConfirm(T('rmError')); }; if (info.role === 'admin') { showNew(); setInterval(showNew, 60000); } document.body.addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) openView(b.dataset.view); }); }
  $('#srv').textContent = (info.ips[0] ? info.ips.join(', ') : 'localhost') + ':' + info.port;
  if (window.api.onNet) { const net = (s) => { $('#net').textContent = '· 🌐 ' + (s === 'on' ? '✓' : '✗'); $('#net').title = 'take.offbitch.com: ' + s; }; net(info.net); window.api.onNet(net); }   // връзката за домашните компютри
  renderClients(await window.api.getClients());
  window.api.onClients(renderClients);   // недеструктивен — не трие активно поле
  window.api.onServerError(msg => { $('#srv').textContent = T('errPrefix') + ' ' + msg; });
  const pb = $('#pay'); if (pb) pb.onclick = payFlow;
  const ab = $('#addPc'); if (ab) ab.onclick = addPcFlow; const pn = $('#phoneBtn'); if (pn) pn.onclick = openPhones;
  const bt = $('#buyTrain'); if (bt) bt.onclick = buyTrainFlow;
  const sr = $('#showRoster'); if (sr) sr.onclick = () => { const box = $('#roster'); box.style.display = box.style.display === 'none' ? 'block' : 'none'; refreshRoster(); };
  const ss = $('#showSched'); if (ss) ss.onclick = () => { const box = $('#sched'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshSched(); };
  const srm = $('#showRooms'); if (srm) srm.onclick = () => { const box = $('#rooms'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshRooms(); };
  const sp = $('#showPrices'); if (sp) sp.onclick = () => { const box = $('#prices'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshPrices(); };
  const sa = $('#showAcct'); if (sa) sa.onclick = () => { const box = $('#acct'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshAcct(); };
  const sn = $('#showAnswers'); if (sn) sn.onclick = () => { const box = $('#answers'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshAnswers(); };
  const sai = $('#showAI'); if (sai) sai.onclick = () => { const box = $('#ai'); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; if (show) refreshAI(); };
  if (!LEARN) openView('hall');
  setInterval(async () => {
    if (window.__paused) return;
    const list = await window.api.getClients(); if (!list) return; renderClients(list);   // недеструктивен
    refreshOpenPanels(true);
  }, 1000);
}
init();
