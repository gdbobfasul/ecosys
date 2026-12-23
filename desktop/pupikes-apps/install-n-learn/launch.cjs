// Version: 1.0252
// Pupikes-Install-n-Learn — обученията, отделени от Pupikes-Club-Manager. Една програма за двете страни:
// преподавател (курсисти, график, цени, отговори, инсталиране и настройване) и курсист (уроци, задачи; инсталира само след съгласие).
'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  const file = path.join(app.getPath('userData'), 'role.json');
  const arg = (process.argv.find((a) => a.startsWith('--role=')) || '').split('=')[1];
  let role = arg; if (!role) try { role = JSON.parse(fs.readFileSync(file, 'utf8')).role; } catch {}
  require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-install-n-learn', busy: () => !!(global.__learnBusy && global.__learnBusy()) });
  const save = (r) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ role: r })); };
  const go = () => require(role === 'student' ? './student/main.cjs' : './operator/main.cjs');

  ipcMain.on('change-role', () => {
    save(null);
    app.relaunch({ execPath: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: app.isPackaged ? [] : process.argv.slice(1).filter((a) => !a.startsWith('--role=')) });
    app.__allowQuit = true; app.quit();
  });
  if (role === 'student' || role === 'teacher') go();
  else app.whenReady().then(() => {
    const w = new BrowserWindow({ width: 560, height: 420, title: 'Pupikes-Install-n-Learn', backgroundColor: '#12151b', icon: path.join(__dirname, 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'student/preload.cjs') } });
    w.setMenuBarVisibility(false);
    w.loadFile(path.join(__dirname, 'student/choose.html'));
    ipcMain.once('role', (_e, r) => {
      role = r === 'student' ? 'student' : 'teacher'; save(role);
      app.once('browser-window-created', () => setImmediate(() => w.destroy()));   // първо новият прозорец, после затваряме този
      go();
    });
  });
}
