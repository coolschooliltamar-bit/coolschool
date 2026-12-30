// The chat history encrypted on the phone (28.12): a fake Android vault (SecureStoragePlugin, kept across reloads like the
// Keystore). After a question, the device holds only the encrypted copy; after reopening, the conversation is still there.
// Usage: MASHOV_MOCK=1 node src/server.js & node test/chat-sealed.e2e.cjs
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ ...devices['Pixel 7'] });
  await c.addInitScript(() => {
    const V = k => 'fakevault:' + k;   // the pretend Keystore (kept across reloads)
    window.Capacitor = { isNativePlatform: () => true, Plugins: {
      SecureStoragePlugin: { set: async o => { localStorage.setItem(V(o.key), o.value); }, get: async o => { const v = localStorage.getItem(V(o.key)); if (v == null) throw new Error('none'); return { value: v }; }, remove: async o => { localStorage.removeItem(V(o.key)); } },
    } };
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/**', r => r.abort());
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck().catch(() => {}); await p.click('#mgo');
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(800);
  await p.fill('#q', 'מה הציונים שלי באנגלית?'); await p.press('#q', 'Enter'); await p.waitForTimeout(2500);
  await p.waitForTimeout(600);   // the encrypted write is debounced (300 ms)
  const st = await p.evaluate(() => ({ plain: localStorage.getItem('aluma-proto-v1'), sealed: localStorage.getItem('aluma-proto-v1.sealed'), key: localStorage.getItem('fakevault:aluma-chat-key') }));
  ok(!!st.sealed && !!st.key, 'the phone: an encrypted copy + its key in the vault');
  ok(!st.plain || !/הציונים שלי באנגלית/.test(st.plain), 'the question is not kept in plain text');
  ok(!/הציונים שלי באנגלית/.test(st.sealed || ''), 'the encrypted copy does not show it');
  await p.reload(); await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(1200);
  const side = await p.evaluate(() => document.body.innerText);
  ok(/מה הציונים שלי באנגלית/.test(side), 'after reopening: the conversation is still there');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
