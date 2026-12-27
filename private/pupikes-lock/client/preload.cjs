'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('lock', {
  onState: (cb) => ipcRenderer.on('lock-state', (_e, d) => cb(d)),
  setLang: (c) => ipcRenderer.send('set-lang', c),
  onLang: (cb) => ipcRenderer.on('lang', (_e, c) => cb(c)),
  tryKey: (k) => ipcRenderer.send('try-key', k),
  onKeyResult: (cb) => ipcRenderer.on('key-result', (_e, ok) => cb(ok)),
});
// Лека лента-предупреждение.
contextBridge.exposeInMainWorld('notice', {
  onText: (cb) => ipcRenderer.on('notice-text', (_e, t) => cb(t)),
});
