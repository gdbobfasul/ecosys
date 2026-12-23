// Version: 1.0252
// Pupikes-Install-n-Learn — преподавател. Прозорец около общия сървър (engine/master/server.cjs), порт 7713.
'use strict';
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const os = require('os');
const path = require('path');
const { LockServer } = require('../engine/master/server.cjs');
const S = require('./store.cjs');
const { limit } = require('../install.cjs');
const bridge = limit(require('../engine/shared/ai-install-bridge.cjs'));

const PORT = Number(process.env.LEARN_PORT) || 7713;
let win = null, server = null, warned = false;
const file = path.join(app.getPath('userData'), 'learn.json');
const clubFile = path.join(app.getPath('appData'), 'Pupikes-Lock', 'clients.json');
function saveStore() {
  try { S.save(file, server.store); warned = false; } catch (e) {
    if (!warned) { warned = true; dialog.showErrorBox('Pupikes-Install-n-Learn', 'Данните не се записаха: ' + e.message); }
  }
}
const ips = () => Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);

ipcMain.handle('get-clients', () => server.list());
ipcMain.handle('get-enrollments', () => server.enrollments());
ipcMain.handle('get-schedule', (_e, { year, month } = {}) => server.monthSchedule(year, month));
ipcMain.handle('get-pricelist', () => server.pricelist());
ipcMain.handle('get-accounting', () => server.accounting());
ipcMain.handle('get-answers', () => server.answers());
ipcMain.handle('get-ai', () => server.aiConfig());
ipcMain.handle('get-app-install', () => server.appInstall());
ipcMain.handle('get-info', () => ({ port: PORT, ips: ips() }));
ipcMain.handle('get-groups', () => server.groups());
ipcMain.handle('ask', (_e, p) => server.cmd(p || {}));
ipcMain.on('cmd', (_e, p) => server.cmd(p));

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
app.whenReady().then(() => {
  server = new LockServer({
    club: () => S.read(clubFile),        // местата в залата и записаните часове; само се чете
    store: S.load(file, clubFile), saveStore, installBridge: bridge,
    onChange: (kind, data) => {
      if (!win || win.isDestroyed()) return;
      if (kind === 'list') win.webContents.send('clients', server.list());
      else if (kind === 'error') win.webContents.send('server-error', data);
    }
  });
  saveStore();
  server.start(PORT, process.env.LEARN_HOST);
  win = new BrowserWindow({ width: 1040, height: 700, title: 'Pupikes-Install-n-Learn', backgroundColor: '#12151b', icon: path.join(__dirname, '../icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') } });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
