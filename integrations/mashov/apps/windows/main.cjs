// Aluma for Windows: the local Mashov bridge (integrations/mashov) runs inside the app, and the window shows
// Aluma with "התחברות עם משוב". The password goes from this computer straight to Mashov – no server of ours.
const { app, BrowserWindow, shell, Menu, dialog, ipcMain, safeStorage, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

process.env.ALUMA_VERSION = require('./package.json').version || '';   // shown in settings → עדכונים (server.js writes it into the page)
process.env.ALUMA_DIR = path.join(__dirname, 'aluma');
process.env.ALUMA_VARIANT = require('./package.json').alumaVariant || '';   // the pilot: R (drawn on the device), A or B; written by build-apps.sh
// "אלומה נסיונות" (build-apps.sh, ALUMA_BETA=1): its own data folder, port and lock – it runs next to the regular Aluma and never touches it
const BETA = require('./package.json').alumaBeta === true; if (BETA) process.env.ALUMA_BETA = '1';
if (BETA) { app.setName('Aluma Beta'); app.setPath('userData', path.join(app.getPath('appData'), 'Aluma Beta')); }
const NAME = BETA ? 'אלומה נסיונות' : 'אלומה';
const PORT = BETA ? 47891 : 47890;            // fixed, so the app's saved settings (school, theme, chats) stay between launches

const FIRST = app.requestSingleInstanceLock();   // Aluma is open already → this start only brings its window forward
if (!FIRST) app.exit(0);                         // exit, not quit: quit still ran start() here
let win = null;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });

// "stay signed in": the login is kept ONLY encrypted by the operating system (Windows: DPAPI for this user).
// If the system offers no real encryption (e.g. Linux without a keyring), nothing is saved at all.
// a few named items only: the login, a mark that "stay signed in" was chosen, and the key of the last copy of the Mashov data
// (its encryption key only: the copy is encrypted by the page; shown with no internet, 7 days at most). Each item: own file, size limit.
const VAULT = { 'aluma-mashov-login': ['mashov-login.bin', 4096], 'aluma-mashov-keep': ['mashov-keep.bin', 16], 'aluma-mashov-snap': ['mashov-snap-key.bin', 128], 'aluma-chat-key': ['chat-key.bin', 128] };   // + the chat history's key (28.12, aluma/js/store.js)
// several accounts on one PC (quick switch, aluma/js/mashov-live.js park/unpark): each parked account's saved login in
// its own file, and the list of parked accounts (slot, Aluma id, name – no password). Slots are 8 letters/digits only.
const SLOT_ITEM = /^aluma-mashov-login\|([a-z0-9]{8})$/;
const vaultItem = key => {
  const k = key == null ? 'aluma-mashov-login' : String(key);
  if (VAULT[k]) return VAULT[k];
  if (k === 'aluma-mashov-accounts') return ['mashov-accounts.bin', 4096];
  const m = k.match(SLOT_ITEM); return m ? [`mashov-login-${m[1]}.bin`, 4096] : null;
};
const vaultFile = (key) => path.join(app.getPath('userData'), vaultItem(key)[0]);
const encryptionOk = () => {
  try { return safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text' || process.env.ALUMA_TEST_ALLOW_BASIC === '1'); }
  catch { return false; }
};
function vault(base) {
  const fromUs = e => { try { return new URL(e.senderFrame.url).origin === new URL(base).origin; } catch { return false; } };
  ipcMain.handle('secure:available', e => fromUs(e) && encryptionOk());
  ipcMain.handle('secure:save', (e, v, key) => {
    const it = vaultItem(key);
    if (!fromUs(e) || !it || !encryptionOk() || typeof v !== 'string' || v.length > it[1]) return false;
    fs.writeFileSync(vaultFile(key), safeStorage.encryptString(v), { mode: 0o600 }); return true;
  });
  ipcMain.handle('secure:load', (e, key) => { if (!fromUs(e) || !vaultItem(key)) return null; try { return safeStorage.decryptString(fs.readFileSync(vaultFile(key))); } catch { return null; } });
  ipcMain.handle('secure:clear', (e, key) => { if (fromUs(e) && vaultItem(key)) { try { fs.rmSync(vaultFile(key), { force: true }); } catch { /* nothing saved */ } } return true; });
}

// ---------- login through Mashov's own site (SMS, the Ministry's unified login, or a password typed there) ----------
// Mashov's real login page opens in its own window. Aluma never sees what is typed there: once Mashov's page is
// logged in, it calls its API, and from those calls we take only the session (student id, CSRF header, cookies).
const OFFICIAL = process.env.ALUMA_MASHOV_WEB || 'https://web.mashov.info';   // ALUMA_MASHOV_WEB: tests only
const PARTITION = 'persist:mashov-official';
// login-hook.js goes into Mashov's page (official-preload.cjs asks for it); it reports the session as soon as the page has it
const HOOK = (() => { try { return fs.readFileSync(path.join(__dirname, 'integrations', 'mashov', 'src', 'login-hook.js'), 'utf8'); } catch { return ''; } })();
ipcMain.on('mashov:hook', e => { e.returnValue = HOOK; });
// who logged in, as the hook read it from Mashov's own login answer: { role, ownId, ownName, kids } – only the known fields
function whoOf(text, staff) {
  let m = {}; try { m = JSON.parse(text) || {}; } catch { /* older page */ }
  const guid = v => /^[0-9a-fA-F-]{36}$/.test(String(v || ''));
  return { role: staff ? 'teacher' : 'student', ownId: guid(m.ownId) ? m.ownId : null, ownName: String(m.ownName || '').slice(0, 80) || null, kids: (Array.isArray(m.kids) ? m.kids : []).filter(k => k && guid(k.childGuid)).slice(0, 12) };
}
function officialLogin(parent, adopt, { silent = false, staff = false } = {}) {
  return new Promise(resolve => {
    const ses = session.fromPartition(PARTITION);
    let done = false, w = null, timer = null;
    const end = async (result, capture) => {
      if (done) return; done = true; clearTimeout(timer);
      ses.webRequest.onBeforeSendHeaders(null);
      ipcMain.removeListener('mashov:found', onFound);
      if (capture) {
        const cookies = await ses.cookies.get({ url: OFFICIAL });
        try { adopt({ ...capture, cookie: cookies.map(c => `${c.name}=${c.value}`).join('; ') }); } catch (e) { result = { ok: false, error: e.message }; }
      }
      if (w && !w.isDestroyed()) w.destroy();
      resolve(result);
    };
    // 1. the hook in Mashov's page (most reliable: it sees the page's own calls, also the login answer)
    const onFound = (e, d) => {
      if (!w || w.isDestroyed() || e.sender !== w.webContents) return;
      let origin = ''; try { origin = new URL(e.sender.getURL()).origin; } catch { /* ignore */ }
      if (origin !== new URL(OFFICIAL).origin) return;
      const tz = /^\d{5,9}$/.test(d.tz || '') ? d.tz : '';
      if (/^[0-9a-fA-F-]{36}$/.test(d.id) && d.csrf) end({ ok: true, tz }, { userId: d.id, csrf: d.csrf, tz, ...whoOf(d.more, staff) });
    };
    ipcMain.on('mashov:found', onFound);
    // 2. the requests themselves
    ses.webRequest.onBeforeSendHeaders({ urls: [`${OFFICIAL}/api/*`] }, (d, cb) => {
      const m = d.url.match(staff ? /\/api\/teachers\/([0-9a-fA-F-]{36})(?:[/?]|$)/ : /\/api\/students\/([0-9a-fA-F-]{36})(?:[/?]|$)/);
      const csrf = Object.entries(d.requestHeaders).find(([k]) => k.toLowerCase() === 'x-csrf-token');
      cb({ requestHeaders: d.requestHeaders });
      if (m && csrf && csrf[1]) end({ ok: true }, { userId: m[1], csrf: csrf[1], role: staff ? 'teacher' : 'student' });
    });
    w = new BrowserWindow({ parent, modal: !silent, show: !silent, width: 520, height: 780, title: 'כניסה למשוב', autoHideMenuBar: true,
      webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(__dirname, 'official-preload.cjs') } });
    w.setMenu(null);
    w.webContents.setWindowOpenHandler(({ url }) => { w.loadURL(url); return { action: 'deny' }; });   // keep login pop-ups in this window
    w.on('closed', () => end({ ok: false, cancelled: true }));
    if (silent) timer = setTimeout(() => end({ ok: false, expired: true }), 15000);   // Mashov did not remember the login
    // silent ("stay signed in"): Mashov's main address – it goes in when Mashov kept the session, or shows its login page
    w.loadURL(silent ? `${OFFICIAL}/students/` : `${OFFICIAL}/${staff ? 'teachers' : 'students'}/login`);
  });
}

// "stay signed in" after a login through Mashov's site: the session (never a password) is kept encrypted by the
// operating system, like the saved login above; checked with Mashov on the next start, deleted if Mashov ended it.
const sessFile = () => path.join(app.getPath('userData'), 'mashov-session.bin');
const saveSession = s => { if (encryptionOk()) fs.writeFileSync(sessFile(), safeStorage.encryptString(JSON.stringify(s)), { mode: 0o600 }); };
const loadSession = () => { try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(sessFile()))); } catch { return null; } };
const dropSession = () => { try { fs.rmSync(sessFile(), { force: true }); } catch { /* nothing saved */ } };
// a parked account's kept session (quick account switch): the same encrypted file, under the account's slot
const SLOT_RX = /^[a-z0-9]{8}$/;
const parkedFile = slot => path.join(app.getPath('userData'), `mashov-session-${slot}.bin`);
const parkSession = slot => { if (!SLOT_RX.test(String(slot)) || !fs.existsSync(sessFile())) return false; fs.renameSync(sessFile(), parkedFile(slot)); return true; };
const unparkSession = slot => { if (!SLOT_RX.test(String(slot))) return false; dropSession(); if (!fs.existsSync(parkedFile(slot))) return false; fs.renameSync(parkedFile(slot), sessFile()); return true; };
const dropParked = slot => { if (SLOT_RX.test(String(slot))) { try { fs.rmSync(parkedFile(slot), { force: true }); } catch { /* none */ } } return true; };

// ---------- older copies of Aluma ----------
// The app is a zip: people extract Aluma-Windows_<version>.zip, so the app sits in <somewhere>\Aluma-Windows_<version>\Aluma\.
// On start, other Aluma-Windows_* folders next to ours are deleted – only OLDER versions (or ones without a version),
// and only if they really are Aluma (they hold Aluma\Aluma.exe). The saved login is not in those folders, so nothing is lost.
const verOf = name => { const m = String(name).match(/^aluma-windows(?:[_ -]v?(\d+(?:\.\d+)*))?(?: ?\(\d+\))?$/i); return m ? (m[1] || '0').split('.').map(Number) : null; };
const older = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const x = a[i] || 0, y = b[i] || 0; if (x !== y) return x < y; } return false; };
async function removeOldCopies() {
  if (!app.isPackaged || BETA) return [];
  const appDir = path.dirname(process.execPath), mine = path.dirname(appDir), where = path.dirname(mine);
  const me = app.getVersion().split('.').map(Number), removed = [];
  let names = []; try { names = fs.readdirSync(where); } catch { return removed; }
  for (const n of names) {
    const dir = path.join(where, n), v = verOf(n);
    if (!v || path.resolve(dir) === path.resolve(mine) || !older(v, me)) continue;
    if (!fs.existsSync(path.join(dir, 'Aluma', 'Aluma.exe'))) continue;       // not an Aluma copy – never touched
    try { await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 2 }); removed.push(n); } catch { /* in use – next time */ }
  }
  return removed;
}

async function start() {
  // the window first (30.12: "I double-click and nothing opens") – then the server and the page; old copies are deleted later, never before the window
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1280, height: 860, minWidth: 380, title: NAME, icon: path.join(__dirname, 'icon.png'), backgroundColor: '#0F1117',
    autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(__dirname, 'preload.cjs') } });
  win.on('closed', () => { win = null; });
  setTimeout(() => removeOldCopies().then(r => { if (r.length) console.log('removed older Aluma copies:', r.join(', ')); }).catch(() => {}), 20000);
  // tests on Linux only (no keyring there): allow Chromium's basic encryption. Never set on Windows.
  if (process.platform === 'linux' && process.env.ALUMA_TEST_ALLOW_BASIC === '1' && safeStorage.setUsePlainTextEncryption) safeStorage.setUsePlainTextEncryption(true);
  const { createApp, adoptSession } = await import(pathToFileURL(path.join(__dirname, 'integrations', 'mashov', 'src', 'server.js')).href);
  const state = { auth: null };
  const server = createApp(state, { mock: process.env.MASHOV_MOCK === '1' });
  const listen = port => new Promise((ok, fail) => { const s = server.listen(port, '127.0.0.1', () => ok(s)); s.once('error', fail); });
  const s = await listen(PORT).catch(() => listen(0));          // the fixed port is taken → any free port
  const base = `http://localhost:${s.address().port}`;
  vault(base);
  const fromUs = e => { try { return new URL(e.senderFrame.url).origin === new URL(base).origin; } catch { return false; } };
  ipcMain.handle('mashov:official', async (e, opts = {}) => {
    if (!fromUs(e)) return { ok: false };
    if (opts.silent) {                                   // app start: the kept session, if Mashov still accepts it
      const kept = loadSession(); if (!kept) return { ok: false };
      const auth = adoptSession(state, kept);
      try { await auth.run(c => (auth.client.session.role === 'teacher' ? c.teacherTimetable() : c.grades())); return { ok: true, tz: kept.tz || '' }; }
      catch (err) {
        state.auth = null;
        if (err && err.isAuth) { dropSession(); return { ok: false, expired: true }; }   // Mashov ended it
        return { ok: false, offline: true };                                            // no internet: the kept session stays
      }
    }
    let captured = null;
    const r = await officialLogin(win, s => { adoptSession(state, s); captured = s; }, { staff: opts.staff === true });
    if (r.ok && captured) { if (opts.keep) saveSession(captured); else dropSession(); }
    await session.fromPartition(PARTITION).clearStorageData();   // Mashov's window keeps nothing; a kept session is only in the encrypted file
    return r;
  });
  // WhatsApp (read only, the groups an admin approved for this account): integrations/mashov/src/whatsapp.js
  let wa = null;
  const encFile = name => ({
    load: () => { try { return safeStorage.decryptString(fs.readFileSync(path.join(app.getPath('userData'), name))); } catch { return null; } },
    save: text => { if (encryptionOk()) fs.writeFileSync(path.join(app.getPath('userData'), name), safeStorage.encryptString(text), { mode: 0o600 }); },
    clear: () => { try { fs.rmSync(path.join(app.getPath('userData'), name), { force: true }); } catch { /* none */ } },
  });
  const waGet = async () => {
    if (wa) return wa;
    if (!encryptionOk()) throw new Error('אין במחשב הזה הצפנה של מערכת ההפעלה, אז אי אפשר לשמור את החיבור לוואטסאפ.');
    const [lib, mod] = await Promise.all([import('baileys'), import(pathToFileURL(path.join(__dirname, 'integrations', 'mashov', 'src', 'whatsapp.js')).href)]);
    return (wa = mod.createWhatsApp({ lib, vault: encFile('wa-session.bin'), store: encFile('wa-updates.bin') }));
  };
  const groupsOk = g => Array.isArray(g) && g.length <= 30 && g.every(x => typeof x === 'string' && x.length <= 120);   // [] = not picked yet
  ipcMain.handle('wa:start', async (e, o = {}) => {
    if (!fromUs(e) || !groupsOk(o.groups)) return { error: 'אין קבוצות מאושרות.' };
    try { return await (await waGet()).start({ phone: String(o.phone || '').replace(/\D/g, ''), groups: o.groups }); } catch (err) { return { error: err.message }; }
  });
  ipcMain.handle('wa:status', async e => (fromUs(e) && wa ? wa.status() : { state: 'off' }));
  ipcMain.handle('wa:groups', async e => (fromUs(e) && wa ? wa.groups() : []));
  // the public page of a group's invite link (its title is the group's name) – only that address; Aluma never joins
  ipcMain.handle('wa:invite', async (e, code) => {
    if (!fromUs(e) || !/^[A-Za-z0-9_-]{10,40}$/.test(String(code))) return '';
    try { const r = await fetch(`https://chat.whatsapp.com/${code}`, { headers: { Accept: 'text/html', 'Accept-Language': 'he,en' }, signal: AbortSignal.timeout(8000) }); return r.ok ? (await r.text()).slice(0, 500000) : ''; } catch { return ''; }
  });
  ipcMain.handle('wa:setGroups', async (e, g) => (fromUs(e) && wa && groupsOk(g) ? wa.setGroups(g) : { state: 'off' }));
  ipcMain.handle('wa:list', async (e, groups) => (fromUs(e) && wa && groupsOk(groups) ? wa.list(groups) : []));
  ipcMain.handle('wa:logout', async e => { if (fromUs(e)) { try { await (await waGet()).logout(); } catch { /* none */ } } return true; });
  ipcMain.handle('mic:settings', e => { if (fromUs(e)) shell.openExternal('ms-settings:privacy-microphone'); return true; });
  ipcMain.handle('mashov:park', (e, slot) => { if (!fromUs(e)) return false; try { return parkSession(slot); } catch { return false; } });
  ipcMain.handle('mashov:unpark', (e, slot) => { if (!fromUs(e)) return false; try { return unparkSession(slot); } catch { return false; } });
  ipcMain.handle('mashov:dropParked', (e, slot) => (fromUs(e) ? dropParked(slot) : false));
  ipcMain.handle('mashov:forget', async e => { if (fromUs(e)) { dropSession(); await session.fromPartition(PARTITION).clearStorageData(); } return true; });
  if (!win) return;                                    // closed before the page was ready
  win.loadURL(`${base}/aluma-mashov/`);
  // links to other sites open in the normal browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(base + '/')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}
if (FIRST) app.whenReady().then(start).catch(e => { dialog.showErrorBox('אלומה לא הצליחה להיפתח', String(e && e.message || e)); app.quit(); });
app.on('window-all-closed', () => app.quit());
