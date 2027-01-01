// Version: 1.0253
/* Скрит прозорец за едно прехвърляне (link.js). host({ code, data | onGot }) чака, докато не бъде спрян;
   guest({ code, sha | data }) връща получения файл (проверен по отпечатъка от подписаната команда) или true, щом неговият е приет. */
'use strict';
const path = require('path'), { sha: hash } = require('../box.cjs'), URL = 'wss://take.offbitch.com/sendto/';
function open(o, ev) {
  const { BrowserWindow } = require('electron'), w = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, partition: 'pupikes-link' } }), ipc = w.webContents.ipc;
  ipc.handle('opt', () => ({ host: o.host, code: o.code, data: o.data ? new Uint8Array(o.data).buffer : null, url: o.url || URL })); ipc.handle('got', async (_e, b) => { try { return !!(await ev.got(Buffer.from(b))); } catch { return false; } });
  ipc.on('sent', () => ev.sent && ev.sent()); ipc.on('bad', (_e, t) => ev.bad && ev.bad(String(t).slice(0, 80))); ipc.on('step', (_e, a, b) => ev.step && ev.step(Number(a) || 0, Number(b) || 0));
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e) => e.preventDefault()); w.loadFile(path.join(__dirname, 'link.html')); return { stop: () => { if (!w.isDestroyed()) w.destroy(); } };
}
const host = (o, onGot) => open({ ...o, host: true }, { got: onGot || (() => false) });
/** minutes: колко да се чака връзка без напредък. note(готово, всичко) */
const guest = ({ code, sha, data, url, minutes = 15, note = () => {} }) => new Promise((ok, no) => {
  let w, t, buf = null; const end = (f, x) => { clearTimeout(t); setTimeout(() => w && w.stop(), 100); f(x); }, arm = () => { clearTimeout(t); t = setTimeout(() => end(no, new Error('няма връзка с компютъра на администратора')), minutes * 60000); }; arm();
  w = open({ code, data, url, host: false }, { got: (b) => (hash(b) === sha ? ((buf = b), true) : false), sent: () => end(ok, data ? true : buf), bad: (x) => end(no, new Error(x)), step: (a, b) => { arm(); note(a, b); } });
});
module.exports = { host, guest, URL };
