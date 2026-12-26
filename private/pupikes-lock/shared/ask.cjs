/* Малък прозорец с въпрос: show = 'role' (администратор или клиент) | 'code' (код за изход). */
'use strict';
const { BrowserWindow, ipcMain, app } = require('electron'), path = require('path');
let win = null;
// check(стойност) → true = прието, прозорецът се затваря. Връща приетото или null (затворен без избор).
function ask(show, check) {
  if (win) { win.show(); win.focus(); return Promise.resolve(null); }
  return new Promise((resolve) => {
    let got = null;
    win = new BrowserWindow({ width: 560, height: show === 'role' ? 400 : show === 'blocked' ? 560 : 270, resizable: false, maximizable: false, minimizable: false, alwaysOnTop: show === 'code' || show === 'blocked', backgroundColor: '#12151b',
      webPreferences: { preload: path.join(__dirname, 'ask-preload.cjs') } });
    win.setMenuBarVisibility(false);
    ipcMain.handle('pl-ask', async (e, v) => {
      if (!win || e.sender !== win.webContents || !(await check(v))) return false;
      got = v; setImmediate(() => { if (win) win.close(); }); return true;
    });
    win.on('closed', () => { win = null; ipcMain.removeHandler('pl-ask'); resolve(got); });
    win.loadFile(path.join(__dirname, 'ask.html'), { query: { show, lang: app.getLocale() } });
  });
}
module.exports = { ask };
