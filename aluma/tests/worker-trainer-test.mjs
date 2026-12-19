// The trainer's area on the server (aluma/server/worker.js): pairing with the admin password, the key, adding /
// removing words, the shared vocabulary. Usage: node --no-warnings aluma/tests/worker-trainer-test.mjs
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

const get = async (path, h = {}) => { const r = await worker.fetch(new Request('https://w' + path, { headers: { Origin: 'https://coolschooliltamar-bit.github.io', ...h } }), env); return { s: r.status, j: await r.json() }; };
const T = (path, body, key) => worker.fetch(new Request('https://w' + path, { method: 'POST', headers: { Origin: 'https://coolschooliltamar-bit.github.io', 'Content-Type': 'application/json', 'X-Aluma-Trainer': key }, body: JSON.stringify(body || {}) }), env).then(async r => ({ s: r.status, j: await r.json() }));

ok((await T('/router/trainer', { add: [{ intent: 'grades', keys: ['עשיתי'] }] }, '')).s === 401, 'no key: refused');
ok((await T('/router/trainer', { add: [] }, 'x'.repeat(64))).s === 401, 'a made-up key: refused');
ok((await call('/admin/trainer/pair')).s === 401, 'pairing needs the admin password');
const L = (await call('/admin/login', { secret: 'open-sesame-123' })).j;
const P = (await call('/admin/trainer/pair', {}, { admin: L.token })).j;
ok(/^[0-9a-f]{64}$/.test(P.key || ''), 'pairing gives the trainer a key (64 hex)');
ok(!JSON.stringify(sql.prepare('SELECT * FROM trainer_keys').all()).includes(P.key), 'the server keeps only a hash of the key');
const up = (await T('/router/trainer', { add: [{ intent: 'grades', keys: ['עשיתי', '~עשת', 'למה', 'abc', 'x'] }, { intent: 'hacking', keys: ['שלום'] }] }, P.key)).j;
ok(up.ok && up.added === 2, `only good words of a known topic are added (blocked "למה", English, too short, unknown topic refused): ${JSON.stringify(up)}`);
const v = (await get('/router/vocab')).j.vocab;
ok(v.grades && v.grades['עשיתי'] === 1 && v.grades['~עשת'] === 1 && !v.grades['למה'], 'the shared vocabulary has the trainer\'s words at once');
ok(JSON.stringify((await T('/router/trainer/list', {}, P.key)).j.words.grades.sort()) === JSON.stringify(['~עשת', 'עשיתי'].sort()), 'the trainer can list its words');
ok((await T('/router/trainer', { remove: [{ intent: 'grades', keys: ['עשיתי'] }] }, P.key)).j.removed === 1 && !(await get('/router/vocab')).j.vocab.grades['עשיתי'], 'a word can be taken back');
const P2 = (await call('/admin/trainer/pair', {}, { admin: L.token })).j;
ok((await T('/router/trainer/list', {}, P.key)).s === 401 && (await T('/router/trainer/list', {}, P2.key)).s === 200, 'pairing again: the old key stops working, the new one works');
// the users' votes still work as before (3 voters)
for (const ip of ['1.1.1.1', '2.2.2.2', '3.3.3.3']) await call('/router/learn', { intent: 'schedule', keys: ['לוזון'], vote: 1 }, { ip });
await T('/router/trainer', { add: [] }, P2.key);   // (the vocabulary is cached 5 minutes; a trainer write clears it)
ok((await get('/router/vocab')).j.vocab.schedule?.['לוזון'] === 1, 'users\' votes are still shared after 3 voters');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
