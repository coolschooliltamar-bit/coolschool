// Browser test: "התחברות עם משוב" on the login screen explains and leads to the app; no password field on the site.
// Start a server first: cd <repo> && python3 -m http.server 8765
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 390, height: 844 } });
  await c.route(/^https:/, r => r.abort());
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  // the real config: every address on our own site must be a file that is in the repo
  const { readFileSync, existsSync } = require('node:fs'), { join } = require('node:path');
  const urls = readFileSync(join(__dirname, '../js/config.js'), 'utf8').match(/MASHOV_APP = \{.*\}/)[0].match(/https:[^']+/g) || [];
  ok(urls.every(u => !u.includes('github.io/coolschool/') || existsSync(join(__dirname, '../..', u.split('/coolschool/')[1]))), `the app files of config.js exist (${urls.length})`);
  // no files at all
  await p.route('**/js/config.js', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/MASHOV_APP = \{.*\}/, "MASHOV_APP = { android: '', windows: '' }") }); });
  await p.goto(BASE + 'aluma/'); await p.click('#mashovbtn'); await p.waitForSelector('#mashovdlg[open]');
  if (process.env.SHOT) { await p.screenshot({ path: process.env.SHOT }); }
  ok(!(await p.locator('input[type=password]').count()), 'no password field anywhere');
  ok(!(await p.locator('#mashovdlg a').count()) && (await p.locator('.mashov-ask').count()) === 1 && (await p.locator('.appicon.soon').count()) === 2, 'no files yet → two gray "בקרוב" icons, who to ask, and no dead link');
  ok(await p.evaluate(() => { const r = document.getElementById('mashovdlg').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }), 'the window fits a phone');
  await p.keyboard.press('Escape'); ok(!(await p.locator('#mashovdlg[open]').count()), 'Escape closes it');
  if (process.env.SHOT) await p.locator('.login-pick').screenshot({ path: process.env.SHOT.replace('.png', '-2.png') });
  // with addresses in config.js; anything that is not https is ignored
  const q = await c.newPage();
  await q.route('**/js/config.js', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/MASHOV_APP = \{.*\}/, "MASHOV_APP = { android: 'https://example.com/a', windows: 'javascript:alert(1)' }") }); });
  await q.goto(BASE + 'aluma/'); await q.click('#mashovbtn');
  ok((await q.locator('#mashovdlg a').count()) === 1 && (await q.locator('#mashovdlg a').getAttribute('href')) === 'https://example.com/a', 'with an address: a download button (https only)');
  // both apps: two icons, each one downloads the file at once, with no other page opened
  const w = await c.newPage();
  await c.route('https://example.com/**', r => r.fulfill({ body: 'app', headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${r.request().url().split('/').pop()}"` } }));
  await w.route('**/js/config.js', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/MASHOV_APP = \{.*\}/, "MASHOV_APP = { android: 'https://example.com/Aluma.apk', windows: 'https://example.com/Aluma.exe' }") }); });
  await w.goto(BASE + 'aluma/'); await w.click('#mashovbtn');
  if (process.env.SHOT) await w.screenshot({ path: process.env.SHOT.replace('.png', '-3.png') });
  for (const [k, f] of [['android', 'Aluma.apk'], ['windows', 'Aluma.exe']]) {
    const [dl] = await Promise.all([w.waitForEvent('download', { timeout: 8000 }), w.click(`.appicon.${k}`)]);
    ok(dl.suggestedFilename() === f && w.url().endsWith('/aluma/'), `the ${k} icon downloads ${f}, the page stays`);
  }
  // a file in two parts: joined, checked, saved whole; a damaged or missing part saves nothing
  const whole = Buffer.from(Array.from({ length: 300000 }, (_, i) => (i * 7) % 251)), sum = require('node:crypto').createHash('sha256').update(whole).digest('hex');
  let mode = 'ok', waiting = null;
  await c.route('https://parts.example/**', async r => {
    const n = +r.request().url().slice(-1), body = Buffer.from(n ? whole.subarray(200000) : whole.subarray(0, 200000)), headers = { 'Access-Control-Allow-Origin': '*' };
    if (mode === 'missing' && n) return r.fulfill({ status: 404, headers, body: 'no' });
    if (mode === 'damaged' && n) body[5] ^= 1;
    if (mode === 'slow' && n) await new Promise(res => { waiting = res; });
    return r.fulfill({ headers, body, contentType: 'application/octet-stream' }).catch(() => {});
  });
  const s = await c.newPage(); let saved = 0; s.on('download', () => saved++); s.on('pageerror', e => errs.push(e.message));
  await s.route('**/js/config.js', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/MASHOV_APP = \{.*\}/, `MASHOV_APP = { android: '', windows: { name: 'Aluma.exe', size: ${whole.length}, sha256: '${sum}', parts: ['https://parts.example/p0', 'https://parts.example/p1'] } }`) }); });
  await s.goto(BASE + 'aluma/'); await s.click('#mashovbtn');
  const note = t => s.waitForFunction(x => document.querySelector('.appicon.windows small').textContent.includes(x), t, { timeout: 8000 }).then(() => true, () => false);
  for (const m of ['missing', 'damaged']) { mode = m; await s.click('.appicon.windows'); ok(await note('נכשלה') && !saved, `a ${m} part: an error, and nothing is saved`); }
  mode = 'slow'; await s.click('.appicon.windows'); ok(await note('66%'), 'progress under the icon');
  if (process.env.SHOT) await s.screenshot({ path: process.env.SHOT.replace('.png', '-4.png') });
  await s.click('#mashovx'); await s.click('#mashovbtn'); ok(await note('66%'), 'close and reopen: the same download goes on');
  await s.click('.appicon.windows'); ok(await note('בוטלה') && !saved, 'a second click cancels'); waiting?.();
  mode = 'ok';
  const [sp] = await Promise.all([s.waitForEvent('download', { timeout: 8000 }), s.click('.appicon.windows')]);
  ok(sp.suggestedFilename() === 'Aluma.exe' && readFileSync(await sp.path()).equals(whole) && await note('הקובץ ירד'), 'two good parts → one whole Aluma.exe');
  // iPhone: no file to download – the steps for adding the site to the home screen
  const { devices } = require('playwright');
  for (const [name, home] of [['iPhone SE', false], ['iPhone 13', false], ['iPhone 13', true]]) {
    const ic = await b.newContext({ ...devices[name], defaultBrowserType: undefined }); await ic.route(/^https:/, r => r.abort());
    if (home) await ic.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    const i = await ic.newPage(); i.on('pageerror', e => errs.push(e.message)); await i.goto(BASE + 'aluma/'); await i.click('#mashovbtn');
    if (home) { ok(!(await i.locator('#iphonebtn').count()), 'already on the home screen: no iPhone icon'); await ic.close(); continue; }
    ok(await i.locator('#iphonehow').isHidden(), `${name}: the steps are closed at first`);
    await i.click('#iphonebtn');
    ok(await i.locator('#iphonehow').isVisible() && (await i.locator('#iphonehow li').count()) === 3 && (await i.locator('#iphonebtn').getAttribute('aria-expanded')) === 'true', `${name}: the icon opens the steps`);
    ok(await i.evaluate(() => { const d = document.getElementById('mashovdlg'), t = new Set([...d.querySelectorAll('.appicon')].map(x => Math.round(x.getBoundingClientRect().top))); return d.scrollWidth <= d.clientWidth && t.size === 1; }), `${name}: three icons in one row, nothing cut`);
    if (process.env.SHOT) await i.screenshot({ path: process.env.SHOT.replace('.png', `-${name.replace(' ', '')}.png`) });
    await ic.close();
  }
  const man = JSON.parse(readFileSync(join(__dirname, '../manifest.webmanifest'), 'utf8'));
  ok(man.display === 'standalone' && man.icons.every(x => existsSync(join(__dirname, '..', x.src))), 'the manifest: opens like an app, its icons exist');
  ok(!readFileSync(join(__dirname, '../../aluma-demo/index.html'), 'utf8').includes('rel="manifest"'), 'the demo copy does not point to the real site’s manifest');
  const d = await c.newPage(); await d.goto(BASE + 'aluma-demo/'); await d.waitForSelector('[data-login]');
  ok(!(await d.locator('#mashovbtn').count()), 'not on the demo copy');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
