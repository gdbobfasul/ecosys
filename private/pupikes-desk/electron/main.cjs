'use strict';
process.env.TZ = 'Asia/Bishkek';      // часовете навсякъде са по Бишкек, каквото и да показва часовникът на Windows
// Главен процес на Pupikes Remote Desk (Electron).
// - Създава прозореца и зарежда интерфейса.
// - Дава списък с екрани за споделяне (desktopCapturer).
// - Изпълнява отдалечено управление на мишка/клавиатура (nut.js — по желание; ако липсва, само гледане+файлове).
// - Записва получените файлове на диска (диалог за запазване).
const { app, BrowserWindow, ipcMain, desktopCapturer, dialog, shell, session, Menu, Tray, nativeImage, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const license = require('./license.cjs');
const wintype = require('./wintype.cjs');   // надеждно Unicode въвеждане (кирилица) през SendInput
const wintask = require('./wintask.cjs');   // авто-старт след вход в Windows чрез планирана задача

// ── ЛОГ НА СТАРТА ── записва докъде стига стартирането (за да се види защо „не тръгва" на дадена машина).
// Пише в C:\ProgramData\PupikesDesk\app.log още от първия ред — хваща и срив ПРЕДИ да се появи прозорец.
function appLog(msg) {
  try {
    const d = path.join(process.env.ProgramData || 'C:\\ProgramData', 'PupikesDesk');
    try { fs.mkdirSync(d, { recursive: true }); } catch (_) {}
    fs.appendFileSync(path.join(d, 'app.log'), new Date().toISOString() + '  ' + msg + '\r\n');
  } catch (_) {}
}
try { appLog('=== процес старт === pid=' + process.pid + ' exe=' + (process.execPath || '?') + ' packaged=' + app.isPackaged); } catch (_) {}
process.on('uncaughtException', (e) => { appLog('UNCAUGHT: ' + (e && e.stack || e)); });
process.on('unhandledRejection', (e) => { appLog('REJECTION: ' + (e && (e.stack || e.message) || e)); });

let win = null;
let tray = null;
// --quiet (от Pupikes-Club) или компютър на клуба: тръгва скрит до часовника, за да не стоят паролите на екрана пред клиента.
const QUIET = process.argv.includes('--quiet') || !!(() => { try { return require('./store.cjs').readAll().club; } catch (_) { return false; } })();
// --connect=<файл>: Pupikes-Club-Manager-admin подава номер и парола през временен файл (не в командния ред, където се виждат). Чете се веднъж и се трие.
let toConnect = null;
function takeConnect(argv) {
  const a = (argv || []).find((x) => String(x).startsWith('--connect=')); if (!a) return false; const f = path.resolve(a.slice(10));
  if (path.dirname(f).toLowerCase() !== path.resolve(require('os').tmpdir()).toLowerCase() || !/^pupikes-desk-[0-9a-f]{24}\.json$/.test(path.basename(f))) return false;
  try { const o = JSON.parse(fs.readFileSync(f, 'utf8')); fs.unlinkSync(f); if (/^\d{6,12}$/.test(o.id)) toConnect = { id: o.id, pass: String(o.pass || '') }; } catch (_) {}
  return !!toConnect;
}
const giveConnect = () => { if (toConnect && win && !win.isDestroyed()) { win.webContents.send('connect-to', toConnect); toConnect = null; } };
ipcMain.on('connect-ready', () => giveConnect());
app.isQuitting = false;   // true само при истински изход (от трея) — иначе затварянето крие прозореца

// Икона в системния трей: приложението остава във ФОН дори след затваряне на прозореца, за да стои
// закачено към сигналния сървър под своя номер и да е ГОТОВО да приеме връзка по всяко време (като AnyDesk).
function createTray() {
  if (tray) return;
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
    tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
    tray.setToolTip('Pupikes-Desk — готов за връзка');
    const show = () => { if (win) { win.show(); if (win.isMinimized()) win.restore(); win.focus(); } };
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Отвори Pupikes-Desk', click: show },
      { type: 'separator' },
      { label: 'Изход', click: () => { app.isQuitting = true; app.quit(); } },
    ]));
    tray.on('click', show);
  } catch (e) { console.log('Трей иконата не се зареди:', e && e.message); }
}

// ── отдалечено управление: опит да заредим nut.js (по желание) ──
const remoteShow = process.argv.some((x) => String(x).startsWith('--connect='));      // пуснат, за да се свърже: прозорецът трябва да се вижда
let nut = null, nutReady = false;
(async () => {
  try {
    nut = require('@nut-tree-fork/nut-js');
    nut.mouse.config.autoDelayMs = 0;
    nut.keyboard.config.autoDelayMs = 0;
    nutReady = true;
    console.log('Отдалечено управление: nut.js е наличен ✓');
  } catch (_) { console.log('Отдалечено управление: nut.js липсва → само гледане и файлове (качи го с npm за пълен контрол).'); }
})();

function createWindow() {
  // Махаме вграденото меню на Electron — иначе ускорителите му (Ctrl+R/F5 = презареди, Ctrl+W = затвори,
  // Ctrl+Shift+I = devtools…) ПРЕХВАЩАТ тези клавиши локално, вместо да се препратят на отдалечената машина.
  try { Menu.setApplicationMenu(null); } catch (_) {}
  win = new BrowserWindow({
    width: 1180, height: 760, backgroundColor: '#0f1115',
    title: 'Pupikes Remote Desk',
    show: false,   // показваме чак щом интерфейсът е нарисуван — иначе при студен старт се вижда черен прозорец
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false,
      // Да НЕ се заспива рендерът при минимизиране — иначе WebRTC/споделянето замръзва, когато
      // прозорецът на хоста се скрие (а ние нарочно го минимизираме при свързване, като AnyDesk).
      backgroundThrottling: false,
    },
  });
  win.setMenuBarVisibility(false);
  // Показваме прозореца щом интерфейсът е готов; ако ready-to-show се забави — пак го показваме след кратко
  // време, БЕЗ презареждане/рестарт (предишният авто-рестарт вкарваше приложението в цикъл → „не тръгва").
  win.once('ready-to-show', () => { appLog('ready-to-show → показвам прозореца'); try { if (!QUIET || remoteShow) win.show(); } catch (_) {} });
  setTimeout(() => { try { if (win && !win.isDestroyed() && !win.isVisible() && (!QUIET || remoteShow)) { appLog('fallback 2.5s → показвам прозореца'); win.show(); } } catch (_) {} }, 2500);
  win.webContents.on('did-finish-load', () => appLog('did-finish-load (интерфейсът е зареден)'));
  win.webContents.on('did-fail-load', (e, code, desc, url) => appLog('did-fail-load code=' + code + ' ' + desc + ' url=' + url));
  // САМО при истински СРИВ на рендера (не при „бавно"/unresponsive) — едно меко презареждане, без рестарт.
  win.webContents.on('render-process-gone', () => { try { if (win && !win.isDestroyed()) { win.webContents.reload(); if (!win.isVisible() && !QUIET) win.show(); } } catch (_) {} });
  // Затварянето НЕ спира приложението — само скрива прозореца (остава във фон/трея, връзката живее).
  // Истински изход става само от менюто на трея („Изход") или при изключване на Windows.
  win.on('close', (e) => { if (!app.isQuitting) { e.preventDefault(); win.hide(); } });
  appLog('createWindow → loadFile index.html');
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html')).then(() => appLog('loadFile OK')).catch((e) => appLog('loadFile ГРЕШКА: ' + (e && e.message || e)));
  try { createTray(); appLog('трей създаден'); } catch (e) { appLog('трей ГРЕШКА: ' + (e && e.message || e)); }
}

// ЕДНА ИНСТАНЦИЯ: ако приложението вече върви (напр. стара + нова версия), вторият старт само
// фокусира вече отворения прозорец и излиза — за да няма два екземпляра, борещи се за един номер/екран.
if (!app.requestSingleInstanceLock()) {
  appLog('single-instance ЗАЕТА → този екземпляр излиза (вече върви друг — виж в трея)');
  app.quit();
} else {
  // Повторно пускане: показваме вече отворения прозорец. Ако основният екземпляр е ЗАГУБИЛ прозореца си
  // (скрит в трея, а иконата е изчезнала, или прозорецът е разрушен) → СЪЗДАВАМЕ го наново, за да не
  // изглежда „нищо не се появява" (ключът е зает от скрития процес, затова новото пускане е излязло).
  takeConnect(process.argv);
  app.on('second-instance', (_e, argv) => {
    const link = takeConnect(argv); if (link) setTimeout(giveConnect, 300); else if ((argv || []).includes('--quiet') && win && !win.isDestroyed()) return;      // вече върви: не изскача пред клиента
    appLog('second-instance → показвам/възстановявам прозореца');
    try {
      if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
      else { createWindow(); }
    } catch (e) { appLog('second-instance ГРЕШКА: ' + (e && e.message || e)); try { createWindow(); } catch (_) {} }
  });

// Автоматичен ъпдейт. Докато някой е свързан към този компютър (прозорецът е скрит заради връзката) — не рестартираме.
require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-desk', busy: () => remoteBusy });
app.whenReady().then(() => {
  appLog('whenReady → създавам прозореца');
  try { store.keep(); } catch (_) {}
  license.recordUse();                 // брои тази употреба (освен ако вече е активирано)
  // МОДЕРНО прихващане на екрана: когато renderer-ът викне getDisplayMedia, главният процес сам избира
  // целия екран (без системен диалог). Този път е стабилен — не замръзва след няколко секунди.
  try {
    session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
      desktopCapturer.getSources({ types: ['screen'] })
        .then((sources) => callback(sources && sources.length ? { video: sources[0] } : {}))
        .catch(() => callback({}));
    }, { useSystemPicker: false });
  } catch (e) { console.log('setDisplayMediaRequestHandler недостъпен (стар Electron) → резервният път ще се ползва.'); }
  // Авто-старт при вход в Windows (планирана задача): ВКЛЮЧЕН по подразбиране — за да е машината винаги
  // достъпна за връзка, докато потребителят изрично не го изключи. При първо пускане го включваме и
  // запомняме. После пресъздаваме задачата с текущия път на .exe-то (portable може да се мести).
  (async () => {
    try {
      const st = store.readAll();
      if (st.autostart === undefined) { store.writeMerge({ autostart: true }); await wintask.enable(); }
      else if (st.autostart) { await wintask.enable(); }   // освежава пътя до .exe при всяко пускане
    } catch (_) {}
  })();
  createWindow();
  try { writeSharedConfig(); } catch (_) {}   // огледай конфига за нативната услуга (достъп преди login)
  ensureSecureService();                        // по подразбиране ВКЛЮЧЕНО: при админ се вдига сама (без клик); без админ — нищо
  // Докато машината е ЗАКЛЮЧЕНА, Electron не може да хваща защитения екран — затова пуска номера, за да го
  // поеме нативната услуга (агентът на Winlogon десктопа). При отключване renderer-ът се връща.
  try {
    powerMonitor.on('lock-screen', () => { try { if (win) win.webContents.send('power', 'lock'); } catch (_) {} });
    powerMonitor.on('unlock-screen', () => { try { if (win) win.webContents.send('power', 'unlock'); } catch (_) {} });
  } catch (_) {}
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
}   // край на single-instance else

// ── Авто-старт при вход в Windows (чрез планирана задача — виж wintask.cjs) ──
// Като AnyDesk: при свързване към този компютър скриваме прозореца на Pupikes-Desk (за да не пречи на
// отдалечения екран), а при прекъсване го връщаме. backgroundThrottling:false пази споделянето живо.
let remoteBusy = false, wasSeen = true;
ipcMain.on('win-minimize', () => { remoteBusy = true; try { wasSeen = !!(win && win.isVisible()); if (wasSeen) win.minimize(); } catch (_) {} });
ipcMain.on('win-restore', () => { remoteBusy = false; try { if (win && wasSeen) { if (win.isMinimized()) win.restore(); win.show(); } } catch (_) {} });
// Истината за състоянието е самата планирана задача (а не само запомненият флаг).
ipcMain.handle('autostart-get', async () => { try { return await wintask.isEnabled(); } catch (_) { return false; } });
ipcMain.handle('autostart-set', async (_e, on) => {
  on = !!on;
  let ok;
  try { ok = on ? await wintask.enable() : await wintask.disable(); } catch (_) { ok = false; }
  try { store.writeMerge({ autostart: on && ok }); } catch (_) {}
  // Връщаме реалното състояние (ако нямаше права/грешка — остава както е), за да е честен checkbox-ът.
  try { return await wintask.isEnabled(); } catch (_) { return on && ok; }
});

// ── лиценз/активация (само Windows) ──
ipcMain.handle('license-status', () => license.status());
ipcMain.handle('license-redeem', (_e, code) => license.redeemCode(code));
ipcMain.handle('license-activate', (_e, info) => license.activatePaid(info));
ipcMain.handle('open-paypal', () => { shell.openExternal('https://www.paypal.com/'); return license.CONFIG.PAYPAL_EMAIL; });
// Всеки път на изход (трей „Изход", Alt+F4 при истинско спиране, изключване на Windows) вдига флага,
// за да НЕ блокираме реалното затваряне с „крий вместо затвори".
app.on('before-quit', () => { app.isQuitting = true; });
// Приложението остава живо във фон (трея) дори без видим прозорец — спира само при истински изход.
app.on('window-all-closed', () => { if (process.platform !== 'darwin' && app.isQuitting) app.quit(); });

// списък с екрани/прозорци за споделяне
ipcMain.handle('sources', async () => {
  const src = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 240, height: 140 } });
  return src.map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL() }));
});

// размер на основния екран (за мащабиране на координатите от контролера)
ipcMain.handle('screen-size', async () => {
  if (nutReady) { try { return { w: await nut.screen.width(), h: await nut.screen.height() }; } catch (_) {} }
  const { screen } = require('electron'); const s = screen.getPrimaryDisplay().size; return { w: s.width, h: s.height };
});

ipcMain.handle('control-enabled', () => nutReady);

// Общ буфер за копиране (текст, файлове, папки): работи само докато има връзка с пълен достъп. Чете се само това, което човекът сам е копирал.
const clip = require('./clip.cjs').clip({ send: (m) => { if (win && !win.isDestroyed()) win.webContents.send('clip', m); } });
ipcMain.on('clip-watch', (_e, on) => { if (on) clip.start(); else clip.stop(); });
ipcMain.handle('clip-text', (_e, t) => clip.text(t)); ipcMain.handle('clip-offer', (_e, id, items) => clip.offer(id, items)); ipcMain.handle('clip-read', (_e, id, i, at) => clip.read(id, i, at));
ipcMain.on('clip-data', (_e, req, b) => clip.data(req, b)); ipcMain.on('clip-fail', (_e, req) => clip.fail(req)); app.on('will-quit', () => clip.stop());

// отдалечено входно събитие (идва от контролера по data-канала; тук се изпълнява на машината-гост)
ipcMain.on('input', async (_e, ev) => {
  if (!ev) return;
  // ЗАКЛЮЧИ отдалечената машина (не локалната!) — Win+L не може да се препрати, затова изрична команда.
  // След заключване защитеният екран поема от нативната услуга (ако е инсталирана).
  if (ev.t === 'lock') { try { require('child_process').execFile('rundll32.exe', ['user32.dll,LockWorkStation'], { windowsHide: true }); } catch (_) {} return; }
  // ТЕКСТ (вкл. КИРИЛИЦА): по надеждния Unicode път (SendInput) — независим от подредбата на отсрещния.
  // Какъвто символ напишеш локално, такъв се въвежда тук — НЕ се налага да се сменя език на тази машина.
  if (ev.t === 'type' && ev.text) {
    if (wintype.typeText(ev.text)) return;                                   // успя през SendInput Unicode
    if (nutReady) { try { await nut.keyboard.type(ev.text); } catch (_) {} } // резервно (не-Windows)
    return;
  }
  // КОЛЕЛЦЕ: надеждно през native SendInput (работи и без nut.js, и в конзоли/истории).
  // Контролерът праща dy = sign(deltaY)*3 (dy<0 = нагоре). notches = -dy/3: нагоре → +1 (разгъва историята).
  if (ev.t === 'wheel') {
    const notches = -(Number(ev.dy) || 0) / 3;
    if (wintype.wheel(notches)) return;                         // успя през native
    if (nutReady) { try { if (ev.dy > 0) await nut.mouse.scrollDown(Math.abs(ev.dy)); else if (ev.dy < 0) await nut.mouse.scrollUp(Math.abs(ev.dy)); } catch (_) {} }  // резервно
    return;
  }
  if (!nutReady) return;
  try {
    const { mouse, keyboard, Point, Button, Key } = nut;
    if (ev.t === 'move') { await mouse.setPosition(new Point(Math.round(ev.x), Math.round(ev.y))); }
    else if (ev.t === 'down') { await mouse.setPosition(new Point(Math.round(ev.x), Math.round(ev.y))); await mouse.pressButton(ev.b === 2 ? Button.RIGHT : ev.b === 1 ? Button.MIDDLE : Button.LEFT); }
    else if (ev.t === 'up') { await mouse.releaseButton(ev.b === 2 ? Button.RIGHT : ev.b === 1 ? Button.MIDDLE : Button.LEFT); }
    else if (ev.t === 'key' && ev.key) { const k = mapKey(Key, ev.key); if (k != null) await keyboard.type(k); }
    else if (ev.t === 'combo' && ev.key) {
      // Комбинация с модификатори (Ctrl+C, Ctrl+V, Ctrl+A, Alt+Tab, Ctrl+Home…).
      const k = comboKey(Key, ev.key); if (k == null) return;
      const mods = [];
      if (ev.ctrl) mods.push(Key.LeftControl);
      if (ev.alt) mods.push(Key.LeftAlt);
      if (ev.shift) mods.push(Key.LeftShift);
      if (ev.meta) mods.push(Key.LeftSuper);
      try {
        for (const m of mods) await keyboard.pressKey(m);
        await keyboard.pressKey(k); await keyboard.releaseKey(k);
        for (const m of mods.slice().reverse()) await keyboard.releaseKey(m);
      } catch (_) {}
    }
  } catch (_) {}
});

// спец-клавиши (не-печатаеми) → nut Key
function mapKey(Key, name) {
  const M = { Enter: Key.Enter, Return: Key.Enter, Backspace: Key.Backspace, Tab: Key.Tab, Escape: Key.Escape, Delete: Key.Delete, Insert: Key.Insert, ArrowUp: Key.Up, ArrowDown: Key.Down, ArrowLeft: Key.Left, ArrowRight: Key.Right, Home: Key.Home, End: Key.End, PageUp: Key.PageUp, PageDown: Key.PageDown, ' ': Key.Space, F1: Key.F1, F2: Key.F2, F3: Key.F3, F4: Key.F4, F5: Key.F5, F6: Key.F6, F7: Key.F7, F8: Key.F8, F9: Key.F9, F10: Key.F10, F11: Key.F11, F12: Key.F12 };
  return M[name] != null ? M[name] : null;
}
// главен клавиш за комбинация: букви/цифри + спец-клавишите (за Alt+Tab, Ctrl+Home и т.н.)
function comboKey(Key, name) {
  if (!name) return null;
  if (name.length === 1) {
    const c = name.toLowerCase();
    if (c >= 'a' && c <= 'z') return Key[c.toUpperCase()];
    if (c >= '0' && c <= '9') return Key['Num' + c];
  }
  return mapKey(Key, name);
}

// ── Трайно състояние ДО ПРИЛОЖЕНИЕТО (един файл pupikes-desk.json: номер, пароли, безплатен достъп,
// история, любими). Четене синхронно (за да е готов номерът още при зареждане); запис — с merge,
// за да не трие полетата на лиценза. Виж electron/store.cjs. ──
const store = require('./store.cjs');

// ── Общ конфиг за нативната услуга (достъп преди login) ──
// Услугата върви като SYSTEM и НЕ вижда файла до .exe-то/userData. Затова огледваме номера+паролите+адреса
// в C:\ProgramData\PupikesDesk\config.json — общо място, което SYSTEM чете, а услугата ползва СЪЩИЯ номер.
// (install.cmd дава на Users права за запис върху папката, за да може приложението да пише тук.)
const guard = require('./club-guard.cjs')({ club: () => !!store.readAll().club }).ipc(ipcMain);      // допълнителна парола за компютрите на клуба
const DEFAULT_SIGNAL = 'wss://take.offbitch.com/desk/';
function writeSharedConfig() {
  try {
    if (process.platform !== 'win32') return;
    const st = store.readAll() || {};
    if (!st.id) return;
    const base = process.env.ProgramData || 'C:\\ProgramData';
    const dir = path.join(base, 'PupikesDesk');
    fs.mkdirSync(dir, { recursive: true });
    const cfg = { id: String(st.id), viewPassword: String(st.viewPassword || ''), fullPassword: String(st.fullPassword || ''), signal: DEFAULT_SIGNAL };
    // Компютър на клуба: новата услуга чете guardedFull + guard; старата не знае за тях и с това fullPassword не пуска никого.
    if (guard.need()) Object.assign(cfg, { guardedFull: cfg.fullPassword, guard: guard.hash() || 'none', fullPassword: require('crypto').randomBytes(24).toString('hex') });
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg, null, 2));
  } catch (_) {}   // ако папката е само за SYSTEM (услугата още не е давала права) — тихо пропускаме
}

ipcMain.on('state-get-sync', (e) => { e.returnValue = store.readAll(); });
// Лицензните полета (activated/method/uses/txn/sender/date) се управляват САМО от license.cjs.
// Интерфейсът праща цялото си (евентуално остаряло) копие при запис на история/любими/пароли — ако не
// ги премахнем, той би презаписал прясната активация обратно на false. Затова ги изрязваме тук.
const LICENSE_KEYS = ['activated', 'method', 'uses', 'txn', 'sender', 'date'];
ipcMain.handle('state-set', (_e, obj) => {
  try {
    const patch = Object.assign({}, obj || {});
    for (const k of LICENSE_KEYS) delete patch[k];
    store.writeMerge(patch);
    writeSharedConfig();   // огледай номера/паролите за нативната услуга
    return true;
  } catch (_) { return false; }
});

// ── Нативна услуга за достъп ПРЕДИ login (инсталира се от самото приложение — без ръчни команди) ──
// Приложението, пуснато КАТО АДМИНИСТРАТОР, копира вградената услуга на стабилно място и я регистрира
// (sc create, LocalSystem, auto-start). Ако не е с админ права → предлага да се пре-пусне с повишение (UAC).
const SVC_NAME = 'PupikesDeskSecure';
function runCmd(cmd, args) {
  const { execFile } = require('child_process');
  // Системните инструменти — през ПЪЛНИЯ път (иначе в опакованото приложение PATH може да не ги намери).
  const SYS = { sc: 'sc.exe', taskkill: 'taskkill.exe', icacls: 'icacls.exe', net: 'net.exe', reg: 'reg.exe', rundll32: 'rundll32.exe' };
  let bin = cmd;
  if (SYS[cmd]) { try { bin = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', SYS[cmd]); } catch (_) {} }
  return new Promise((resolve) => {
    execFile(bin, args, { windowsHide: true, timeout: 25000 }, (err, so, se) =>
      resolve({ ok: !err, out: String(so || '') + String(se || '') }));
  });
}
async function isAdmin() { try { return (await runCmd('net', ['session'])).ok; } catch (_) { return false; } }
// Къде може да е вградената услуга — според опаковката (asar / asar.unpacked / resourcesPath).
function serviceCandidatePaths() {
  const name = 'PupikesDeskService.exe';
  const inAsar = path.join(__dirname, 'service', name);
  const list = [inAsar, inAsar.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')];
  try {
    const rp = process.resourcesPath;
    if (rp) {
      list.push(path.join(rp, 'app.asar.unpacked', 'electron', 'service', name));
      list.push(path.join(rp, 'app.asar', 'electron', 'service', name));
      list.push(path.join(rp, 'electron', 'service', name));
    }
  } catch (_) {}
  return list;
}
// Чете БАЙТОВЕТЕ на вградената услуга. ПЪРВО от base64 ВЪТРЕ в asar (service-b64.txt — винаги се чете,
// не зависи от asarUnpack/portable разархивиране), после от .exe кандидатите.
function readServiceBytes() {
  try { const t = fs.readFileSync(path.join(__dirname, 'service-b64.txt'), 'utf8'); const b = Buffer.from(t.replace(/\s+/g, ''), 'base64'); if (b && b.length > 1000) return { buf: b, from: 'service-b64.txt' }; } catch (_) {}
  for (const p of serviceCandidatePaths()) { try { const b = fs.readFileSync(p); if (b && b.length) return { buf: b, from: p }; } catch (_) {} }
  return null;
}
// Услугата върви като SYSTEM → файлът ѝ стои там, където само администратор може да пише.
function serviceExeDest() { return path.join(process.env.ProgramW6432 || process.env.ProgramFiles || 'C:\\Program Files', 'Pupikes-Desk-Service', 'PupikesDeskService.exe'); }

ipcMain.handle('secure-status', async () => {
  try {
    const r = await runCmd('sc', ['query', SVC_NAME]);
    if (!r.ok || /1060/.test(r.out)) return { installed: false, running: false };
    return { installed: true, running: /RUNNING/.test(r.out) };
  } catch (_) { return { installed: false, running: false }; }
});

function installLog(m) {
  try {
    const dir = path.join(process.env.ProgramData || 'C:\\ProgramData', 'PupikesDesk');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'install.log'), new Date().toISOString().slice(11, 19) + '  ' + m + '\n');
  } catch (_) {}
}
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
async function doSecureInstall() {
  if (process.platform !== 'win32') return { ok: false, error: 'само за Windows' };
  installLog('--- инсталиране: старт ---');
  const admin = await isAdmin();
  installLog('администратор: ' + admin);
  if (!admin) { installLog('няма админ права → предлагам повишение'); return { ok: false, needAdmin: true }; }
  const dir = path.join(process.env.ProgramData || 'C:\\ProgramData', 'PupikesDesk');
  fs.mkdirSync(dir, { recursive: true });
  await runCmd('icacls', [dir, '/grant', '*S-1-5-32-545:(OI)(CI)M', '/T']);
  const dest = serviceExeDest(), bin = '"' + dest + '"';
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const svc = readServiceBytes();
  if (!svc) { installLog('вградената услуга НЕ се намери в пакета: ' + serviceCandidatePaths().join(' | ')); return { ok: false, error: 'вградената услуга липсва в пакета (трябва пребилд)' }; }
  installLog('вградена услуга от: ' + svc.from + ' (' + svc.buf.length + ' б)');
  const q = await runCmd('sc', ['query', SVC_NAME]);
  const exists = q.ok && !/1060/.test(q.out);
  // Пиши .exe-то САМО ако липсва или е различна версия (иначе работещата услуга го държи → EBUSY).
  let needCopy = true;
  try { if (fs.existsSync(dest)) { const b = fs.readFileSync(dest); needCopy = !(b.length === svc.buf.length && b.equals(svc.buf)); } } catch (_) { needCopy = true; }
  if (needCopy) {
    if (exists) {
      installLog('спирам услугата + процесите, за да освободя .exe-то');
      await runCmd('sc', ['failure', SVC_NAME, 'reset=', '0', 'actions=', '']);   // махни авто-рестарта, за да не пусне наново докато пиша
      await runCmd('sc', ['stop', SVC_NAME]);
      await runCmd('taskkill', ['/F', '/T', '/IM', 'PupikesDeskService.exe']);     // убий и услугата, и агента (държат .exe-то)
      await sleepMs(1200);
    }
    let copied = false, lastErr = '';
    for (let i = 0; i < 15 && !copied; i++) {
      try { fs.writeFileSync(dest, svc.buf); copied = true; }
      catch (e) { lastErr = e.message; if (i === 3 || i === 8) await runCmd('taskkill', ['/F', '/T', '/IM', 'PupikesDeskService.exe']); await sleepMs(500); }
    }
    installLog('запис на услугата: ' + (copied ? 'ОК' : 'НЕУСПЕХ ' + lastErr));
    if (!copied) return { ok: false, error: 'запис на услугата: ' + lastErr };
  } else { installLog('.exe-то е същата версия — не пиша (услугата може да върви)'); }
  try { writeSharedConfig(); } catch (_) {}
  const mk = exists
    ? await runCmd('sc', ['config', SVC_NAME, 'binPath=', bin, 'start=', 'auto', 'obj=', 'LocalSystem'])
    : await runCmd('sc', ['create', SVC_NAME, 'binPath=', bin, 'start=', 'auto', 'obj=', 'LocalSystem', 'DisplayName=', 'Pupikes-Desk Secure Access']);
  installLog((exists ? 'config' : 'create') + ': ok=' + mk.ok + ' | ' + mk.out.trim());
  // авто-рестарт при забиване (винаги-жива услуга преди login)
  await runCmd('sc', ['failure', SVC_NAME, 'reset=', '60', 'actions=', 'restart/5000/restart/5000/restart/10000']);
  const st = await runCmd('sc', ['start', SVC_NAME]);
  installLog('start: ok=' + st.ok + ' | ' + st.out.trim());
  const s = await runCmd('sc', ['query', SVC_NAME]);
  const running = /RUNNING/.test(s.out);
  installLog('краен статус: ' + (running ? 'RUNNING' : s.out.trim()));
  if (!mk.ok) return { ok: false, error: 'sc ' + (exists ? 'config' : 'create') + ': ' + mk.out.trim() };
  return { ok: true, running: running };
}

// АВТО-ВДИГАНЕ по подразбиране: услугата е ВКЛЮЧЕНА по подразбиране. При админ пускане се инсталира/обновява
// сама (БЕЗ клик по отметка). Без админ — не досаждаме с UAC; инсталираната версия я вдига инсталаторът.
async function ensureSecureService() {
  try {
    if (process.platform !== 'win32') return;
    const stt = store.readAll() || {};
    if (stt.securePref === false) { installLog('услугата е изключена от потребителя (за тест) — пропускам'); return; }
    const q = await runCmd('sc', ['query', SVC_NAME]);
    const installed = q.ok && !/1060/.test(q.out);
    if (!(await isAdmin())) {
      if (installed) await autoUpdateService();
      else installLog('услугата се иска (по подразбиране), но няма админ — ще се вдигне при админ пускане или от инсталатора');
      return;
    }
    if (!installed) { installLog('АВТО-инсталиране по подразбиране (админ, без клик)'); await doSecureInstall(); }
    else await autoUpdateService();
  } catch (_) {}
}

ipcMain.handle('secure-install', async () => {
  const r = await doSecureInstall();
  if (r && r.ok) { try { store.writeMerge({ securePref: true }); } catch (_) {} }
  return r;
});

ipcMain.handle('secure-uninstall', async () => {
  try {
    if (!(await isAdmin())) return { ok: false, needAdmin: true };
    await runCmd('sc', ['stop', SVC_NAME]);
    await runCmd('sc', ['delete', SVC_NAME]);
    try { store.writeMerge({ securePref: false }); } catch (_) {}   // изключено → не се вдига сама занапред
    return { ok: true };
  } catch (e) { return { ok: false, error: String(e && e.message) }; }
});

// АВТО-ОБНОВЯВАНЕ на инсталираната услуга: при всяко пускане, ако вградената версия се различава от
// копието в ProgramData — спираме услугата, подменяме .exe-то и я пускаме пак. Без ръчно изключи/включи.
async function autoUpdateService() {
  try {
    if (process.platform !== 'win32') return;
    const q = await runCmd('sc', ['query', SVC_NAME]);
    if (!q.ok || /1060/.test(q.out)) return;            // услугата не е инсталирана → няма какво да обновяваме
    const svc = readServiceBytes(); if (!svc) return;
    const dst = serviceExeDest();
    let same = false;
    try { const b = fs.readFileSync(dst); same = (b.length === svc.buf.length && b.equals(svc.buf)); } catch (_) { same = false; }
    if (same) return;                                   // вече е последната версия
    if (!(await isAdmin())) { console.log('Услугата има нова версия — ще се обнови при пускане като администратор.'); return; }
    await doSecureInstall();      // сменя файла и пътя (старите версии стояха в ProgramData)
  } catch (_) {}
}

// Без администраторски права: Windows пита веднъж и само услугата се слага с тях; програмата продължава да работи.
ipcMain.handle('secure-elevate', async (_e, off) => {
  try {
    const svc = readServiceBytes(); if (!svc) return { ok: false, error: 'service' };
    const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'pupikes-desk-')), exe = path.join(dir, 'PupikesDeskService.exe'); fs.writeFileSync(exe, svc.buf);
    writeSharedConfig();
    const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'), q = (x) => "'" + String(x).replace(/'/g, "''") + "'";
    const code = await new Promise((ok) => require('child_process').execFile(ps, ['-NoProfile', '-Command', `try{$p=Start-Process ${q(exe)} -ArgumentList '${off ? '--uninstall' : '--setup'}' -Verb RunAs -WindowStyle Hidden -PassThru -Wait;exit $p.ExitCode}catch{exit 1223}`], { windowsHide: true, timeout: 180000 }, (e) => ok(e ? (Number(e.code) || 1) : 0)));
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    if (code === 0) store.writeMerge({ securePref: !off });
    return { ok: code === 0, error: code === 0 ? '' : String(code) };
  } catch (e) { return { ok: false, error: String(e && e.message) }; }
});

// запазване на получен файл на диска
ipcMain.handle('save-file', async (_e, { name, bytes }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name || 'file' });
  if (r.canceled || !r.filePath) return { ok: false };
  fs.writeFileSync(r.filePath, Buffer.from(bytes));
  return { ok: true, path: r.filePath };
});
