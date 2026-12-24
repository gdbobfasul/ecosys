// Version: 1.0252
// Дава на бутоните (app-get-ui.js) само нужното: какво се предлага, теглене с парола, инсталиране, отваряне.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
let on = () => {};
ipcRenderer.on('pupikes-get-progress', (_e, p) => on(p));
try {
  contextBridge.exposeInMainWorld('PupikesGet', {
    offers: () => ipcRenderer.invoke('pupikes-get', 'offers'),
    get: (id, pass) => ipcRenderer.invoke('pupikes-get', 'get', String(id), String(pass)),
    install: (id) => ipcRenderer.invoke('pupikes-get', 'install', String(id)),
    open: (id) => ipcRenderer.invoke('pupikes-get', 'open', String(id)),
    onProgress: (f) => { on = f; }
  });
} catch (e) { /* прозорец без изолиран контекст — остава без бутони */ }
