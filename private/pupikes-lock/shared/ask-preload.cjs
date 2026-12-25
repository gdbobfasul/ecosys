'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ask', { send: (v) => ipcRenderer.invoke('pl-ask', String(v)) });
