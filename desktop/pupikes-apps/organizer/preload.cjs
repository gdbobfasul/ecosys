'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('organizer', {
  pick: (many) => ipcRenderer.invoke('pick', !!many),
  scan: (o) => ipcRenderer.invoke('scan', o),
  move: (skip) => ipcRenderer.invoke('move', skip),
  undo: () => ipcRenderer.invoke('undo'),
  canUndo: () => ipcRenderer.invoke('can-undo'),
  stop: () => ipcRenderer.send('stop'),
  show: (p) => ipcRenderer.send('show', p),
  onProgress: (cb) => ipcRenderer.on('progress', (_e, p) => cb(p))
});
