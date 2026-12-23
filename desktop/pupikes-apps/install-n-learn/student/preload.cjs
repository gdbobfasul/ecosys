'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const sendAnswer = (p) => ipcRenderer.send('train-answer', p);
contextBridge.exposeInMainWorld('student', {
  state: () => ipcRenderer.invoke('state'),
  connect: (address) => ipcRenderer.invoke('connect', address),
  login: (user, pass, keep) => ipcRenderer.send('login', user, pass, keep),
  logout: () => ipcRenderer.send('logout'),
  open: (id) => ipcRenderer.send('open-lesson', id),
  autostart: (on) => ipcRenderer.send('autostart', on),
  role: (r) => ipcRenderer.send('role', r),
  changeRole: () => ipcRenderer.send('change-role'),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s))
});
contextBridge.exposeInMainWorld('train', { onItems: (cb) => ipcRenderer.on('train-items', (_e, d) => cb(d)), sendAnswer });
contextBridge.exposeInMainWorld('lesson', { onLesson: (cb) => ipcRenderer.on('lesson-data', (_e, d) => cb(d)), sendAnswer });
