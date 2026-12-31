// SMS / Ministry login in the phone app (31.12, the user: "בוקר טוב תלמיד"): the greeting, the settings, a restart with the kept login.
// The bridge runs in the page (ALUMA_DIRECT), Mashov and the native login screen are pretend. Usage: (repo root) python3 -m http.server 8765 & node test/official-login.e2e.cjs [dir]
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const ID = '11111111-2222-3333-4444-555555555555', PARENT = '99999999-2222-3333-4444-555555555555', errs = [];
  const LOGIN = { credential: { userId: PARENT, semel: 123456 }, accessToken: { children: [{ childGuid: ID, childName: 'דנה בדיקה', classCode: 'ט', classNum: 2 }] } };
  const open = async login => {
    const c = await b.newContext({ ...devices['Pixel 7'] }), seen = [];
    await c.addInitScript(({ login, PARENT }) => {
      window.ALUMA_MASHOV = window.ALUMA_DIRECT = window.ALUMA_NO_GOOGLE = true; const V = k => 'fakevault:' + k;
      window.Capacitor = { isNativePlatform: () => true, Plugins: { SecureStoragePlugin: { set: async o => { localStorage.setItem(V(o.key), o.value); }, get: async o => { const v = localStorage.getItem(V(o.key)); if (v == null) throw new Error('none'); return { value: v }; }, remove: async o => { localStorage.removeItem(V(o.key)); } },
        MashovLogin: { open: async () => ({ ok: true, userId: PARENT, csrf: 'c', cookie: 'k=v', tz: '000000018', login }), clear: async () => {} } } };
    }, { login: login ? JSON.stringify(login) : '', PARENT });
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.route('https://web.mashov.info/**', r => { const u = r.request().url(); seen.push(u); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' }, body: '[]' }); });
    await p.route('https://aluma.aluma-school.workers.dev/**', r => { seen.push(r.request().url() + ' ' + (r.request().postData() || '')); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: '{"role":"user","plan":null}' }); });
    await p.goto('http://127.0.0.1:8765/aluma/index.html'); await p.waitForSelector('#mofficial, [data-official]');
    await p.locator('[name=keep]').first().check().catch(() => {}); await p.locator('[name=ai]').first().uncheck().catch(() => {});
    await p.locator('#mofficial, [data-official]').first().click(); await p.waitForSelector('#q', { timeout: 20000 }); await p.waitForTimeout(800); return { p, seen };
  };
  const hello = p => p.evaluate(() => (document.body.innerText.match(/(בוקר טוב|צהריים טובים|ערב טוב)[^\n]*/) || [''])[0]);
  const settings = async p => { await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.waitForSelector('.sprof'); return p.innerText('.slist'); };
  let { p, seen } = await open(LOGIN);
  ok(/, דנה$/.test(await hello(p)), 'the greeting has the name: ' + await hello(p)); if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/official.png' });
  ok(seen.some(u => u.includes(`/students/${ID}/grades`)) && !seen.some(u => u.includes(`/students/${PARENT}/`)), 'a parent\'s login reads the child\'s data');
  ok(seen.some(u => /\/tt\/get/.test(u) && /123456/.test(u)), 'the class\'s timetable is asked for (school + class are known)');
  let t = await settings(p); ok(/דנה בדיקה/.test(t) && !/תלמיד\/ה במשוב/.test(t) && !await p.locator('#noname').count(), 'the settings show the name');
  await p.reload(); await p.waitForSelector('#q', { timeout: 20000 }); await p.waitForTimeout(1500); ok(/, דנה$/.test(await hello(p)), 'reopened with the kept login: still the name');
  ({ p } = await open(null)); const h = await hello(p); ok(h && !/תלמיד|חשבון|,/.test(h), 'Mashov gave no name: a greeting without an invented one: ' + h);
  t = await settings(p); ok(await p.locator('#noname').count() === 1, 'and the settings say how to complete it'); if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/official-noname.png' });
  ok(!errs.length, 'no page errors ' + errs.join(' | ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
