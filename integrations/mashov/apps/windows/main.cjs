// Aluma for Windows: the local Mashov bridge (integrations/mashov) runs inside the app, and the window shows
// Aluma with "התחברות עם משוב". The password goes from this computer straight to Mashov – no server of ours.
const { app, BrowserWindow, shell, Menu, dialog, ipcMain, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

process.env.ALUMA_DIR = path.join(__dirname, 'aluma');
const PORT = 47890;            // fixed, so the app's saved settings (school, theme, chats) stay between launches

if (!app.requestSingleInstanceLock()) app.quit();
let win = null;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

// "stay signed in": the login is kept ONLY encrypted by the operating system (Windows: DPAPI for this user).
// If the system offers no real encryption (e.g. Linux without a keyring), nothing is saved at all.
const vaultFile = () => path.join(app.getPath('userData'), 'mashov-login.bin');
const encryptionOk = () => {
  try { return safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text' || process.env.ALUMA_TEST_ALLOW_BASIC === '1'); }
  catch { return false; }
};
function vault(base) {
  const fromUs = e => { try { return new URL(e.senderFrame.url).origin === new URL(base).origin; } catch { return false; } };
  ipcMain.handle('secure:available', e => fromUs(e) && encryptionOk());
  ipcMain.handle('secure:save', (e, v) => {
    if (!fromUs(e) || !encryptionOk() || typeof v !== 'string' || v.length > 4096) return false;
    fs.writeFileSync(vaultFile(), safeStorage.encryptString(v), { mode: 0o600 }); return true;
  });
  ipcMain.handle('secure:load', e => { if (!fromUs(e)) return null; try { return safeStorage.decryptString(fs.readFileSync(vaultFile())); } catch { return null; } });
  ipcMain.handle('secure:clear', e => { if (fromUs(e)) { try { fs.rmSync(vaultFile(), { force: true }); } catch { /* nothing saved */ } } return true; });
}

async function start() {
  // tests on Linux only (no keyring there): allow Chromium's basic encryption. Never set on Windows.
  if (process.platform === 'linux' && process.env.ALUMA_TEST_ALLOW_BASIC === '1' && safeStorage.setUsePlainTextEncryption) safeStorage.setUsePlainTextEncryption(true);
  const { createApp } = await import(pathToFileURL(path.join(__dirname, 'integrations', 'mashov', 'src', 'server.js')).href);
  const server = createApp({ auth: null }, { mock: process.env.MASHOV_MOCK === '1' });
  const listen = port => new Promise((ok, fail) => { const s = server.listen(port, '127.0.0.1', () => ok(s)); s.once('error', fail); });
  const s = await listen(PORT).catch(() => listen(0));          // the fixed port is taken → any free port
  const base = `http://localhost:${s.address().port}`;
  vault(base);
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1280, height: 860, minWidth: 380, title: 'אלומה', icon: path.join(__dirname, 'icon.png'), backgroundColor: '#0F1117',
    autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(__dirname, 'preload.cjs') } });
  win.loadURL(`${base}/aluma-mashov/`);
  // links to other sites open in the normal browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(base + '/')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.on('closed', () => { win = null; });
}
app.whenReady().then(start).catch(e => { dialog.showErrorBox('אלומה לא הצליחה להיפתח', String(e && e.message || e)); app.quit(); });
app.on('window-all-closed', () => app.quit());
