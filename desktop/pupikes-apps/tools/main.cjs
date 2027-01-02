// Version: 1.0252
// Pupikes-Tools за компютър: същите инструменти като в телефона (web/ идва от rustore/services-toolkit при билд).
'use strict';
process.env.TZ = 'Asia/Bishkek';      // часовете навсякъде са по Бишкек, каквото и да показва часовникът на Windows
const { app, BrowserWindow, Menu, protocol, net, session, shell } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const WEB = path.join(__dirname, 'web'), HOME = 'pupikes://tools/index.html';

protocol.registerSchemesAsPrivileged([{ scheme: 'pupikes', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win = null;
  require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-tools', offers: ['pupikes-manager'], busy: () => false });
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Pupikes', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { role: 'quit' }] }]));
    protocol.handle('pupikes', (req) => {
      const u = new URL(req.url), f = path.normalize(path.join(WEB, decodeURIComponent(u.pathname)));
      if (u.host !== 'tools' || !f.startsWith(WEB + path.sep)) return new Response('', { status: 404 });
      return net.fetch(pathToFileURL(f).href);
    });
    const mine = (url) => String(url).startsWith('pupikes://tools'), ses = session.defaultSession;
    // камера, микрофон, известия, клипборд — само за самото приложение
    ses.setPermissionRequestHandler((wc, perm, cb) => cb(mine(wc.getURL()) && /^(media|notifications|geolocation|clipboard-sanitized-write|clipboard-read)$/.test(perm)));
    // Скраперът, курсовете и проверките четат чужди сайтове. На телефона това минава през CapacitorHttp (без CORS);
    // тук същото: отговорите към нашата страница са разрешени за четене.
    ses.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
      if (!/^(xhr|other)$/.test(d.resourceType) || !(mine(d.referrer) || (win && d.webContentsId === win.webContents.id))) return cb({});
      const h = {}; for (const k of Object.keys(d.responseHeaders || {})) if (!/^access-control-/i.test(k)) h[k] = d.responseHeaders[k];
      h['Access-Control-Allow-Origin'] = ['*']; h['Access-Control-Allow-Headers'] = ['*, Authorization, Content-Type, Add-Padding']; h['Access-Control-Allow-Methods'] = ['*'];
      cb(d.method === 'OPTIONS' ? { responseHeaders: h, statusLine: 'HTTP/1.1 200 OK' } : { responseHeaders: h });
    });
    win = new BrowserWindow({ width: 1040, height: 860, minWidth: 340, minHeight: 480, title: 'Pupikes-Tools', backgroundColor: '#0e151d', icon: path.join(__dirname, 'icon.png'),
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
    win.setMenuBarVisibility(false);
    win.on('page-title-updated', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!mine(url)) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
    win.loadURL(HOME);
  });
  app.on('window-all-closed', () => app.quit());
}
