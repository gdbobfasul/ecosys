'use strict';
// Мост към главния процес — само нужното за десктоп версията на PupikesSendTo.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pupikesDesktop', {
  autostartGet: () => ipcRenderer.invoke('autostart-get'),
  autostartSet: (on) => ipcRenderer.invoke('autostart-set', !!on),
  managerGet: (pass) => ipcRenderer.invoke('manager-get', String(pass)),
  managerInstall: () => ipcRenderer.invoke('manager-install'),
  onManagerProgress: (cb) => ipcRenderer.on('manager-progress', (_e, p) => cb(p)),
  minimize: () => ipcRenderer.send('win-minimize'),
  restore: () => ipcRenderer.send('win-restore'),
});
