// Version: 1.0252
// Pupikes-Install-n-Learn: отваря урока в учебния час, връща отговорите и инсталира. Всичко идва от клиентската програма на клуба
// (--club, виж ../launch.cjs и private/pupikes-lock/client/learn.cjs) и важи само с подпис от клуба (seal.cjs).
'use strict';
const { app, BrowserWindow, dialog, ipcMain, Tray, Menu, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const { Lessons } = require('./logic.cjs');
const SEAL = require('../engine/shared/seal.cjs');
const LOGIN = require('../engine/shared/login.cjs');
const I = require('../install.cjs');
const LANGS = require('./langs.js');

const PUB = (!app.isPackaged && process.env.PL_PUB) || require('../engine/shared/club-key.json').pub;
let viaClub = global.__club, clubHome = true;
const file = path.join(app.getPath('userData'), 'student-club.json');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
const cfg = Object.assign({ code: null, outbox: [], installed: {}, started: {}, login: null }, readJson(file));
delete cfg.courses;                                          // уроците не се пазят тук, а при клиента, шифровани
if (!LANGS.CODES.includes(cfg.lang)) cfg.lang = LANGS.pick(app.getLocale());                 // уроците идват на този език; преводите са при администратора
const save = () => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(cfg, null, 1)); } catch {} };
const lessons = new Lessons({}, cfg.started), now = () => (!app.isPackaged && process.env.PL_NOW ? Number(process.env.PL_NOW) : Date.now());
let user = cfg.login ? cfg.login.user : null, trying = null, session = cfg.login, loginError = null;   // session: ключът за ново влизане след прекъсната връзка (само в паметта); user = влязъл; без „запомни ме“ нищо не остава на компютъра
let ws = null, retry = null, connected = false, win = null, lessonWin = null, trainWin = null, tray = null, trayMenu = null;
let installing = null, disks = [], marks = {};              // marks: оценките от клуба по курс
global.__learnBusy = () => !!installing || [lessonWin, trainWin].some((w) => w && !w.isDestroyed());

const state = () => ({ code: cfg.code, connected, user, name: cfg.name || '', loginError, seat: !clubHome, courses: lessons.list(now()).map((c) => ({ ...c, marks: marks[c.id] || [], pics: PICS.state(c.key) })) });
const PICS = require('./pictures.cjs')({ dir: path.join(app.getPath('userData'), 'pics'), site: (!app.isPackaged && process.env.PL_SITE) || undefined, onChange: (done) => { show(); if (done && lessonWin && !lessonWin.isDestroyed()) lessonWin.webContents.send('pics-ready'); } });
const show = () => { if (win && !win.isDestroyed()) win.webContents.send('state', state()); if (tray) tray.setToolTip('Pupikes-Install-n-Learn' + (connected ? ' ✓' : '')); };

function connect() {
  clearTimeout(retry);
  if (ws) { ws.removeAllListeners(); ws.on('error', () => {}); ws.close(); ws = null; }
  connected = false; show();
  const me = ws = new WebSocket(viaClub, { handshakeTimeout: 8000 });
  me.on('open', () => clearTimeout(lonely));
  me.on('message', (b) => { let m; try { m = JSON.parse(b); } catch { return; } onMsg(m); });
  me.on('error', () => {});
  me.on('close', () => { if (ws !== me) return; connected = false; show(); retry = setTimeout(connect, 4000); clearTimeout(lonely); lonely = setTimeout(leave, 60000); });
}
// Клиентът на клуба е спрян: и ние спираме, но не по средата на урок.
let lonely = null; function leave() { if (global.__learnBusy()) lonely = setTimeout(leave, 60000); else app.quit(); }
global.__setClub = (url) => { if (url !== viaClub) { viaClub = url; connect(); } };
let watchUntil = 0;      // домашният човек е разрешил всичко до този час (режимът е в Pupikes-Club-Client-home)
function onMsg(m) {
  if (m.type === 'watch') { watchUntil = Number(m.until) || 0; return; }
  if (m.type === 'club') { clubHome = m.home; cfg.code = m.code; wasBusy = ''; if (!clubHome) { user = session = cfg.login = null; } send({ type: 'lang', lang: cfg.lang }); send({ type: 'who', user: cfg.login ? cfg.login.user : null }); show(); return; }
  if (m.type === 'show') return showMain();
  if (m.type === 'away') { connected = false; show(); return; }
  if (m.type === 'courses') { marks = m.marks || {}; for (const id of Object.keys(lessons.courses)) if (!m.ids.includes(Number(id))) lessons.remove(id); keep(); show(); return; }
  if (m.type === 'welcome') { connected = true; show(); if (session) { trying = { ...session, keep: !!cfg.login }; send({ type: 'login', user: trying.user }); return; } flush(); }     // текущите курсове идват веднага след това
  else if (m.type === 'login-challenge') {
    if (!trying) return;
    if (trying.salt !== m.salt) { if (trying.pass == null) { signOut('bad'); return; } trying.salt = m.salt; trying.key = LOGIN.makeKey(trying.pass, m.salt); }
    delete trying.pass; send({ type: 'login-proof', proof: LOGIN.proof(trying.key, m.nonce) }); return;
  }
  else if (m.type === 'login-ok') { user = m.user; cfg.name = m.name; loginError = null; if (trying) session = { user: m.user, salt: trying.salt, key: trying.key }; cfg.login = trying && trying.keep ? session : null; trying = null; flush(); }
  else if (m.type === 'login-fail') { if (['bad', 'bound', 'other', 'freed'].includes(m.error)) signOut(m.error); else { trying = null; loginError = m.error; show(); } flush(); return; }
  else if (m.type === 'course-data') { const old = (lessons.courses[m.enrollment.id] || {}).lang; lessons.set(SEAL.openCourse(PUB, cfg.code, m)); if (old && old !== m.lang && current && current.id === m.enrollment.id && lessonWin && !lessonWin.isDestroyed()) showLesson(lessons.open(String(current.id), now(), current.view) || lessons.open(String(current.id), now())); clearTimeout(ticking); ticking = setTimeout(tick, 300); pictures(m.course.key); }
  else if (m.type === 'enroll-remove') lessons.remove(m.id);
  else if (m.type === 'train-screen') trainWin = open(trainWin, 'train.html', 'train-items', m);
  else if (m.type === 'task-approved') return void install(m);
  else return;
  keep(); show();
}
let ticking = null, asking = false;
// Вкъщи снимките се теглят с бутон, веднъж; в залата — сами, щом курсът дойде.
const pictures = (k) => PICS.look().then(() => { if (!clubHome && !PICS.state(k).have && PICS.state(k).size) PICS.get(k); });
ipcMain.on('pics-get', (_e, k) => PICS.get(String(k))); ipcMain.handle('pic', (_e, k, id) => PICS.pic(String(k), String(id)));
const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const keep = save;
function signOut(error) {
  user = null; trying = null; session = null; cfg.login = null; cfg.name = ''; loginError = error || null; marks = {}; lessons.reset(); keep();
  for (const w of [lessonWin, trainWin]) if (w && !w.isDestroyed()) w.close();
  send({ type: 'logout' }); show();
}
// Преподавателят поиска програма: питаме човека ТУК, после инсталираме. Резултатът се помни, за да не се инсталира пак при ново свързване.
async function install(m) {
  if (!SEAL.jobOk(PUB, cfg.code, m)) { cfg.outbox.push({ type: 'task-result', taskId: m.id, status: 'rejected', log: 'няма подпис от клуба' }); return flush(); }
  const p = m.proposal || {}, key = m.id + ':' + (p.id || p.app);
  if (installing) { if (installing !== key) setTimeout(() => install(m), 3000); return; }
  if (!cfg.installed[key]) {
    installing = key; busyNow();
    try { cfg.installed[key] = await I.run({ proposal: p, licenseKey: m.licenseKey, disks, lang: cfg.lang, documents: app.getPath('documents'), ask: async (o) => { if (!clubHome || Date.now() < watchUntil) return true; showMain(); return (await dialog.showMessageBox(win, o)).response === 1; } }); }
    catch (e) { cfg.installed[key] = { status: 'failed', log: String(e.message || e).slice(0, 300) }; }
    installing = null; busyNow();
  }
  cfg.outbox.push(Object.assign({ type: 'task-result', taskId: m.id }, cfg.installed[key])); flush();
}
// Отговор без връзка не се губи: чака в опашката до следващото свързване.
function flush() { while (cfg.outbox.length && ws && ws.readyState === 1 && connected) ws.send(JSON.stringify(cfg.outbox.shift())); save(); }

function open(w, page, channel, data) {
  if (w && !w.isDestroyed()) { w.webContents.send(channel, data); w.show(); w.focus(); return w; }
  w = new BrowserWindow({ width: 1000, height: 700, title: 'Pupikes-Install-n-Learn', backgroundColor: '#0f1420', icon: path.join(__dirname, '../icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.cjs') } });
  w.setMenuBarVisibility(false);
  w.loadFile(path.join(__dirname, page));
  w.webContents.on('did-finish-load', () => w.webContents.send(channel, data));
  return w;
}
let current = null;                                    // отвореният урок: клиентът на клуба брои времето му
const showLesson = (l) => { if (!l) return; current = { id: l.id, ...(l.today || { date: l.date, no: l.no }), view: l.date };      // времето при стар урок е за днешния ден
  lessonWin = open(lessonWin, 'lesson.html', 'lesson-data', l); save(); show(); };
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
}[cfg.lang] || LANGS.part(cfg.lang, 'd') || { q: '{title}: today is lesson {no}. Shall we start?', d: 'You can also start later today, whenever it suits you. If you miss the day, next time you get the next lesson.', yes: 'Yes, start', no: 'Later' });

function showMain() {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
  win = new BrowserWindow({ width: 560, height: 680, title: 'Pupikes-Install-n-Learn', backgroundColor: '#12151b', icon: path.join(__dirname, '../icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.cjs') } });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'index.html'));
}
ipcMain.handle('state', state);
ipcMain.on('login', (_e, u, pass, remember) => { trying = { user: String(u || ''), pass: String(pass || ''), keep: !!remember }; loginError = null; send({ type: 'login', user: trying.user }); });
ipcMain.on('logout', () => signOut());
ipcMain.on('open-lesson', (_e, id, date) => showLesson(lessons.open(String(id), now(), date ? String(date) : undefined)));
ipcMain.on('lang', (e) => { e.returnValue = cfg.lang; });
ipcMain.on('set-lang', (_e, code, id) => {
  if (!LANGS.CODES.includes(code)) return; if (id == null || clubHome) { cfg.lang = code; save(); send({ type: 'lang', lang: code }); if (trayMenu) trayMenu(); }
  for (const k of id != null ? [id] : clubHome ? Object.keys(lessons.courses) : []) send({ type: 'lang', lang: code, id: Number(k) });
  if (id == null && win && !win.isDestroyed()) win.reload();
});
ipcMain.on('train-answer', (_e, p) => {
  p = p || {};
  cfg.outbox.push({ type: 'train-answer', id: Number(p.id) || null, lang: p.lang || null, given: Array.isArray(p.given) ? p.given : null, audio: p.audio || null, taskId: p.taskId || null, text: String(p.text || ''), drawing: p.drawing || null, course: p.course || null, groupStart: p.groupStart || null, dateKey: p.dateKey || null, lessonNo: p.lessonNo != null ? p.lessonNo : null });
  flush();
});

app.on('second-instance', (_e, argv) => { if (!argv.some((a) => a.startsWith('--club='))) showMain(); });
let wasBusy = ''; function busyNow() {
  const seen = lessonWin && !lessonWin.isDestroyed() && !lessonWin.isMinimized(), m = JSON.stringify({ type: 'busy', on: global.__learnBusy(), lesson: seen ? current : null });
  if (m !== wasBusy && ws && ws.readyState === 1) { wasBusy = m; ws.send(m); }
}   // клиентът не се обновява по средата на урок
app.on('window-all-closed', () => {});                 // остава до часовника, за да отвори урока навреме
app.whenReady().then(() => {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '../icon.png')).resize({ width: 16, height: 16 }));
  // Менюто за ъпдейт идва само на български; преводите са в екрана на самия ъпдейт (update-ui.js), езикът е избраният в програмата.
  const UP = require('../pupikes-updater/pupikes-updater.cjs'), X = UP._test, W = new Function('return ' + /var T = (\{[\s\S]*?\n  \});/.exec(fs.readFileSync(path.join(__dirname, '../pupikes-updater/update-ui.js'), 'utf8'))[1])();
  const u = (k) => W[k][cfg.lang] || W[k][String(cfg.lang).slice(0, 2)] || W[k].en, modes = ['half', 'daily', 'weekly', 'monthly', 'off'];
  const trayItem = (again) => {
    const it = UP.trayItem(again); it.label = u('title');
    it.submenu.forEach((x, i) => { if (x.type === 'radio') x.label = u(modes[i]); else if (x.enabled === false && !x.click) x.label = u('managed'); else if (x.click) { x.label = u('check'); x.click = async () => {
      const ok = await X.check(), ready = ok && X.st.status === 'ready';
      const r = await dialog.showMessageBox({ title: 'Pupikes-Install-n-Learn', message: 'Pupikes-Install-n-Learn\n' + (ready ? u('ready') + ' ' + X.st.latest : ok ? u('latest') + ' (' + app.getVersion() + ')' : u('error')), buttons: ready ? [u('install'), u('later')] : ['OK'], cancelId: 1 });
      if (ready && r.response === 0) { const say = (content) => { try { tray.displayBalloon({ title: 'Pupikes-Install-n-Learn', content }); } catch {} }; say(u('downloading') + ': ' + X.st.latest); if (await X.install() === false) say(u('error')); }
    }; } });
    return it;
  };
  const menu = trayMenu = () => tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Pupikes-Install-n-Learn', click: showMain }, trayItem(menu)]));
  menu();
  tray.on('click', showMain);
  keep(); if (!process.argv.includes('--hidden')) showMain(); tick();
  I.disks().then((d) => { disks = d; connect(); });
  setInterval(tick, 10000); setInterval(busyNow, 5000);
});
