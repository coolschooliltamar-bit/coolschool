// WhatsApp module with a fake Baileys: pairing code, reading only approved groups, nothing ever sent, encrypted storage
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createWhatsApp } from '../src/whatsapp.js';

function fakeLib() {
  const made = [];
  const lib = {
    initAuthCreds: () => ({ registered: false, me: null }), BufferJSON: { replacer: (k, v) => v, reviver: (k, v) => v },
    makeCacheableSignalKeyStore: k => k, Browsers: { windows: n => ['Windows', n, '1'] }, DisconnectReason: { loggedOut: 401 },
    default: opts => {
      const ev = new EventEmitter(); const sock = { opts, sent: [], ev: { on: (n, f) => ev.on(n, f) }, emit: (n, d) => ev.emit(n, d),
        requestPairingCode: async phone => { sock.phone = phone; return 'ABCD-1234'; },
        groupMetadata: async jid => ({ subject: { 'g1@g.us': 'הורי ט׳2', 'g2@g.us': 'חברים' }[jid] || '' }),
        sendMessage: async (...a) => { sock.sent.push(a); }, readMessages: async (...a) => { sock.sent.push(['read', ...a]); },
        end() {}, logout: async () => {} };
      made.push(sock); setTimeout(() => ev.emit('connection.update', { connection: 'connecting' }), 5); return sock;
    },
  };
  return { lib, made };
}
const box = () => { let v = null; return { load: () => v, save: t => { v = t; }, clear: () => { v = null; }, peek: () => v }; };
const msg = (jid, text, extra = {}) => ({ key: { remoteJid: jid, id: Math.random().toString(36).slice(2), fromMe: false }, pushName: 'המחנכת', messageTimestamp: 1764590000, message: { conversation: text }, ...extra });

test('linking gives a pairing code for the phone number', async () => {
  const { lib, made } = fakeLib(); const wa = createWhatsApp({ lib, vault: box(), store: box() });
  const st = await wa.start({ phone: '972501234567', groups: ['הורי ט2'] });
  assert.equal(st.state, 'pairing'); assert.equal(st.code, 'ABCD-1234'); assert.equal(made[0].phone, '972501234567');
  assert.equal(made[0].opts.markOnlineOnConnect, false); assert.equal(made[0].opts.syncFullHistory, false);
});
test('a wrong phone number is refused', async () => {
  const { lib } = fakeLib();
  await assert.rejects(createWhatsApp({ lib, vault: box(), store: box() }).start({ phone: '050-123', groups: ['x'] }), /מספר טלפון/);
});
test('linked before picking groups: nothing is kept until the user picks', async () => {
  const { lib, made } = fakeLib(); const wa = createWhatsApp({ lib, vault: box(), store: box() });
  await wa.start({ phone: '972501234567', groups: [] });
  made[0].emit('messages.upsert', { type: 'notify', messages: [msg('g1@g.us', 'לפני הבחירה')] }); await new Promise(r => setTimeout(r, 20));
  assert.equal(wa.list(['הורי ט׳2']).length, 0);
  wa.setGroups(['הורי ט׳2']);
  made[0].emit('messages.upsert', { type: 'notify', messages: [msg('g1@g.us', 'אחרי הבחירה')] }); await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(wa.list().map(u => u.text), ['אחרי הבחירה']);
});
test('only text from approved groups is kept – nothing is sent or marked read', async () => {
  const { lib, made } = fakeLib(); const store = box(); const wa = createWhatsApp({ lib, vault: box(), store });
  await wa.start({ phone: '972501234567', groups: ['הורי ט״2'] });   // other spelling of the same name
  const s = made[0];
  s.emit('messages.upsert', { type: 'notify', messages: [msg('g1@g.us', 'מחר השיעור הראשון מבוטל'), msg('g2@g.us', 'סוד של חברים'), msg('972500000000@s.whatsapp.net', 'פרטי'),
    msg('g1@g.us', 'שלי', { key: { remoteJid: 'g1@g.us', id: 'x', fromMe: true } }), msg('g1@g.us', '')] });
  s.emit('messages.upsert', { type: 'append', messages: [msg('g1@g.us', 'היסטוריה ישנה')] });
  await new Promise(r => setTimeout(r, 20));
  const l = wa.list(); assert.equal(l.length, 1); assert.equal(l[0].text, 'מחר השיעור הראשון מבוטל'); assert.equal(l[0].group, 'הורי ט׳2');
  assert.ok(!store.peek().includes('סוד של חברים') && !store.peek().includes('פרטי'), 'other chats are never stored');
  assert.equal(s.sent.length, 0, 'nothing sent, nothing marked as read');
});
test('removing a group from the approved list hides its updates; logout deletes everything', async () => {
  const { lib, made } = fakeLib(); const vault = box(), store = box(); const wa = createWhatsApp({ lib, vault, store });
  await wa.start({ phone: '972501234567', groups: ['הורי ט׳2'] }); made[0].emit('messages.upsert', { type: 'notify', messages: [msg('g1@g.us', 'עדכון')] });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(wa.list(['חברים']).length, 0);
  vault.save('{"creds":{}}'); await wa.logout(); assert.equal(vault.peek(), null); assert.equal(store.peek(), null); assert.equal(wa.list().length, 0);
});
