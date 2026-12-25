'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const sendAnswer = (p) => ipcRenderer.send('train-answer', p);
const lang = ipcRenderer.sendSync('lang'), setLang = (code, id) => ipcRenderer.send('set-lang', code, id);
contextBridge.exposeInMainWorld('student', {
  lang, setLang,
  state: () => ipcRenderer.invoke('state'),
  login: (user, pass, keep) => ipcRenderer.send('login', user, pass, keep),
  logout: () => ipcRenderer.send('logout'),
  open: (id) => ipcRenderer.send('open-lesson', id),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s))
});
contextBridge.exposeInMainWorld('train', { lang, onItems: (cb) => ipcRenderer.on('train-items', (_e, d) => cb(d)), sendAnswer });
contextBridge.exposeInMainWorld('lesson', { lang, setLang, onLesson: (cb) => ipcRenderer.on('lesson-data', (_e, d) => cb(d)), sendAnswer });
