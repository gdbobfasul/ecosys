// Version: 1.0253
// Pupikes-Accounting — счетоводството на клуба: данните са от Pupikes-Club-Manager-admin на същия компютър, поправките са тук.
'use strict';
process.env.TZ = 'Asia/Bishkek';      // часовете навсякъде са по Бишкек, каквото и да показва часовникът на Windows
const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path');
const { Books } = require('./books.cjs'), { Door } = require('./door.cjs');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  const DIR = (!app.isPackaged && process.env.PA_DIR) || path.join(app.getPath('appData'), 'Pupikes-Lock'), ENV = (!app.isPackaged && process.env.PA_ENV) || require('./engine/env-path.json'), door = new Door(ENV), books = new Books(DIR);
  let win = null, role = null, photo = '', busy = false;
  require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-accounting', busy: () => busy || !!role });
  const only = (ch, fn) => ipcMain.handle(ch, (_e, ...a) => (role ? fn(...a) : { ok: false, error: 'denied' }));

  ipcMain.handle('state', () => ({ role, ready: door.ready(), lang: app.getLocale() }));
  ipcMain.handle('login', (_e, pass) => { const r = door.login(String(pass || '')); if (r.ok) role = r.role; return r; });
  ipcMain.handle('logout', () => { role = null; photo = ''; return { ok: true }; });
  only('view', (q) => books.view(q)); only('stamp', () => books.stamp());
  only('edit', (key, q) => books.edit(role, key, q)); only('remove', (key) => books.remove(role, key)); only('add', (q) => books.add(role, q));
  only('pick', async () => { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JPG, PNG, WEBP', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] }); photo = r.canceled ? '' : r.filePaths[0]; return photo ? path.basename(photo) : ''; });
  only('note', (key, q) => { const r = books.note(role, key, { kind: q.kind, text: q.text, photo: q.photo ? photo : '' }); if (r.ok) photo = ''; return r; });      // пътят до снимката не идва от прозореца
  only('photo', (name) => books.photo(name));
  // Отчетът се прави от готовия HTML на прозореца; в скрития прозорец няма скриптове
  only('pdf', async (html, name) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), String(name).replace(/[\\/:*?"<>|]/g, '-').slice(0, 120) + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] }); if (r.canceled) return { ok: false, error: 'canceled' };
    const tmp = path.join(os.tmpdir(), `pa-${process.pid}-${Date.now()}.html`); busy = true; let w;
    try { fs.writeFileSync(tmp, String(html)); w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } }); await w.loadFile(tmp); fs.writeFileSync(r.filePath, await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;text-align:center;font-size:9px;color:#555"><span class="pageNumber"></span> / <span class="totalPages"></span></div>', margins: { top: 0.5, bottom: 0.6, left: 0.5, right: 0.5 } })); shell.showItemInFolder(r.filePath); return { ok: true }; }
    catch (e) { return { ok: false, error: e.code || e.message }; } finally { busy = false; if (w) w.destroy(); fs.rmSync(tmp, { force: true }); }
  });

  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({ width: 1180, height: 820, minWidth: 420, minHeight: 480, title: 'Pupikes-Accounting', backgroundColor: '#f7f1e8', icon: path.join(__dirname, 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', (e) => e.preventDefault()); win.loadFile(path.join(__dirname, 'index.html'));
  });
  app.on('window-all-closed', () => app.quit());
}
