// The app versions (Android / Windows) that an admin uploads in Aluma's settings → עדכונים, and everyone downloads.
//  - the list: D1 (app_versions); the files: Workers KV (binding FILES), in parts – a KV value is at most 25 MB.
//  - reading is public; uploading and deleting need the admin token (adminOf in worker.js).
// A version is shown only after all its parts arrived. The newest KEEP versions of each app stay; older ones are deleted.
export const PART = 20 * 1024 * 1024;
const MAX = 300 * 1024 * 1024, MAX_APK = 80 * 1024 * 1024, KEEP = 3;   // an APK is checked in memory (a worker has 128 MB)
const APPS = { android: { file: 'Aluma.apk', magic: [0x50, 0x4b, 3, 4], type: 'application/vnd.android.package-archive' },
  windows: { file: 'Aluma.exe', magic: [0x4d, 0x5a], type: 'application/octet-stream' } };
// "אלומה נסיונות" (31.12, the user): its own versions, listed only for it (/app/versions?beta=1), so nobody else is offered them
APPS['android-beta'] = { ...APPS.android, file: 'Aluma-Beta.apk' }; APPS['windows-beta'] = { ...APPS.windows, file: 'Aluma-Beta.exe' };
const isApk = app => app.startsWith('android'), isBeta = app => app.endsWith('-beta');
// Aluma's own signing certificate (public; the key itself is never here). Only an APK that carries it may be published:
// Android checks the signature itself, so a file with this certificate and without the real key cannot be installed.
const APK_CERT = 'fb693f0e13c8b6bd272e1666182c95d86a4af2941edd06202a9a02d685b348d6';
const BETA_CERT = 'c64ee8a6a022bc673d01c9e7f170c89d960a8baee5c5d4a6c92011451bb07e76';   // the beta app's own key
const SIG_IDS = new Set([0x7109871a, 0xf05368c0, 0x1b93ad61]);   // APK Signature Scheme v2, v3, v3.1
// the SHA-256 of every signing certificate in the APK (the first of each signer); [] = not signed that way / damaged
export async function apkCerts(b) {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = o => d.getUint32(o, true), out = [];
  try {
    let e = b.length - 22; while (e >= 0 && e > b.length - 65600 && u32(e) !== 0x06054b50) e--;
    if (u32(e) !== 0x06054b50) return [];
    const cd = u32(e + 16);
    if (new TextDecoder().decode(b.subarray(cd - 16, cd)) !== 'APK Sig Block 42') return [];
    const end = cd - 24;
    for (let o = cd - u32(cd - 24); o < end;) {
      const len = u32(o), id = u32(o + 8);
      if (SIG_IDS.has(id)) {
        const stop = o + 16 + u32(o + 12);
        for (let s = o + 16; s < stop; s += 4 + u32(s)) {      // signer → signed data → (digests, certificates, …)
          const data = s + 8, certs = data + 4 + u32(data), c = certs + 8, n = u32(certs + 4);
          if (c + n > stop) return [];
          out.push([...new Uint8Array(await crypto.subtle.digest('SHA-256', b.subarray(c, c + n)))].map(x => x.toString(16).padStart(2, '0')).join(''));
        }
      }
      o += 8 + len;
    }
  } catch { return []; }
  return out;
}
async function whole(env, v) {
  const b = new Uint8Array(v.size);
  for (let n = 0; n < v.parts; n++) { const p = await env.FILES.get(partKey(v.id, n), 'arrayBuffer'); if (!p) return null; b.set(new Uint8Array(p), n * PART); }
  return b;
}
const partKey = (id, n) => `app/${id}/${n}`;
let table = false;
async function ready(env) {
  if (table) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS app_versions (id TEXT PRIMARY KEY, app TEXT NOT NULL, version TEXT NOT NULL, notes TEXT NOT NULL,
    size INTEGER NOT NULL, sha256 TEXT NOT NULL, parts INTEGER NOT NULL, live INTEGER NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL)`).run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS app_parts (id TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (id, n))').run();
  table = true;
}
const partSize = (v, n) => (n < v.parts - 1 ? PART : v.size - PART * (v.parts - 1));
async function drop(env, v) {                              // the list first: nobody is offered a file that is being deleted
  await env.DB.prepare('DELETE FROM app_versions WHERE id = ?').bind(v.id).run();
  await env.DB.prepare('DELETE FROM app_parts WHERE id = ?').bind(v.id).run();
  for (let n = 0; n < v.parts; n++) await env.FILES.delete(partKey(v.id, n));
}

// GET /app/versions, GET /app/file/<id>/<name> – for everyone (a download link sends no Origin) → a Response, or null
export async function publicFiles(url, req, env) {
  if (req.method !== 'GET' || !url.pathname.startsWith('/app/')) return null;
  const open = { 'Access-Control-Allow-Origin': '*' };
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...open, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (!env.FILES) return json({ error: { message: 'אחסון הגרסאות עוד לא הוגדר בשרת.' } }, 503);
  try {
    await ready(env);
    if (url.pathname === '/app/versions') {
      const rows = (await env.DB.prepare('SELECT id, app, version, notes, size, sha256, at FROM app_versions WHERE live = 1 ORDER BY at DESC, rowid DESC').all()).results;
      const beta = url.searchParams.get('beta') === '1';
      return json({ versions: rows.filter(v => Object.hasOwn(APPS, v.app) && isBeta(v.app) === beta).map(v => ({ ...v, file: APPS[v.app].file })) });
    }
    const m = url.pathname.match(/^\/app\/file\/([0-9a-f]{24})\/[\w.-]{1,40}$/);
    const v = m && await env.DB.prepare('SELECT * FROM app_versions WHERE id = ? AND live = 1').bind(m[1]).first();
    if (!v) return json({ error: { message: 'הגרסה הזאת כבר לא זמינה.' } }, 404);
    const part = n => env.FILES.get(partKey(v.id, n), 'stream'), first = await part(0);
    if (!first) return json({ error: { message: 'הקובץ לא זמין כרגע. נסו שוב עוד דקה.' } }, 503);
    const { readable, writable } = globalThis.FixedLengthStream ? new FixedLengthStream(v.size) : new TransformStream();
    (async () => {
      try {
        for (let n = 0; n < v.parts; n++) {
          const s = n ? await part(n) : first; if (!s) throw new Error('part missing');
          await s.pipeTo(writable, { preventClose: true });
        }
        await writable.close();
      } catch (e) { await writable.abort(e).catch(() => {}); }          // the download fails; it never ends as a short file
    })();
    return new Response(readable, { headers: { ...open, 'Content-Type': APPS[v.app].type, 'Content-Length': String(v.size), 'Content-Disposition': `attachment; filename="${APPS[v.app].file}"`,
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=3600' } });
  } catch { return json({ error: { message: 'שגיאת שרת.' } }, 500); }
}

// /admin/app/{start,part,finish,delete} – adm = { by } from adminOf
export async function adminFiles(url, req, env, json, adm, audit) {
  const bad = (message, status = 400) => json({ error: { message } }, status);
  if (!adm) return bad('צריך להיכנס שוב לפאנל הניהול.', 401);
  if (!env.FILES) return bad('אחסון הגרסאות עוד לא הוגדר בשרת.', 503);
  await ready(env);
  const find = id => env.DB.prepare('SELECT * FROM app_versions WHERE id = ?').bind(String(id || '')).first();
  const pm = url.pathname.match(/^\/admin\/app\/part\/([0-9a-f]{24})\/(\d{1,2})$/);
  if (pm && req.method === 'PUT') {
    const v = await find(pm[1]), n = +pm[2];
    if (!v || v.live || n >= v.parts) return bad('ההעלאה הזאת לא קיימת. התחילו מחדש.', 404);
    if (+(req.headers.get('Content-Length') || 0) > PART) return bad('החלק גדול מדי.', 413);
    const buf = await req.arrayBuffer();
    if (buf.byteLength !== partSize(v, n)) return bad('החלק לא הגיע שלם. נסו שוב.');
    const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
    if (n === 0 && !APPS[v.app].magic.every((x, i) => head[i] === x)) return bad(isApk(v.app) ? 'זה לא קובץ APK.' : 'זה לא קובץ EXE.');
    await env.FILES.put(partKey(v.id, n), buf);
    await env.DB.prepare('INSERT OR REPLACE INTO app_parts (id, n) VALUES (?, ?)').bind(v.id, n).run();
    return json({ ok: true });
  }
  if (req.method !== 'POST') return bad('Not found', 404);
  const raw = await req.text(); if (raw.length > 5000) return bad('הבקשה גדולה מדי.', 413);
  let b; try { b = JSON.parse(raw || '{}') || {}; } catch { return bad('בקשה לא תקינה.'); }
  if (url.pathname === '/admin/app/start') {
    const version = String(b.version || '').trim(), notes = String(b.notes || '').trim().slice(0, 1000), size = Number(b.size);
    if (!Object.hasOwn(APPS, b.app)) return bad('בחרו קובץ APK או EXE.');
    if (!/^\d{1,4}(\.\d{1,4}){1,3}$/.test(version)) return bad('מספר גרסה צריך להיראות כך: 2026.1230.1518');
    if (!Number.isInteger(size) || size < 1000 || size > (isApk(b.app) ? MAX_APK : MAX)) return bad('הקובץ ריק או גדול מדי (APK עד 80MB, EXE עד 300MB).');
    if (!/^[0-9a-f]{64}$/.test(b.sha256 || '')) return bad('בקשה לא תקינה.');
    if (await env.DB.prepare('SELECT id FROM app_versions WHERE app = ? AND version = ? AND live = 1').bind(b.app, version).first()) return bad('הגרסה הזאת כבר פורסמה. בחרו מספר אחר.', 409);
    // uploads that were never finished do not fill the storage
    const old = (await env.DB.prepare('SELECT * FROM app_versions WHERE live = 0 AND (at < ? OR (app = ? AND by = ?))').bind(new Date(Date.now() - 864e5).toISOString(), b.app, adm.by).all()).results;
    for (const v of old) await drop(env, v);
    const id = [...crypto.getRandomValues(new Uint8Array(12))].map(x => x.toString(16).padStart(2, '0')).join(''), parts = Math.ceil(size / PART);
    await env.DB.prepare('INSERT INTO app_versions (id, app, version, notes, size, sha256, parts, live, at, by) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)')
      .bind(id, b.app, version, notes, size, b.sha256, parts, new Date().toISOString(), adm.by).run();
    return json({ id, part: PART, parts });
  }
  if (url.pathname === '/admin/app/finish') {
    const v = await find(b.id); if (!v || v.live) return bad('ההעלאה הזאת לא קיימת. התחילו מחדש.', 404);
    const got = (await env.DB.prepare('SELECT COUNT(*) AS c FROM app_parts WHERE id = ?').bind(v.id).first()).c;
    if (got !== v.parts) return bad('חסרים חלקים מהקובץ. נסו שוב.', 409);
    if (isApk(v.app)) {
      const b = await whole(env, v); if (!b) return bad('השרת עוד שומר את הקובץ. נסו שוב עוד דקה.', 503);
      const certs = await apkCerts(b);
      if (!certs.length || certs.some(c => c !== (isBeta(v.app) ? BETA_CERT : APK_CERT))) { await drop(env, v); return bad('ה-APK הזה לא חתום במפתח של אלומה, ולכן לא פורסם.'); }
    }
    await env.DB.prepare('UPDATE app_versions SET live = 1, at = ? WHERE id = ?').bind(new Date().toISOString(), v.id).run();
    await audit(env, 'admin:' + adm.by.slice(0, 16), 'app_version_published');
    const live = (await env.DB.prepare('SELECT * FROM app_versions WHERE live = 1 AND app = ? ORDER BY at DESC, rowid DESC').bind(v.app).all()).results;
    for (const x of live.slice(KEEP)) await drop(env, x);
    return json({ ok: true });
  }
  if (url.pathname === '/admin/app/delete') {
    const v = await find(b.id); if (!v) return bad('הגרסה לא נמצאה.', 404);
    await drop(env, v); await audit(env, 'admin:' + adm.by.slice(0, 16), 'app_version_deleted');
    return json({ ok: true });
  }
  return bad('Not found', 404);
}
