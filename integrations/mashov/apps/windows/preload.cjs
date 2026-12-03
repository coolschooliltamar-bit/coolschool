// The only thing the Aluma window gets from the app: saving the Mashov login with Windows' own encryption
// (Electron safeStorage → DPAPI, tied to this Windows user). Nothing else from Node is exposed to the page.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('alumaSecure', {
  available: () => ipcRenderer.invoke('secure:available'),
  save: value => ipcRenderer.invoke('secure:save', String(value)),
  load: () => ipcRenderer.invoke('secure:load'),
  clear: () => ipcRenderer.invoke('secure:clear'),
});

// login through Mashov's own site (SMS / the Ministry's unified login): opens Mashov's real page in its own window
contextBridge.exposeInMainWorld('alumaMashov', {
  officialLogin: opts => ipcRenderer.invoke('mashov:official', { keep: !!(opts && opts.keep), silent: !!(opts && opts.silent) }),
  forget: () => ipcRenderer.invoke('mashov:forget'),
  micSettings: () => ipcRenderer.invoke('mic:settings'),   // Windows' microphone privacy page
});

// WhatsApp – read only, only the groups an admin approved (the page passes them; the app keeps nothing else)
contextBridge.exposeInMainWorld('alumaWhatsApp', {
  start: (phone, groups) => ipcRenderer.invoke('wa:start', { phone: String(phone || ''), groups: Array.isArray(groups) ? groups.map(String) : [] }),
  status: () => ipcRenderer.invoke('wa:status'),
  groups: () => ipcRenderer.invoke('wa:groups'),
  setGroups: groups => ipcRenderer.invoke('wa:setGroups', Array.isArray(groups) ? groups.map(String) : []),
  list: groups => ipcRenderer.invoke('wa:list', Array.isArray(groups) ? groups.map(String) : []),
  logout: () => ipcRenderer.invoke('wa:logout'),
});
