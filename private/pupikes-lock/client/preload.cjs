'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('lock', {
  onState: (cb) => ipcRenderer.on('lock-state', (_e, d) => cb(d)),
  tryKey: (k) => ipcRenderer.send('try-key', k),
  onKeyResult: (cb) => ipcRenderer.on('key-result', (_e, ok) => cb(ok)),
});
// Обучителен прозорец (обикновен) — получава материали, връща отговор+рисунка.
contextBridge.exposeInMainWorld('train', {
  onItems: (cb) => ipcRenderer.on('train-items', (_e, d) => cb(d)),
  sendAnswer: (payload) => ipcRenderer.send('train-answer', payload),
});
// Авто-презентация по график — получава урока (слайдове+задача) и връща отговор.
contextBridge.exposeInMainWorld('lesson', {
  onLesson: (cb) => ipcRenderer.on('lesson-data', (_e, d) => cb(d)),
  sendAnswer: (payload) => ipcRenderer.send('train-answer', payload),
});
// Лека лента-предупреждение.
contextBridge.exposeInMainWorld('notice', {
  onText: (cb) => ipcRenderer.on('notice-text', (_e, t) => cb(t)),
});
