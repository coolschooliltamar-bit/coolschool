// Five improvements, in the phone app's setting (Capacitor plugins as stand-ins):
//  6. new data from Mashov every 30 minutes while the app is open; no internet then → the banner, the data stays
//  7. a justification request approved with no internet waits (encrypted) and is sent once Mashov answers again
//  8. the fingerprint lock: turned on in the settings, asked when the app opens
//  9. "על איזה שיעור?": an update with no lesson is placed in one tap
// 11. the morning summary: on in the settings → the phone gets the time and the digest of the next days
// Usage: MASHOV_MOCK=1 node src/server.js &  node test/new-features.e2e.cjs [screenshot folder]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const OUT = process.argv[2] || '/tmp';
  const school = ![5, 6].includes(new Date().getDay());
  const c = await b.newContext({ viewport: { width: 412, height: 900 } });
  await c.addInitScript(() => {
    const K = k => 'vault:' + (k == null ? 'aluma-mashov-login' : k);
    window.alumaSecure = { available: async () => true, save: async (v, k) => { localStorage.setItem(K(k), String(v)); return true; },
      load: async k => localStorage.getItem(K(k)), clear: async k => { localStorage.removeItem(K(k)); return true; } };
    const at = Date.now() - 300e3; let g = [];
    window.__bio = { asked: 0, answers: JSON.parse(localStorage.getItem('test:bio') || '[]') };
    window.__morning = { set: null, digest: null, tested: 0 };
    window.Capacitor = { isNativePlatform: () => true, Plugins: {
      AlumaWhatsApp: {
        status: async () => ({ enabled: true, notify: true }), setGroups: async o => { g = o.groups; window.__groups = g; }, setDismissAll: async o => { window.__disAll = o.on; }, seen: async () => ({ groups: ['שכבה ט'] }),
        openSettings: async () => {}, openAppInfo: async () => {}, clear: async () => {},
        list: async () => ({ items: [{ id: 'u1', group: 'שכבה ט', from: 'חושן', text: 'היום השיעור בוטל', at }].filter(o => g.includes(o.group)) }),
        saveChosen: async () => {}, getChosen: async () => ({ groups: ['\u2063owner:g-mashov-mock-student', 'שכבה ט'] }), saveHints: async o => { window.__hints = JSON.parse(o.hints); }, setDismiss: async () => {},
        saveTrust: async () => {}, setContext: async () => {}, setAlerts: async () => {} },
      AlumaBio: {
        available: async () => ({ available: true, biometric: true }),
        unlock: async () => { window.__bio.asked++; const a = window.__bio.answers.shift(); localStorage.setItem('test:bio', JSON.stringify(window.__bio.answers)); return a || { ok: true }; } },
      AlumaMorning: {
        get: async () => ({ enabled: false, hour: 7, minute: 0 }), set: async o => { window.__morning.set = o; }, setDigest: async o => { window.__morning.digest = o; },
        test: async () => { window.__morning.tested++; return { ok: true }; }, clear: async () => { window.__morning.cleared = true; } },
    } };
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  let lives = 0; p.on('request', r => { if (/\/api\/mashov\/live$/.test(r.url())) lives++; });
  await p.route('**/gemini/**', r => r.abort());
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [], testGroups: [] } }) }));
  await p.clock.install();
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x');
  await p.locator('[name=keep]').check(); await p.locator('[name=ai]').uncheck(); await p.click('#mgo'); await p.waitForSelector('#q', { timeout: 15000 });
  await p.waitForTimeout(2000);
  const settings = async page => { await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); if (page) await p.click(`[data-spage="${page}"]`); await p.waitForTimeout(300); };
  // the WhatsApp group for 9
  await settings('wa'); await p.waitForTimeout(1200);
  const pick = p.locator('#wabody input[type=checkbox]').first(); if (await pick.count() && !(await pick.isChecked())) { await pick.check(); await p.waitForTimeout(300); }
  const save = p.locator('#wabody button', { hasText: /שמירה|לקרוא/ }).first(); if (await save.count()) await save.click().catch(() => {});
  await p.waitForTimeout(1500);
  // "לנקות את כל ההתראות של וואטסאפ": off by default, the phone is told when it is turned on
  await settings('wa'); await p.waitForTimeout(1200);
  const da = p.locator('#wadisall');
  ok(await da.count() === 1 && !(await da.isChecked()), 'settings → וואטסאפ: "לנקות את כל ההתראות של וואטסאפ" (off by default)');
  await da.check(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.__disAll) === true && await p.evaluate(() => localStorage.getItem('aluma-wa-dismiss-all')) === 'on', 'turned on: the phone removes every WhatsApp notification');
  await p.click('#spback').catch(() => {});

  // ---------- 9. "על איזה שיעור?" ----------
  if (!school) console.log('skip 9: no lessons today (weekend)');
  else {
    await p.click('#tophome').catch(() => {}); await p.waitForTimeout(300);
    await p.click('#schedbtn'); await p.waitForSelector('#schedbox:not([hidden]) .sched-l', { timeout: 6000 });
    const chips = p.locator('#schedbox .wa-pick [data-pick-i]');
    ok(await chips.count() >= 2 && /על איזה שיעור/.test(await p.locator('#schedbox .wa-pick').innerText()), `"היום השיעור בוטל": the panel asks which lesson (${await chips.count()} buttons)`);
    await p.locator('#schedbox').screenshot({ path: OUT + '/wa-pick.png' }).catch(() => {});
    const name = (await chips.nth(1).innerText()).replace(/\s+/g, ' ');
    const before = await p.locator('#schedbox .sched-x').count();
    await chips.nth(1).click(); await p.waitForTimeout(300);
    ok(await p.locator('#schedbox .sched-x').count() === before + 1 && await p.locator('#schedbox .sched-wa').count() === 0, `one tap on "${name}": that lesson gets the ✕, the question is gone`);
    const learned = await p.evaluate(() => window.__hints);
    ok(!learned || Object.keys(learned).some(k => /חושן/.test(k)), 'the sender is remembered (handed to the phone service) ' + JSON.stringify(learned));
    await p.click('#schedclose').catch(() => {});
  }

  // ---------- 11. the morning summary ----------
  await settings('morning');
  ok(/סיכום בוקר/.test(await p.locator('.spage').innerText()) && /גם כשאלומה סגורה/.test(await p.locator('.spage').innerText()), 'settings → התראות → סיכום בוקר: explained (also when Aluma is closed)');
  await p.locator('#mon').check(); await p.waitForTimeout(500);
  const ms = await p.evaluate(() => window.__morning);
  ok(ms.set && ms.set.enabled === true && ms.set.hour === 7 && ms.set.minute === 0, 'turned on: the phone gets 07:00 ' + JSON.stringify(ms.set));
  let days = {}; try { days = JSON.parse(ms.digest.days); } catch { /* none */ }
  const today = await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  ok(Object.keys(days).length >= 7 && days[today] && Array.isArray(days[today].lines) && (!school || days[today].lessons > 0), `and the digest of the next days (today: ${JSON.stringify(days[today] || null).slice(0, 120)})`);
  await p.fill('#mat', '06:45'); await p.locator('#mat').dispatchEvent('change'); await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__morning.set)).hour === 6 && (await p.evaluate(() => window.__morning.set)).minute === 45, 'the time can be changed (06:45)');
  await p.click('#mtest'); await p.waitForTimeout(500);
  ok(await p.evaluate(() => window.__morning.tested) === 1 && /נשלחה התראה לדוגמה/.test(await p.locator('#mmsg').innerText()), '"לשלוח דוגמה עכשיו" shows one');

  // ---------- 8. the fingerprint lock ----------
  await p.click('#spback'); await p.waitForTimeout(200);
  ok(await p.locator('#biolock').count() === 1, 'settings → פרטיות: "נעילה בטביעת אצבע"');
  await p.locator('#biolock').check(); await p.waitForTimeout(500);
  ok(await p.evaluate(() => window.__bio.asked) === 1 && await p.evaluate(() => localStorage.getItem('aluma-bio-lock')) === '1', 'turning it on asks for the finger once, then it is on');
  await p.evaluate(() => localStorage.setItem('test:bio', JSON.stringify([{ ok: false }])));   // the next opening: cancelled once
  await p.reload(); await p.waitForSelector('.lockscreen', { timeout: 10000 }); await p.waitForTimeout(800);
  ok(await p.locator('#q').count() === 0 && /אלומה נעולה/.test(await p.locator('.lockscreen').innerText()), 'the app opens locked: nothing of the account is shown');
  await p.screenshot({ path: OUT + '/lock.png' }).catch(() => {});
  await p.click('#unlockbtn'); await p.waitForSelector('#q', { timeout: 15000 });
  ok(await p.locator('.lockscreen').count() === 0, 'cancelled once, then "פתיחה" + the finger: in');
  await p.waitForTimeout(2500);

  // ---------- 6. new data every 30 minutes ----------
  const n0 = lives;
  await p.clock.fastForward('31:00'); await p.waitForTimeout(4000);
  ok(lives > n0, `after 30 minutes open: new data from Mashov (${lives - n0} request)`);
  // no internet at that moment: the data stays, the banner says so
  await p.route('**/api/mashov/live', r => r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'אין חיבור למשוב (fetch failed)' }) }));
  await p.route('**/api/mashov/login', r => r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'אין חיבור למשוב (fetch failed)' }) }));
  await p.route('**/api/mashov/justify', r => r.abort());
  await p.clock.fastForward('31:00'); await p.waitForSelector('.offbar:not(.sync)', { timeout: 15000 }).catch(() => {});
  ok(/אין אינטרנט/.test(await p.locator('.offbar').innerText().catch(() => '')) && await p.locator('#q').count() === 1, 'no internet at the next refresh: the banner, the app and its data stay');

  // ---------- 7. a justification request with no internet ----------
  await p.fill('#q', 'תבקשי הצדקה על החיסורים בגלל שהייתי חולה'); await p.press('#q', 'Enter'); await p.waitForTimeout(2500);
  const card = p.locator('.card.justify').last();
  if (!(await card.count())) ok(false, 'the justification card (from the saved copy)');
  else {
    await card.locator('.jev input').first().check().catch(() => {});
    await card.locator('.jreason').selectOption({ index: 1 }).catch(() => {});
    await card.locator('[data-jgo]').click(); await p.waitForTimeout(300);
    await card.locator('[data-jsend]').click(); await p.waitForTimeout(1500);
    const txt = await card.innerText();
    ok(/ממתינה לאינטרנט/.test(txt) && /תישלח|יישלחו/.test(txt), 'approved with no internet: "ממתינה לאינטרנט – תישלח לבד"');
    const q = await p.evaluate(() => localStorage.getItem('aluma-mashov-justify-queue') || '');
    ok(/"ct":"/.test(q) && !/חולה|מחלה/.test(q), 'kept on the device, encrypted');
    // the internet is back: sent by itself, with a message
    await p.unroute('**/api/mashov/live'); await p.unroute('**/api/mashov/login'); await p.unroute('**/api/mashov/justify');
    await p.clock.fastForward('00:31'); await p.waitForSelector('.toast', { timeout: 20000 }).catch(() => {});
    const t = await p.locator('.toast').first().innerText().catch(() => '');
    ok(/נשלחה ונקלטו במשוב|נשלחו ונקלטו במשוב/.test(t), 'the internet is back: sent to Mashov by itself – ' + JSON.stringify(t));
    ok(!(await p.evaluate(() => localStorage.getItem('aluma-mashov-justify-queue'))), 'and nothing waits any more');
    ok(await p.locator('.offbar').count() === 0, 'the banner is gone');
    await p.screenshot({ path: OUT + '/justify-sent.png' }).catch(() => {});
  }

  // logout turns the lock and the morning summary off (another account may log in on this phone)
  await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('#acctout');
  await p.waitForSelector('#mlogin', { timeout: 10000 }).catch(() => {});
  ok(JSON.stringify(await p.evaluate(() => window.__groups)) === JSON.stringify(['שכבה ט']), 'logout: the phone keeps reading my groups, so the messages are there at the next login ' + JSON.stringify(await p.evaluate(() => window.__groups)));
  ok(await p.evaluate(() => !localStorage.getItem('aluma-bio-lock') && !localStorage.getItem('aluma-morning') && window.__morning.cleared === true), 'logout: the lock and the morning summary are off, the digest deleted');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
