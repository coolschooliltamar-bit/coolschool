// Browser storage for the prototype. In the real product this is the server + PostgreSQL (spec 03).
// Everything the users create (messages, links, memories, audit) lives here, per browser.
import { INITIAL_LINKS } from './data.js';

const KEY = 'aluma-proto-v1';
const defaults = () => ({
  links: INITIAL_LINKS.map(l => ({ ...l, createdAt: new Date().toISOString() })),
  parentCodes: [],            // {code, studentId, createdAt, expiresAt, usedBy}
  inbox: [],                  // messages delivered to teachers (spec 08)
  actions: {},                // pending actions (spec 03 pending_actions)
  audit: [],                  // append-only audit log (spec 02)
  memories: {},               // userId -> [{id, text, at}]
  conversations: {},          // userId|role -> [{who, html...}] (rendered transcript)
  rate: {},                   // userId -> {date, sent}
  feedback: [],
  settings: {},               // userId -> {theme, quietFrom, quietTo, shortAnswers}
  policies: { parentGrades: true, parentAttendance: true, parentAssignments: true, dailyMessageLimit: 10, quietFrom: '20:00', quietTo: '07:30', historyDays: 90 },
  emergencyStop: false,
  stats: { questions: 0 },
});

let state;
try { state = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY) || '{}')); }
catch { state = defaults(); }

// ---------- the chat history encrypted on the device (28.12, the user's choice) ----------
// In the apps (Android / Windows) everything here (conversations, memories, settings…) is kept ENCRYPTED (AES-GCM) under
// SEALED; the key is only in the device's vault (mashov-live.js chatSealer – Android Keystore / Windows DPAPI). A browser /
// an app without a vault keeps the plain copy as before. Rules that keep the history safe:
//  - the first time, the plain copy is converted, and deleted only AFTER the encrypted copy was written;
//  - 'locked' (the vault did not answer, or its key cannot open the copy): nothing is written to the device this session,
//    so the encrypted history is never overwritten by an empty one – the next start tries again.
const SEALED = KEY + '.sealed';
let sealer = null, locked = false, sealTimer = null, sealRun = Promise.resolve();
export const sealedState = () => (sealer ? 'sealed' : locked ? 'locked' : 'plain');   // for tests / the settings page
const hasSealed = () => { try { return !!localStorage.getItem(SEALED); } catch { return false; } };
// s: { seal(text) → Promise<box>, open(box) → Promise<text|null> } or null (no vault). Call ONCE, before anything reads db().
let unlocked = null;
export function unlock(getSealer, opts) { return (unlocked = unlocked || doUnlock(getSealer, opts)); }   // once: a second call must never reload over newer changes
async function doUnlock(getSealer, { timeoutMs = 8000 } = {}) {
  let s = null;
  try { s = await Promise.race([getSealer(hasSealed()), new Promise(r => setTimeout(() => r('timeout'), timeoutMs))]); } catch { s = null; }
  if (s === 'timeout' || !s) { if (hasSealed()) { locked = true; state = defaults(); } return sealedState(); }   // no vault: plain as before; a sealed copy we cannot open: never overwrite it
  if (hasSealed()) {
    let txt = null; try { txt = await s.open(localStorage.getItem(SEALED)); } catch { txt = null; }
    if (txt == null) { locked = true; state = defaults(); return sealedState(); }   // the key does not open it (should not happen): keep it, write nothing
    try { state = Object.assign(defaults(), JSON.parse(txt)); } catch { locked = true; state = defaults(); return sealedState(); }
  }
  sealer = s;
  await writeSealed();                                                  // the first time: plain → encrypted (then the plain copy goes)
  try { if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); }); } catch { /* ignore */ }
  return sealedState();
}
async function writeSealed() {
  if (!sealer) return;
  const run = sealRun.then(async () => {
    try {
      const box = await sealer.seal(JSON.stringify(state));
      localStorage.setItem(SEALED, box);
      localStorage.removeItem(KEY);                                     // only after the encrypted copy is in place
    } catch { /* storage full / no crypto: the last good encrypted copy stays */ }
  });
  sealRun = run; return run;
}
export function flush() { clearTimeout(sealTimer); sealTimer = null; return writeSealed(); }

export const db = () => state;
export function save() {
  if (locked) return;                                                   // never overwrite an encrypted history we could not open
  if (sealer) { clearTimeout(sealTimer); sealTimer = setTimeout(writeSealed, 300); return; }
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable: demo keeps working in memory */ }
}
export function resetAll() { state = defaults(); save(); }

export function audit(actor, action, details = {}) {
  state.audit.push({ id: crypto.randomUUID(), at: new Date().toISOString(), actor, action, ...details });
  if (state.audit.length > 500) state.audit.splice(0, state.audit.length - 500);
  save();
}

// the demo session stays until "התנתקות" (demo accounts only – a Google session is kept by google.js as a server session id)
// the copy without Google (/aluma-demo/) keeps its own session, so the two sites never log each other out
const SKEY = globalThis.ALUMA_NO_GOOGLE ? 'aluma-demo-session' : 'aluma-proto-session';
export const getSession = () => { try { return JSON.parse(localStorage.getItem(SKEY) || sessionStorage.getItem(SKEY)); } catch { return null; } };
export const setSession = s => { try { sessionStorage.removeItem(SKEY); s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch { /* ignore */ } };

export const userSettings = id => (state.settings[id] = state.settings[id] || { theme: 'light', quietFrom: '20:00', quietTo: '07:30' });
