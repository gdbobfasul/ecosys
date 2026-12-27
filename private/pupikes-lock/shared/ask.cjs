/* Малък прозорец с въпрос: show = 'role' (администратор или клиент) | 'code' (код за изход) | 'pass' (паролата на курсиста при деинсталиране) | 'blocked' и 'reinstall' (чужд компютър: данни за контакт). */
'use strict';
const { BrowserWindow, ipcMain, app } = require('electron'), path = require('path');
let win = null;
// check(стойност) → true = прието, прозорецът се затваря. Връща приетото или null (затворен без избор).
// data: още данни за екрана ('run': командата, която клубът иска да изпълни вкъщи); onShow: прозорецът наистина е отворен.
function ask(show, check, data = {}, onShow = () => {}) {
  if (win) { win.show(); win.focus(); return Promise.resolve(null); }
  return new Promise((resolve) => {
    let got = null;
    win = new BrowserWindow({ width: 560, height: show === 'run' ? 560 : show === 'role' ? 400 : ['blocked', 'reinstall'].includes(show) ? 600 : 290, resizable: false, maximizable: false, minimizable: false, alwaysOnTop: show !== 'role', backgroundColor: '#12151b',
      webPreferences: { preload: path.join(__dirname, 'ask-preload.cjs') } });
    win.setMenuBarVisibility(false);
    ipcMain.handle('pl-ask', async (e, v) => {
      if (!win || e.sender !== win.webContents || !(await check(v))) return false;
      got = v; setTimeout(() => { if (win) win.close(); }, ['blocked', 'reinstall'].includes(show) ? 2500 : 0); return true;      // първо се вижда „Благодарим“
    });
    win.on('closed', () => { win = null; ipcMain.removeHandler('pl-ask'); resolve(got); });
    win.loadFile(path.join(__dirname, 'ask.html'), { query: { show, lang: app.getLocale() } }); onShow();
    if (show === 'run') win.webContents.once('did-finish-load', () => win && win.webContents.send('pl-ask-data', data));
  });
}
module.exports = { ask };
