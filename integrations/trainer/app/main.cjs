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
// auto = every night by itself (and the trainer opens with Windows) · max 0 = no question limit (only the end hour)
// budget = Gemini requests a night, spread evenly until the end hour · awake = keep the PC awake while the trainer is open
// (so the phone can start it: Aluma → דף ניהול → "המאמן במחשב")
const DEFAULTS = { max: 0, startHour: 23, endHour: 7, auto: false, budget: 900, awake: true };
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
  uploadedCount: Object.values(s.uploaded || {}).reduce((a, v) => a + v.length, 0),
  missing: Object.entries(s.missingWords || {}).sort((a, b) => b[1].n - a[1].n).slice(0, 40).map(([w, x]) => ({ w, n: x.n, ex: x.ex })) });

// ---------- the night: now, or wait for the start hour; Windows does not sleep meanwhile ----------
let blocker = null, waitTimer = null, waitUntil = null;
const keepAwake = () => !!(settings.awake && getSecret('trainer'));   // paired + "keep awake": the phone can always reach it
function blockSleep(on) {
  if (!on && keepAwake()) on = true;
  if (on && blocker == null) blocker = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && blocker != null) { powerSaveBlocker.stop(blocker); blocker = null; }
}
function nextAt(hour, from = new Date()) { const d = new Date(from); d.setHours(hour, 0, 0, 0); if (d <= from) d.setDate(d.getDate() + 1); return d; }
// opts.endHour / opts.max: a run started with its own hour (the "until" picker, or "start until …" from the phone)
let runInfo = null;
async function runNow(opts = {}) {
  if (running) return;
  clearTimeout(waitTimer); waitTimer = null; waitUntil = null;
  blockSleep(true); running = true;
  const endAt = nextAt(opts.endHour ?? settings.endHour).getTime(), max = opts.max ?? settings.max;
  runInfo = { endAt, max, budget: settings.budget, from: opts.from || 'pc' }; push(); pollSoon();
  try { await cmd('run', { geminiKey: getSecret('gemini'), max: max || 0, endAt, budget: settings.budget || Infinity }); }
  catch (e) { notes.push({ at: Date.now(), text: e.message }); }
  finally { running = false; runInfo = null; blockSleep(false); push(); pollSoon(); }
  await syncPhone();                       // the night's results → the phone (Aluma → דף ניהול), before the notification
  nightNotice();
  if (settings.auto) startTonight();       // every night: wait for the next start hour
}
// is it now inside the night's hours? (e.g. 23:00–07:00) – after a restart in the middle of the night, go on at once
const inNight = (d = new Date()) => { const h = d.getHours(), a = settings.startHour, b = settings.endHour; return a < b ? h >= a && h < b : h >= a || h < b; };
function autoStart() { if (!settings.auto || running || waitTimer) return; if (inNight()) runNow(); else startTonight(); }
// with Windows: the trainer opens by itself when the user signs in to Windows (only while "every night" is on)
function loginItem() { if (process.platform === 'win32' && !process.env.ALUMA_TRAINER_DATA) app.setLoginItemSettings({ openAtLogin: !!settings.auto, args: ['--from-login'] }); }
function startTonight(from = new Date()) {
  const at = nextAt(settings.startHour, from); waitUntil = at.getTime(); blockSleep(true);
  clearTimeout(waitTimer); waitTimer = setTimeout(runNow, Math.max(0, at - Date.now())); push();
}
let lastNight = null;
function nightEnded(n) { lastNight = n; }
function nightNotice() {
  const n = lastNight; lastNight = null; if (!n) return;
  const waitingCount = view.lessons.filter(l => l.status === 'new').length, sp = view.specials.filter(s => s.status === 'open').length;
  const where = phone.ok ? ' · נשלח לטלפון לאישור' : '';
  if (Notification.isSupported()) new Notification({ title: 'אימון הלילה של אלומה הסתיים', body: `נשאלו ${n.asked} שאלות · נלמדו ${n.learned} · ${waitingCount} מחכים לאישור · ${sp} מקרים מיוחדים${where}` }).show();
}

// ---------- the phone: results wait on Aluma's server until the owner approves them in Aluma (דף ניהול) ----------
let phone = { ok: false, at: null, why: '' }, syncTimer = null;
async function syncPhone() {
  const key = getSecret('trainer'); if (!key || !worker) { phone = { ok: false, at: null, why: key ? '' : 'not-paired' }; return phone; }
  try { const r = await cmd('sync', { key }); phone = { ok: true, at: Date.now(), why: r.full ? 'full' : '', sent: r.sent, decided: r.decided }; }
  catch (e) { phone = { ok: false, at: Date.now(), why: e.status === 401 || /trainer key/.test(e.message) ? 'השרת לא מכיר את המפתח – צריך לחבר מחדש בהגדרות.' : e.message }; }
  push(); return phone;
}
const syncSoon = () => { clearTimeout(syncTimer); syncTimer = setTimeout(syncPhone, 1500); };   // after a decision here: tell the phone too

// ---------- the phone controls the PC: every minute the trainer tells the server its state (numbers only) and takes a
// start / stop command an admin gave in Aluma (דף ניהול → "המאמן במחשב"). Only start (until an hour) and stop exist.
let pollTimer = null, remote = { at: null, ok: false };
// how the last night ended; a stop on Gemini errors also names the last error (e.g. 'gemini-http-503')
const lastReason = () => { const n = view.nights[view.nights.length - 1] || {}; return n.reason === 'gemini' && n.lastErr ? `gemini-${n.lastErr}` : n.reason || ''; };
const nightOf = n => n ? { end: n.end, reason: n.reason, asked: n.asked, learned: n.learned, specials: n.specials, skipped: n.skipped, requests: n.requests, why: n.why || {} } : null;
async function poll() {
  const key = getSecret('trainer'); if (!key) return;
  const c = view.current || {}, l = (last && last.cur) || c;
  const status = { running, waitUntil, endAt: runInfo && runInfo.endAt, asked: running ? l.asked : 0, learned: running ? l.learned : 0, specials: running ? l.specials : 0,
    requests: running ? l.requests : 0, budget: settings.budget, max: runInfo ? runInfo.max : settings.max, auto: settings.auto, gemini: !!getSecret('gemini'), awake: blocker != null,
    version: app.getVersion(),
    // while waiting on Gemini: 'wait-minute-<n>' (Google's per-minute limit) / 'wait-error-<n>' – else how the last night ended
    last: running && last && last.type === 'wait' ? (last.quota ? `wait-minute-${last.fails}` : `err-${last.code || 'other'}-${last.fails}`) : lastReason(),
    // why questions were not learned (counts only – no questions or words), now and in the last finished night, so the admin can see it from afar
    why: running ? (l.why || {}) : {}, night: nightOf(view.nights[view.nights.length - 1]) };
  try {
    const { makeServer } = await esm('server.mjs');
    const r = await makeServer().poll(key, status); remote = { at: Date.now(), ok: true };
    if (r.cmd && r.cmd.cmd === 'start' && !running) { notes.push({ at: Date.now(), text: `הופעל מהטלפון – עד ${String(r.cmd.until).padStart(2, '0')}:00, בלי הגבלה של שאלות.` }); runNow({ endHour: r.cmd.until, max: 0, from: 'phone' }); }
    if (r.cmd && r.cmd.cmd === 'stop') { notes.push({ at: Date.now(), text: 'נעצר מהטלפון.' }); await stopAll(); }
  } catch (e) { remote = { at: Date.now(), ok: false, why: e.message }; }
  push();
}
const pollSoon = () => { clearTimeout(pollTimer); pollTimer = setTimeout(pollLoop, 1500); };
const POLL_MS = +process.env.ALUMA_TRAINER_POLL_MS || 60e3;   // the env: tests only
function pollLoop() { clearTimeout(pollTimer); poll().finally(() => { pollTimer = setTimeout(pollLoop, POLL_MS); }); }

// ---------- the window ----------
let win = null;
const status = () => ({ phone, remote, runInfo, settings, hasGemini: !!getSecret('gemini'), paired: !!getSecret('trainer'), running, waitUntil, last, notes, view, version: app.getVersion() });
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
  try { setSecret('trainer', await makeServer().pair(String(pw || ''))); blockSleep(!!(running || waitTimer)); push(); pollSoon(); return { ok: true }; }
  catch (e) { return { ok: false, why: e.message }; }
});
ipcMain.handle('saveSettings', (_e, s) => {
  const n = (v, lo, hi, d) => (Number.isInteger(+v) && +v >= lo && +v <= hi ? +v : d);
  const mx = +s.max === 0 ? 0 : n(s.max, 20, 100000, settings.max);
  settings = { max: mx, startHour: n(s.startHour, 0, 23, settings.startHour), endHour: n(s.endHour, 0, 23, settings.endHour), auto: s.auto === undefined ? settings.auto : !!s.auto,
    budget: n(s.budget, 50, 50000, settings.budget), awake: s.awake === undefined ? settings.awake : !!s.awake };
  writeJSON('settings.json', settings); loginItem(); blockSleep(!!(running || waitTimer)); pollSoon();
  if (settings.auto) { if (waitTimer) startTonight(); else autoStart(); }   // new hours: wait for the new start hour
  push(); return { ok: true };
});
ipcMain.handle('start', (_e, when, until) => { if (running) return { ok: false }; if (when === 'tonight') startTonight(); else runNow(Number.isInteger(until) && until >= 0 && until <= 23 ? { endHour: until, max: 0 } : {}); return { ok: true }; });
// stop: tonight only – with "every night" on, the next night still starts at the start hour (runNow → startTonight)
async function stopAll() {
  const skipped = waitUntil; clearTimeout(waitTimer); waitTimer = null; waitUntil = null;
  if (running) await cmd('stop');
  else if (settings.auto && skipped) startTonight(new Date(skipped + 3600e3));   // skip this night only: wait for the next one
  else blockSleep(false);
  push(); pollSoon(); return { ok: true };
}
ipcMain.handle('stop', () => stopAll());
ipcMain.handle('approve', async (_e, id, yes) => { const r = await cmd('approve', { id, yes: !!yes }); syncSoon(); return r; });
ipcMain.handle('approveAll', async () => { const r = await cmd('approveAll'); syncSoon(); return r; });
ipcMain.handle('decide', async (_e, id, intent) => { const r = await cmd('decide', { id, intent }); syncSoon(); return r; });
ipcMain.handle('syncPhone', () => syncPhone());
ipcMain.handle('upload', async () => {
  const key = getSecret('trainer'); if (!key) return { ok: false, why: 'המאמן עוד לא מחובר לשרת (הגדרות → חיבור לשרת).' };
  try { const r = await cmd('upload', { key }); syncSoon(); return r; } catch (e) { return { ok: false, why: e.status === 401 || /trainer key/.test(e.message) ? 'השרת לא מכיר את המפתח – צריך לחבר מחדש בהגדרות.' : e.message }; }
});
// the special cases as a file – for whoever fixes the code (only made-up questions in it)
ipcMain.handle('exportSpecials', async () => {
  const open = view.specials.filter(s => s.status === 'open');
  const r = await dialog.showSaveDialog(win, { title: 'שמירת המקרים המיוחדים', defaultPath: `aluma-trainer-special-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  fs.writeFileSync(r.filePath, JSON.stringify({ kind: 'aluma-trainer-special', savedAt: new Date().toISOString(), note: 'made-up questions only', specials: open, generalWords: view.missing }, null, 2));
  return { ok: true, n: open.length };
});

app.whenReady().then(async () => {
  startWorker(); createWindow();
  if (process.argv.includes('--from-login') && win) win.minimize();   // opened with Windows: start small
  try { await cmd('init'); } catch (e) { notes.push({ at: Date.now(), text: 'המאמן לא עלה: ' + e.message }); }
  loginItem(); push();
  autoStart();                                                          // "every night": wait for 23:00 (or go on, mid-night)
  if (!running) syncPhone();                                            // decisions made on the phone meanwhile
  blockSleep(!!(running || waitTimer));                                 // paired + "keep awake": awake while open
  pollLoop();                                                           // the phone's start / stop
  setInterval(() => { if (!running) syncPhone(); }, 30 * 60e3);         // and every 30 minutes while open
});
app.on('window-all-closed', () => { blockSleep(false); app.quit(); });
