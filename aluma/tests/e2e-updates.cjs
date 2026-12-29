// Browser test: automatic updates. Google and Aluma's server are faked and the clock is moved forward: a new grade,
// assignment and announcement appear under the bell by themselves; a failed check loses nothing; nothing is stored.
// Start a server first: cd <repo> && python3 -m http.server 8765
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = 'http://localhost:8765/aluma/';
const GIS = `window.google = { accounts: { oauth2: { initCodeClient: c => ({ requestCode: () => setTimeout(() => c.callback({ code: 'c' }), 10) }), revoke: (t, cb) => cb && cb() } } };`;
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1200, height: 900 }, timezoneId: 'Asia/Jerusalem' });
  const J = (r, o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify(o) });
  let clock = new Date('2026-12-20T10:00:00+02:00').getTime();
  const iso = (d = 0) => new Date(clock + d).toISOString();
  const gc = { work: [{ id: 'w1', title: 'סיכום פרק 1', creationTime: iso(-9e8), alternateLink: 'https://classroom.google.com/w1', maxPoints: 100 }], subs: [], anns: [], broken: false, loads: 0 };
  await c.route('https://fonts.g*/**', r => r.abort());
  await c.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: GIS }));
  await c.route('https://aluma.aluma-school.workers.dev/**', r => { const p = new URL(r.request().url()).pathname;
    if (p === '/health') return J(r, { ok: true, stay: true });
    if (p === '/auth/exchange') return J(r, { session: 'S'.repeat(64), access_token: 'AT', expires_in: 3599, scope: 'openid' });
    if (p === '/auth/refresh') return J(r, { access_token: 'AT', expires_in: 3599, scope: 'openid' });
    return J(r, {}); });
  await c.route('https://www.googleapis.com/oauth2/v3/userinfo', r => J(r, { sub: 'g1', name: 'דנה בדיקה', email: 'dana@example.com' }));
  await c.route('https://classroom.googleapis.com/**', r => { const u = new URL(r.request().url());
    if (r.request().method() === 'OPTIONS') return J(r, {});
    if (u.pathname.endsWith('/courses')) { gc.loads += u.searchParams.has('studentId') ? 1 : 0; return J(r, { courses: u.searchParams.has('studentId') ? [{ id: '1', name: 'היסטוריה' }] : [] }); }
    if (gc.broken) return J(r, {}, 500);
    return J(r, u.pathname.includes('studentSubmissions') ? { studentSubmissions: gc.subs } : u.pathname.endsWith('/courseWork') ? { courseWork: gc.work } : { announcements: gc.anns }); });

  await c.addInitScript(`window.popups = []; window.Notification = class { constructor(t, o) { window.popups.push(o.body); } static permission = 'granted'; static requestPermission() { return Promise.resolve('granted'); } };`);
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.clock.install({ time: clock });
  const pass = async min => { clock += min * 60e3; await p.clock.runFor(min * 60e3); await p.waitForTimeout(400); };
  const badge = async () => (await p.locator('.bell-n').count()) ? +(await p.locator('.bell-n').innerText()) : 0;
  await p.goto(BASE); await p.waitForSelector('#gsignin'); await p.clock.runFor(500); await p.waitForTimeout(200);
  await p.click('#gsignin'); await p.clock.runFor(500); await p.waitForSelector('#bell', { timeout: 10000 });
  ok(await badge() === 0, 'the first visit: what is already in Classroom is not "new"');

  await p.click('#bell'); await p.click('#notifyon').catch(() => {}); await p.click('#remclose');
  let n = gc.loads; await pass(6); ok(gc.loads === n + 1, 'Aluma checks by herself after 5 minutes');
  ok(await badge() === 0, 'nothing changed – nothing on the bell');

  gc.work.push({ id: 'w2', title: 'עבודת חקר', creationTime: iso(), alternateLink: 'https://classroom.google.com/w2', maxPoints: 100 });
  gc.subs.push({ courseWorkId: 'w1', state: 'RETURNED', assignedGrade: 93, updateTime: iso() });
  gc.anns.push({ id: 'n1', text: 'מחר מביאים <b>מחשב</b>', creationTime: iso(60e3), updateTime: iso(60e3) });
  await pass(6);
  ok(await badge() === 3, 'a new assignment, grade and announcement reach the bell with no reload');
  const pop = await p.evaluate(() => window.popups);
  ok(pop.length === 3 && !pop.join().includes('93'), 'browser notifications appear, without the grade itself');
  const stored = await p.evaluate(() => JSON.stringify({ ...localStorage }));
  ok(!/עבודת חקר|סיכום פרק|"score"/.test(stored) && stored.includes('aluma-updates'), 'no Classroom content is stored in the browser');

  // not opened yet → after a reload they are still waiting, and do not pop up again
  await p.reload(); await p.waitForSelector('#bell'); await p.waitForTimeout(300);
  ok(await badge() === 3 && (await p.evaluate(() => window.popups.length)) === 0, 'updates that were not opened wait after a reload, without a second notification');
  await p.click('#bell'); const txt = await p.locator('#remind').innerText();
  ok(/93 מתוך 100/.test(txt) && txt.includes('עבודת חקר') && txt.includes('<b>מחשב</b>'), 'the panel lists all three (text from Classroom is never HTML)');
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  ok(await badge() === 0, 'opening the panel marks them as seen');

  // a failed check: nothing is lost, and nothing is "new" when it works again
  await p.click('#remclose'); gc.broken = true; await pass(6); gc.broken = false; await pass(6);
  ok(await badge() === 0, 'a failed check does not turn old work into new');
  gc.work.push({ id: 'w3', title: 'דף עבודה', creationTime: iso() });
  await p.click('#bell'); await p.click('#updnow'); await p.waitForFunction(() => document.querySelector('#remind').innerText.includes('דף עבודה'), null, { polling: 100, timeout: 5000 }).catch(() => {});
  ok((await p.locator('#remind').innerText()).includes('דף עבודה'), '"בדיקה עכשיו" checks at once and the open panel shows the result');

  await p.reload(); await p.waitForSelector('#bell'); await p.waitForTimeout(300);
  ok(await badge() === 0, 'updates that were seen do not come back after a reload');

  await p.click('#mebtn'); await p.click('#acctout'); await p.waitForSelector('#gsignin'); n = gc.loads; await pass(20);
  ok(gc.loads === n, 'after logging out the checks stop');
  await p.click('[data-login="u-noa"]'); await p.waitForSelector('#bell'); await p.click('#bell');
  ok(!(await p.locator('#updnow').count()) && await p.locator('#remclose').count() === 1, 'demo accounts keep the reminders panel as it was');
  ok(!errs.length, `no page errors${errs.length ? ': ' + errs.join(' | ') : ''}`);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
