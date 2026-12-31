// Preload of the Windows app's Mashov login window: puts login-hook.js into Mashov's page before its scripts run,
// and passes on only what the hook found (student id + CSRF token, and who logged in: name, class, school code, kind of user), only from Mashov's own site.
const { ipcRenderer, webFrame } = require('electron');
const hook = ipcRenderer.sendSync('mashov:hook');
if (hook) webFrame.executeJavaScript(hook);
window.addEventListener('message', e => {
  const d = e.data;
  if (!d || d.__alumaLogin !== 1 || e.origin !== location.origin) return;   // the app checks that this is Mashov's site
  ipcRenderer.send('mashov:found', { id: String(d.id), csrf: String(d.csrf), tz: String(d.tz || ''), login: d.login && typeof d.login === 'object' ? JSON.stringify(d.login) : '' });
});
