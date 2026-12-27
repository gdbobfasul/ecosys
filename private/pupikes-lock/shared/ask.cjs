/* Малък прозорец с въпрос: show = 'role' (администратор или клиент) | 'code' (код за изход) | 'pass' (паролата на курсиста при деинсталиране) | 'blocked' и 'reinstall' (чужд компютър: данни за контакт). */
'use strict';
const { BrowserWindow, ipcMain, app } = require('electron'), path = require('path'), TX = require('./texts.cjs');
let store = { get: () => null, set: () => {} };                // къде се помни избраният език
const useLang = (s) => { store = s; };
let win = null;
// check(стойност) → true = прието, прозорецът се затваря. Връща приетото или null (затворен без избор).
// data: още данни за екрана ('run': командата, която клубът иска да изпълни вкъщи); onShow: прозорецът наистина е отворен.
function ask(show, check, data = {}, onShow = () => {}) {
  if (win) { win.show(); win.focus(); return Promise.resolve(null); }
  return new Promise((resolve) => {
    let got = null;
    win = new BrowserWindow({ width: 560, height: { run: 610, role: 460, blocked: 660, reinstall: 660, info: 430 }[show] || 350, resizable: false, maximizable: false, minimizable: false, alwaysOnTop: show !== 'role', backgroundColor: '#12151b',
      webPreferences: { preload: path.join(__dirname, 'ask-preload.cjs') } });
    win.setMenuBarVisibility(false);
    ipcMain.handle('pl-ask', async (e, v) => {
      if (!win || e.sender !== win.webContents || !(await check(v))) return false;
      got = v; setTimeout(() => { if (win) win.close(); }, ['blocked', 'reinstall'].includes(show) ? 2500 : 0); return true;      // първо се вижда „Благодарим“
    });
    const pick = (e, c) => { if (win && e.sender === win.webContents && TX.NAMES[c]) store.set(c); }; ipcMain.on('pl-ask-lang', pick);
    win.on('closed', () => { win = null; ipcMain.removeHandler('pl-ask'); ipcMain.removeListener('pl-ask-lang', pick); resolve(got); });
    win.loadFile(path.join(__dirname, 'ask.html'), { query: { show, lang: TX.norm(store.get() || app.getLocale()), names: JSON.stringify(TX.NAMES) } }); onShow();
    if (['run', 'info'].includes(show)) win.webContents.once('did-finish-load', () => win && win.webContents.send('pl-ask-data', data));
  });
}
// Съобщение вместо системното прозорче: title и lines са ключове от texts.cjs или [ключ, данни]; buttons връща номера на натиснатия.
const words = (x) => (typeof x === 'string' ? TX.all((T) => T(x)) : Array.isArray(x) ? TX.all((T) => T(x[0], x[1])) : x);
const say = (title, lines = [], buttons = [TX.all(() => 'OK')]) => ask('info', () => true, { title: words(title), lines: lines.map(words), buttons: buttons.map(words) });
module.exports = { ask, say, useLang };
