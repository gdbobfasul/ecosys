'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  getClients: () => ipcRenderer.invoke('get-clients'),
  getEnrollments: () => ipcRenderer.invoke('get-enrollments'),
  getSchedule: (q) => ipcRenderer.invoke('get-schedule', q || {}),
  getPricelist: () => ipcRenderer.invoke('get-pricelist'),
  getAccounting: () => ipcRenderer.invoke('get-accounting'),
  getAnswers: () => ipcRenderer.invoke('get-answers'),
  getInfo: () => ipcRenderer.invoke('get-info'),
  cmd: (p) => ipcRenderer.send('cmd', p),
  changeRole: () => ipcRenderer.send('change-role'),
  onClients: (cb) => ipcRenderer.on('clients', (_e, d) => cb(d)),
  onServerError: (cb) => ipcRenderer.on('server-error', (_e, d) => cb(d))
});
