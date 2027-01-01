'use strict';
// Безопасен мост между интерфейса (renderer) и главния процес.
const { contextBridge, ipcRenderer } = require('electron');

// компютър на клуба: need() = иска ли се допълнителна парола, check(ключ) = ok | ask | bad | wait. sendSync: ICE кандидатите идват веднага след поканата
contextBridge.exposeInMainWorld('clubGuard', { need: () => ipcRenderer.sendSync('guard-need'), check: (k) => ipcRenderer.sendSync('guard-check', String(k || '')) });
contextBridge.exposeInMainWorld('rd', {
  sources: () => ipcRenderer.invoke('sources'),
  screenSize: () => ipcRenderer.invoke('screen-size'),
  controlEnabled: () => ipcRenderer.invoke('control-enabled'),
  input: (ev) => ipcRenderer.send('input', ev),                 // контролерът праща входни събития → изпълняват се тук
  // общ буфер за копиране през връзката (electron/clip.cjs)
  clipWatch: (on) => ipcRenderer.send('clip-watch', !!on),
  onClip: (cb) => ipcRenderer.on('clip', (_e, m) => { try { cb(m); } catch (_) {} }),
  clipText: (t) => ipcRenderer.invoke('clip-text', t),
  clipOffer: (id, items) => ipcRenderer.invoke('clip-offer', id, items),
  clipRead: (id, i, at) => ipcRenderer.invoke('clip-read', id, i, at),
  clipData: (req, b) => ipcRenderer.send('clip-data', req, b),
  clipFail: (req) => ipcRenderer.send('clip-fail', req),
  saveFile: (name, bytes) => ipcRenderer.invoke('save-file', { name, bytes }),
  getStateSync: () => ipcRenderer.sendSync('state-get-sync'),      // траен файл до приложението (номер/пароли/история)
  setState: (obj) => ipcRenderer.invoke('state-set', obj),
  autostartGet: () => ipcRenderer.invoke('autostart-get'),
  autostartSet: (on) => ipcRenderer.invoke('autostart-set', on),
  // нативна услуга за достъп ПРЕДИ login (инсталира се от приложението като администратор)
  secureStatus: () => ipcRenderer.invoke('secure-status'),
  secureInstall: () => ipcRenderer.invoke('secure-install'),
  secureUninstall: () => ipcRenderer.invoke('secure-uninstall'),
  secureElevate: (off) => ipcRenderer.invoke('secure-elevate', !!off),
  winMinimize: () => ipcRenderer.send('win-minimize'),   // хост: скрий прозореца при свързване (като AnyDesk)
  winRestore: () => ipcRenderer.send('win-restore'),     // върни го при прекъсване
  onPower: (cb) => ipcRenderer.on('power', (_e, s) => { try { cb(s); } catch (_) {} }),  // заключване/отключване на екрана
  onConnect: (cb) => { ipcRenderer.on('connect-to', (_e, c) => cb(c)); ipcRenderer.send('connect-ready'); },      // -admin подава номер и парола за свързване
  // лиценз/активация (само Windows)
  licenseStatus: () => ipcRenderer.invoke('license-status'),
  licenseRedeem: (code) => ipcRenderer.invoke('license-redeem', code),
  licenseActivate: (info) => ipcRenderer.invoke('license-activate', info),
  openPaypal: () => ipcRenderer.invoke('open-paypal'),
});
