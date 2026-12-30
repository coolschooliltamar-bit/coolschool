// The assistant's floating window (30.12) with a Mashov login kept on the "phone" (a fake Keystore): it opens from the saved
// copy with no new login to Mashov, answers, and its conversation reaches the open app through the encrypted history.
// Usage: MASHOV_MOCK=1 node src/server.js & node test/assistant-float.e2e.cjs <screenshot dir>
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ ...devices['Pixel 7'] });
  await c.addInitScript(() => {
    const V = k => 'fakevault:' + k, L = {}, on = (k, f) => { (L[k] ||= []).push(f); return Promise.resolve({ remove: () => { L[k] = L[k].filter(x => x !== f); } }); }, emit = (k, d) => (L[k] || []).slice().forEach(f => f(d || {}));
    const float = /assist=1/.test(location.search), T = window.__t = { spoken: [], opened: 0, closed: 0, says: float ? ['מה הציונים שלי'] : [] };
    window.Capacitor = { isNativePlatform: () => true, Plugins: {
      SecureStoragePlugin: { set: async o => { localStorage.setItem(V(o.key), o.value); }, get: async o => { const v = localStorage.getItem(V(o.key)); if (v == null) throw new Error('none'); return { value: v }; }, remove: async o => { localStorage.removeItem(V(o.key)); } },
      AlumaSpeech: { addListener: on, stop: async () => emit('end'), start: async () => { const t = T.says.shift(); setTimeout(() => { if (t) emit('final', { text: t }); emit('end'); }, 200); } },
      AlumaAssist: { addListener: on, take: async () => ({ assist: float }), status: async () => ({ on: true }), speak: async o => { T.spoken.push(o.text); return { ok: true }; }, stopSpeaking: async () => {}, close: async () => { T.closed++; }, openApp: async () => { T.opened++; } },
    } };
  });
  const errs = [], page = async () => { const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.route('**/gemini/**', r => r.abort()); return p; };
  const HEAD = "<script>if (/[?&]assist=1(&|$)/.test(location.search)) document.documentElement.classList.add('floating');</script>";
  const URL0 = 'http://127.0.0.1:8790/aluma-mashov/';
  const app = await page(); await app.goto(URL0); await app.waitForSelector('#mlogin');
  await app.fill('#mschool', '123456'); await app.fill('[name=username]', '000000018'); await app.fill('#mpass', 'x'); await app.locator('[name=keep]').check(); await app.locator('[name=ai]').uncheck().catch(() => {}); await app.click('#mgo');
  await app.waitForSelector('#q', { timeout: 15000 }); await app.waitForTimeout(800);
  await app.fill('#q', 'מה יש לי מחר?'); await app.press('#q', 'Enter'); await app.waitForTimeout(3000);
  const float = async () => {
    const p = await page(); p.calls = []; p.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/mashov/')) p.calls.push(u.pathname.slice(12)); });
    await p.route(u => u.pathname === '/aluma-mashov/', async r => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()).replace('</head>', HEAD + '</head>') }); });
    await p.route('**/api/mashov/status', r => r.fulfill({ json: { loggedIn: false } }));   // like the phone: every window has its own session
    await p.goto(URL0 + '?assist=1'); await p.waitForFunction(() => window.__t.spoken.length === 1, null, { timeout: 12000 }); return p;
  };
  let p = await float();
  ok(await p.locator('#app').isHidden() && await p.locator('.as-answer .card').count() > 0, 'the window answers with the grades: ' + await p.evaluate(() => window.__t.spoken[0]));
  ok(!p.calls.some(x => /login|live/.test(x)), 'a fresh saved copy: no new login to Mashov (' + p.calls.join(', ') + ')');
  ok(!/אין אינטרנט/.test(await p.locator('#assist').innerText()), 'it does not say there is no internet');
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/mashov-float.png' });
  await p.click('[data-a=enter]'); await p.waitForFunction(() => window.__t.opened === 1); await p.close();
  await app.evaluate(() => window.alumaResume()); await app.waitForFunction(() => /הציונים שלי/.test(document.querySelector('.msg.me')?.innerText || ''), null, { timeout: 5000 });
  ok(await app.locator('[data-conv]').count() === 2, 'the open app shows the conversation, and keeps its own');
  ok(!await app.evaluate(() => localStorage.getItem('aluma-proto-v1')) && !!await app.evaluate(() => localStorage.getItem('aluma-proto-v1.sealed')), 'the history on the device is only encrypted');
  // an older copy: answers from it at once and logs in again behind; the app then refreshes its own session
  const p2 = await page(); p2.calls = []; p2.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/mashov/')) p2.calls.push(u.pathname.slice(12)); });
  await p2.addInitScript(() => { const N = Date.now; Date.now = () => N() + 20 * 60e3; });
  await p2.route(u => u.pathname === '/aluma-mashov/', async r => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()).replace('</head>', HEAD + '</head>') }); });
  await p2.route('**/api/mashov/status', r => r.fulfill({ json: { loggedIn: false } }));
  await p2.goto(URL0 + '?assist=1'); await p2.waitForFunction(() => window.__t.spoken.length === 1, null, { timeout: 20000 }); await p2.waitForTimeout(1500);
  ok(p2.calls.some(x => /login/.test(x)), 'a copy 20 minutes old: refreshed from Mashov behind the answer (' + p2.calls.join(', ') + ')');
  ok(await p2.evaluate(() => localStorage.getItem('aluma-float-login')) === '1', 'the app is told that Mashov was logged in to again'); await p2.close();
  await app.reload(); await app.waitForSelector('#q', { timeout: 15000 }); await app.waitForTimeout(1200);
  ok(await app.locator('[data-conv]').count() === 3, 'after reopening the app: all three conversations');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
