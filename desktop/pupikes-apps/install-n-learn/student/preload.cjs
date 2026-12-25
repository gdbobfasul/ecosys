'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const sendAnswer = (p) => ipcRenderer.send('train-answer', p);
contextBridge.exposeInMainWorld('student', {
  state: () => ipcRenderer.invoke('state'),
  login: (user, pass, keep) => ipcRenderer.send('login', user, pass, keep),
  logout: () => ipcRenderer.send('logout'),
  open: (id) => ipcRenderer.send('open-lesson', id),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s))
});
contextBridge.exposeInMainWorld('train', { onItems: (cb) => ipcRenderer.on('train-items', (_e, d) => cb(d)), sendAnswer });
contextBridge.exposeInMainWorld('lesson', { onLesson: (cb) => ipcRenderer.on('lesson-data', (_e, d) => cb(d)), sendAnswer });
