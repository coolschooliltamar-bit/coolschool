// WhatsApp for Aluma: updates and timetable changes from WhatsApp groups – READ ONLY, and only the groups the user
// picked (an admin may limit an account to some groups on Aluma's admin page). Runs inside the Windows app (Node), never on a server.
//  - Linking: WhatsApp's own "Link with phone number": the user types their number, Aluma shows an 8-character code,
//    and the user enters it in WhatsApp → Linked devices → Link a device → "Link with phone number instead".
//  - Reading: only text from the approved groups is kept (group, sender's display name, text, time; last 200),
//    encrypted by the operating system. Nothing is ever sent: no messages, no reactions, no "read" receipts.
//  - Nothing from WhatsApp goes to Gemini or to any Aluma server.
// Uses Baileys (an unofficial WhatsApp Web library): WhatsApp may block accounts that use it.
const MAX_KEPT = 200;
export const norm = s => String(s || '').normalize('NFC').replace(/[‎‏‪-‮]/g, '').replace(/[״"׳']/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const textOf = m => {
  const x = m.message || {};
  return x.conversation || (x.extendedTextMessage && x.extendedTextMessage.text) || (x.imageMessage && x.imageMessage.caption)
    || (x.videoMessage && x.videoMessage.caption) || (x.documentMessage && x.documentMessage.caption) || '';
};

/**
 * @param lib     the Baileys module (injected, so tests can use a fake)
 * @param vault   { load(): string|null, save(text), clear() } – encrypted by the OS (Electron safeStorage)
 * @param store   the same for the kept updates
 */
export function createWhatsApp({ lib, vault, store, log = () => {} }) {
  const { default: makeWASocket, initAuthCreds, BufferJSON, makeCacheableSignalKeyStore, Browsers, DisconnectReason } = lib;
  let sock = null, state = 'off', allowed = new Set(), groupNames = new Map(), pairing = null, closing = false;
  let updates = []; try { updates = JSON.parse(store.load() || '[]'); } catch { updates = []; }
  const keep = () => { updates = updates.slice(-MAX_KEPT); try { store.save(JSON.stringify(updates)); } catch { /* ignore */ } };

  // the login (creds + signal keys) in ONE encrypted file
  function authState() {
    let saved = null; try { saved = JSON.parse(vault.load() || 'null', BufferJSON.reviver); } catch { saved = null; }
    const data = saved || { creds: initAuthCreds(), keys: {} };
    const save = () => vault.save(JSON.stringify(data, BufferJSON.replacer));
    const keys = {
      get: async (type, ids) => Object.fromEntries(ids.map(id => [id, (data.keys[type] || {})[id]]).filter(([, v]) => v !== undefined)),
      set: async all => { for (const type of Object.keys(all)) { data.keys[type] = data.keys[type] || {}; for (const [id, v] of Object.entries(all[type])) { if (v) data.keys[type][id] = v; else delete data.keys[type][id]; } } save(); },
    };
    return { state: { creds: data.creds, keys }, saveCreds: save, registered: () => !!data.creds.registered };
  }

  async function groupName(jid) {
    if (groupNames.has(jid)) return groupNames.get(jid);
    try { const md = await sock.groupMetadata(jid); groupNames.set(jid, md.subject || ''); return md.subject || ''; } catch { return ''; }
  }

  async function start({ phone = '', groups = [] } = {}) {
    allowed = new Set(groups.map(norm).filter(Boolean));   // may be empty: the user picks the groups after linking
    if (sock) return status();
    closing = false; state = 'connecting'; pairing = null;
    const auth = authState();
    if (!auth.registered() && !/^\d{9,15}$/.test(phone)) { state = 'off'; throw new Error('צריך מספר טלפון בפורמט בינלאומי, למשל 972501234567.'); }
    sock = makeWASocket({
      auth: { creds: auth.state.creds, keys: makeCacheableSignalKeyStore(auth.state.keys) },
      browser: Browsers.windows('Aluma'), markOnlineOnConnect: false, syncFullHistory: false, shouldSyncHistoryMessage: () => false,
      generateHighQualityLinkPreview: false, printQRInTerminal: false, logger: quiet(),
    });
    sock.ev.on('creds.update', auth.saveCreds);
    const ready = new Promise((resolve, reject) => {
      sock.ev.on('connection.update', async u => {
        if (u.connection === 'open') { state = 'connected'; pairing = null; resolve(status()); }
        if ((u.qr || u.connection === 'connecting') && !auth.registered() && !pairing && phone) {
          try { pairing = await sock.requestPairingCode(phone); state = 'pairing'; resolve(status()); } catch (e) { reject(new Error('WhatsApp לא נתן קוד. נסו שוב בעוד דקה.')); }
        }
        if (u.connection === 'close') {
          const code = u.lastDisconnect && u.lastDisconnect.error && u.lastDisconnect.error.output && u.lastDisconnect.error.output.statusCode;
          sock = null;
          if (code === DisconnectReason.loggedOut) { state = 'off'; vault.clear(); reject(new Error('הקישור לוואטסאפ בוטל.')); return; }
          if (!closing) { state = 'connecting'; setTimeout(() => start({ groups: [...allowed] }).catch(() => {}), 3000); } else state = 'off';
        }
      });
    });
    // reading only: text messages from approved groups
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const m of messages || []) {
        const jid = m.key && m.key.remoteJid;
        if (!jid || !jid.endsWith('@g.us') || m.key.fromMe) continue;
        const text = textOf(m).trim(); if (!text) continue;
        const name = await groupName(jid); if (!allowed.has(norm(name))) continue;   // only approved groups – everything else is dropped unread
        updates.push({ id: m.key.id, group: name, from: m.pushName || '', text: text.slice(0, 2000), at: new Date(Number(m.messageTimestamp || Date.now() / 1000) * 1000).toISOString() });
        keep();
      }
    });
    return ready;
  }
  const status = () => ({ state, code: pairing, linked: !!sock && state === 'connected', groups: [...allowed] });
  // the groups the user picked (only their messages are kept from now on)
  const setGroups = groups => { allowed = new Set((groups || []).map(norm).filter(Boolean)); return status(); };
  // the names of the groups this WhatsApp is in – so the user can pick (names only, no messages)
  async function groups() {
    if (!sock || state !== 'connected') return [];
    try { const all = await sock.groupFetchAllParticipating(); return Object.values(all || {}).map(g => g.subject || '').filter(Boolean).sort((a, b) => a.localeCompare(b, 'he')); } catch { return []; }
  }
  // the updates of the approved groups (the list may have changed since they were kept)
  const list = (groups = [...allowed]) => { const ok = new Set(groups.map(norm)); return updates.filter(u => ok.has(norm(u.group))).slice().reverse(); };
  async function stop() { closing = true; try { sock && sock.end && sock.end(); } catch { /* ignore */ } sock = null; state = 'off'; }
  async function logout() { closing = true; try { sock && (await sock.logout()); } catch { /* ignore */ } sock = null; state = 'off'; vault.clear(); store.clear(); updates = []; }
  return { start, status, list, setGroups, groups, stop, logout };
}
function quiet() { const l = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, child() { return l; } }; return l; }
