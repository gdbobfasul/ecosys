'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ai', {
  info: () => ipcRenderer.invoke('info'),
  install: (o) => ipcRenderer.invoke('install', o),
  stop: () => ipcRenderer.send('stop'),
  openClaude: () => ipcRenderer.invoke('open-claude'),
  chat: (o) => ipcRenderer.invoke('chat', o),
  stopChat: () => ipcRenderer.send('stop-chat'),
  onStep: (cb) => ipcRenderer.on('step', (_e, s) => cb(s)),
  onText: (cb) => ipcRenderer.on('text', (_e, t) => cb(t))
});
