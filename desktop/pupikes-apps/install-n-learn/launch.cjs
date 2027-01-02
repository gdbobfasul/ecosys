// Version: 1.0252
// Pupikes-Install-n-Learn — прави обученията и инсталациите за клуба. Не работи сам: пуска го клиентската програма на същия компютър
// (Pupikes-Club-Client-office или -home) с --club=ws://127.0.0.1:…, оттам идват уроците, задачите и подписите (engine/shared/seal.cjs).
// Уроци в програмата няма. Записването и отговорите са в Pupikes-Club-Manager-admin; старата част „преподавател“ (operator/) не влиза в билда.
'use strict';
process.env.TZ = 'Asia/Bishkek';      // часовете навсякъде са по Бишкек, каквото и да показва часовникът на Windows
const { app, BrowserWindow } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  const clubOf = (argv) => (argv.map((a) => /^--club=(ws:\/\/127\.0\.0\.1:\d+\/[0-9a-f]+)$/.exec(a)).find(Boolean) || [])[1] || null;
  global.__club = clubOf(process.argv); let win = null;
  app.on('second-instance', (_e, argv) => {
    const url = clubOf(argv); if (!url) { if (win && !win.isDestroyed()) { win.show(); win.focus(); } return; }
    if (global.__club) return global.__setClub && global.__setClub(url);
    app.relaunch({ execPath: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: [...(app.isPackaged ? [] : process.argv.slice(1).filter((a) => !a.startsWith('--'))), '--hidden', '--club=' + url] });
    app.quit();
  });
  require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-install-n-learn', busy: () => !!(global.__learnBusy && global.__learnBusy()) });
  if (global.__club) require('./student/main.cjs');
  else app.whenReady().then(() => {
    win = new BrowserWindow({ width: 560, height: 340, title: 'Pupikes-Install-n-Learn', backgroundColor: '#12151b', icon: path.join(__dirname, 'icon.png') });
    win.setMenuBarVisibility(false); win.loadFile(path.join(__dirname, 'alone.html'));
  });
}
