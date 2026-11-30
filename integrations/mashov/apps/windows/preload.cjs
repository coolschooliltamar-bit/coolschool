// The only thing the Aluma window gets from the app: saving the Mashov login with Windows' own encryption
// (Electron safeStorage → DPAPI, tied to this Windows user). Nothing else from Node is exposed to the page.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('alumaSecure', {
  available: () => ipcRenderer.invoke('secure:available'),
  save: value => ipcRenderer.invoke('secure:save', String(value)),
  load: () => ipcRenderer.invoke('secure:load'),
  clear: () => ipcRenderer.invoke('secure:clear'),
});
