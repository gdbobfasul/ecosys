// Version: 1.0252
// Pupikes-Chat за компютър: отваря същия чат като приложението за телефон.
'use strict';
process.env.TZ = 'Asia/Bishkek';      // часовете навсякъде са по Бишкек, каквото и да показва часовникът на Windows
const { app, BrowserWindow, Menu, session, shell } = require('electron');
const path = require('path');
const HOME = 'https://my.girl.place/';
const OURS = /(^|\.)(girl\.place|kaji\.kak\.si|take\.offbitch\.com|pupikes\.app|stripe\.com)$/;   // както в rustore|huawei/chat/capacitor.config.json
const ours = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && OURS.test(x.hostname); } catch { return false; } };

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win = null, retry = null;
  require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-chat', busy: () => false });
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(ours(wc.getURL()) && /^(media|notifications|geolocation|clipboard-sanitized-write|fullscreen)$/.test(perm)));
    win = new BrowserWindow({ width: 980, height: 760, minWidth: 340, minHeight: 420, title: 'Pupikes-Chat', backgroundColor: '#0d1117', icon: path.join(__dirname, 'icon.png'),
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
    win.on('page-title-updated', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(({ url }) => { if (ours(url)) win.loadURL(url); else if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!ours(url)) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
    win.webContents.on('did-fail-load', (_e, code, _d, _u, main) => {
      if (!main || code === -3) return;               // -3 = прекъснато от ново отваряне
      win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="margin:0;height:100vh;display:grid;place-items:center;background:#0d1117;color:#e6edf3;font:18px Segoe UI">Няма връзка с чата. Опитвам пак…</body>'));
      clearTimeout(retry); retry = setTimeout(() => win && !win.isDestroyed() && win.loadURL(HOME), 6000);
    });
    win.loadURL(HOME);
  });
  app.on('window-all-closed', () => app.quit());
}
