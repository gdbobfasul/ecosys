/* Pupikes-Club-Manager — КЛИЕНТСКИ АГЕНТ. Фон: връзка с мастера, устойчив брояч на платено време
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
let bridge = null; try { bridge = require('../shared/ai-install-bridge.cjs'); } catch {}
const G = require('../shared/guard.cjs'), LAN = require('../shared/lan.cjs'), { ask, say, useLang } = require('../shared/ask.cjs'), TX = require('../shared/texts.cjs');
const updater = require('../shared/pupikes-updater/pupikes-updater.cjs');   // пуска го launch.cjs
global.__plBusy = () => (!!session && session.status === 'active') || (!!learn && learn.busy()) || (!!runs && runs.busy());

const HOME = global.__plClub === 'home', NAME = app.getName();   // домашната програма никога не заключва, каквото и да дойде отвън
const DEV = !!process.env.PL_DEV;                      // мек режим: заключващите прозорци не са kiosk
const SAVE_EVERY_MS = 120000;                          // устойчив запис на всеки 2 минути
const cfgFile = () => path.join(app.getPath('userData'), 'client.json');
const logFile = () => path.join(app.getPath('userData'), 'client.log');
function trimLog() { try { if (fs.statSync(logFile()).size > 2e6) fs.renameSync(logFile(), logFile().replace(/\.log$/, '-old.log')); } catch {} }      // веднъж при пускане; пази се само предишният
// Администраторът се намира сам в мрежата на клуба (shared/lan.cjs). Ръчен адрес: masterUrl в client.json.
// Докато още не е намерен нито веднъж — връзка със сървъра в интернет, но търсенето продължава.
const RELAY = (!app.isPackaged && process.env.PL_RELAY) || G.RELAY;
let cfg = { code: null, masterUrl: null, pair: null, lastUrl: null, blocker: { enabled: true, mode: 'log' } };

function log(s) { try { fs.appendFileSync(logFile(), new Date().toISOString() + ' ' + s + '\n'); } catch {} }
function loadCfg() {
  try { cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(cfgFile(), 'utf8'))); } catch {}
  if (cfg.masterUrl === RELAY) cfg.masterUrl = null;      // стара настройка по подразбиране
  if (!cfg.code) { cfg.code = genCode(); saveCfg(); }   // УНИКАЛЕН НЕПРОМЕНИМ код
}
// Езикът: избира се от дроп-дауна на заключения екран, от всяко прозорче или от иконата до часовника; важи навсякъде и се помни.
const lang = () => TX.norm(cfg.lang || app.getLocale()), T = (k, p) => TX.T(lang(), k, p);
function setLang(c) {
  if (!TX.NAMES[c]) return; cfg.lang = c; saveCfg(); if (trayMenu) trayMenu(); updateTray();
  for (const w of [...lockWins, noticeWin]) try { if (w && !w.isDestroyed()) w.webContents.send('lang', c); } catch {}
  drawWatch();
}
useLang({ get: () => cfg.lang, set: setLang }); ipcMain.on('set-lang', (_e, c) => setLang(c));
let trayMenu = null;
function saveCfg() { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg, null, 2)); } catch {} }
function genCode() { const b = crypto.randomBytes(5).toString('hex').toUpperCase(); return 'PK-' + b.slice(0, 4) + '-' + b.slice(4, 8); }

let ws = null, seq = null, session = null, timer = null, reconnectT = null;
let lockWins = [], lockKind = 'waiting', uiStatus = null, tray = null, tickCount = 0;
let agent = null, lastWarnMin = null, learn = null, runs = null, shots = null, programs = null, desk = null, watch = null, watchWin = null, work = null;

/* ---------- връзка с мастера ---------- */
let curUrl = null, netBad = false, hush = null;      // netBad: последният опит през сървъра не успя
async function connect() {
  if (!WebSocket) { log('ws липсва'); return; }
  // Администраторът обикновено е в друга мрежа: и домашните, и офис компютрите го намират през сървъра (relay/hub.cjs). Старият адрес е резерва, ако сървърът не отговори.
  let url = cfg.masterUrl || await LAN.find({ pair: cfg.pair });
  if (!url) { if (HOME || !cfg.pair || !cfg.lastUrl) url = RELAY; else { url = netBad ? cfg.lastUrl : RELAY; netBad = url === RELAY; } }
  try { ws = new WebSocket(url, { handshakeTimeout: 6000 }); curUrl = url; } catch { return scheduleReconnect(); }
  // Hello тръгва най-късно след 3 секунди (при натоварен компютър питането за дисковете се бави), и едва от него се чакат 30 секунди отговор.
  // Мълчи ли сървърът, се опитва старият адрес и веднага пак сървърът: досега го избягваше 10 минути и обновеният компютър стоеше офлайн.
  ws.on('open', () => { const me = ws; let said = false; if (url !== RELAY) lostAt = 0; log('свързан към ' + url);
    const hi = () => { if (said || me !== ws || me.readyState !== 1) return; said = true; sendHello(); if (url === RELAY) { clearTimeout(hush); hush = setTimeout(() => { log('сървърът не отговаря'); try { me.close(); } catch {} }, 30000); } };
    refreshDisks(hi); setTimeout(hi, 3000); updateLock(); });
  ws.on('message', buf => { let m; try { m = JSON.parse(buf); } catch { return; } onMsg(m); });
  ws.on('close', () => { clearTimeout(hush); if (learn) learn.online(false); if (shots) shots.online(false); updateLock(); scheduleReconnect(); });
  ws.on('error', () => { try { ws.close(); } catch {} });
}
// Закачен за сървъра в интернет, а администраторът се появи в мрежата → минава при него.
async function lookForClub() { if (curUrl === RELAY && ws && ws.readyState === 1 && await LAN.find({ pair: cfg.pair }) && curUrl === RELAY) ws.close(); }
let deniedAt = 0, lostAt = 0, strayAt = 0;
function scheduleReconnect() { clearTimeout(reconnectT); lostAt = lostAt || Date.now(); lookAway(); reconnectT = setTimeout(connect, Date.now() - deniedAt < 5000 ? 60000 : 2500); }
// Компютър от залата, който 10 минути не намира клуба, пита сървъра дали още е в мрежата му. Изнесен ли е — собственикът получава писмо.
async function lookAway() {
  if (HOME || global.__plClub !== 'office' || !cfg.pair || Date.now() - lostAt < 600000 || Date.now() - strayAt < 6 * 3600000) return; strayAt = Date.now();
  const r = await G.askHub(RELAY, { what: 'office', code: cfg.code, ...G.machine() }); if (!r) { strayAt = Date.now() - 6 * 3600000 + 600000; return; }
  if (r.result !== 'foreign') return r.close(); log('извън мрежата на клуба'); foreign('blocked', (text) => r.contact(text));
}
// Отказан компютър: екранът пита веднъж; данните се пращат и ако връзката междувременно е сменена.
let contactText = null, asking = false;
function foreign(show, send) {
  if (contactText) { const t = contactText; contactText = null; return void send(t); } if (asking) return; asking = true;
  ask(show, () => true).then((t) => { if (t && /:\s*\S/.test(t)) { contactText = t; send(t); } });
}
function safeSend(m) { try { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } } catch {} return false; }
let lastDisks = [], backups = null;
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
// Офис компютър през интернет се представя с ключа от първото свързване; без ключ чака администраторът да впише кода му.
const netHello = () => (HOME || curUrl !== RELAY ? { type: 'hello', pair: curUrl === RELAY ? undefined : !!cfg.pair } : { type: 'office-net', pair: !!cfg.pair, net: cfg.pair ? { id: cfg.pair.id } : undefined });
function sendHello() { const s = session.snapshot(); safeSend({ learn: 1, v: app.getVersion(), code: cfg.code, want: global.__plClub || undefined, host: os.hostname(), macs: G.machine().macs, status: s.status, remainingSec: s.remainingSec, disks: lastDisks, run: canRun(), ...netHello() }); }
function report() { const s = session.snapshot(); safeSend({ type: 'status', code: cfg.code, seq, status: s.status, remainingSec: s.remainingSec, disks: lastDisks }); }

// Типът се помни: и без мрежа след рестарт офис компютърът пак се заключва.
function setKind(kind, slot) { agent.setAssign(kind, slot); cfg.assign = { kind, slot }; saveCfg(); }
function onMsg(m) {
  if (curUrl === RELAY && ['away', 'prove', 'welcome', 'denied'].includes(m.type)) { clearTimeout(hush); netBad = false; if (m.type !== 'denied') lostAt = 0; }
  if (m.type === 'prove') { if (!HOME && cfg.pair && curUrl === RELAY) safeSend({ type: 'proof', sig: LAN.proof(cfg.pair.key, String(m.nonce), cfg.code) }); return; }
  if (m.type === 'programs-ask') { if (programs) programs.report(); return; }
  if (learn && learn.onMsg(m)) return; if (runs && runs.onMsg(m)) return; if (shots && shots.onMsg(m)) return;
  switch (m.type) {
    case 'away': if (learn) learn.online(false); if (shots) shots.online(false); break;             // програмата на администратора в момента не е пусната
    case 'kicked':                                                   // курсистът е влязъл от друг компютър → тук излиза
      if (learn) learn.loggedOut(m.reason === 'freed' ? 'freed' : 'other'); break;
    case 'home-bound':                                               // чии пароли деинсталират тази програма (само отпечатък)
      cfg.owners = Array.isArray(m.list) ? m.list.slice(0, 20) : []; saveCfg(); break;
    case 'denied':                                                   // чужда мрежа или втори домашен компютър: честен отказ + данни за контакт
      if (m.reason === 'foreign') { deniedAt = Date.now(); foreign('blocked', (text) => safeSend({ type: 'contact', text })); }
      if (m.reason === 'reinstall') { asking = false; foreign('reinstall', (text) => { contactText = null; safeSend({ type: 'contact', text }); }); } break;
    case 'welcome':
      if (learn) learn.online(true); if (m.guest) break;            // клубът още не познава този домашен компютър: чака вход на курсист или кода му
      runs.online(); shots.online(true); programs.report(); if (work) work.online(); desk.online(); safeSend({ type: 'run-ready', run: canRun() });      // мостът пази старото hello: режимът вкъщи се казва наново
      if (curUrl !== RELAY && !cfg.masterUrl) {
        if (m.pair && m.pair.id && m.pair.key) { cfg.pair = m.pair; tell(T(HOME ? 'linkHome' : 'linkOffice')); }
        if (cfg.pair && cfg.lastUrl !== curUrl) cfg.lastUrl = curUrl;
        saveCfg();
      } else if (!HOME && m.pair && m.pair.id && m.pair.key) { cfg.pair = m.pair; saveCfg(); tell(T('linkOffice')); }      // приет от администратора през интернет
      // надолу: общо с rename
    case 'rename':
      seq = m.seq; if (m.kind) setKind(m.kind, m.slot); updateLock(); evalLock(); break;
    case 'assign':
      setKind(m.kind, m.slot); log('тип: ' + m.kind + (m.slot ? ' #' + m.slot : '')); evalLock(); break;
    case 'grant':
      session.grant(m.hours, m); log((m.add ? 'добавено' : 'дадено') + ' време: ' + m.hours + 'ч'); break;
    case 'extend':
      session.extend(m.sec); log('добавено време: ' + Math.round(m.sec / 60) + ' мин'); break;
    case 'lock':
      session.lockNow(); log('заключено от мастера'); break;
    case 'unlock':
      session.masterUnlock(); log('отключено от мастера'); break;
    case 'reservations':
      agent.setReservations(m.list); evalLock(); break;
    case 'reserve':
      agent.upsertReservation(m.reservation); log('резервация: ' + (m.reservation && m.reservation.name)); evalLock(); break;
    case 'enroll':
      agent.upsertEnrollment(m.enrollment); log('курсист: ' + (m.enrollment && m.enrollment.name)); evalLock(); break;
    case 'enroll-remove':
      agent.removeEnrollment(m.id); evalLock(); break;
    case 'note':
      log('бележка (' + m.date + '): ' + m.text); break;
    case 'task':
      handleTask(m.task); break;
    case 'task-approved':
      // Инсталира Pupikes-Install-n-Learn (winget/choco); файл от адрес или торент, само в залата, още ги прави клиентът.
      if (HOME || ['winget', 'choco'].includes((m.proposal || {}).method)) { agent.setTaskStatus(m.id, 'approved'); evalLock(); learn.install(m); } else runInstall(m.id, m.proposal, true, m.licenseKey, m.sig); break;
    case 'task-rejected':
      agent.setTaskStatus(m.id, 'rejected'); log('задача ' + m.id + ' отказана'); evalLock(); break;
    case 'backup-put': case 'backup-get': case 'backup-list':      // само в залата
      if (!HOME) safeSend((backups = backups || require('./backup-store.cjs')())(m)); break;
    case 'license':
      writeLicense(m.app, m.dir, m.licenseKey); break;
  }
}

/* ---------- §3 решение за заключване (заменя чисто-времевото) ---------- */
function evalLock() {
  if (!agent || !session) return;
  agent.setSession(session.snapshot());
  const kind = agent.self.kind;
  // Заключваме САМО офис по §3 (Р5). Домашни/unassigned — НИКОГА. „unlocked" (ключ) не заключваме.
  if (!HOME && kind === 'office' && session.status !== 'unlocked' && agent.shouldLock()) {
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
    const r = bridge.verdict(s); agent.setTaskStatus(task.id, r.status); evalLock();
    safeSend({ type: 'task-result', taskId: task.id, ...r });
  } catch (e) { safeSend({ type: 'task-result', taskId: task.id, status: 'failed', log: String(e.message || e) }); }
}
const PUB = (!app.isPackaged && process.env.PL_PUB) || require('../shared/club-key.json').pub;
async function runInstall(id, proposal, approved, licenseKey, sig) {
  if (!require('../shared/seal.cjs').jobOk(PUB, cfg.code, { id, proposal, sig })) { log('инсталация без подпис от клуба — отказана'); agent.setTaskStatus(id, 'rejected'); safeSend({ type: 'task-result', taskId: id, status: 'rejected', log: 'няма подпис от клуба' }); return; }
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
    noticeWin.loadFile(path.join(__dirname, 'renderer', 'notice.html'), { query: { lang: lang() } });
    noticeWin.webContents.on('did-finish-load', () => { try { noticeWin.webContents.send('notice-text', data); } catch {} });
  } else { try { noticeWin.webContents.send('notice-text', data); noticeWin.showInactive(); } catch {} }
}
function hideNotice() { if (noticeWin && !noticeWin.isDestroyed()) { try { noticeWin.destroy(); } catch {} noticeWin = null; } }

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
      ? Object.assign({ width: 860, height: 560, title: NAME + ' (DEV)' }, base)      // безопасен прозорец за тест
      : Object.assign({ x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
          frame: false, fullscreen: true, kiosk: true, alwaysOnTop: true, skipTaskbar: true,
          closable: false, minimizable: false, maximizable: false, resizable: false, movable: false }, base);
    const w = new BrowserWindow(opts);
    if (!DEV) { try { w.setAlwaysOnTop(true, 'screen-saver'); } catch {} try { w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch {} }
    w.loadFile(path.join(__dirname, 'renderer', 'lock.html'), { query: { lang: lang() } });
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
const LOCK_KEYS = ['Alt+F4', 'CommandOrControl+W', 'CommandOrControl+Shift+Esc', 'CommandOrControl+Esc', 'Super', 'Alt+Tab'];   // само тези: клавишите за скрийншот остават
function registerLockShortcuts() { for (const c of LOCK_KEYS) { try { globalShortcut.register(c, () => {}); } catch {} } }
function unregisterLockShortcuts() { for (const c of LOCK_KEYS) { try { globalShortcut.unregister(c); } catch {} } }

/* ---------- трей ---------- */
function updateTray() {
  if (!tray) return;
  const s = session ? session.status : '—';
  const txt = TX.KEYS.includes(s) ? T(s) : s;
  tray.setToolTip(NAME + ' · ' + txt + (seq != null ? ' · №' + seq : ''));
}
function tell(text) { try { if (tray) tray.displayBalloon({ title: NAME, content: text }); } catch {} }
// Компютър на клуба се спира само с уникалния си код (вижда се при администратора); преди да е „офис" — свободно.
let codeFails = 0, codeWait = 0;
async function exitAsk() {
  if (!HOME && agent && agent.self.kind === 'office' && await ask('code', (v) => {
    if (Date.now() < codeWait) return false;
    if (v.trim().toUpperCase() === cfg.code.toUpperCase()) { codeFails = 0; return true; }
    if (++codeFails >= 5) { codeFails = 0; codeWait = Date.now() + 60000; } return false;
  }) == null) return;
  log('изход от оператора'); app.__allowQuit = true; app.quit();
}
// Програмата в залата няма прозорец. Това се показва при първото пускане и при натискане на бутона ѝ в Pupikes-Manager.
let hello = false;
async function sayRunning() {
  if (hello || lockWins.length) return; hello = true;
  try { await say(['run', { name: NAME, v: app.getVersion() }], ['back', ws && ws.readyState === 1 && seq != null ? ['on', { n: seq }] : 'off', 'shot']); } finally { hello = false; }
}
async function allowRuns() { const ok = await runs.setup(); tell(T(ok ? 'allowOk' : 'allowNo')); safeSend({ type: 'run-ready', run: canRun() }); }
const canRun = () => ({ ...runs.can(), ...(watch && { watch: watch.until() }) });
/* Домашен компютър: разрешение за команди, инсталации, скрийншоти и Desk („Инсталация и наблюдение“, watch.cjs). Иска се веднъж, при пускане
   след инсталиране, и важи 1 седмица; „Да“ на Windows също е веднъж. Докато важи, нищо не пита. Изтече ли, пак един въпрос за следващата седмица. */
let offering = false;
async function offerWatch(byHand) {
  if (!HOME || offering || watch.until() || (!byHand && cfg.watchNever)) return; offering = true;
  try {
    const r = await say('watchMenu', ['watchWhat', 'watchEnd', 'watchWin'], ['watchYes', 'watchNo', ...(byHand ? [] : ['watchNever'])]);
    if (r === '2') { cfg.watchNever = true; saveCfg(); } if (r !== '0') return; delete cfg.watchNever;
    const until = watch.start(); if (app.isPackaged && !DEV) await runs.setup(until).catch(() => {});
    if (!watch.until()) return; safeSend({ type: 'run-ready', run: canRun() });
  } finally { offering = false; }
}
function drawWatch() {
  if (!watchWin || watchWin.isDestroyed()) return; const d = new Date(watch.until()), z = (n) => String(n).padStart(2, '0');
  watchWin.webContents.send('watch-text', { lang: lang(), text: T('watchBar', { time: z(d.getDate()) + '.' + z(d.getMonth() + 1) + '. ' + z(d.getHours()) + ':' + z(d.getMinutes()) }), stop: T('watchStop') });
}
function watchChanged(until) {
  if (learn) learn.watch(until); if (desk && !until) desk.stop(); if (runs) safeSend({ type: 'run-ready', run: canRun() }); if (trayMenu) trayMenu();
  if (!until) { const w = watchWin; watchWin = null; if (w && !w.isDestroyed()) w.destroy(); return; }
  if (watchWin) return drawWatch(); const a = screen.getPrimaryDisplay().workArea, width = Math.min(620, a.width);
  const w = watchWin = new BrowserWindow({ x: a.x + Math.round((a.width - width) / 2), y: a.y, width, height: 44, frame: false, resizable: false, minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true, show: false, backgroundColor: '#8c2f39', webPreferences: { preload: path.join(__dirname, 'watch-preload.cjs'), contextIsolation: true, sandbox: true } });
  w.setAlwaysOnTop(true, 'screen-saver'); w.loadFile(path.join(__dirname, 'renderer', 'watch.html')); w.webContents.on('did-finish-load', () => { drawWatch(); w.showInactive(); });
  w.on('closed', () => { if (watchWin === w) { watchWin = null; if (!app.isQuitting && !quitting) watch.stop(); } });      // затворена лента = спрян режим: без нея не се наблюдава
}
let quitting = false; app.on('before-quit', () => { quitting = true; }); ipcMain.on('watch-stop', () => { if (watch) watch.stop(); });
// Менюто за ъпдейт е общо за всички програми и е само на български: тук надписите му се сменят с преведените.
function updateItem(menu) {
  const u = updater.trayItem(menu), modes = ['half', 'daily', 'weekly', 'monthly', 'off'], X = updater._test; u.label = T('up.title');
  u.submenu.forEach((x, i) => { if (x.type === 'radio') x.label = T('up.' + modes[i]); else if (x.enabled === false && !x.click) x.label = T('up.managed'); else if (x.click) { x.label = T('up.check'); x.click = async () => {
    const ok = await X.check(), v = X.info().version, ready = ok && X.st.status === 'ready';
    const r = await say(TX.all(() => NAME), [ready ? TX.all((W) => W('up.ready') + ' ' + X.st.latest) : ok ? TX.all((W) => W('up.latest') + ' (' + v + ')') : 'up.error'], ready ? ['up.install', 'up.later'] : undefined);
    if (ready && r === '0') { tell(NAME + ': ' + T('up.downloading') + ' ' + X.st.latest); if (await X.install() === false) tell(T('up.error')); }
  }; } });
  return u;
}
// Команда от -admin да се обнови самата тази програма: тегли, отговаря „стана“ и чак тогава излиза, за да се смени. Започнало платено време се изчаква.
async function updateSelf() {
  const X = updater._test, busy = () => /^(checking|downloading|installing)$/.test(X.st.status);
  for (let i = 0; busy() && i < 600; i++) await new Promise((r) => setTimeout(r, 1000));
  if (!await X.check() || X.st.status !== 'ready' || !await X.fetchFound()) throw new Error(X.info().mode === 'off' ? 'Pupikes-Manager: OFF' : 'не се изтегли');
  setTimeout(() => { if (HOME) { cfg.updated = true; saveCfg(); } X.install(async () => session.status !== 'active'); }, 4000);
}
function createTray() {
  const img = nativeImage.createFromDataURL('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAOUlEQVR42mNgGAWjYBSMglEwCkbBKBgFo2AUjIJRMApGwSgYBaNgFIyCUTAKRsEoGAWjYBQMAwAAG4wAAUjH6TkAAAAASUVORK5CYII=');
  tray = new Tray(img);
  const menu = trayMenu = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: NAME, enabled: false },
    { type: 'separator' },
    ...(HOME ? [{ label: 'Pupikes-Install-n-Learn', click: () => learn.open() }, watch && watch.until() ? { label: T('watchStop') + ': ' + T('watchMenu'), click: () => watch.stop() } : { label: '👁 ' + T('watchMenu'), click: () => offerWatch(true) }] : []),
    updateItem(menu),
    { label: '🌐 ' + T('lang'), submenu: TX.CODES.map((c) => ({ label: TX.NAMES[c], type: 'radio', checked: c === lang(), click: () => setLang(c) })) },
    ...(!HOME && runs && !runs.ready() ? [{ label: T('allow'), click: () => allowRuns().then(menu) }] : []),
    { label: T('exit'), click: exitAsk },
  ]));
  menu(); if (HOME) tray.on('click', () => learn.open());
  updateTray();
}

/* ---------- IPC от заключващия екран ---------- */
ipcMain.on('try-key', (ev, entered) => {
  const ok = session.codeUnlock(entered, cfg.code);
  if (ok) log('отключено с ключ');
  ev.reply('key-result', ok);
});

/* ---------- старт ---------- */
if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.on('second-instance', () => { if (HOME) { if (learn) { learn.open(); offerWatch(); } } else sayRunning(); });
  app.whenReady().then(() => {
    loadCfg();
    agent = new AgentLogic(cfg.code);           // клиентска §3 логика (тип/слот/резервации/задачи)
    if (cfg.assign && cfg.assign.kind) agent.setAssign(cfg.assign.kind, cfg.assign.slot);
    state.init(app.getPath('userData'));
    session = new Session({ onChange: applySession });

    // Истинският .exe (portable се разопакова във временна папка) + ролята — иначе след рестарт не тръгва като клиент.
    try {
      if (app.isPackaged) {
        app.setLoginItemSettings({ openAtLogin: false, name: 'electron.app.Pupikes-Lock' });   // старото име
        app.setLoginItemSettings({ openAtLogin: true, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: ['--role=client', '--hidden'] });
      } else app.setLoginItemSettings({ openAtLogin: true });
    } catch {}
    learn = require('./learn.cjs')({ home: HOME, code: cfg.code, send: safeSend, log, tell, t: T, onResult: (m) => { agent.setTaskStatus(m.taskId, m.status); evalLock(); }, start: (!app.isPackaged && global.__plLearn) || null });
    watch = require('./watch.cjs')({ get: () => cfg.watchUntil, set: (v) => { cfg.watchUntil = v; saveCfg(); }, changed: watchChanged });
    const K = require('../shared/club-key.json').run;
    programs = require('./programs.cjs')({ dir: app.getPath('userData'), send: safeSend, log, self: { exe: 'Pupikes-Club-Client-' + (HOME ? 'home' : 'office'), version: app.getVersion(), update: updateSelf } }); setInterval(() => programs.report(), 30 * 60000);
    desk = require('./desk.cjs')({ home: HOME, code: cfg.code, pub: (!app.isPackaged && global.__plRunPub) || K, send: safeSend, file: path.join(app.getPath('userData'), 'desk.json'), log }); setInterval(() => desk.look(), 10000);
    if (!HOME) work = require('./work.cjs')({ dir: app.getPath('userData'), send: safeSend, log, ensure: programs.ensure });      // задачи за ИИ: само в залата
    runs = require('./run.cjs')({ home: HOME, code: cfg.code, pub: (!app.isPackaged && global.__plRunPub) || K, send: safeSend, log, file: path.join(app.getPath('userData'), 'run.json'), tools: { ...require('./tools.cjs')({ dir: app.getPath('userData'), log, link: desk, home: HOME }), update: programs.update, open: programs.open, ai: require('./ai.cjs')({ ensure: programs.ensure, log }), ...(work && { work: work.tool, files: require('./files.cjs')() }), shot: async () => { await new Promise((r) => setTimeout(r, 700)); const x = await shots.asked(); return { code: x === 'ok' ? 0 : 1, log: x }; } },      // 700 мс: въпросът вкъщи да се скрие преди снимката
      trusted: () => watch.until() > 0,
      // Вкъщи без действащо седмично разрешение не се пипа нищо, и нашите програми: един въпрос за нова седмица, без „Да“ командата се отказва.
      confirm: async (j) => { if (!watch.until()) { if (offering) return null; await offerWatch(); if (!watch.until()) return false; }
        if (j.tool !== 'shot') tell(j.tool === 'update' ? T('upApps', { apps: (j.apps || []).join(', ') }) : j.tool === 'open' ? T('openAsk', { apps: (j.apps || []).join(', ') }) : '⚙ ' + j.title); return true; } });
    createTray();
    // Скрийншот: само по натискане на клавишите; докато екранът е заключен, не снима.
    shots = require('./shot.cjs')({ code: cfg.code, send: safeSend, tell, log, t: T, locked: () => lockWins.length > 0 });
    if (!require('./shot.cjs').keys(globalShortcut, () => shots.take())) log('клавишите за скрийншот са заети от друга програма');
    // Залата: при ръчно пускане (след инсталиране) веднъж се пита за командите на клуба; после — от иконата до часовника.
    if (global.__plClub === 'office' && app.isPackaged && !DEV && !process.argv.includes('--hidden') && !runs.ready() && !cfg.runAsked) { cfg.runAsked = true; saveCfg(); setTimeout(() => allowRuns().catch(() => {}).then(sayRunning), 4000); }
    else if (global.__plClub === 'office' && app.isPackaged && !DEV && !process.argv.includes('--hidden') && !cfg.saidRunning) { cfg.saidRunning = true; saveCfg(); setTimeout(sayRunning, 4000); }
    if (HOME) watch.resume();
    const updated = !!cfg.updated; if (updated) { delete cfg.updated; saveCfg(); }                       // пусната наново след обновяване от -admin: не отваря нищо
    if (HOME && !updated && !process.argv.includes('--hidden')) { learn.open(); setTimeout(offerWatch, 3000); }                // при включване на компютъра тръгва тихо

    session.restore();                          // ← рестарт/ток: продължаваме с оставащото време
    timer = setInterval(() => {
      session.tick();
      evalLock();                                // §3 преоценка всяка секунда (изтичане/резервации)
      if (++tickCount % 15 === 0) report();        // статус към мастера на всеки 15с
      if (tickCount % Math.round(SAVE_EVERY_MS / 1000) === 0) session.save();  // устойчив запис на 2 мин
    }, 1000);
    setInterval(() => session.save(), SAVE_EVERY_MS);   // запазваме и когато не брои (expired/waiting)

    refreshDisks(); setInterval(refreshDisks, 5 * 60 * 1000);   // дискове: при старт + на 5 мин
    connect(); setInterval(lookForClub, 15000);
    trimLog(); startBlocker(Object.assign({ log }, cfg.blocker));
    log('агент стартиран · код ' + cfg.code + ' · възстановено състояние: ' + session.status + ' / ' + session.remainingSec + 'с');
  });
  app.on('before-quit', () => { try { if (session) session.save(); } catch {} });
  app.on('window-all-closed', () => { /* остава във фон */ });
}
