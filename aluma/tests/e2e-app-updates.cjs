// Browser test: settings → עדכונים against the real worker.js (in memory): an admin publishes, everyone sees and downloads.
// Start a server first: cd <repo> && python3 -m http.server 8765
const { chromium } = require('playwright'); const { readFileSync } = require('node:fs');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = 'http://localhost:8765/aluma/', shot = n => process.env.SHOT && process.env.SHOT.replace('.png', `-${n}.png`);
(async () => {
  const { worker, env } = await (await import('./fake-server.mjs')).fakeServer();
  let down = false; const errs = [];
  const b = await chromium.launch();
  const open = async (user, size = { width: 390, height: 844 }) => {
    const c = await b.newContext({ viewport: size, acceptDownloads: true });
    await c.route(/^https:/, r => r.abort());
    await c.route('https://aluma.aluma-school.workers.dev/**', async r => {
      if (down) return r.abort(); const q = r.request();
      const res = await worker.fetch(new Request(q.url(), { method: q.method(), headers: { ...(await q.allHeaders()), 'CF-Connecting-IP': '1.1.1.1' }, body: ['GET', 'HEAD', 'OPTIONS'].includes(q.method()) ? undefined : q.postDataBuffer() || undefined }), env);
      r.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }).catch(() => {});
    });
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(BASE); await p.click(`[data-login="${user}"]`); await p.waitForSelector('.main'); return p;
  };
  const page = async p => { await p.evaluate(() => document.querySelector('[data-acct="settings"]').click()); await p.click('[data-spage="updates"]'); await p.waitForSelector('#appvers'); await p.waitForTimeout(400); };
  const noa = await open('u-noa'); await page(noa);
  ok((await noa.locator('[data-sitever]').count()) === 2 && !(await noa.locator('#verform').count()), 'no versions on the server yet: the ones on the site; a student has no upload form');

  const adm = await open('u-admin', { width: 1100, height: 800 });
  const token = (await (await worker.fetch(new Request('https://w/admin/login', { method: 'POST', headers: { Origin: 'http://localhost:8765' }, body: '{"secret":"open-sesame-123"}' }), env)).json());
  await adm.evaluate(t => sessionStorage.setItem('aluma-admin', JSON.stringify(t)), token); await page(adm);
  ok(await adm.locator('#verform').isVisible(), 'an admin sees the upload form');
  const apk = readFileSync(require('node:path').join(__dirname, '../../app/Aluma.apk'));
  await adm.setInputFiles('#verfile', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }); await adm.click('#vergo');
  ok(/APK או EXE/.test(await adm.textContent('#vermsg')), 'another kind of file is refused');
  await adm.setInputFiles('#verfile', { name: 'Aluma.apk', mimeType: 'application/octet-stream', buffer: apk });
  await adm.fill('#vernum', '2026.1231.900'); await adm.fill('#vernotes', 'כפתור חדש\n<img src=x onerror=alert(1)>'); await adm.click('#vergo');
  await adm.waitForFunction(() => /פורסמה לכולם/.test(document.getElementById('vermsg').textContent), null, { timeout: 10000 }).catch(() => {});
  ok(/פורסמה לכולם/.test(await adm.textContent('#vermsg')) && /2026\.1231\.900/.test(await adm.textContent('#appvers')), 'the admin publishes a version');
  if (shot(1)) await adm.screenshot({ path: shot(1) });

  await noa.reload(); await noa.waitForSelector('.main'); await page(noa);
  ok(/2026\.1231\.900/.test(await noa.textContent('#appvers')) && /כפתור חדש/.test(await noa.textContent('#appvers')), 'a student sees the new version and what is new');
  ok(!(await noa.locator('#appvers img').count()) && !(await noa.locator('[data-verdel]').count()), 'the notes are never HTML; no delete button for a student');
  ok(await noa.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone'); if (shot(2)) await noa.screenshot({ path: shot(2) });
  const [d] = await Promise.all([noa.waitForEvent('download', { timeout: 8000 }), noa.click('#appvers a.btn.primary')]);
  ok(d.suggestedFilename() === 'Aluma.apk' && readFileSync(await d.path()).equals(apk), 'and downloads the same file');

  // inside an app: the installed version against the newest one
  const stat = async (info, cap = true) => { const q = await open('u-noa'); await q.evaluate(([a, c]) => { if (c) window.Capacitor = {}; else window.ALUMA_MASHOV = true; if (a) window.ALUMA_APP = a; }, [info, cap]);
    await q.evaluate(() => document.querySelector('[data-acct="settings"]').click()); await q.waitForTimeout(500); const badge = (await q.textContent('#verbadge')).trim(); await q.click('[data-spage="updates"]'); await q.waitForFunction(() => !/בודק/.test(document.querySelector('.verstat').textContent)); return { q, badge, t: await q.innerText('.verstat') }; };
  let s = await stat({ app: 'android', version: '2026.1230.1750' });
  ok(/יש גרסה חדשה/.test(s.t) && /2026\.1230\.1750/.test(s.t) && /2026\.1231\.900/.test(s.t) && s.badge === 'חדש' && /Aluma\.apk$/.test(await s.q.locator('.verstat a').getAttribute('href')), 'an older app: "a new version", both numbers, a download button, a badge in the settings'); if (shot(3)) await s.q.screenshot({ path: shot(3) });
  s = await stat({ app: 'android', version: '2026.1231.900' }); ok(/הכי חדשה/.test(s.t) && s.badge === '' && !(await s.q.locator('.verstat a').count()), 'the same version: "yours is the newest", no badge'); if (shot(4)) await s.q.screenshot({ path: shot(4) });
  s = await stat({ app: 'android', version: '2026.1231.1000' }); ok(/הכי חדשה/.test(s.t), '1000 is newer than 900 (numbers, not letters)');
  down = true; await s.q.click('[data-vercheck]'); await s.q.waitForFunction(() => /לא הצלחנו/.test(document.querySelector('.verstat').textContent), null, { timeout: 5000 }).catch(() => {}); ok(/לא הצלחנו/.test(await s.q.innerText('.verstat')), 'no connection: says it could not check, never "the newest"'); down = false;
  s = await stat(null); ok(/לא יודעת את מספר הגרסה/.test(s.t), 'an app from before this change: offered the last version');
  s = await stat({ app: 'windows', version: '2026.1230.1750' }, false); ok(/עוד לא פורסמה/.test(s.t) && /^Windows/.test((await s.q.locator('#appvers h3').first().innerText())), 'Windows looks only at Windows versions, and they come first');
  ok(!(await noa.locator('.verstat').count()), 'on the site there is no installed version to show');
  // the login screen's "התחברות עם משוב" window offers the newest version too
  const c = await noa.context().newPage(); await c.goto(BASE); await c.evaluate(() => { sessionStorage.clear(); for (const k of Object.keys(localStorage)) if (/session/.test(k)) localStorage.removeItem(k); }); await c.reload(); await c.waitForSelector('#mashovbtn'); await c.waitForTimeout(500); await c.click('#mashovbtn');
  ok(/\/app\/file\/[0-9a-f]{24}\/Aluma\.apk$/.test(await c.locator('a.appicon.android').getAttribute('href')) && (await c.locator('[data-split="windows"]').count()) === 1, 'the icons on the login screen lead to the newest version (Windows: still the site’s)');
  await adm.click('[data-verdel]'); await adm.waitForFunction(() => /נמחקה/.test(document.getElementById('vermsg').textContent), null, { timeout: 8000 }).catch(() => {});
  ok(!(await adm.locator('[data-verdel]').count()) && (await adm.locator('[data-sitever="android"]').count()) === 1, 'after deleting it, the version on the site is back');
  down = true; const off = await open('u-noa'); await page(off); ok((await off.locator('[data-sitever]').count()) === 2, 'the server is down: the versions on the site can still be downloaded');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
