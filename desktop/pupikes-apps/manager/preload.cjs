'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('manager', {
  list: () => ipcRenderer.invoke('apps'),
  versions: () => ipcRenderer.invoke('versions'),
  open: (id) => ipcRenderer.invoke('open-app', id),
  update: (id, what) => ipcRenderer.invoke('update-app', id, what),      // what: 'check' | 'install'
  onUpdate: (cb) => ipcRenderer.on('app-update', (_e, s) => cb(s)),
  onState: (cb) => ipcRenderer.on('app-state', (_e, s) => cb(s))
});
