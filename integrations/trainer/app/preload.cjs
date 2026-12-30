// The trainer window's only way to the app: a few named actions (no Node, no files, no secrets in the page).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('trainer', {
  status: () => ipcRenderer.invoke('status'),
  onStatus: fn => ipcRenderer.on('status', (_e, s) => fn(s)),
  saveGemini: key => ipcRenderer.invoke('saveGemini', key),
  pair: pw => ipcRenderer.invoke('pair', pw),
  saveSettings: s => ipcRenderer.invoke('saveSettings', s),
  start: (when, until) => ipcRenderer.invoke('start', when, until),
  stop: () => ipcRenderer.invoke('stop'),
  approve: (id, yes) => ipcRenderer.invoke('approve', id, yes),
  approveAll: () => ipcRenderer.invoke('approveAll'),
  decide: (id, intent) => ipcRenderer.invoke('decide', id, intent),
  upload: () => ipcRenderer.invoke('upload'),
  syncPhone: () => ipcRenderer.invoke('syncPhone'),
  exportSpecials: () => ipcRenderer.invoke('exportSpecials'),
});
