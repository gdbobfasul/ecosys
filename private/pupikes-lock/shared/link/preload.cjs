// Version: 1.0253
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('link', { opt: () => ipcRenderer.invoke('opt'), got: (b) => ipcRenderer.invoke('got', b), sent: () => ipcRenderer.send('sent'), step: (a, b) => ipcRenderer.send('step', a, b), bad: (t) => ipcRenderer.send('bad', t) });
