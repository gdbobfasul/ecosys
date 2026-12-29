/* Pupikes-Club-Manager — МАСТЕР (Electron обвивка около server.cjs). */
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { LockServer } = require('./server.cjs');
const { link } = require('./learn-link.cjs');
const { announce } = require('../shared/lan.cjs'), G = require('../shared/guard.cjs');
const { ClubFiles } = require('../shared/club-files.cjs');
const { Access, allowed } = require('../shared/access.cjs');
const { cloud } = require('./cloud.cjs'), ENV = require('../shared/env-file.cjs');
const { Shots } = require('./shots.cjs'), { Backup } = require('./backup.cjs'), NEW = require('./new-version.cjs');

const PORT = 7711;
let win = null, server = null, access = null, net = null;
// Паролите: D:\Pupikes\private\configs\.env (пътят се записва при билда; програмата е само за този компютър).
const SECRETS = (!app.isPackaged && process.env.PL_SECRETS) || require('../package.json').clubSecrets || path.join(__dirname, '../../configs/.env');

let files = null;                                          // резервациите и счетоводството са в отделни файлове
const loadStore = () => (files = new ClubFiles(app.getPath('userData'))).load();
// При много хора наведнъж: първата промяна се записва веднага, следващите заедно, най-много веднъж на 2 секунди.
const calm = (fn, ms) => { let timer = null, again = false; const run = () => { fn(); timer = setTimeout(() => { timer = null; if (again) { again = false; run(); } }, ms); }; const f = () => { if (timer) again = true; else run(); }; f.now = () => { if (again) { again = false; fn(); } }; return f; };
const saveStore = calm(() => files.save(server.store), 2000);
const MEDIA = () => path.join(app.getPath('userData'), 'otgovori'), mediaFile = (id, k) => path.join(MEDIA(), Number(id) + '-' + (k === 'audio' ? 'audio' : 'drawing') + '.txt');
const media = { put(id, k, v) { fs.mkdirSync(MEDIA(), { recursive: true }); fs.writeFileSync(mediaFile(id, k), v); }, get(id, k) { try { return fs.readFileSync(mediaFile(id, k), 'utf8'); } catch { return null; } } };
app.on('will-quit', () => { if (server) { saveStore.now(); if (backup) backup.local(); } });     // последните данни за деня
const shots = new Shots(path.join(app.getPath('userData'), 'skriinshoti'));
let backup = null, fresh = null, own = null; const RELEASE = require('../package.json').clubRelease || null; if (RELEASE) process.env.PL_LESSONS = path.join(RELEASE, '../shared/lessons-full');

const pushList = calm(sendList, 700);
function sendList() { if (access.role && win && !win.isDestroyed()) win.webContents.send('clients', server.list()); }
function localIps() { const n = os.networkInterfaces(); const out = []; for (const k in n) for (const a of n[k] || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address); return out; }

// Всичко минава през входа: без парола не се чете и не се пише нищо; модераторът няма достъп до счетоводството, цените и ИИ.
const get = (ch, fn, adminOnly) => ipcMain.handle(ch, (_ev, q) => (access.role && (!adminOnly || access.role === 'admin') ? fn(q || {}) : null));
get('get-clients', () => server.list());
get('get-enrollments', () => server.enrollments());
get('get-schedule', ({ year, month }) => server.monthSchedule(year, month));
get('get-pricelist', () => server.pricelist());
get('get-accounting', () => server.accounting(), true);
get('get-answers', () => server.answers());
get('get-train-time', () => server.trainTime());
get('get-ai', () => server.aiConfig(), true);
get('get-app-install', () => server.appInstall());
get('get-info', () => ({ version: app.getVersion(), port: PORT, ips: localIps(), role: access.role, net: net ? net.state() : '' }));
get('get-groups', () => server.groups());
get('get-rooms', (q) => server.rooms(q));
get('get-printed', () => server.printed());
get('get-service', () => server.service());
// Последните версии на сайта: име на програмата → версия. Без връзка остава последното видяно.
let latest = {}, latestAt = 0;
get('get-latest', async () => {
  if (Date.now() - latestAt > 60000) try {
    const r = await fetch('https://pupikes.app/updates.json?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(15000) }), w = r.ok && (await r.json()).windows;
    if (w) { latest = Object.fromEntries(Object.values(w).filter((x) => x.setup && /-Setup\.exe$/.test(x.setup.file)).map((x) => [x.setup.file.replace(/-Setup\.exe$/, ''), x.version])); latestAt = Date.now(); }
  } catch {}
  return { ok: Date.now() - latestAt < 120000, map: latest };
}, true);
get('get-runs', () => server.runs.view(), true);
// Скрийншотите: do = list | size | folder | get | save | del. Изтритият отива в кошчето на Windows.
get('shots', async ({ do: what, code, name }) => {
  try {
    if (what === 'list') return shots.list(code);
    if (what === 'size') return shots.size();
    if (what === 'folder') return { ok: !await shell.openPath(shots.dir) };
    const f = shots.file(code, name);
    if (what === 'get') return 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64');
    if (what === 'del') { await shell.trashItem(f); shots.list(code); pushList(); return { ok: true }; }
    if (what === 'save') {
      const c = server.store.computers[code] || {}, d = new Date(Number(name.slice(0, 13))), z = (n) => String(n).padStart(2, '0');
      const as = `${String((c.kind === 'office' ? 'PC-' + c.slot : c.name || c.host) || code).replace(/[^\p{L}\p{N}._-]+/gu, '_')}_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}.jpg`;
      const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), as), filters: [{ name: 'JPEG', extensions: ['jpg'] }] });
      if (r.canceled) return { ok: false, error: 'cancel' }; fs.copyFileSync(f, r.filePath); return { ok: true };
    }
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
  return { ok: false };
}, true);
// Поглежда се при всяко питане и при самото натискане: след нова компилация старият инсталатор вече го няма.
const lookNew = () => (fresh = RELEASE ? NEW.look(RELEASE, app.getVersion()) : null);
get('get-new', () => (lookNew() || {}).version || null, true);
get('install-new', () => { if (!lookNew() || !NEW.good(fresh)) return { ok: false }; shell.openPath(fresh.exe); setTimeout(() => app.quit(), 500); return { ok: true }; }, true);
// Копията: do = state | now | copies | restore | file
let seen = []; get('backup', async (q) => {
  if (q.do === 'now') { backup.set(q); return backup.run(); }
  if (q.do === 'copies') return (seen = await backup.copies()).map((c, i) => ({ i, name: c.name, where: c.where }));
  if (q.do === 'restore') {
    let c = seen[q.i]; if (q.i === 'file') { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Pupikes-Club-Backup', extensions: ['pkb'] }] }); if (r.canceled) return { ok: false, error: 'cancel' }; c = { from: 'file', path: r.filePaths[0] }; }
    const r = c ? await backup.restore(c) : { ok: false }; if (r.ok) { server.stop(); app.relaunch(); app.exit(0); } return r;      // без will-quit: старите данни да не се запишат отгоре
  }
  return backup.state();
}, true);
const run = (p) => { if (!p || !allowed(access.role, p.action)) return { ok: false, error: 'denied' }; const r = server.cmd(p, access.role); return p.action === 'demo' && p.code === 'ADMIN' && r && r.ok && own ? { ...r, getting: own.missing() } : r; };
ipcMain.handle('ask', (_ev, p) => run(p));                 // като cmd, но с отговор
ipcMain.on('cmd', (_ev, p) => run(p));
const page = () => { if (win && !win.isDestroyed()) win.loadFile(path.join(__dirname, 'renderer', access.role ? 'index.html' : 'login.html')); };
ipcMain.handle('access', () => access.state());
ipcMain.handle('login', (_ev, pass) => { const r = access.login(pass); if (r.ok) setImmediate(page); return r; });
ipcMain.handle('set-access', (_ev, q) => { const was = access.role, r = access.set(q || {}); if (r.ok && !was) setImmediate(page); return r; });
ipcMain.on('logout', () => { access.out(); page(); });

function createWin() {
  win = new BrowserWindow({
    width: 1040, height: 700, title: 'Pupikes-Club-Manager-admin', backgroundColor: '#12151b',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  });
  win.setMenuBarVisibility(false);
  win.maximize();                       // да се виждат всички компютри и полета
  page();
}

// -admin работи само на един компютър. Своя го познава по machine.json; непознат компютър пита сървъра (shared/guard.cjs), който помни
// къде е администраторът. Който има паролата на моста в .env, е собственикът: така програмата се мести на нов компютър.
const LOG = () => path.join(app.getPath('userData'), 'opiti-kradba.log'), note = (kind, info) => { try { fs.appendFileSync(LOG(), new Date().toISOString() + ' ' + kind + ' ' + JSON.stringify(info) + '\n'); } catch {} };
const HUB = (!app.isPackaged && process.env.PL_RELAY) || G.RELAY;
async function machineCheck() {
  const MACH = path.join(app.getPath('userData'), 'machine.json'), live = G.machine();
  let saved = null; try { saved = JSON.parse(fs.readFileSync(MACH, 'utf8')); } catch {}
  const keep = () => { try { fs.writeFileSync(MACH, JSON.stringify({ ...live, firstAt: (saved && saved.firstAt) || new Date().toISOString() })); } catch {} return true; };
  if (saved && G.same(saved, live)) return true;
  if (ENV.read(SECRETS, ENV.BRIDGE)) return keep();
  if (!app.isPackaged && !process.env.PL_RELAY) return keep();                 // пускане от кода при разработка
  const r = await G.askHub(HUB, { what: 'admin', ...live });
  if (r && r.result !== 'foreign') { r.close(); return keep(); }
  if (!r && !saved) { const stay = () => {}; app.on('window-all-closed', stay); await require('../shared/ask.cjs').say(require('../shared/texts.cjs').all(() => app.getName()), ['noNet']); app.exit(0); return false; }
  note('admin-foreign', live);
  const stay = () => {}; app.on('window-all-closed', stay);
  const text = await require('../shared/ask.cjs').ask('blocked', () => true); if (text && r) await r.contact(text);
  app.exit(0); return false;
}

app.whenReady().then(async () => {
  if (!await machineCheck()) return;
  access = new Access(path.join(app.getPath('userData'), 'access.json'), SECRETS);
  server = new LockServer({
    store: loadStore(), saveStore, media, shots, lessons: false, places: true, signKey: () => ENV.read(SECRETS, ENV.SIGN), runKey: () => ENV.read(SECRETS, ENV.RUN), siteAuth: () => { const p = ENV.read(SECRETS, 'APK_GATE_PASS'); return p ? Buffer.from((ENV.read(SECRETS, 'APK_GATE_USER') || 'pupikes') + ':' + p).toString('base64') : ''; },
    onChange: (kind, data) => {
      if (kind === 'list') pushList();
      else if (kind === 'error' && win) win.webContents.send('server-error', data);
    },
  });
  // Примерен урок на този компютър: Install-n-Learn се пуска чак при първия такъв урок; ако я няма, се тегля сама.
  server.onOwnLesson = (m, demo) => {
    if (!own) { if (!demo) return; own = require('../client/learn.cjs')({ home: false, code: 'ADMIN', send: (x) => { if (x.type === 'lang') server.ownLang(x); return true; }, log: (t) => console.log(t), tell: () => {}, onResult: () => {} }); own.online(true); }
    own.onMsg(m);
  };
  try { server.start(PORT); } catch (e) { /* грешката идва и през onChange */ }
  announce({ computers: () => server.store.computers, onError: (e) => console.error('мрежа:', e.message) });   // клиентите сами намират този компютър
  net = cloud(server, { fp: G.machine(), onEvent: (ev) => server.hubEvent(ev), password: () => ENV.read(SECRETS, ENV.BRIDGE), url: (!app.isPackaged && process.env.PL_RELAY) || undefined, onState: (s) => { if (access.role && win && !win.isDestroyed()) win.webContents.send('net', s); } });   // домашните компютри през интернет
  createWin();
  backup = new Backup({ dir: app.getPath('userData'), flush: () => files.save(server.store), sign: () => ENV.read(SECRETS, ENV.SIGN), prefer: path.parse(path.resolve(SECRETS)).root.slice(0, 2), root: (!app.isPackaged && process.env.PL_BACKUP) || null,
    online: () => server.officeOnline(), send: (code, m) => { if (!server.officeOnline().some((x) => x.code === code)) return false; server._send(code, m); return true; } });
  server.onBackup = (code, m) => backup.onMsg(code, m);
  // Непознат компютър (office извън мрежата, чужд админ, повторна home-инсталация): записваме следите и те известяваме по имейл.
  // Писмото за случилото се през интернет го праща сървърът; ако не е успял (ev.mailed = false) или е в нашата мрежа — ние.
  server.onIntrusion = (kind, info, ev) => { note(kind, info); if (ev && ev.mailed) return;
    net.mail(kind, info).then((ok) => ok || require('../shared/notify-mail.cjs').intrusion(SECRETS, kind, info).then((r) => { if (!r.ok) note('писмото не тръгна', { why: r.reason || r.status }); })).catch(() => {});
  };
  const copy = () => backup.tick().catch((e) => console.error('копие:', e.message)); setTimeout(copy, 60000); setInterval(copy, 600000);
  const sync = link(server, path.join(app.getPath('appData'), 'Pupikes-Install-n-Learn', 'learn.json'));
  sync(); setInterval(sync, 10000);
});
app.on('window-all-closed', () => app.quit());
