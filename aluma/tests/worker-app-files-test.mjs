// The app versions on the server (aluma/server/app-files.js). Usage: node --no-warnings aluma/tests/worker-app-files-test.mjs
import { createHash } from 'node:crypto';
import { fakeServer } from './fake-server.mjs';
const { worker, env, kv, sql } = await fakeServer();
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const O = 'https://coolschooliltamar-bit.github.io', PART = 20 * 1024 * 1024;
const req = async (method, path, { body, admin, origin = O } = {}) => { const h = { 'CF-Connecting-IP': '1.1.1.1' }; if (origin) h.Origin = origin; if (admin) h['X-Aluma-Admin'] = admin; return worker.fetch(new Request('https://w' + path, { method, headers: h, body }), env); };
const post = async (path, b, admin, origin) => { const r = await req('POST', path, { body: JSON.stringify(b || {}), admin, origin }); return { s: r.status, j: await r.json() }; };
const list = async () => (await (await req('GET', '/app/versions', { origin: '' })).json()).versions;
const sha = b => createHash('sha256').update(b).digest('hex');
const make = (n, magic) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i += 997) b[i] = i % 251; Buffer.from(magic).copy(b); return b; };
const A = (await post('/admin/login', { secret: 'open-sesame-123' })).j.token;
const apk = make(50000, [0x50, 0x4b, 3, 4]), exe = make(2 * PART + 12345, 'MZ');
const start = (app, version, f, admin = A, o) => post('/admin/app/start', { app, version, notes: 'מה חדש', size: f.length, sha256: sha(f) }, admin, o);
const put = async (id, n, f, admin = A) => (await req('PUT', `/admin/app/part/${id}/${n}`, { body: f.subarray(n * PART, (n + 1) * PART), admin })).status;
const publish = async (app, version, f) => { const { j } = await start(app, version, f); for (let n = 0; n < j.parts; n++) await put(j.id, n, f); return { id: j.id, ...(await post('/admin/app/finish', { id: j.id }, A)) }; };

ok((await list()).length === 0, 'at first: no versions');
ok((await start('android', '1.1', apk, '')).s === 401 && (await start('android', '1.1', apk, A.replace(/.$/, c => (c === 'a' ? 'b' : 'a')))).s === 401, 'without a good admin token nobody can upload');
await post('/admin/set', { kind: 'd', id: 'u-noa', role: 'dev' }, A);
ok((await post('/roles/me', { id: 'd:u-noa' })).j.role === 'dev' && (await start('android', '1.1', apk, 'd:u-noa')).s === 401, 'the developer role alone is not enough');
ok((await start('android', '1.1', apk, A, 'https://evil.example')).s === 403, 'only from Aluma’s site');
for (const [v, m] of [['', 'empty'], ['<b>1</b>', 'html'], ['1', 'one number']]) ok((await start('android', v, apk)).s === 400, `a bad version number is refused (${m})`);
ok((await start('ios', '1.1', apk)).s === 400 && (await start('toString', '1.1', apk)).s === 400, 'an unknown app is refused');
ok((await post('/admin/app/start', { app: 'windows', version: '1.1', size: 9e9, sha256: sha(exe) }, A)).s === 400, 'a huge file is refused');

const w = (await start('windows', '2026.1230.1518', exe)).j;
ok(w.parts === 3 && await put(w.id, 0, exe) === 200 && await put(w.id, 2, exe) === 200, 'the Windows app goes up in parts');
ok(await put(w.id, 1, exe, 'x') === 401 && await put(w.id, 7, exe) === 404, 'a part without a token / that does not exist is refused');
ok((await req('PUT', `/admin/app/part/${w.id}/1`, { body: exe.subarray(0, 100), admin: A })).status === 400, 'a part cut in the middle is refused');
ok((await post('/admin/app/finish', { id: w.id }, A)).s === 409 && (await list()).length === 0, 'a part is missing: not published');
ok((await req('GET', `/app/file/${w.id}/Aluma.exe`, { origin: '' })).status === 404, 'and it cannot be downloaded yet');
await put(w.id, 1, exe); ok((await post('/admin/app/finish', { id: w.id }, A)).j.ok, 'all parts: published');
const d = await req('GET', `/app/file/${w.id}/Aluma.exe`, { origin: '' }), got = Buffer.from(await d.arrayBuffer());
ok(d.status === 200 && got.equals(exe) && +d.headers.get('Content-Length') === exe.length && /attachment; filename="Aluma\.exe"/.test(d.headers.get('Content-Disposition')), 'everyone downloads the same whole file, as Aluma.exe');
ok(await put(w.id, 0, exe) === 404, 'a published file cannot be replaced');
const l = await list(); ok(l.length === 1 && l[0].version === '2026.1230.1518' && l[0].notes === 'מה חדש' && l[0].sha256 === sha(exe) && !('by' in l[0]), 'the list shows it, without who uploaded');
const x = (await start('android', '1.1', exe)).j; ok(await put(x.id, 0, exe) === 400, 'an EXE sent as an APK is refused');
ok((await start('windows', '2026.1230.1518', exe)).s === 409, 'the same version cannot be published twice');

const ids = []; for (const v of ['1.1', '1.2', '1.3', '1.4']) ids.push((await publish('android', v, apk)).id);
const an = (await list()).filter(v => v.app === 'android');
ok(an.map(v => v.version).join() === '1.4,1.3,1.2' && !kv.has(`app/${ids[0]}/0`), 'the newest is first; only three are kept and the oldest file is deleted');
ok(!kv.has(`app/${x.id}/0`) && sql.prepare('SELECT COUNT(*) c FROM app_versions WHERE live = 0').get().c === 0, 'an unfinished upload leaves nothing behind');
ok((await post('/admin/app/delete', { id: ids[3] })).s === 401 && (await list()).length === 4, 'deleting needs an admin');
ok((await post('/admin/app/delete', { id: ids[3] }, A)).j.ok && (await list()).find(v => v.app === 'android').version === '1.3', 'deleting a bad version brings the one before it back');
kv.delete(`app/${w.id}/1`); let whole = true; try { await (await req('GET', `/app/file/${w.id}/Aluma.exe`)).arrayBuffer(); } catch { whole = false; } ok(!whole, 'a lost part: the download fails, never a short file');
const noKv = await worker.fetch(new Request('https://w/app/versions'), { ...env, FILES: undefined }); ok(noKv.status === 503, 'before the storage is set up: a clear answer, not a crash');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
