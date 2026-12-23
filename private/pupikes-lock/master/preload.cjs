'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  getClients: () => ipcRenderer.invoke('get-clients'),
  getEnrollments: () => ipcRenderer.invoke('get-enrollments'),
  getSchedule: (q) => ipcRenderer.invoke('get-schedule', q || {}),
  getPricelist: () => ipcRenderer.invoke('get-pricelist'),
  getAccounting: () => ipcRenderer.invoke('get-accounting'),
  getAnswers: () => ipcRenderer.invoke('get-answers'),
  getAI: () => ipcRenderer.invoke('get-ai'),
  getAppInstall: () => ipcRenderer.invoke('get-app-install'),
  getInfo: () => ipcRenderer.invoke('get-info'),
  getRooms: (q) => ipcRenderer.invoke('get-rooms', q),
  ask: (p) => ipcRenderer.invoke('ask', p),
  cmd: (p) => ipcRenderer.send('cmd', p),
  onClients: (cb) => ipcRenderer.on('clients', (_e, d) => cb(d)),
  onServerError: (cb) => ipcRenderer.on('server-error', (_e, d) => cb(d)),
});
