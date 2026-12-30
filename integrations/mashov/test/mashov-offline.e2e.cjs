// No internet: the saved Mashov login is kept (only Mashov saying no deletes it), the app opens with the last copy of
// the data (7 days at most) and only the fast engine answers; when the internet is back it connects by itself.
// Usage: MASHOV_MOCK=1 node src/server.js &  node test/mashov-offline.e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ viewport: { width: 412, height: 900 } });
  // the apps' encrypted storage (Windows / Android) – here a stand-in kept in localStorage, so it survives reloads
  await c.addInitScript(() => {
    const K = k => 'vault:' + (k == null ? 'aluma-mashov-login' : k);
    window.alumaSecure = { available: async () => true, save: async (v, k) => { localStorage.setItem(K(k), String(v)); return true; },
      load: async k => localStorage.getItem(K(k)), clear: async k => { localStorage.removeItem(K(k)); return true; } };
    // the phone's WhatsApp notifications (read only) – no messages, just so the app counts as the phone app
    window.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaWhatsApp: {
      status: async () => ({ enabled: true, notify: true }), setGroups: async () => {}, seen: async () => ({ groups: [] }), openSettings: async () => {}, openAppInfo: async () => {}, clear: async () => {},
      list: async () => ({ items: [] }), saveChosen: async () => {}, getChosen: async () => ({ groups: [] }), saveHints: async () => {}, setDismiss: async () => {},
      saveTrust: async () => {}, setContext: async () => {}, setAlerts: async () => {} } } };
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/**', r => r.abort());
  let serverUp = true;                                 // the admin gave this account a test group (known while online)
  await p.route('**/gemini/roles/me', r => serverUp ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [], testGroups: ['קבוצת בדיקה'] } }) }) : r.abort());
  const vault = k => p.evaluate(k => localStorage.getItem('vault:' + k), k);
  const down = async (why = 'net') => {                // the internet is gone (or Mashov says no)
    serverUp = why !== 'net';
    const fail = why === 'net' ? { status: 502, body: JSON.stringify({ error: 'אין חיבור למשוב (fetch failed)' }) } : { status: 401, body: JSON.stringify({ error: 'שם משתמש, סיסמה או סמל מוסד שגויים' }) };
    await p.route('**/api/mashov/status', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"loggedIn":false}' }));
    for (const u of ['**/api/mashov/login', '**/api/mashov/live']) await p.route(u, r => r.fulfill({ contentType: 'application/json', ...fail }));
  };
  const up = async () => { serverUp = true; for (const u of ['**/api/mashov/status', '**/api/mashov/login', '**/api/mashov/live']) await p.unroute(u); };

  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin, #q');
  if (await p.locator('#q').count()) { await p.click('#burger').catch(() => {}); }
  await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x');
  await p.locator('[name=keep]').check(); await p.click('#mgo'); await p.waitForSelector('#q');
  ok(!!(await vault('aluma-mashov-login')) && (await vault('aluma-mashov-keep')) === '1', 'login with "stay signed in": the login is kept (encrypted storage)');
  const box = await p.evaluate(() => localStorage.getItem('aluma-mashov-snap-data')) || '';
  ok((await vault('aluma-mashov-snap') || '').length === 44 && /"ct":"/.test(box), 'a copy of the data is kept: encrypted, its key in the encrypted storage');
  ok(!/000000018|ממוצע|grades|profile/.test(box), 'the copy is unreadable without the key (no names, no grades in it)');

  // 0. a slow mobile network: the login is quick, but loading all the data takes 13 s → still online, a new copy
  const before = await p.evaluate(() => localStorage.getItem('aluma-mashov-snap-data'));
  await p.route('**/api/mashov/status', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"loggedIn":false}' }));
  await p.route('**/api/mashov/live', async r => { await new Promise(x => setTimeout(x, 13000)); r.continue(); });
  let t0 = Date.now(); await p.reload(); await p.waitForSelector('#q, .offline-screen', { timeout: 60000 });
  ok(Date.now() - t0 < 5000 && /מעדכנת ממשוב/.test(await p.locator('.offbar.sync').innerText().catch(() => '')), `opens at once with the saved copy, "מעדכנת ממשוב…" (${Date.now() - t0} ms)`);
  await p.fill('#q', 'טיוטה שהתחלתי');
  await p.waitForSelector('.offbar', { state: 'detached', timeout: 40000 }).catch(() => {});
  ok(await p.locator('.offbar').count() === 0, 'slow data (13 s) after a quick login: updated in the background – no "אין אינטרנט" banner');
  ok(await p.inputValue('#q') === 'טיוטה שהתחלתי', 'what the user started typing is still there after the update'); await p.fill('#q', '');
  ok((await p.evaluate(() => localStorage.getItem('aluma-mashov-snap-data'))) !== before, 'and the copy was updated');
  await p.unroute('**/api/mashov/live'); await p.unroute('**/api/mashov/status');

  // 1. no internet when the app opens
  await down(); await p.reload(); await p.waitForSelector('#q, .offline-screen'); await p.waitForSelector('.offbar:not(.sync)', { timeout: 15000 }).catch(() => {});
  ok(await p.locator('#q').count() === 1, 'no internet: the app opens – no login screen');
  ok(/אין אינטרנט/.test(await p.locator('.offbar').innerText().catch(() => '')), 'with the banner "אין אינטרנט – המידע ממשוב מעודכן ל…"');
  ok(!!(await vault('aluma-mashov-login')), 'the saved login was NOT deleted');
  await p.fill('#q', 'מה הציונים שלי?'); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);
  const last = await p.locator('.msg').last().innerText();
  ok(/ציון|ממוצע|\d{2}/.test(last), 'the fast engine answers from the saved copy ' + JSON.stringify(last.slice(0, 80)));
  await p.fill('#q', 'הודעות וואטסאפ'); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);
  const wa = await p.locator('.msg').last().innerText();
  ok(!/לא זיהיתי את מספר תעודת הזהות|עוד אין לי גישה/.test(wa) && /קבוצת בדיקה/.test(wa), 'WhatsApp with no internet: the access known on this device (no "לא זיהיתי ת.ז.") ' + JSON.stringify(wa.slice(0, 90)));
  await p.fill('#q', 'תכתבי לי שיר על החורף'); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);
  ok(/אין אינטרנט, אז Gemini לא זמין/.test(await p.locator('.msg').last().innerText()), 'a question for Gemini: says there is no internet');

  // 1b. a network that does not answer at all (data off, Wi-Fi without internet): Mashov's request hangs
  await up();
  await p.route('**/api/mashov/status', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"loggedIn":false}' }));
  await p.route('**/api/mashov/login', () => {});          // never answers
  t0 = Date.now(); await p.reload(); await p.waitForSelector('#q, .offline-screen, #mlogin', { timeout: 30000 });
  const opened = Date.now() - t0; await p.waitForSelector('.offbar:not(.sync)', { timeout: 20000 }).catch(() => {});
  ok(opened < 5000 && await p.locator('.offbar:not(.sync)').count() === 1 && Date.now() - t0 < 16000, `a request that hangs: the app still opens with the saved copy (${Math.round((Date.now() - t0) / 1000)}s)`);
  await p.unroute('**/api/mashov/login'); await p.unroute('**/api/mashov/status');
  // and while the app is in that state, asking a question tries to connect again right away
  await p.fill('#q', 'מה יש לי מחר?'); await p.keyboard.press('Enter'); await p.waitForTimeout(5000);
  ok(await p.locator('.offbar').count() === 0 || await p.evaluate(() => !document.querySelector('.offbar')), 'a question in offline mode: connects again at once (Gemini back)');
  await down(); await p.reload(); await p.waitForSelector('.offbar:not(.sync)', { timeout: 20000 });   // offline again for the next step
  // 2. the internet is back → connects by itself, no typing
  await up(); await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(3000);
  ok(await p.locator('.offbar').count() === 0 && await p.locator('#q').count() === 1, 'internet back: connected by itself, the banner is gone');

  // 3. a copy older than 7 days is not shown – but the login stays
  await p.clock.setFixedTime(new Date(Date.now() + 8 * 864e5));   // 8 days later
  await down(); await p.reload(); await p.waitForSelector('#q, .offline-screen, #mlogin');
  const t = await p.locator('body').innerText();
  ok(await p.locator('.offline-screen').count() === 1 && /ישן מ־7 ימים/.test(t) && await p.locator('#mlogin').count() === 0, 'a copy 8 days old: "אין חיבור לאינטרנט", the old data is not shown');
  ok(!!(await vault('aluma-mashov-login')), 'and the saved login is still kept');
  await p.clock.setFixedTime(new Date());
  await up(); await p.click('#offretry'); await p.waitForSelector('#q');
  ok(await p.locator('.offbar').count() === 0, '"לנסות שוב" with internet: straight in');

  // 4. Mashov says no (the password changed) → only then the saved login is deleted
  await down('auth'); await p.reload(); await p.waitForSelector('#mlogin', { timeout: 20000 }).catch(() => {});
  ok(await p.locator('#mlogin').count() === 1 && /התחברו שוב/.test(await p.locator('#mmsg').innerText()), 'wrong password: the login screen, with a note');
  ok(!(await vault('aluma-mashov-login')), 'and the saved login was deleted');
  await up();

  // 5. logout deletes the copy too
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x');
  await p.locator('[name=keep]').check(); await p.click('#mgo'); await p.waitForSelector('#q');
  ok(!!(await vault('aluma-mashov-snap')) && !!(await p.evaluate(() => localStorage.getItem('aluma-mashov-snap-data'))), 'logged in again: a copy');
  await p.click('#burger'); await p.click('#mebtn'); await p.click('#acctout'); await p.waitForSelector('#mlogin');
  ok(!(await vault('aluma-mashov-snap')) && !(await p.evaluate(() => localStorage.getItem('aluma-mashov-snap-data'))) && !(await vault('aluma-mashov-login')) && !(await vault('aluma-mashov-keep')), 'logout: the login, the mark, the copy and its key are all deleted');

  // 6. without "stay signed in": nothing is kept
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x');
  await p.click('#mgo'); await p.waitForSelector('#q');
  ok(!(await vault('aluma-mashov-snap')) && !(await p.evaluate(() => localStorage.getItem('aluma-mashov-snap-data'))) && !(await vault('aluma-mashov-login')), 'not "stay signed in": no login and no copy on the device');

  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
