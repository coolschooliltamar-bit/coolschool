// Class timetables on the server (aluma/server/worker.js, /tt/* and /admin/tt/*): a teacher, developer or admin uploads
// the weekly timetable of a class; everyone in that class reads it; the admin sees the uploaders, blocks one, deletes a
// timetable. In memory only – nothing reaches the real server. Usage: node --no-warnings aluma/tests/worker-timetable-test.mjs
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
globalThis.fetch = async u => { throw new Error('unexpected fetch ' + u); };
const worker = (await import(W + 'worker.js')).default;
const env = { DB, GEMINI_API_KEY: 'k', ADMIN_PASSWORD: 'open-sesame-123' };
const call = async (path, body, { admin } = {}) => { const h = { Origin: 'https://coolschooliltamar-bit.github.io', 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' };
  if (admin) h['X-Aluma-Admin'] = admin;
  const r = await worker.fetch(new Request('https://w' + path, { method: 'POST', headers: h, body: typeof body === 'string' ? body : JSON.stringify(body || {}) }), env); return { s: r.status, j: await r.json() }; };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

const plan = { lessons: [{ day: 0, lesson: 1, start: '08:00', end: '08:45', subject: 'מתמטיקה', info: 'משה' }, { day: 1, lesson: 2, start: null, end: null, subject: 'אנגלית', info: '' }] };
const T = { id: 'm:000000018', semel: '123456', cls: "ט'2", teacher: true, who: 'מורה לדוגמה', name: 'מערכת.xlsx', plan };

ok((await call('/tt/get', { semel: '123456', cls: 'ט׳2' })).j.plan === null, 'no timetable yet → none');
ok((await call('/tt/put', { ...T, teacher: false })).s === 403, 'a student (not a teacher, no role) cannot upload');
ok((await call('/tt/put', { ...T, id: 'm:123' })).s === 401, 'no valid identity → refused');
ok((await call('/tt/put', { ...T, plan: { lessons: [{ day: 9, lesson: 1, subject: 'x' }] } })).s === 400, 'a broken plan is refused');
ok((await call('/tt/put', JSON.stringify({ ...T, pad: 'x'.repeat(70000) }))).s === 413, 'too big → refused');
const put = await call('/tt/put', T);
ok(put.j.ok && put.j.lessons === 2, 'a teacher (as Mashov names them) uploads the class timetable');
const got = (await call('/tt/get', { semel: '123456', cls: 'כיתה ט 2' })).j;
ok(got.plan && got.plan.lessons.length === 2 && got.by === 'מורה' && got.cls === "ט'2", 'everyone in ט׳2 reads it (the class written any way)');
ok((await call('/tt/get', { semel: '999999', cls: 'ט2' })).j.plan === null, 'another school: not theirs');
ok((await call('/tt/get', { semel: '123456', cls: 'ט3' })).j.plan === null, 'another class: not theirs');
const raw = JSON.stringify(sql.prepare('SELECT * FROM tt_class').all()) + JSON.stringify(sql.prepare('SELECT * FROM tt_teachers').all());
ok(!raw.includes('000000018'), 'no ID number is stored (only its hash and ••••••018)');

// the admin's control
const L = (await call('/admin/login', { secret: 'open-sesame-123' })).j; const A = { admin: L.token };
ok((await call('/admin/tt/list', {})).s === 401, 'the control needs an admin token');
const list = (await call('/admin/tt/list', {}, A)).j;
ok(list.teachers.length === 1 && list.teachers[0].name === 'מורה לדוגמה' && list.teachers[0].uploads === 1 && list.classes.length === 1 && list.classes[0].lessons === 2, 'the admin sees the teacher, the class and the lessons');
ok((await call('/admin/tt/teacher', { idh: list.teachers[0].idh, status: 'blocked' }, A)).j.status === 'blocked', 'the admin blocks the teacher');
ok((await call('/tt/put', T)).s === 403, 'a blocked teacher cannot upload');
ok((await call('/tt/delete', { id: 'm:000000026', semel: '123456', cls: 'ט2', teacher: true })).s === 403, 'another teacher cannot delete someone else\'s timetable');
ok((await call('/admin/tt/delete', { semel: '123456', cls: 'ט׳2' }, A)).j.ok && (await call('/tt/get', { semel: '123456', cls: 'ט2' })).j.plan === null, 'the admin deletes the timetable');
await call('/admin/tt/teacher', { idh: list.teachers[0].idh, status: 'ok' }, A);
ok((await call('/tt/put', T)).j.ok, 'unblocked: uploads again');

// a developer (a role from the admin page) – no teacher claim needed
await call('/admin/set', { kind: 'm', id: '000000026', role: 'dev' }, A);
ok((await call('/tt/put', { ...T, id: 'm:000000026', teacher: false, cls: 'י1' })).j.ok, 'a developer uploads with no teacher claim');
ok((await call('/tt/get', { semel: '123456', cls: 'י1' })).j.by === 'מפתח', 'marked as uploaded by a developer');
ok((await call('/tt/delete', { id: 'm:000000026', semel: '123456', cls: 'ט2' })).j.ok, 'a developer can delete any class timetable');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
