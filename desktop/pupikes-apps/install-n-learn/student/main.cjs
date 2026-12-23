// Version: 1.0252
// Pupikes-Install-n-Learn — курсист. Връзва се с преподавателя, отваря урока в учебния час и връща отговорите.
'use strict';
const { app, BrowserWindow, dialog, ipcMain, Tray, Menu, nativeImage } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const { Lessons, toUrl } = require('./logic.cjs');
const LOGIN = require('../engine/shared/login.cjs');
const I = require('../install.cjs');

const file = path.join(app.getPath('userData'), 'student.json');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
const cfg = Object.assign({ address: '', courses: {}, outbox: [], installed: {}, started: {}, login: null }, readJson(file));
// На компютър от клуба кодът е същият като на клиента на Pupikes-Club-Manager: така клубът познава платилия курсист.
const club = readJson(path.join(app.getPath('appData'), 'Pupikes-Lock', 'client.json'));
if (!cfg.code) cfg.code = club.code || 'PL-' + crypto.randomBytes(4).toString('hex').toUpperCase().replace(/^(.{4})/, '$1-');
const save = () => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(cfg, null, 1)); } catch {} };
const lessons = new Lessons(cfg.courses, cfg.started), now = () => (process.env.PL_NOW ? Number(process.env.PL_NOW) : Date.now());
let user = cfg.login ? cfg.login.user : null, trying = null, session = cfg.login, loginError = null;   // session: ключът за ново влизане след прекъсната връзка (само в паметта); user = влязъл; без „запомни ме“ нищо не остава на компютъра
let ws = null, retry = null, connected = false, win = null, lessonWin = null, trainWin = null, tray = null;
let installing = null, disks = [];
global.__learnBusy = () => !!installing || [lessonWin, trainWin].some((w) => w && !w.isDestroyed());

const state = () => ({ address: cfg.address, code: cfg.code, connected, user, name: cfg.name || '', loginError, home: !club.code, courses: lessons.list(now()), autostart: app.getLoginItemSettings().openAtLogin });
const show = () => { if (win && !win.isDestroyed()) win.webContents.send('state', state()); if (tray) tray.setToolTip('Pupikes-Install-n-Learn' + (connected ? ' ✓' : '')); };

function connect() {
  clearTimeout(retry);
  if (ws) { ws.removeAllListeners(); ws.on('error', () => {}); ws.close(); ws = null; }
  connected = false; show();
  const url = toUrl(cfg.address); if (!url) return;
  const me = ws = new WebSocket(url, { handshakeTimeout: 8000 });
  me.on('open', () => me.send(JSON.stringify({ type: 'hello', code: cfg.code, host: os.hostname(), status: 'active', disks })));
  me.on('message', (b) => { let m; try { m = JSON.parse(b); } catch { return; } onMsg(m); });
  me.on('error', () => {});
  me.on('close', () => { if (ws !== me) return; connected = false; show(); retry = setTimeout(connect, 4000); });
}
function onMsg(m) {
  if (m.type === 'welcome') { connected = true; lessons.reset(); show(); if (session) { trying = { ...session, keep: !!cfg.login }; send({ type: 'login', user: trying.user }); return; } flush(); }     // текущите курсове идват веднага след това
  else if (m.type === 'login-challenge') {
    if (!trying) return;
    if (trying.salt !== m.salt) { if (trying.pass == null) { signOut('bad'); return; } trying.salt = m.salt; trying.key = LOGIN.makeKey(trying.pass, m.salt); }
    delete trying.pass; send({ type: 'login-proof', proof: LOGIN.proof(trying.key, m.nonce) }); return;
  }
  else if (m.type === 'login-ok') { user = m.user; cfg.name = m.name; loginError = null; if (trying) session = { user: m.user, salt: trying.salt, key: trying.key }; cfg.login = trying && trying.keep && !club.code ? session : null; trying = null; flush(); }
  else if (m.type === 'login-fail') { if (m.error === 'bad') signOut('bad'); else { trying = null; loginError = m.error; show(); } flush(); return; }
  else if (m.type === 'course-data') { lessons.set(m); clearTimeout(ticking); ticking = setTimeout(tick, 300); }
  else if (m.type === 'enroll-remove') lessons.remove(m.id);
  else if (m.type === 'train-screen') trainWin = open(trainWin, 'train.html', 'train-items', m);
  else if (m.type === 'task-approved') return void install(m);
  else return;
  keep(); show();
}
let ticking = null, asking = false;
const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const keep = () => { cfg.courses = user && !cfg.login ? {} : lessons.courses; save(); };
function signOut(error) {
  user = null; trying = null; session = null; cfg.login = null; cfg.name = ''; loginError = error || null; lessons.reset(); keep();
  for (const w of [lessonWin, trainWin]) if (w && !w.isDestroyed()) w.close();
  send({ type: 'logout' }); show();
}
// Преподавателят поиска програма: питаме човека ТУК, после инсталираме. Резултатът се помни, за да не се инсталира пак при ново свързване.
async function install(m) {
  const p = m.proposal || {}, key = m.id + ':' + (p.id || p.app);
  if (installing) { if (installing !== key) setTimeout(() => install(m), 3000); return; }
  if (!cfg.installed[key]) {
    installing = key;
    try { cfg.installed[key] = await I.run({ proposal: p, licenseKey: m.licenseKey, disks, lang: app.getLocale(), documents: app.getPath('documents'), ask: async (o) => { showMain(); return (await dialog.showMessageBox(win, o)).response === 1; } }); }
    catch (e) { cfg.installed[key] = { status: 'failed', log: String(e.message || e).slice(0, 300) }; }
    installing = null;
  }
  cfg.outbox.push(Object.assign({ type: 'task-result', taskId: m.id }, cfg.installed[key])); flush();
}
// Отговор без връзка не се губи: чака в опашката до следващото свързване.
function flush() { while (cfg.outbox.length && ws && ws.readyState === 1) ws.send(JSON.stringify(cfg.outbox.shift())); save(); }

function open(w, page, channel, data) {
  if (w && !w.isDestroyed()) { w.webContents.send(channel, data); w.show(); w.focus(); return w; }
  w = new BrowserWindow({ width: 1000, height: 700, title: 'Pupikes-Install-n-Learn', backgroundColor: '#0f1420', icon: path.join(__dirname, '../icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.cjs') } });
  w.setMenuBarVisibility(false);
  w.loadFile(path.join(__dirname, page));
  w.webContents.on('did-finish-load', () => w.webContents.send(channel, data));
  return w;
}
const showLesson = (l) => { if (!l) return; lessonWin = open(lessonWin, 'lesson.html', 'lesson-data', l); save(); show(); };
// В клуба урокът тръгва в часа си; вкъщи питаме веднъж на ден, а после чака бутонът в прозореца.
async function tick() {
  showLesson(lessons.due(now()));
  if (asking) return;
  const q = lessons.ask(now()); if (!q) { show(); return; }
  asking = true; showMain();
  const T = TEXT();
  const r = await dialog.showMessageBox(win, { type: 'question', message: T.q.replace('{title}', q.title).replace('{no}', q.no), detail: q.lesson + '\n\n' + T.d, buttons: [T.no, T.yes], defaultId: 1, cancelId: 0 }).catch(() => ({ response: 0 }));
  asking = false; if (r.response === 1) showLesson(lessons.open(q.id, now()));
  if (lessons.list(now()).length > 1) tick();
}
const TEXT = () => ({
  bg: { q: '{title}: днес е урок №{no}. Да започнем ли?', d: 'Може и по-късно днес, когато ти е удобно. Ако пропуснеш деня, следващият път е следващият урок.', yes: 'Да, започваме', no: 'По-късно' },
  ru: { q: '{title}: сегодня урок №{no}. Начнём?', d: 'Можно и позже сегодня, когда удобно. Если пропустить день, в следующий раз будет следующий урок.', yes: 'Да, начинаем', no: 'Позже' },
  ky: { q: '{title}: бүгүн №{no} сабак. Баштайлыбы?', d: 'Бүгүн ыңгайлуу убакта кийинчерээк да болот. Күндү өткөрүп жиберсеңиз, кийинки жолу кийинки сабак болот.', yes: 'Ооба, баштайбыз', no: 'Кийинчерээк' }
}[app.getLocale().slice(0, 2)] || { q: '{title}: today is lesson {no}. Shall we start?', d: 'You can also start later today, whenever it suits you. If you miss the day, next time you get the next lesson.', yes: 'Yes, start', no: 'Later' });

function showMain() {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
  win = new BrowserWindow({ width: 560, height: 680, title: 'Pupikes-Install-n-Learn', backgroundColor: '#12151b', icon: path.join(__dirname, '../icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.cjs') } });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'index.html'));
}
ipcMain.handle('state', state);
ipcMain.handle('connect', (_e, address) => { if (!toUrl(address)) return false; cfg.address = String(address).trim(); save(); connect(); return true; });
ipcMain.on('login', (_e, u, pass, remember) => { trying = { user: String(u || ''), pass: String(pass || ''), keep: !!remember }; loginError = null; send({ type: 'login', user: trying.user }); });
ipcMain.on('logout', () => signOut());
ipcMain.on('open-lesson', (_e, id) => showLesson(lessons.open(String(id), now())));
ipcMain.on('autostart', (_e, on) => app.setLoginItemSettings({ openAtLogin: !!on, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath }));
ipcMain.on('train-answer', (_e, p) => {
  p = p || {};
  cfg.outbox.push({ type: 'train-answer', taskId: p.taskId || null, text: String(p.text || ''), drawing: p.drawing || null, course: p.course || null, groupStart: p.groupStart || null, dateKey: p.dateKey || null, lessonNo: p.lessonNo != null ? p.lessonNo : null });
  flush();
});

app.on('second-instance', showMain);
app.on('window-all-closed', () => {});                 // остава до часовника, за да отвори урока навреме
app.whenReady().then(() => {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '../icon.png')).resize({ width: 16, height: 16 }));
  const { trayItem } = require('../pupikes-updater/pupikes-updater.cjs');
  const menu = () => tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Pupikes-Install-n-Learn', click: showMain }, trayItem(menu), { type: 'separator' }, { label: 'Изход / Exit', click: () => app.quit() }]));
  menu();
  tray.on('click', showMain);
  keep(); showMain(); tick();
  I.disks().then((d) => { disks = d; connect(); });
  setInterval(tick, 10000);
});
