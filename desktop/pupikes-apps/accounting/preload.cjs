'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('books', Object.fromEntries(['state', 'login', 'logout', 'view', 'stamp', 'edit', 'remove', 'add', 'pick', 'note', 'photo', 'pdf'].map((c) => [c, (...a) => ipcRenderer.invoke(c, ...a)])));
