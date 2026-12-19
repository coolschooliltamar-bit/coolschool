// Aluma's trainer – the Windows app (Electron). It trains Aluma's fast engine at night on demo accounts with made-up
// questions, and in the morning the owner approves what was learned and sends it to Aluma's shared vocabulary.
// Secrets: the Gemini key and the trainer's key are kept only encrypted with Windows' user encryption (safeStorage /
// DPAPI) in secrets.json; Aluma's admin password is used once for pairing and never kept.
// While a night runs (or waits for its start hour) Windows is asked not to sleep (powerSaveBlocker); the screen may go off.
const { app, BrowserWindow, ipcMain, safeStorage, powerSaveBlocker, Notification, dialog } = require('electron');
const path = require('path'), fs = require('fs');
const { Worker } = require('worker_threads');
const { pathToFileURL } = require('url');

if (process.env.ALUMA_TRAINER_DATA) app.setPath('userData', process.env.ALUMA_TRAINER_DATA);   // tests only: a fresh folder
// tests only, and only on Linux (the test machine has no keyring): Electron's built-in test encryption. Never on Windows,
// where the keys are always encrypted with DPAPI (and nothing is saved when DPAPI is missing).
if (process.env.ALUMA_TRAINER_DATA && process.platform === 'linux') app.whenReady().then(() => safeStorage.setUsePlainTextEncryption(true));
if (!app.requestSingleInstanceLock()) app.quit();
const DIR = () => app.getPath('userData');
const file = n => path.join(DIR(), n);
const readJSON = (n, d) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return d; } };
const writeJSON = (n, v) => { fs.mkdirSync(DIR(), { recursive: true }); const t = file(n) + '.tmp'; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, file(n)); };
const DEFAULTS = { max: 2000, startHour: 23, endHour: 7 };
let settings = { ...DEFAULTS, ...readJSON('settings.json', {}) };

// ---------- secrets (Windows DPAPI) ----------
const secrets = () => readJSON('secrets.json', {});
function setSecret(name, value) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('ההצפנה של Windows לא זמינה – לא אשמור מפתח בלי הצפנה.');
  const s = secrets(); if (value) s[name] = safeStorage.encryptString(value).toString('base64'); else delete s[name]; writeJSON('secrets.json', s);
}
function getSecret(name) { const v = secrets()[name]; if (!v) return ''; try { return safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { return ''; } }

// ---------- the worker ----------
let worker = null, view = { lessons: [], specials: [], nights: [], current: null }, running = false, last = null, notes = [];
let seq = 0; const waiting = new Map();
const cmd = (name, args) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); worker.postMessage({ id, cmd: name, args }); });
function startWorker() {
  const state = readJSON('trainer-state.json', null);
  worker = new Worker(path.join(__dirname, 'worker.mjs'), { workerData: { alumaDir: path.join(__dirname, 'aluma'), evalDir: path.join(__dirname, 'evals'), state } });
  worker.on('message', m => {
    if (m.type === 'reply') { const w = waiting.get(m.id); waiting.delete(m.id); if (w) m.error ? w.rej(new Error(m.error)) : w.res(m.result); return; }
    if (m.type === 'state') { writeJSON('trainer-state.json', m.state); view = publicView(m.state); }
    if (m.type === 'running') running = m.on;
    if (m.type === 'progress') last = m.e;
    if (m.type === 'note') { notes.push({ at: Date.now(), text: m.text }); notes = notes.slice(-20); }
    if (m.type === 'night') nightEnded(m.night);
    push();
  });
  worker.on('error', e => { notes.push({ at: Date.now(), text: 'שגיאה במאמן: ' + e.message }); running = false; blockSleep(false); push(); });
}
const publicView = s => ({ lessons: s.lessons.slice(-500), specials: s.specials.slice(-500), nights: s.nights.slice(-14), current: s.current && { ...s.current, items: undefined },
  uploadedCount: Object.values(s.uploaded || {}).reduce((a, v) => a + v.length, 0) });

// ---------- the night: now, or wait for the start hour; Windows does not sleep meanwhile ----------
let blocker = null, waitTimer = null, waitUntil = null;
function blockSleep(on) {
  if (on && blocker == null) blocker = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && blocker != null) { powerSaveBlocker.stop(blocker); blocker = null; }
}
function nextAt(hour, from = new Date()) { const d = new Date(from); d.setHours(hour, 0, 0, 0); if (d <= from) d.setDate(d.getDate() + 1); return d; }
async function runNow() {
  clearTimeout(waitTimer); waitTimer = null; waitUntil = null;
  blockSleep(true); running = true; push();
  const endAt = nextAt(settings.endHour).getTime();
  try { await cmd('run', { geminiKey: getSecret('gemini'), max: settings.max, endAt }); }
  catch (e) { notes.push({ at: Date.now(), text: e.message }); }
  finally { running = false; blockSleep(false); push(); }
}
function startTonight() {
  const at = nextAt(settings.startHour); waitUntil = at.getTime(); blockSleep(true);
  clearTimeout(waitTimer); waitTimer = setTimeout(runNow, Math.max(0, at - Date.now())); push();
}
function nightEnded(n) {
  const waitingCount = view.lessons.filter(l => l.status === 'new').length, sp = view.specials.filter(s => s.status === 'open').length;
  if (Notification.isSupported()) new Notification({ title: 'אימון הלילה של אלומה הסתיים', body: `נשאלו ${n.asked} שאלות · נלמדו ${n.learned} · ${waitingCount} מחכים לאישור · ${sp} מקרים מיוחדים` }).show();
}

// ---------- the window ----------
let win = null;
const status = () => ({ settings, hasGemini: !!getSecret('gemini'), paired: !!getSecret('trainer'), running, waitUntil, last, notes, view, version: app.getVersion() });
const push = () => { if (win && !win.isDestroyed()) win.webContents.send('status', status()); };
function createWindow() {
  win = new BrowserWindow({ width: 1100, height: 820, title: 'המאמן של אלומה', icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (!running && !waitUntil) return;
    const c = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['להשאיר פתוח', 'לסגור ולעצור'], defaultId: 0, cancelId: 0, title: 'המאמן של אלומה',
      message: 'האימון רץ רק כשהמאמן פתוח. לסגור ולעצור את האימון?', detail: 'מה שנלמד עד עכשיו נשמר, ואפשר להמשיך בפעם הבאה.' });
    if (c === 0) e.preventDefault(); else if (worker) worker.postMessage({ id: 0, cmd: 'stop' });
  });
}
const esm = f => import(pathToFileURL(path.join(__dirname, 'core', f)).href);
ipcMain.handle('status', () => status());
ipcMain.handle('saveGemini', async (_e, key) => {
  key = String(key || '').trim(); if (!key) { setSecret('gemini', ''); push(); return { ok: true }; }
  const { makeGemini } = await esm('gemini.mjs');
  try { const model = await makeGemini(key).test(); setSecret('gemini', key); push(); return { ok: true, model }; }
  catch (e) { return { ok: false, why: e.message }; }
});
ipcMain.handle('pair', async (_e, pw) => {
  const { makeServer } = await esm('server.mjs');
  try { setSecret('trainer', await makeServer().pair(String(pw || ''))); push(); return { ok: true }; }
  catch (e) { return { ok: false, why: e.message }; }
});
ipcMain.handle('saveSettings', (_e, s) => {
  const n = (v, lo, hi, d) => (Number.isInteger(+v) && +v >= lo && +v <= hi ? +v : d);
  settings = { max: n(s.max, 20, 5000, settings.max), startHour: n(s.startHour, 0, 23, settings.startHour), endHour: n(s.endHour, 0, 23, settings.endHour) };
  writeJSON('settings.json', settings); push(); return { ok: true };
});
ipcMain.handle('start', (_e, when) => { if (running) return { ok: false }; if (when === 'tonight') startTonight(); else runNow(); return { ok: true }; });
ipcMain.handle('stop', async () => { clearTimeout(waitTimer); waitTimer = null; waitUntil = null; if (running) await cmd('stop'); else blockSleep(false); push(); return { ok: true }; });
ipcMain.handle('approve', (_e, id, yes) => cmd('approve', { id, yes: !!yes }));
ipcMain.handle('approveAll', () => cmd('approveAll'));
ipcMain.handle('decide', (_e, id, intent) => cmd('decide', { id, intent }));
ipcMain.handle('upload', async () => {
  const key = getSecret('trainer'); if (!key) return { ok: false, why: 'המאמן עוד לא מחובר לשרת (הגדרות → חיבור לשרת).' };
  try { return await cmd('upload', { key }); } catch (e) { return { ok: false, why: e.status === 401 || /trainer key/.test(e.message) ? 'השרת לא מכיר את המפתח – צריך לחבר מחדש בהגדרות.' : e.message }; }
});
// the special cases as a file – for whoever fixes the code (only made-up questions in it)
ipcMain.handle('exportSpecials', async () => {
  const open = view.specials.filter(s => s.status === 'open');
  const r = await dialog.showSaveDialog(win, { title: 'שמירת המקרים המיוחדים', defaultPath: `aluma-trainer-special-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  fs.writeFileSync(r.filePath, JSON.stringify({ kind: 'aluma-trainer-special', savedAt: new Date().toISOString(), note: 'made-up questions only', specials: open }, null, 2));
  return { ok: true, n: open.length };
});

app.whenReady().then(async () => {
  startWorker(); createWindow();
  try { await cmd('init'); } catch (e) { notes.push({ at: Date.now(), text: 'המאמן לא עלה: ' + e.message }); }
  push();
});
app.on('window-all-closed', () => { blockSleep(false); app.quit(); });
