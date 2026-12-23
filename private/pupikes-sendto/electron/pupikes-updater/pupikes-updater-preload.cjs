// Version: 1.0252
// Дава на екрана (update-ui.js) същия window.PupikesUpdater като в телефона. Нищо друго не се излага.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (cmd, arg) => ipcRenderer.sendSync('pupikes-update', cmd, arg);
try {
  contextBridge.exposeInMainWorld('PupikesUpdater', {
    info: () => call('info'),
    promo: () => call('promo'),
    setMode: (m) => { call('setMode', String(m)); },
    check: () => { call('check'); },
    install: () => { call('install'); },
  });
} catch (e) { /* прозорец без изолиран контекст — остава без бутон */ }
