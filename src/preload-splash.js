const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('splash', {
  on: (fn) => ipcRenderer.on('splash', (_e, msg) => fn(msg)),
});
