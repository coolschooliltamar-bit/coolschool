// Aluma for Windows: the local Mashov bridge (integrations/mashov) runs inside the app, and the window shows
// Aluma with "התחברות עם משוב". The password goes from this computer straight to Mashov – no server of ours.
const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

process.env.ALUMA_DIR = path.join(__dirname, 'aluma');
const PORT = 47890;            // fixed, so the app's saved settings (school, theme, chats) stay between launches

if (!app.requestSingleInstanceLock()) app.quit();
let win = null;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

async function start() {
  const { createApp } = await import(pathToFileURL(path.join(__dirname, 'integrations', 'mashov', 'src', 'server.js')).href);
  const server = createApp({ auth: null }, { mock: process.env.MASHOV_MOCK === '1' });
  const listen = port => new Promise((ok, fail) => { const s = server.listen(port, '127.0.0.1', () => ok(s)); s.once('error', fail); });
  const s = await listen(PORT).catch(() => listen(0));          // the fixed port is taken → any free port
  const base = `http://localhost:${s.address().port}`;
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1280, height: 860, minWidth: 380, title: 'אלומה', icon: path.join(__dirname, 'icon.png'), backgroundColor: '#0F1117',
    autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.loadURL(`${base}/aluma-mashov/`);
  // links to other sites open in the normal browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(base + '/')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.on('closed', () => { win = null; });
}
app.whenReady().then(start).catch(e => { dialog.showErrorBox('אלומה לא הצליחה להיפתח', String(e && e.message || e)); app.quit(); });
app.on('window-all-closed', () => app.quit());
