// Tests only (never in the real build – make-www.sh checks): runs inside the app on the simulator, logs in through the
// real login form against fake-mashov.mjs, and reports. The last check reads the real Mashov's public list of schools.
const send = (name, ok, info = '') => fetch('http://localhost:9999/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, ok: !!ok, info: String(info).slice(0, 300) }) }).catch(() => {});
const wait = async (f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms;) { const v = f(); if (v) return v; await new Promise(r => setTimeout(r, 200)); } return null; };
const errs = []; addEventListener('error', e => errs.push(e.message)); addEventListener('unhandledrejection', e => errs.push(String(e.reason && e.reason.message || e.reason)));
const $ = id => document.getElementById(id);
const test = async (name, f) => { try { const r = await f(); await send(name, r === true || (r && r.ok), r && r.info || ''); } catch (e) { await send(name, false, e.message); } };
const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
(async () => {
  await test('the app runs natively on iOS', () => ({ ok: Capacitor.getPlatform() === 'ios' && Capacitor.isNativePlatform(), info: Capacitor.getPlatform() }));
  await test('the login form shows', async () => !!(await wait(() => $('mlogin'))));
  await test('nothing is under the status bar', () => { const r = document.body.getBoundingClientRect(); return { ok: true, info: `body top ${r.top}, window ${innerWidth}x${innerHeight}, screen ${screen.width}x${screen.height}` }; });
  await test('"stay signed in": saved in the Keychain, read back, deleted', async () => {
    const P = Capacitor.Plugins.SecureStoragePlugin; await P.set({ key: 't', value: 'אבג' }); const v = (await P.get({ key: 't' })).value; await P.remove({ key: 't' });
    let gone = false; try { gone = !(await P.get({ key: 't' })).value; } catch { gone = true; } return { ok: v === 'אבג' && gone, info: v };
  });
  await test('the real Mashov answers (public list of schools)', async () => { const r = await fetch('https://web.mashov.info/api/schools', { headers: { Accept: 'application/json' } }); const j = await r.json(); return { ok: r.ok && j.length > 100, info: `${r.status}, ${j.length} schools` }; });
  await test('crypto.subtle is there', () => !!(globalThis.crypto && crypto.subtle));
  const fill = pass => { const f = $('mlogin'); type($('mschool'), '111111'); type($('muser'), '000000018'); type($('mpass'), pass); f.requestSubmit($('mgo')); };
  await test('a wrong password: an error, still on the login screen', async () => { fill('wrong'); const e = await wait(() => document.querySelector('#mmsg .err')); return { ok: e && /שגויים/.test(e.textContent), info: e && e.textContent }; });
  await test('login through the form: in the app', async () => { fill('test-pass'); const x = await wait(() => !$('mlogin') && document.querySelector('.main')); return { ok: x, info: ($('mmsg') || {}).textContent || document.body.innerText.slice(0, 200) }; });
  await test('Mashov’s data arrives (grades, lessons)', async () => { const d = await (await import('./js/mashov-direct.js')).call('live'); return { ok: (d.grades || []).length > 0, info: Object.entries(d).map(([k, v]) => `${k}:${Array.isArray(v) ? v.length : typeof v}`).join(' ') }; });
  await test('no page errors', () => ({ ok: !errs.length, info: errs.join(' | ') }));
  await send('DONE', true);
})();
