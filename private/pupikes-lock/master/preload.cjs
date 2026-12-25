'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  getClients: () => ipcRenderer.invoke('get-clients'),
  getGroups: () => ipcRenderer.invoke('get-groups'),
  getEnrollments: () => ipcRenderer.invoke('get-enrollments'),
  getSchedule: (q) => ipcRenderer.invoke('get-schedule', q || {}),
  getPricelist: () => ipcRenderer.invoke('get-pricelist'),
  getAccounting: () => ipcRenderer.invoke('get-accounting'),
  getAnswers: () => ipcRenderer.invoke('get-answers'),
  getAI: () => ipcRenderer.invoke('get-ai'),
  getAppInstall: () => ipcRenderer.invoke('get-app-install'),
  getInfo: () => ipcRenderer.invoke('get-info'),
  getRooms: (q) => ipcRenderer.invoke('get-rooms', q),
  getService: () => ipcRenderer.invoke('get-service'),
  access: () => ipcRenderer.invoke('access'),
  login: (pass) => ipcRenderer.invoke('login', pass),
  setAccess: (q) => ipcRenderer.invoke('set-access', q),
  logout: () => ipcRenderer.send('logout'),
  ask: (p) => ipcRenderer.invoke('ask', p),
  cmd: (p) => ipcRenderer.send('cmd', p),
  onClients: (cb) => ipcRenderer.on('clients', (_e, d) => cb(d)),
  onServerError: (cb) => ipcRenderer.on('server-error', (_e, d) => cb(d)),
});
