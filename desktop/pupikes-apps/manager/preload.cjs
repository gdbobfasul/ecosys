'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('manager', {
  list: () => ipcRenderer.invoke('apps'),
  open: (id) => ipcRenderer.invoke('open-app', id),
  onState: (cb) => ipcRenderer.on('app-state', (_e, s) => cb(s))
});
