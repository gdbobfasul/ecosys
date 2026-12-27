'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ask', { send: (v) => ipcRenderer.invoke('pl-ask', String(v)), onData: (cb) => ipcRenderer.on('pl-ask-data', (_e, d) => cb(d)) });
