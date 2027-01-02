// Version: 1.0252
// Pupikes-Authenticator за компютър: същото приложение като на телефона (web/ идва от rustore/authenticator при билд).
// Сейфът е шифрован и стои в %APPDATA%\Pupikes-Authenticator.
'use strict';
process.env.TZ = 'Asia/Bishkek';      // часовете навсякъде са по Бишкек, каквото и да показва часовникът на Windows
const { app, BrowserWindow, Menu, protocol, net, session, shell } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const WEB = path.join(__dirname, 'web'), HOME = 'pupikes://authenticator/index.html';

protocol.registerSchemesAsPrivileged([{ scheme: 'pupikes', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win = null;
  require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-authenticator', busy: () => false });
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Pupikes', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { role: 'quit' }] }]));
    protocol.handle('pupikes', (req) => {
      const u = new URL(req.url), f = path.normalize(path.join(WEB, decodeURIComponent(u.pathname)));
      if (u.host !== 'authenticator' || !f.startsWith(WEB + path.sep)) return new Response('', { status: 404 });
      return net.fetch(pathToFileURL(f).href);
    });
    // камера (сканиране на QR) и клипборд — само за самото приложение
    const mine = (url) => String(url).startsWith('pupikes://authenticator');
    session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(mine(wc.getURL()) && /^(media|clipboard-sanitized-write|clipboard-read)$/.test(perm)));
    win = new BrowserWindow({ width: 480, height: 860, minWidth: 340, minHeight: 480, title: 'Pupikes-Authenticator', backgroundColor: '#0e151d', icon: path.join(__dirname, 'icon.png'),
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
    win.setMenuBarVisibility(false);
    win.on('page-title-updated', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!mine(url)) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
    win.loadURL(HOME);
  });
  app.on('window-all-closed', () => app.quit());
}
