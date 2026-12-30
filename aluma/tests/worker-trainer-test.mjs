// The trainer's area on the server (aluma/server/worker.js): pairing with the admin password, the key, adding /
// removing words, the shared vocabulary. Usage: node --no-warnings aluma/tests/worker-trainer-test.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
const W = new URL('../server/', import.meta.url).pathname;
const sql = new DatabaseSync(':memory:'); sql.exec(readFileSync(W + 'schema.sql', 'utf8'));
const stmt = q => { const st = sql.prepare(q); let args = []; const o = {
  bind(...a) { if (a.length > 100) throw new Error('D1: too many SQL variables'); args = a; return o; },   // like Cloudflare D1: ≤ 100 parameters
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

// ---------- waiting for approval on the phone ----------
const night = { night: 'n1', lessons: [{ id: 'les00001', q: 'מה עשיתי במבחן', intent: 'grades', keys: ['עשיתי', 'למה'] }, { id: 'les00002', q: 'מה בפרוגרמה', intent: 'schedule', keys: ['פרוגרמה'] },
  { id: 'les00003', q: 'x', intent: 'hacking', keys: ['שלום'] }, { id: 'bad id!', q: 'x', intent: 'grades', keys: ['מילה'] }],
  specials: [{ id: 'spe00001', q: 'אני רוצה למות <script>', kind: 'safety', want: 'ai' }, { id: 'spe00002', q: 'מה בלוח', kind: 'other' }] };
ok((await T('/router/trainer/pending', night, 'x'.repeat(64))).s === 401, 'pending: a made-up key is refused');
const pd = (await T('/router/trainer/pending', night, P2.key)).j;
ok(pd.ok && pd.added === 3, `pending: 2 good lessons + 1 known special case kept (unknown topic / bad id / unknown kind dropped): ${JSON.stringify(pd)}`);
ok((await T('/router/trainer/pending', night, P2.key)).j.added === 3 && sql.prepare('SELECT COUNT(*) AS n FROM trainer_pending').get().n === 3, 'sending the same night again adds nothing twice');
const w1 = (await get('/router/trainer/waiting')).j;
ok(w1.lessons === 2 && w1.specials === 1 && Object.keys(w1).sort().join() === 'last,lessons,specials', 'waiting: only the numbers (for the phone\'s morning notification)');
ok(!(await get('/router/vocab')).j.vocab.schedule?.['פרוגרמה'], 'nothing waiting is in the shared vocabulary yet');
ok((await call('/admin/trainer/pending')).s === 401, 'the list needs the admin page');
const items = (await call('/admin/trainer/pending', {}, { admin: L.token })).j.items;
const s1 = items.find(i => i.id === 'spe00001');
ok(items.length === 3 && JSON.stringify(items.find(i => i.id === 'les00001').keys) === '["עשיתי"]' && !/[<>]/.test(s1.q), 'the admin sees the 3 items (blocked word and < > removed)');
ok((await call('/admin/trainer/decide', { action: 'approve', ids: ['les00002'] }, { admin: L.token })).j.words === 1 && (await get('/router/vocab')).j.vocab.schedule?.['פרוגרמה'] === 1, 'approve on the phone: the word is live at once');
ok((await call('/admin/trainer/decide', { action: 'approve', ids: ['spe00001'] }, { admin: L.token })).j.done === 0, 'a special case cannot be "approved" (taught on the PC only)');
ok((await call('/admin/trainer/decide', { action: 'reject', ids: ['les00001'] }, { admin: L.token })).j.done === 1 && !(await get('/router/vocab')).j.vocab.grades?.['עשיתי'], 'reject: the word does not go live');
const sync = (await T('/router/trainer/pending', { ask: ['les00001', 'les00002', 'spe00001'] }, P2.key)).j;
ok(JSON.stringify(sync.decisions.map(d => d.id + ':' + d.status).sort()) === JSON.stringify(['les00001:rejected', 'les00002:approved']), 'the trainer hears what was decided on the phone');
{ // a 'breaks' case comes with the words that were tried and the check questions they broke – words never go live from it
  await T('/router/trainer/pending', { night: 'n1', specials: [{ id: 'spbrk001', q: 'מתי מתחיל מחר בית ספר', kind: 'breaks', want: 'schedule', keys: ['בית', 'x<y'], common: ['ספר', 'a1'], bad: [{ q: 'כמה <b>ספרים</b>', want: 'ai' }, 1] }] }, P2.key);
  const it = (await call('/admin/trainer/pending', {}, { admin: L.token })).j.items.find(i => i.id === 'spbrk001');
  ok(it && JSON.stringify(it.keys) === '["בית"]' && JSON.stringify(it.info.common) === '["ספר"]' && it.info.bad.length === 2 && it.info.bad[0].want === 'ai' && !/[<>]/.test(it.info.bad[0].q),
    `breaks: words + broken check questions kept, cleaned: ${JSON.stringify(it)}`);
  ok((await call('/admin/trainer/decide', { action: 'approve', ids: ['spbrk001'] }, { admin: L.token })).j.done === 0 && !(await get('/router/vocab')).j.vocab.schedule?.['בית'], '… and it cannot be approved (no word goes live)');
  await call('/admin/trainer/decide', { action: 'ignore', ids: ['spbrk001'] }, { admin: L.token });
}
const many = await T('/router/trainer/pending', { ask: ['les00001', 'les00002', 'spe00001', ...Array.from({ length: 450 }, (_, i) => 'les9' + String(i).padStart(4, '0'))] }, P2.key);
ok(many.s === 200 && many.j.decisions.length === 2, 'a PC with 450+ open items can sync (D1 allows only 100 parameters; 19.12 bug)');
await T('/router/trainer/pending', { close: [{ id: 'spe00001', status: 'ignored' }] }, P2.key);
ok((await get('/router/trainer/waiting')).j.specials === 0 && (await T('/router/trainer/pending', { ask: ['spe00001'] }, P2.key)).j.decisions.length === 0, 'decided on the PC: closed on the phone too (and not echoed back)');
await T('/router/trainer/pending', { night: 'n2', lessons: [{ id: 'les00004', q: 'q', intent: 'grades', keys: ['ציונון'] }, { id: 'les00005', q: 'q', intent: 'teachers', keys: ['מחנכון'] }] }, P2.key);
ok((await call('/admin/trainer/decide', { action: 'approve', all: true }, { admin: L.token })).j.done === 2 && (await get('/router/vocab')).j.vocab.teachers?.['מחנכון'] === 1, '"approve all" on the phone');
ok((await call('/admin/trainer/decide', { action: 'drop', ids: [] }, { admin: L.token })).s === 400, 'an unknown action is refused');

// ---------- the PC's trainer from the phone ----------
ok((await T('/router/trainer/poll', { status: {} }, 'x'.repeat(64))).s === 401, 'poll: a made-up key is refused');
ok((await call('/admin/trainer/command', { cmd: 'start', until: 7 })).s === 401, 'a command needs the admin page');
ok((await call('/admin/trainer/command', { cmd: 'start' }, { admin: L.token })).s === 400 && (await call('/admin/trainer/command', { cmd: 'format', until: 7 }, { admin: L.token })).s === 400, 'only start (with an hour) / stop');
const p0 = (await T('/router/trainer/poll', { status: { running: false, asked: 5, version: '2026.1219<script>', secret: 'x' } }, P2.key)).j;
ok(p0.cmd === null, 'poll with nothing waiting: no command');
const r0 = (await call('/admin/trainer/remote', {}, { admin: L.token })).j;
{ // the "why not learned" counts: known reasons, numbers only
  await T('/router/trainer/poll', { status: { running: true, why: { breaks: 7, ai: '3', evil: 9, 'no-help': -1 }, night: { end: '2026-12-20T03:00:00.000Z<x>', reason: 'quota-day', asked: 40, learned: 0, why: { breaks: 30, '<b>': 1 }, q: 'שאלה' } } }, P2.key);
  const w = (await call('/admin/trainer/remote', {}, { admin: L.token })).j.status;
  ok(JSON.stringify(w.why) === '{"ai":3,"breaks":7}' && w.night.reason === 'quota-day' && w.night.asked === 40 && w.night.learned === 0 && JSON.stringify(w.night.why) === '{"breaks":30}'
    && !('q' in w.night) && w.night.end === '2026-12-20T03:00:00.000Z', 'poll keeps the "why not learned" counts (cleaned, no questions)');
  await T('/router/trainer/poll', { status: { running: false, asked: 5, version: '2026.1219<script>' } }, P2.key);
}
ok(r0.status && r0.status.asked === 5 && r0.status.version === '2026.1219script' && !('secret' in r0.status) && r0.at, 'the phone sees the PC\'s state (numbers only, cleaned)');
ok((await call('/admin/trainer/command', { cmd: 'start', until: 7 }, { admin: L.token })).j.ok && (await call('/admin/trainer/remote', {}, { admin: L.token })).j.waiting.cmd === 'start', '"start until 07:00" waits for the PC');
const p1 = (await T('/router/trainer/poll', { status: { running: false } }, P2.key)).j;
ok(p1.cmd && p1.cmd.cmd === 'start' && p1.cmd.until === 7, 'the PC gets the command');
ok((await T('/router/trainer/poll', { status: { running: true } }, P2.key)).j.cmd === null, '… only once');
await call('/admin/trainer/command', { cmd: 'start', until: 5 }, { admin: L.token }); await call('/admin/trainer/command', { cmd: 'stop' }, { admin: L.token });
const p2 = (await T('/router/trainer/poll', { status: {} }, P2.key)).j;
ok(p2.cmd.cmd === 'stop' && (await T('/router/trainer/poll', { status: {} }, P2.key)).j.cmd === null, 'a newer command replaces one the PC did not take yet');
// "common" words (general, no topic): kept with the lesson, live only after approval, blocked words refused
await T('/router/trainer/pending', { night: 'n3', lessons: [{ id: 'les00010', q: 'תסדרי לי את ההגשות', intent: 'assignments', keys: [], common: ['תסדרי', 'בגלל', 'מרגש', 'abc'] }] }, P2.key);
const it10 = (await call('/admin/trainer/pending', {}, { admin: L.token })).j.items.find(i => i.id === 'les00010');
ok(it10 && JSON.stringify(it10.info.common) === '["תסדרי"]', `a lesson with only general words is kept; "בגלל" / "מרגש" / non-Hebrew dropped (${JSON.stringify(it10 && it10.info)})`);
ok(!(await get('/router/vocab')).j.vocab.common, 'not live before approval');
ok((await call('/admin/trainer/decide', { action: 'approve', ids: ['les00010'] }, { admin: L.token })).j.words === 1 && (await get('/router/vocab')).j.vocab.common?.['תסדרי'] === 1, 'approved: "תסדרי" is a live common word');
const upC = (await T('/router/trainer', { add: [{ intent: 'common', keys: ['לגבי', 'למה', '~לגב'] }] }, P2.key)).j;
ok(upC.added === 1 && (await get('/router/vocab')).j.vocab.common?.['לגבי'] === 1 && !(await get('/router/vocab')).j.vocab.common?.['למה'], 'the PC upload: common "לגבי" yes, "למה" and skeletons no');
// ---------- the server's automatic review (20.12): it only REJECTS clear junk and ignores 'wrong'; it never approves ----------
{
  const { execFileSync } = await import('node:child_process');
  let fresh = true; try { execFileSync(process.execPath, [new URL('../tools/eval-keys.mjs', import.meta.url).pathname, '--check'], { stdio: 'pipe' }); } catch { fresh = false; }
  ok(fresh, 'aluma/server/eval-keys.js matches the eval sets + engine.js (else: node aluma/tools/eval-keys.mjs)');
  const { EVAL_KEYS } = await import(W + 'eval-keys.js');
  ok(EVAL_KEYS.size > 1000 && EVAL_KEYS.has('ציונ') && !EVAL_KEYS.has('פרוגרמה'), 'eval keys are loaded (stems of the eval questions)');
  const lessons = [
    { id: 'auto0001', q: 'יש מצב שהמורה טעתה לי בציון', intent: 'grades', keys: ['מצבון'] },          // a complaint → rejected
    { id: 'auto0002', q: 'מה הסטטוס של המטלות שלי', intent: 'assignments', keys: ['סטטוס', '~סטטס'] },   // no warning → waits ('ok')
    { id: 'auto0003', q: 'מי המורה שלי לפסל', intent: 'teachers', keys: ['פסל'] },                     // a subject → waits
    { id: 'auto0004', q: 'מה הציון שלי בפורטל', intent: 'grades', keys: ['ציונ'] },                     // in an eval question → waits
    { id: 'auto0005', q: 'מי מעביר לי אזרחות מכיר תשם', intent: 'teachers', keys: [], common: ['תשם'] }, // slang glued → waits
    { id: 'auto0006', q: 'מה בפרוגרמה מחר', intent: 'grades', keys: ['פרוגרמה'] }];                    // 'פרוגרמה' is live as schedule → clash
  const r = (await T('/router/trainer/pending', { night: 'n9', lessons, specials: [{ id: 'autow001', q: 'איך הממוצע שלי', kind: 'wrong', want: 'grades', got: 'average' }, { id: 'autou001', q: 'מה שלומך', kind: 'unsure', want: 'grades' }] }, P2.key)).j;
  ok(r.auto && r.auto.rejected === 1 && r.auto.ignored === 1 && r.auto.marked === 5, `the PC's upload is reviewed at once: ${JSON.stringify(r.auto)}`);
  const st = id => sql.prepare('SELECT status, decided_by, info FROM trainer_pending WHERE id = ?').get(id);
  const why = id => JSON.parse(st(id).info).auto?.why;
  ok(st('auto0001').status === 'rejected' && st('auto0001').decided_by === 'auto' && JSON.parse(st('auto0001').info).auto.hit === 'טעתה', 'a complaint ("טעתה") is rejected by the server, with the reason');
  ok(st('auto0002').status === 'open' && why('auto0002') === 'ok', 'a clean lesson is NOT approved – it waits for a person ("ok")');
  ok(why('auto0003') === 'subject' && why('auto0004') === 'eval' && why('auto0005') === 'odd' && why('auto0006') === 'clash', `the others wait with a hint: ${['auto0003', 'auto0004', 'auto0005', 'auto0006'].map(why).join(',')}`);
  ok(st('autow001').status === 'ignored' && st('autou001').status === 'open', "a 'wrong' special case is ignored, 'unsure' waits");
  ok(!sql.prepare("SELECT 1 FROM router_trainer WHERE word IN ('סטטוס', 'מצבון')").get(), 'nothing went live');
  const s2 = (await T('/router/trainer/pending', { ask: ['auto0001', 'autow001', 'auto0002'] }, P2.key)).j.decisions;
  ok(s2.length === 2 && s2.every(d => ['rejected', 'ignored'].includes(d.status)), 'the PC hears about the automatic decisions in the next sync');
  const a = (await call('/admin/trainer/auto', {}, { admin: L.token })).j;
  ok(a.on === true && a.recent.length === 2 && a.recent.some(x => x.id === 'auto0001'), 'the admin page sees what the server decided (7 days)');
  ok((await call('/admin/trainer/auto', {})).s === 401 && (await call('/admin/trainer/undo', { ids: ['auto0001'] })).s === 401, 'auto / undo need the admin page');
  ok((await call('/admin/trainer/undo', { ids: ['auto0001', 'auto0002'] }, { admin: L.token })).j.done === 1 && st('auto0001').status === 'open', 'undo: the rejected lesson is open again (an open one is not touched)');
  const ran = (await call('/admin/trainer/auto', { run: true }, { admin: L.token })).j.ran;
  ok(st('auto0001').status === 'open' && ran.rejected === 0, 'running the review again leaves an undone item alone');
  await call('/admin/trainer/auto', { on: false }, { admin: L.token });
  const off = (await T('/router/trainer/pending', { night: 'n10', lessons: [{ id: 'auto0007', q: 'המורה טעה לי בציון', intent: 'grades', keys: ['מצבון'] }] }, P2.key)).j;
  ok((await call('/admin/trainer/auto', {}, { admin: L.token })).j.on === false && st('auto0007').status === 'open' && off.auto.rejected === 0, 'switched off: nothing is decided automatically');
  await call('/admin/trainer/auto', { on: true }, { admin: L.token });
  ok((await call('/admin/trainer/auto', { run: true }, { admin: L.token })).j.ran.rejected === 1 && st('auto0007').status === 'rejected', 'switched on + "run now": the open junk is rejected');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
