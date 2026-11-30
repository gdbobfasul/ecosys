/* Pupikes-Lock — КЛИЕНТСКИ АГЕНТ. Фон: връзка с мастера, устойчив брояч на платено време
 * (оцелява при рестарт/ток), заключване при изтичане, пазач на не-системни приложения. */
'use strict';
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, globalShortcut, nativeImage } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os'); const crypto = require('crypto');
let WebSocket = null; try { WebSocket = require('ws'); } catch {}
const MODEL = require('../shared/model.cjs');   // driveOf / diskFreeGB (проверка за място)
const { startBlocker } = require('./blocker.cjs');
const state = require('./state.cjs');
const { Session } = require('./session.cjs');
const { AgentLogic } = require('./agent-logic.cjs');
const SCH = require('../shared/schedule.cjs');
const CRS = require('../shared/courses.cjs');
let bridge = null; try { bridge = require('../shared/ai-install-bridge.cjs'); } catch {}
let updater = null; try { updater = require('../shared/update-check.cjs'); } catch {}

const DEV = !!process.env.PL_DEV;                      // мек режим: заключващите прозорци не са kiosk
const SAVE_EVERY_MS = 120000;                          // устойчив запис на всеки 2 минути
const cfgFile = () => path.join(app.getPath('userData'), 'client.json');
const logFile = () => path.join(app.getPath('userData'), 'client.log');
// Вграден rendezvous адрес (Р1 zero-touch): по подразбиране relay-ът на KCY сървъра → многото
// клиенти се включват БЕЗ ръчна настройка. Сменяемо в client.json (masterUrl), напр. LAN тест.
let cfg = { code: null, masterUrl: 'wss://take.offbitch.com/lock/', updateUrl: 'https://take.offbitch.com/lock/version.json', blocker: { enabled: true, mode: 'log' } };

function log(s) { try { fs.appendFileSync(logFile(), new Date().toISOString() + ' ' + s + '\n'); } catch {} }
function loadCfg() {
  try { cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(cfgFile(), 'utf8'))); } catch {}
  if (!cfg.code) { cfg.code = genCode(); saveCfg(); }   // УНИКАЛЕН НЕПРОМЕНИМ код
}
function saveCfg() { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg, null, 2)); } catch {} }
function genCode() { const b = crypto.randomBytes(5).toString('hex').toUpperCase(); return 'PK-' + b.slice(0, 4) + '-' + b.slice(4, 8); }

let ws = null, seq = null, session = null, timer = null, reconnectT = null;
let lockWins = [], lockKind = 'waiting', uiStatus = null, tray = null, tickCount = 0;
let agent = null, trainWin = null, lastWarnMin = null;
let lessonWin = null, presentedKey = null;     // авто-презентация по график (един път на урок/ден)

/* ---------- връзка с мастера ---------- */
function connect() {
  if (!WebSocket) { log('ws липсва'); return; }
  try { ws = new WebSocket(cfg.masterUrl); } catch { return scheduleReconnect(); }
  ws.on('open', () => { log('свързан към ' + cfg.masterUrl); refreshDisks(() => sendHello()); updateLock(); });
  ws.on('message', buf => { let m; try { m = JSON.parse(buf); } catch { return; } onMsg(m); });
  ws.on('close', () => { updateLock(); scheduleReconnect(); });
  ws.on('error', () => { try { ws.close(); } catch {} });
}
function scheduleReconnect() { clearTimeout(reconnectT); reconnectT = setTimeout(connect, 2500); }
function safeSend(m) { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); } catch {} }
let lastDisks = [];
// Докладва локалните дискове (буква, общо/свободно ГБ) — за ръчния режим и проверката за място.
function refreshDisks(cb) {
  try {
    const { exec } = require('child_process');
    const cmd = 'powershell -NoProfile -Command "Get-CimInstance Win32_LogicalDisk -Filter \\"DriveType=3\\" | Select-Object DeviceID,Size,FreeSpace | ConvertTo-Json -Compress"';
    exec(cmd, { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 }, (e, out) => {
      try { let j = JSON.parse(out); if (!Array.isArray(j)) j = [j]; lastDisks = j.map(d => ({ drive: String(d.DeviceID || ''), totalGB: Math.round((Number(d.Size) || 0) / 1073741824), freeGB: Math.round((Number(d.FreeSpace) || 0) / 1073741824) })); } catch {}
      if (cb) cb();
    });
  } catch { if (cb) cb(); }
}
// Записва легитимния (купен) ключ до приложението, за да е наличен за активиране. Никакви кейгени.
function writeLicense(appName, dir, key) {
  try {
    if (!key || !dir) return;
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, String(appName || 'app').replace(/[^\w.-]+/g, '_') + '.license.txt'), String(key));
    log('ключ записан за ' + appName);
  } catch (e) { log('ключ-запис грешка: ' + (e.message || e)); }
}
function sendHello() { const s = session.snapshot(); safeSend({ type: 'hello', code: cfg.code, host: os.hostname(), status: s.status, remainingSec: s.remainingSec, disks: lastDisks }); }
function report() { const s = session.snapshot(); safeSend({ type: 'status', code: cfg.code, seq, status: s.status, remainingSec: s.remainingSec, disks: lastDisks }); }

function onMsg(m) {
  switch (m.type) {
    case 'welcome':
    case 'rename':
      seq = m.seq; if (m.kind) agent.setAssign(m.kind, m.slot); updateLock(); evalLock(); break;
    case 'assign':
      agent.setAssign(m.kind, m.slot); log('тип: ' + m.kind + (m.slot ? ' #' + m.slot : '')); evalLock(); break;
    case 'grant':
      session.grant(m.hours); log('дадено време: ' + m.hours + 'ч'); break;
    case 'lock':
      session.lockNow(); log('заключено от мастера'); break;
    case 'unlock':
      session.masterUnlock(); log('отключено от мастера'); break;
    case 'reserve':
      agent.upsertReservation(m.reservation); log('резервация: ' + (m.reservation && m.reservation.name)); evalLock(); break;
    case 'enroll':
      agent.upsertEnrollment(m.enrollment); log('курсист: ' + (m.enrollment && m.enrollment.name)); evalLock(); break;
    case 'enroll-remove':
      agent.removeEnrollment(m.id); agent.clearCourseData(m.id); evalLock(); break;
    case 'course-data':
      agent.setCourseData(m);                 // курс+уроци+група+активна+запис
      cfg.courseData = { course: m.course, group: m.group, active: m.active, enrollment: m.enrollment };
      saveCfg();
      maybePresentLesson();
      break;
    case 'note':
      log('бележка (' + m.date + '): ' + m.text); break;
    case 'task':
      handleTask(m.task); break;
    case 'task-approved':
      runInstall(m.id, m.proposal, true, m.licenseKey); break;
    case 'task-rejected':
      agent.setTaskStatus(m.id, 'rejected'); log('задача ' + m.id + ' отказана'); evalLock(); break;
    case 'license':
      writeLicense(m.app, m.dir, m.licenseKey); break;
    case 'train-screen':
      showTraining(m); break;
  }
}

/* ---------- §3 решение за заключване (заменя чисто-времевото) ---------- */
function evalLock() {
  if (!agent || !session) return;
  agent.setSession(session.snapshot());
  const kind = agent.self.kind;
  // Заключваме САМО офис по §3 (Р5). Домашни/unassigned — НИКОГА. „unlocked" (ключ) не заключваме.
  if (kind === 'office' && session.status !== 'unlocked' && agent.shouldLock()) {
    showLock(session.status === 'expired' ? 'expired' : 'waiting');
  } else {
    hideLock();
  }
  // Предупреждение за предстояща поименна резервация (≤4ч) — и на клиента, и на сървъра.
  const w = agent.reservationWarning();
  if (w && w.minutesLeft <= 240) {
    if (lastWarnMin == null || lastWarnMin !== w.minutesLeft) { safeSend({ type: 'warn-reserve', minutesLeft: w.minutesLeft, name: w.name }); lastWarnMin = w.minutesLeft; }
    showNotice({ min: w.minutesLeft, name: w.name });
  } else { lastWarnMin = null; hideNotice(); }
  updateTray();
}

/* ---------- задачи ---------- */
// Клиентът НЕ ползва ИИ. ИИ-предложението (кой официален безплатен инсталатор) се прави на
// СЪРВЪРА; тук само маркираме машината заета, а изпълнението на одобрената команда е в runInstall.
function handleTask(task) {
  if (!task) return; agent.upsertTask(task); evalLock();
  // install само заема машината (заключване) и чака 'task-approved'. 'scan' = отделен антивирус скан.
  if (task.kind === 'scan') runScan(task);
}
// Отделно пускане на антивирус (Windows Defender) по заявка на оператора.
async function runScan(task) {
  if (!bridge || typeof bridge.scan !== 'function') { safeSend({ type: 'task-result', taskId: task.id, status: 'failed', log: 'няма скан-функция' }); return; }
  const target = (task.payload || {}).path || (task.payload || {}).dir || 'C:\\';
  log('антивирус скан: ' + target);
  try {
    const s = await bridge.scan(target);
    const threat = !!(s && s.threat);
    agent.setTaskStatus(task.id, threat ? 'failed' : 'done'); evalLock();
    safeSend({ type: 'task-result', taskId: task.id, ok: !threat, status: threat ? 'failed' : 'done', log: threat ? ('ЗАПЛАХА намерена: ' + (s.out || '')) : 'чисто' });
  } catch (e) { safeSend({ type: 'task-result', taskId: task.id, status: 'failed', log: String(e.message || e) }); }
}
async function runInstall(id, proposal, approved, licenseKey) {
  agent.setTaskStatus(id, 'approved'); evalLock();
  if (!bridge || !proposal) { safeSend({ type: 'task-result', taskId: id, status: 'failed', log: 'няма мост/предложение' }); return; }
  // Проверка за свободно място на целевия диск (папка по подр. D:).
  const drive = MODEL.driveOf(proposal.dir);
  if (drive) {
    const free = MODEL.diskFreeGB(lastDisks, drive); const minGB = proposal.minFreeGB || 2;
    if (free != null && free < minGB) { agent.setTaskStatus(id, 'failed'); evalLock(); safeSend({ type: 'task-result', taskId: id, status: 'failed', log: 'Недостатъчно място на ' + drive + ' (' + free + 'GB < ' + minGB + 'GB)' }); return; }
  }
  try {
    // bridge.apply сваля и изпълнява тихо (без ИИ). avScan=false изключва антивирус скана (по избор на оператора).
    const r = await bridge.apply(proposal, { approved, avScan: proposal.avScan !== false });
    agent.setTaskStatus(id, r.status); evalLock();
    if (r.ok && licenseKey) writeLicense(proposal.app, proposal.dir, licenseKey);  // легитимен ключ до приложението
    safeSend({ type: 'task-result', taskId: id, ok: r.ok, status: r.status, log: r.log || '' });
    log('инсталация ' + r.status);
  } catch (e) { safeSend({ type: 'task-result', taskId: id, status: 'failed', log: String(e.message || e) }); }
}

/* ---------- обучителен прозорец (ОБИКНОВЕН, не заключва) ---------- */
function showTraining(m) {
  if (!trainWin || trainWin.isDestroyed()) {
    trainWin = new BrowserWindow({
      width: 900, height: 640, title: 'Pupikes-Lock — Обучение', backgroundColor: '#0f1420',
      webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
    });
    trainWin.setMenuBarVisibility(false);
    trainWin.loadFile(path.join(__dirname, 'renderer', 'train.html'));
    trainWin.on('closed', () => { trainWin = null; });
    trainWin.webContents.on('did-finish-load', () => { try { trainWin.webContents.send('train-items', m); } catch {} });
  } else {
    try { trainWin.webContents.send('train-items', m); trainWin.show(); trainWin.focus(); } catch {}
  }
}

/* ---------- авто-презентация по график (не заключва) ---------- */
// Проверява: активна група (≥6) + сега е учебен час на моя курс + днес има урок + в платения период.
// Отваря презентацията веднъж на урок/ден. Ползва курс-данните, качени от сървъра (или кеша).
function maybePresentLesson() {
  const cd = agent && agent.courseData;
  if (!cd || !cd.active || !cd.enrollment || !cd.course || !cd.group) return;
  const now = (process.env.PL_NOW ? Number(process.env.PL_NOW) : Date.now());   // PL_NOW = тестова дата (ms)
  const blk = SCH.blockAt(SCH.DEFAULT_SCHEDULE, now, new Set());                 // учебен час ли е сега?
  if (!blk || blk.course !== cd.course.key) return;
  const dk = CRS.dateKey(new Date(now));
  if (!CRS.paidThrough(cd.enrollment, dk)) return;                               // извън платения период
  const lf = CRS.lessonForGroup(cd.course, cd.group, dk);                       // има ли урок днес?
  if (!lf) return;
  const key = dk + '#' + lf.no;
  if (presentedKey === key) return;                                             // вече показан този урок днес
  presentedKey = key;
  presentLesson(lf, cd);
}

function presentLesson(lf, cd) {
  const msg = {
    course: cd.course.key, courseTitle: cd.course.title, time: cd.course.time,
    groupStart: cd.enrollment.groupStart, date: lf.date, no: lf.no, kind: lf.kind,
    lesson: lf.lesson, homework: lf.homework,
  };
  log('авто-презентация: ' + cd.course.key + ' урок #' + lf.no + ' (' + lf.date + ')');
  if (!lessonWin || lessonWin.isDestroyed()) {
    lessonWin = new BrowserWindow({
      width: 1000, height: 700, title: 'Pupikes-Lock — Обучение', backgroundColor: '#0f1420',
      webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
    });
    lessonWin.setMenuBarVisibility(false);
    lessonWin.loadFile(path.join(__dirname, 'renderer', 'lesson.html'));
    lessonWin.on('closed', () => { lessonWin = null; });
    lessonWin.webContents.on('did-finish-load', () => { try { lessonWin.webContents.send('lesson-data', msg); } catch {} });
  } else {
    try { lessonWin.webContents.send('lesson-data', msg); lessonWin.show(); lessonWin.focus(); } catch {}
  }
}

/* ---------- лека лента-предупреждение (не заключва) ---------- */
let noticeWin = null;
function showNotice(data) {
  if (DEV) { log('[notice] ~' + data.min + ' мин — ' + data.name); return; }
  if (!noticeWin || noticeWin.isDestroyed()) {
    const d = screen.getPrimaryDisplay();
    noticeWin = new BrowserWindow({
      x: d.bounds.x + Math.round(d.bounds.width / 2) - 320, y: d.bounds.y + 12, width: 640, height: 56,
      frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, focusable: false, resizable: false,
      webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
    });
    try { noticeWin.setAlwaysOnTop(true, 'screen-saver'); } catch {}
    noticeWin.loadFile(path.join(__dirname, 'renderer', 'notice.html'));
    noticeWin.webContents.on('did-finish-load', () => { try { noticeWin.webContents.send('notice-text', data); } catch {} });
  } else { try { noticeWin.webContents.send('notice-text', data); noticeWin.showInactive(); } catch {} }
}
function hideNotice() { if (noticeWin && !noticeWin.isDestroyed()) { try { noticeWin.destroy(); } catch {} noticeWin = null; } }

/* ---------- авто-ъпдейт (§11) ---------- */
async function checkUpdate() {
  if (!updater) return;
  try {
    let ver = '0.0.0'; try { ver = require('../package.json').version; } catch {}
    const r = await updater.checkForUpdate(ver, { url: cfg.updateUrl });
    if (r.available) {
      log('нова версия ' + r.version + (r.url ? ' → ' + r.url : ''));
      showNotice('Налична е нова версия ' + r.version + ' — ще се приложи при следващ рестарт.');
    }
  } catch (e) { log('update check: ' + (e.message || e)); }
}

/* ---------- реакция на промяна в сесията ---------- */
function applySession(s) {
  if (s.status !== uiStatus) { uiStatus = s.status; report(); }  // веднага при смяна на състоянието
  evalLock();                                  // §3 решава дали/кога да заключи (само офис)
  updateLock();                                // оставащо време към екрана
}

/* ---------- заключващи прозорци (на всеки екран) ---------- */
function showLock(kind) {
  lockKind = kind;
  if (DEV && kind === 'waiting') return;       // мек режим: не заключваме при чакане
  if (lockWins.length) { updateLock(); focusLocks(); return; }
  for (const d of screen.getAllDisplays()) {
    const base = { backgroundColor: '#f7c6d0', webPreferences: { preload: path.join(__dirname, 'preload.cjs') } };
    const opts = DEV
      ? Object.assign({ width: 860, height: 560, title: 'Pupikes-Lock (DEV)' }, base)      // безопасен прозорец за тест
      : Object.assign({ x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
          frame: false, fullscreen: true, kiosk: true, alwaysOnTop: true, skipTaskbar: true,
          closable: false, minimizable: false, maximizable: false, resizable: false, movable: false }, base);
    const w = new BrowserWindow(opts);
    if (!DEV) { try { w.setAlwaysOnTop(true, 'screen-saver'); } catch {} try { w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch {} }
    w.loadFile(path.join(__dirname, 'renderer', 'lock.html'));
    w.on('close', e => { if (!app.__allowQuit && !DEV) e.preventDefault(); });
    if (!DEV) w.on('blur', () => { if (uiStatus === 'expired' || uiStatus === 'waiting') setTimeout(() => { try { w.show(); w.focus(); } catch {} }, 80); });
    w.webContents.on('did-finish-load', () => updateLock());
    lockWins.push(w);
    if (DEV) break;                            // в dev — само един прозорец
  }
  if (!DEV) registerLockShortcuts();
  focusLocks();
}
function hideLock() { unregisterLockShortcuts(); for (const w of lockWins) { try { w.destroy(); } catch {} } lockWins = []; }
function focusLocks() { for (const w of lockWins) { try { w.show(); w.focus(); if (w.moveTop) w.moveTop(); } catch {} } }
function updateLock() {
  const s = session ? session.snapshot() : { remainingSec: 0 };
  const payload = { kind: lockKind, seq, remainingSec: s.remainingSec, status: s.status, masterConnected: !!(ws && ws.readyState === 1) };
  for (const w of lockWins) { try { w.webContents.send('lock-state', payload); } catch {} }
}
function registerLockShortcuts() { for (const c of ['Alt+F4', 'CommandOrControl+W', 'CommandOrControl+Shift+Esc', 'CommandOrControl+Esc', 'Super', 'Alt+Tab']) { try { globalShortcut.register(c, () => {}); } catch {} } }
function unregisterLockShortcuts() { try { globalShortcut.unregisterAll(); } catch {} }

/* ---------- трей ---------- */
function updateTray() {
  if (!tray) return;
  const s = session ? session.status : '—';
  const txt = { waiting: 'чака активиране', active: 'активен', expired: 'ЗАКЛЮЧЕН', unlocked: 'отключен' }[s] || s;
  tray.setToolTip('Pupikes-Lock агент · ' + txt + (seq != null ? ' · №' + seq : ''));
}
function createTray() {
  const img = nativeImage.createFromDataURL('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAOUlEQVR42mNgGAWjYBSMglEwCkbBKBgFo2AUjIJRMApGwSgYBaNgFIyCUTAKRsEoGAWjYBQMAwAAG4wAAUjH6TkAAAAASUVORK5CYII=');
  tray = new Tray(img);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Pupikes-Lock агент', enabled: false },
    { type: 'separator' },
    { label: 'Изход (оператор)', click: () => { app.__allowQuit = true; app.quit(); } },
  ]));
  updateTray();
}

/* ---------- IPC от заключващия екран ---------- */
ipcMain.on('try-key', (ev, entered) => {
  const ok = session.codeUnlock(entered, cfg.code);
  if (ok) log('отключено с ключ');
  ev.reply('key-result', ok);
});

/* ---------- IPC от обучителния прозорец (отговор + рисунка) ---------- */
ipcMain.on('train-answer', (_ev, p) => {
  p = p || {};
  safeSend({ type: 'train-answer', taskId: p.taskId || null, text: p.text || '', drawing: p.drawing || null,
    course: p.course || null, groupStart: p.groupStart || null, dateKey: p.dateKey || null, lessonNo: (p.lessonNo != null ? p.lessonNo : null) });
  log('отговор от обучаван изпратен');
});

/* ---------- старт ---------- */
if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.whenReady().then(() => {
    loadCfg();
    agent = new AgentLogic(cfg.code);           // клиентска §3 логика (тип/слот/резервации/задачи)
    if (cfg.courseData) try { agent.setCourseData(cfg.courseData); } catch {}   // кеширан курс (офлайн)
    state.init(app.getPath('userData'));
    session = new Session({ onChange: applySession });

    try { app.setLoginItemSettings({ openAtLogin: true }); } catch {}
    createTray();

    session.restore();                          // ← рестарт/ток: продължаваме с оставащото време
    timer = setInterval(() => {
      session.tick();
      evalLock();                                // §3 преоценка всяка секунда (изтичане/резервации)
      if (++tickCount % 10 === 0) maybePresentLesson();   // авто-презентация по график (на 10с)
      if (tickCount % 15 === 0) report();        // статус към мастера на всеки 15с
      if (tickCount % Math.round(SAVE_EVERY_MS / 1000) === 0) session.save();  // устойчив запис на 2 мин
    }, 1000);
    setInterval(() => session.save(), SAVE_EVERY_MS);   // запазваме и когато не брои (expired/waiting)

    refreshDisks(); setInterval(refreshDisks, 5 * 60 * 1000);   // дискове: при старт + на 5 мин
    connect();
    // Авто-ъпдейт (§11): проверка при старт (след 8с) и веднъж седмично.
    setTimeout(checkUpdate, 8000);
    setInterval(checkUpdate, 7 * 24 * 3600 * 1000);
    startBlocker(Object.assign({ log }, cfg.blocker));
    log('агент стартиран · код ' + cfg.code + ' · възстановено състояние: ' + session.status + ' / ' + session.remainingSec + 'с');
  });
  app.on('before-quit', () => { try { if (session) session.save(); } catch {} });
  app.on('window-all-closed', () => { /* остава във фон */ });
}
