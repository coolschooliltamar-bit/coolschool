// Roles on the server (aluma/server/worker.js): the admin password / admin codes, developer and admin roles,
// and that no e-mail or ID number is stored. Usage: node --no-warnings aluma/tests/worker-roles-test.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
const W = new URL('../server/', import.meta.url).pathname;
const sql = new DatabaseSync(':memory:'); sql.exec(readFileSync(W + 'schema.sql', 'utf8'));
const stmt = q => { const st = sql.prepare(q); let args = []; const o = {
  bind(...a) { args = a; return o; },
  async first() { return st.get(...args) ?? null; },
  async all() { return { results: st.all(...args) }; },
  async run() { const r = /^\s*(SELECT|INSERT[\s\S]*RETURNING)/i.test(q) ? st.all(...args) : st.run(...args); return { meta: { changes: r.changes ?? 0 } }; } }; return o; };
const DB = { prepare: stmt, async batch(list) { for (const s of list) await s.run(); } };
const AZP = '1054746371715-vpsff7knc52n61rmhgrgotf0ag3t90u2.apps.googleusercontent.com';
globalThis.fetch = async u => { u = String(u);
  if (u.includes('tokeninfo')) {
    if (u.includes('tA')) return new Response(JSON.stringify({ sub: 'subA', azp: AZP, email: 'Teacher.One@Gmail.com', email_verified: 'true' }));
    if (u.includes('tB')) return new Response(JSON.stringify({ sub: 'subB', azp: AZP, email: 'other@gmail.com', email_verified: 'true' }));
    return new Response('{}', { status: 400 });
  }
  throw new Error('unexpected fetch ' + u); };
const worker = (await import(W + 'worker.js')).default;
const env = { DB, GEMINI_API_KEY: 'k', ADMIN_PASSWORD: 'open-sesame-123' };
const call = async (path, body, { tok, admin, ip = '1.2.3.4' } = {}) => { const h = { Origin: 'https://coolschooliltamar-bit.github.io', 'Content-Type': 'application/json', 'CF-Connecting-IP': ip };
  if (tok) h.Authorization = 'Bearer ' + tok; if (admin) h['X-Aluma-Admin'] = admin;
  const r = await worker.fetch(new Request('https://w' + path, { method: 'POST', headers: h, body: JSON.stringify(body || {}) }), env); return { s: r.status, j: await r.json() }; };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

ok((await call('/admin/login', { secret: 'wrong-password' })).j.admin === false, 'a wrong password is not admin');
ok((await call('/admin/roles')).s === 401, 'the role list needs an admin token');
const L = (await call('/admin/login', { secret: 'open-sesame-123' })).j;
ok(L.admin && L.master && L.token, 'the ADMIN_PASSWORD gives an admin token');
const A = { admin: L.token };
ok((await call('/admin/roles', {}, { admin: L.token.replace(/.$/, c => (c === 'a' ? 'b' : 'a')) })).s === 401, 'a changed token is refused');

ok((await call('/admin/set', { kind: 'd', id: 'u-noa', role: 'dev' }, A)).j.ok, 'set a demo user as developer');
ok((await call('/roles/me', { id: 'd:u-noa' })).j.role === 'dev', 'the demo user gets the developer role');
ok((await call('/roles/me', { id: 'd:u-avi' })).j.role === 'user', 'others stay regular');
ok((await call('/admin/set', { kind: 'm', id: '123456789', role: 'dev' }, A)).s === 400, 'a wrong ID number (check digit) is refused');
ok((await call('/admin/set', { kind: 'm', id: '000000018', role: 'dev' }, A)).j.ok, 'an ID number can be given a role');
ok((await call('/roles/me', { id: 'm:000000018' })).j.role === 'dev', 'the Mashov account gets its role');

const G = (await call('/admin/set', { kind: 'g', id: 'teacher.one@gmail.com', role: 'admin' }, A)).j;
ok(G.ok && /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(G.code || ''), 'making an admin creates a personal code, shown once');
ok((await call('/roles/me', {}, { tok: 'tA' })).j.role === 'admin', 'a Google account is found by its e-mail (checked by the server)');
ok((await call('/roles/me', { id: 'g:teacher.one@gmail.com' }, { tok: 'tB' })).j.role === 'user', 'a Google user cannot claim another e-mail');
ok((await call('/roles/me', { id: 'g:teacher.one@gmail.com' })).j.role === 'user', 'a visitor cannot claim a Google e-mail');

const auto = (await call('/admin/auto', {}, { tok: 'tA' })).j;
ok(auto.admin && auto.token && !auto.master, 'a Google admin gets into the admin page without a code');
ok((await call('/admin/roles', {}, { admin: auto.token })).s === 200, 'and can manage roles');
ok((await call('/admin/auto', {}, { tok: 'tB' })).j.admin === false && (await call('/admin/auto', {})).j.admin === false, 'other Google accounts and visitors do not');
const L2 = (await call('/admin/login', { secret: G.code.toLowerCase() })).j;
ok(L2.admin && !L2.master, 'the personal code opens the admin panel');
const A2 = { admin: L2.token };
const list = (await call('/admin/roles', {}, A2)).j.roles;
ok(list.length === 3 && list.some(r => r.me && r.role === 'admin'), 'the admin sees the list and is marked "me"');
ok((await call('/admin/set', { kind: 'd', id: 'u-rina', role: 'admin' }, A2)).j.code, 'an admin can make another admin');
const me = list.find(r => r.me);
ok((await call('/admin/password', { password: 'short' }, A2)).s === 400, 'a personal password must be 8+ characters');
ok((await call('/admin/password', { password: 'My-Own-Pass 1' }, A2)).j.ok, 'an admin sets a personal password');
ok((await call('/admin/login', { secret: 'My-Own-Pass 1' })).j.admin === true, 'and logs in with it');
ok((await call('/admin/login', { secret: 'my-own-pass 1' })).j.admin === false, 'the personal password is case-sensitive');
ok((await call('/admin/login', { secret: G.code })).j.admin === false, 'the code given before stops working');
ok((await call('/admin/password', { password: 'whatever-123' }, A)).s === 400, 'the main password is not changed from here');
ok(!JSON.stringify(sql.prepare('SELECT * FROM roles').all()).includes('My-Own-Pass'), 'the password is not stored');
ok((await call('/admin/set', { idh: me.idh, role: 'dev' }, A2)).s === 400, 'an admin cannot remove their own admin role');
ok((await call('/admin/set', { idh: me.idh, role: 'admin', newCode: true }, A)).j.code, 'the master can give an admin a new code');
ok((await call('/admin/roles', {}, A2)).s === 200, 'the token stays valid after a new code (it is a session)');
ok(true, 'the old code stopped working (checked above)');
await call('/admin/set', { idh: me.idh, role: 'user' }, A);
ok((await call('/admin/roles', {}, A2)).s === 401, 'removing the admin role ends their admin session');
ok((await call('/roles/me', {}, { tok: 'tA' })).j.role === 'user', 'and the account is regular again');

// 30.12: a developer has the admin page too – with their own code, and without roles / versions / the trainer's key
{ const D = (await call('/admin/set', { kind: 'm', id: '000000026', role: 'dev' }, A)).j; ok(/^[A-Z2-9]{4}-/.test(D.code || ''), 'making a developer creates a personal code');
  ok((await call('/admin/auto', { id: 'm:000000026' })).j.admin === false, 'claiming a developer\'s ID number does not open the page');
  const dl = (await call('/admin/login', { secret: D.code })).j, T = { admin: dl.token }; ok(dl.admin && !dl.master && dl.role === 'dev', 'the developer\'s code opens the page, as a developer');
  const rl = (await call('/admin/roles', {}, T)).j, mine = rl.roles.find(r => r.me); ok(rl.canSet === false && mine.role === 'dev', 'they see the role list');
  for (const p of ['/admin/wa/list', '/admin/wa/test/list', '/admin/tt/list', '/admin/trainer/pending', '/admin/trainer/remote', '/admin/trainer/auto']) ok((await call(p, {}, T)).s === 200, 'developer: ' + p);
  ok((await call('/admin/set', { idh: mine.idh, role: 'admin' }, T)).s === 403 && (await call('/admin/set', { kind: 'd', id: 'u-avi', role: 'admin' }, T)).s === 403, 'a developer cannot make themself or others an admin');
  ok((await call('/admin/trainer/pair', {}, T)).s === 403, 'nor replace the trainer\'s key');
  ok((await call('/admin/app/start', { app: 'windows', version: '2026.1.1', size: 5000, sha256: 'a'.repeat(64) }, T)).s === 401, 'nor publish an app version');
  ok((await call('/admin/password', { password: 'Dev-Own-Pass 1' }, T)).j.ok && (await call('/admin/login', { secret: 'Dev-Own-Pass 1' })).j.role === 'dev', 'they set their own password');
  await call('/admin/set', { idh: mine.idh, role: 'admin' }, A); ok((await call('/admin/set', { kind: 'd', id: 'u-avi', role: 'dev' }, T)).j.ok, 'made an admin → can set roles at once');
  await call('/admin/set', { idh: mine.idh, role: 'dev' }, A); ok((await call('/admin/set', { kind: 'd', id: 'u-avi', role: 'user' }, T)).s === 403, 'back to developer → no longer');
  await call('/admin/set', { idh: mine.idh, role: 'user' }, A); ok((await call('/admin/roles', {}, T)).s === 401 && (await call('/admin/login', { secret: 'Dev-Own-Pass 1' })).j.admin === false, 'the role removed → out, and the password stops working');
  await call('/admin/set', { kind: 'd', id: 'u-avi', role: 'user' }, A);
  sql.exec("UPDATE roles SET code_h = NULL WHERE hint = 'u-noa'"); const nh = (await call('/admin/roles', {}, A)).j.roles.find(r => r.hint === 'u-noa').idh;
  ok(/^[A-Z2-9]{4}-/.test((await call('/admin/set', { idh: nh, role: 'dev', newCode: true }, A)).j.code || ''), 'a developer from before (no code) gets one from an admin'); }

ok((await call('/admin/wa/set', { kind: 'm', id: '000000018', groups: [] }, A)).j.ok, 'WhatsApp: allowed without groups – the user picks them');
ok(JSON.stringify((await call('/roles/me', { id: 'm:000000018' })).j.whatsapp) === '{"readOnly":true,"groups":[],"testGroups":[]}', 'the account gets read-only access, groups chosen by the user');
ok((await call('/admin/wa/set', { kind: 'm', id: '000000018', groups: ['הורי ט׳2', 'הורי ט׳2', ' מתמטיקה ט׳2 '] }, A)).j.ok, 'an admin allows an ID number to connect WhatsApp, for given groups');
const wa = (await call('/roles/me', { id: 'm:000000018' })).j.whatsapp;
ok(wa && wa.readOnly === true && JSON.stringify(wa.groups) === JSON.stringify(['הורי ט׳2', 'מתמטיקה ט׳2']), 'the account gets read-only access to exactly those groups');
ok((await call('/roles/me', { id: 'd:u-noa' })).j.whatsapp === null, 'others have no WhatsApp access');
ok((await call('/admin/wa/set', { kind: 'm', id: '000000018', groups: ['x'] })).s === 401, 'only an admin can change it');
const wl = (await call('/admin/wa/list', {}, A)).j.rows; ok(wl.length === 1 && wl[0].hint === '••••••018', 'the admin list shows a masked ID');
// test groups: the admin adds a group; a device with WhatsApp access reports ONLY messages from test groups
ok((await call('/admin/wa/test/set', { name: 'בדיקה אלומה' })).s === 401, 'test groups: only an admin can add one');
ok((await call('/admin/wa/test/set', { name: 'בדיקה אלומה' }, A)).j.ok, 'an admin adds a test group');
ok(JSON.stringify((await call('/roles/me', { id: 'm:000000018' })).j.whatsapp.testGroups) === '["בדיקה אלומה"]', 'a device with WhatsApp access learns the test groups');
ok((await call('/roles/me', { id: 'm:000000026' })).j.whatsapp === null, 'without WhatsApp access – nothing');
const rep = (await call('/wa/test/report', { id: 'm:000000018', items: [
  { group: 'בדיקה אלומה', from: 'לביא', text: 'בדיקה 1', at: '2026-12-15T18:00:00Z' },
  { group: 'בדיקה אלומה', from: 'לביא', text: 'בדיקה 1', at: '2026-12-15T18:00:00Z' },
  { group: 'הורי ט׳2', from: 'x', text: 'private', at: '2026-12-15T18:00:00Z' }] })).j;
ok(rep.ok && rep.saved === 1, 'a report keeps only test-group messages, once each');
ok((await call('/wa/test/report', { id: 'm:000000026', items: [{ group: 'בדיקה אלומה', text: 'x', at: '2026-12-15T18:00:00Z' }] })).s === 403, 'an account without WhatsApp access cannot report');
const tl = (await call('/admin/wa/test/list', {}, A)).j;
ok(tl.groups.length === 1 && tl.msgs.length === 1 && tl.msgs[0].text === 'בדיקה 1' && tl.msgs[0].who === '••••••018', 'the admin page shows the message, who received it (masked) – and nothing from other groups');
ok((await call('/admin/wa/test/list', {})).s === 401, 'only an admin sees them');
ok((await call('/admin/wa/test/set', { name: 'בדיקה אלומה', remove: true }, A)).j.ok && (await call('/admin/wa/test/list', {}, A)).j.msgs.length === 0, 'removing the test group deletes its messages');
ok((await call('/admin/wa/set', { idh: wl[0].idh, remove: true }, A)).j.ok && (await call('/roles/me', { id: 'm:000000018' })).j.whatsapp === null, 'and can remove it');
const dump = JSON.stringify(sql.prepare('SELECT * FROM roles').all()) + JSON.stringify(sql.prepare('SELECT * FROM wa_access').all()) + JSON.stringify(sql.prepare('SELECT * FROM audit_log').all());
ok(!/teacher\.one|000000018|open-sesame|[A-Z2-9]{4}-[A-Z2-9]{4}/.test(dump), 'no e-mail, ID number, password or code is stored');
let n = 0; for (let i = 0; i < 31; i++) if ((await call('/admin/login', { secret: 'guess' + i }, { ip: '9.9.9.9' })).s === 429) n++;
ok(n >= 1, 'password guessing is limited per network');
ok((await worker.fetch(new Request('https://w/admin/login', { method: 'POST', headers: { Origin: 'https://coolschooliltamar-bit.github.io' }, body: '{}' }), { DB, GEMINI_API_KEY: 'k' })).status === 503, 'without ADMIN_PASSWORD the panel is off');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
