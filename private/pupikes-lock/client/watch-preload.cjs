'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('watchBar', { stop: () => ipcRenderer.send('watch-stop'), onText: (cb) => ipcRenderer.on('watch-text', (_e, d) => cb(d)) });
