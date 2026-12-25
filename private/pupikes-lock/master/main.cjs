/* Pupikes-Club-Manager — МАСТЕР (Electron обвивка около server.cjs). */
'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const { LockServer } = require('./server.cjs');
const { link } = require('./learn-link.cjs');
const { announce } = require('../shared/lan.cjs');
const { Access, allowed } = require('../shared/access.cjs');

const PORT = 7711;
let win = null, server = null, access = null;

const dataFile = () => path.join(app.getPath('userData'), 'clients.json');
function loadStore() { try { return JSON.parse(fs.readFileSync(dataFile(), 'utf8')); } catch { return {}; } }
function saveStore() { try { fs.writeFileSync(dataFile(), JSON.stringify(server.store, null, 2)); } catch {} }

function pushList() { if (access.role && win && !win.isDestroyed()) win.webContents.send('clients', server.list()); }
function localIps() { const n = os.networkInterfaces(); const out = []; for (const k in n) for (const a of n[k] || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address); return out; }

// Всичко минава през входа: без парола не се чете и не се пише нищо; модераторът няма достъп до счетоводството, цените и ИИ.
const get = (ch, fn, adminOnly) => ipcMain.handle(ch, (_ev, q) => (access.role && (!adminOnly || access.role === 'admin') ? fn(q || {}) : null));
get('get-clients', () => server.list());
get('get-enrollments', () => server.enrollments());
get('get-schedule', ({ year, month }) => server.monthSchedule(year, month));
get('get-pricelist', () => server.pricelist());
get('get-accounting', () => server.accounting(), true);
get('get-answers', () => server.answers());
get('get-ai', () => server.aiConfig(), true);
get('get-app-install', () => server.appInstall());
get('get-info', () => ({ port: PORT, ips: localIps(), role: access.role }));
get('get-groups', () => server.groups());
get('get-rooms', (q) => server.rooms(q));
get('get-printed', () => server.printed());
get('get-service', () => server.service());
const run = (p) => (p && allowed(access.role, p.action) ? server.cmd(p, access.role) : { ok: false, error: 'denied' });
ipcMain.handle('ask', (_ev, p) => run(p));                 // като cmd, но с отговор
ipcMain.on('cmd', (_ev, p) => run(p));
const page = () => { if (win && !win.isDestroyed()) win.loadFile(path.join(__dirname, 'renderer', access.role ? 'index.html' : 'login.html')); };
ipcMain.handle('access', () => access.state());
ipcMain.handle('login', (_ev, pass) => { const r = access.login(pass); if (r.ok) setImmediate(page); return r; });
ipcMain.handle('set-access', (_ev, q) => { const was = access.role, r = access.set(q || {}); if (r.ok && !was) setImmediate(page); return r; });
ipcMain.on('logout', () => { access.out(); page(); });

function createWin() {
  win = new BrowserWindow({
    width: 1040, height: 700, title: 'Pupikes-Club-Manager — Мастер', backgroundColor: '#12151b',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  });
  win.setMenuBarVisibility(false);
  win.maximize();                       // да се виждат всички компютри и полета
  page();
}

app.whenReady().then(() => {
  access = new Access(path.join(app.getPath('userData'), 'access.json'));
  server = new LockServer({
    store: loadStore(), saveStore, lessons: false, places: true,
    onChange: (kind, data) => {
      if (kind === 'list') pushList();
      else if (kind === 'error' && win) win.webContents.send('server-error', data);
    },
  });
  try { server.start(PORT); } catch (e) { /* грешката идва и през onChange */ }
  announce({ computers: () => server.store.computers, onError: (e) => console.error('мрежа:', e.message) });   // клиентите сами намират този компютър
  createWin();
  const sync = link(server, path.join(app.getPath('appData'), 'Pupikes-Install-n-Learn', 'learn.json'));
  sync(); setInterval(sync, 10000);
});
app.on('window-all-closed', () => app.quit());
