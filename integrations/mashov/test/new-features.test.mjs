// "על איזה שיעור?" (a WhatsApp update with no lesson), the queue of justification requests made with no internet,
// and the morning summary's text – on the device only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const vault = new Map();
globalThis.alumaSecure = { available: async () => true, save: async (v, k = 'login') => { vault.set(k, v); return true; }, load: async (k = 'login') => vault.get(k) ?? null, clear: async (k = 'login') => { vault.delete(k); } };
const W = await import('../../../aluma/js/whatsapp-live.js');
const { LIVE } = await import('../../../aluma/js/google.js');
const M = await import('../../../aluma/js/mashov-live.js');
const Rem = await import('../../../aluma/js/reminders.js');
const pad = n => String(n).padStart(2, '0'), ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

test('a cancel with no lesson: picked in one tap, marked in the timetable, and the sender is learned', () => {
  const today = new Date(); today.setHours(7, 30, 0, 0);
  const tomorrow = new Date(today.getTime() + 864e5), D = ymd(today), T = ymd(tomorrow);
  const ev = [['מתמטיקה', 1, '08:00', D], ['אנגלית', 2, '08:50', D], ['מתמטיקה', 3, '09:40', D], ['אנגלית', 1, '08:00', T], ['היסטוריה', 2, '08:50', T]]
    .map(([title, lesson, st, d]) => ({ title, lesson, start: `${d}T${st}:00` }));
  LIVE.events = ev;
  LIVE.whatsapp = [{ id: 'm1', group: 'ג', from: '~חושן', text: 'השיעור היום בוטל', at: today.toISOString() }];
  LIVE.waAlerts = W.alerts();
  assert.equal(W.unplaced(today).length, 1, 'shown as "not placed"');
  assert.equal(W.unplaced(today)[0].id, 'm1');
  assert.ok(W.reminders()[0].place, 'the bell offers the picker');
  assert.deepEqual(W.lessonsOn(D).map(l => l.subject), ['מתמטיקה', 'אנגלית', 'מתמטיקה']);
  W.place('m1', D, 1);                                                   // "2 · אנגלית"
  assert.deepEqual(ev.map(e => (W.changeFor(e) || {}).kind || null), [null, 'cancelled', null, null, null], 'only the picked lesson is marked');
  assert.equal(W.unplaced(today).length, 0);
  assert.match(W.reminders()[0].text, /שיעור אנגלית היום \(שיעור 2, 08:50\) התבטל/);
  assert.equal(W.reminders()[0].place, null);
  // the next "השיעור בוטל" from the same sender (no subject written) is placed by itself
  LIVE.whatsapp.push({ id: 'm2', group: 'ג', from: '~חושן', text: 'מחר השיעור בוטל', at: today.toISOString() });
  LIVE.waAlerts = W.alerts();
  assert.equal(W.unplaced(tomorrow).length, 0, 'learned: no question this time');
  assert.equal((W.changeFor(ev[3]) || {}).kind, 'cancelled');
  assert.equal(W.changeFor(ev[4]), null);
});

test('"לא קשור אליי" hides the update', () => {
  const today = new Date(); today.setHours(7, 30, 0, 0); const D = ymd(today);
  LIVE.whatsapp = [{ id: 'm9', group: 'ד', from: '~רון', text: 'היום השיעור לא יתקיים', at: today.toISOString() }];
  LIVE.waAlerts = W.alerts();
  assert.equal(W.unplaced(today).length, 1);
  W.place('m9', D, null);
  assert.equal(W.unplaced(today).length, 0);
  assert.equal(W.reminders().length, 0);
});

test('justification requests with no internet: kept encrypted, sent later, dropped on logout', async () => {
  vault.set('aluma-mashov-keep', '1');
  const body = { items: [{ day: '2026-12-15', code: 2, lesson: 3 }], reasonId: 1, remark: 'הייתי חולה בבית' };
  const item = await M.queueJustify(body, [{ k: 'k1', g: '2026-12-15|2|3', label: 'יום שלישי · שיעור 3' }]);
  assert.ok(item, 'kept');
  const raw = mem.get('aluma-mashov-justify-queue');
  assert.ok(raw && !raw.includes('חולה') && !raw.includes('2026-12-15'), 'encrypted on the device');
  assert.equal((await M.queuedJustify()).length, 1);
  // still no internet: stays
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  assert.equal((await M.flushJustify()).length, 0);
  assert.equal((await M.queuedJustify()).length, 1);
  // back online: sent once, then gone
  const sent = [];
  globalThis.fetch = async (url, o) => { sent.push([url, JSON.parse(o.body)]); return { ok: true, json: async () => ({ results: [{ day: '2026-12-15', code: 2, lesson: 3, ok: true, id: 77 }] }) }; };
  const done = await M.flushJustify();
  assert.equal(done.length, 1); assert.equal(sent.length, 1); assert.equal(sent[0][0], '/api/mashov/justify'); assert.deepEqual(sent[0][1], body);
  assert.equal((await M.queuedJustify()).length, 0);
  // too old: not sent
  await M.queueJustify(body, []);
  sent.length = 0;
  const later = await M.flushJustify(Date.now() + 8 * 864e5);
  assert.equal(later[0].expired, true); assert.equal(sent.length, 0);
  // logout deletes what waits
  await M.queueJustify(body, []);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });
  await M.logout();
  assert.equal(mem.get('aluma-mashov-justify-queue'), undefined);
});

test('the morning summary text', () => {
  assert.equal(Rem.morningText({ lessons: 0, first: '', lines: [] }, []), null, 'no school: nothing');
  const t = Rem.morningText({ lessons: 6, first: '08:00 מתמטיקה', lines: ['מבחן בהיסטוריה'] }, ['שיעור אנגלית היום בוטל']);
  assert.equal(t.title, 'בוקר טוב – יש שינויים היום');
  assert.equal(t.body, '• שיעור אנגלית היום בוטל\n• מבחן בהיסטוריה\nהשיעור הראשון: 08:00 מתמטיקה');
  const q = Rem.morningText({ lessons: 5, first: '08:00 תנ"ך', lines: [] }, [], { savedAt: new Date(Date.now() - 3 * 864e5).toISOString() });
  assert.match(q.body, /אין שינויים ידועים היום/); assert.match(q.body, /לא עודכן יותר מיום/);
});

test('another account on the same phone starts with no groups and no trusted senders (a sister using Aluma)', async () => {
  const phone = { chosen: [], groups: [], trust: {} };
  globalThis.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaWhatsApp: {
    status: async () => ({ enabled: false }), setGroups: async o => { phone.groups = o.groups; (phone.accounts = phone.accounts || {})[o.account] = o.groups; }, saveChosen: async o => { phone.chosen = o.groups; },
    getChosen: async () => ({ groups: phone.chosen }), saveTrust: async o => { phone.trust = JSON.parse(o.trust); }, list: async () => ({ items: [] }), seen: async () => ({ groups: [] }) } } };
  const me = { userId: 'g-mashov-1', whatsapp: { groups: [], testGroups: [] } }, sister = { userId: 'g-mashov-2', whatsapp: { groups: [], testGroups: [] } };
  localStorage.setItem('aluma-wa-groups|last', JSON.stringify(['ישן']));            // the old device-wide copy
  await W.restore(me); await W.setChosen(me, ['שכבה ט', 'הורי ט2']); await W.setTrust('שכבה ט', ['מירב']);
  assert.deepEqual(W.chosen(me), ['שכבה ט', 'הורי ט2']);
  assert.equal(localStorage.getItem('aluma-wa-groups|last'), null, 'the old shared copy is gone');
  await W.signOut();
  assert.deepEqual(phone.groups, ['שכבה ט', 'הורי ט2'], 'logout: the phone keeps reading my groups (saved for my next login)');
  await W.restore(sister);
  assert.deepEqual(W.chosen(sister), [], 'her account: no groups of mine');
  assert.deepEqual(W.trust(), {}, 'and none of my trusted senders');
  assert.deepEqual(phone.groups, [], 'her login: the phone reads only her groups (none) – my messages are not handed to her');
  assert.deepEqual(phone.trust, {});
  assert.deepEqual(phone.accounts['g-mashov-1'], ['שכבה ט', 'הורי ט2'], 'the phone still knows my groups per account – it keeps saving their messages while she is in');
  assert.deepEqual(phone.accounts['g-mashov-2'], [], 'her choice is kept apart from mine');
  await W.setChosen(sister, ['כיתה ז']);
  await W.signOut();
  localStorage.removeItem('aluma-wa-groups|g-mashov-1');                               // (as if this page lost its copy)
  phone.chosen = ['\u2063owner:g-mashov-2', 'כיתה ז'];
  await W.restore(me);
  assert.deepEqual(W.chosen(me), [], "the phone's copy is hers – not given to me");
  localStorage.setItem('aluma-wa-groups|g-mashov-1', JSON.stringify(['שכבה ט']));
  await W.restore(me);
  assert.deepEqual(W.chosen(me), ['שכבה ט']); assert.deepEqual(Object.keys(W.trust()), ['שכבה ט'], 'back on my account: my groups and my trusted senders');
  assert.deepEqual(phone.groups, ['שכבה ט']);
  delete globalThis.Capacitor;
});
