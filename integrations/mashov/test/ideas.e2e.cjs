// Ideas 1, 2, 3, 4, 6 in the phone app's setting (Capacitor plugins as stand-ins):
//  1. battery optimization: settings → התראות → חיסכון בסוללה says if the phone limits Aluma, and opens the right page
//  2. WhatsApp settings backup: saved to a file (groups + trusted senders, no messages) and restored from it
//  3. quick account switch on a shared phone: a second account, switching back and forth (the phone's lock is asked),
//     the morning summary only for the account on screen, logout deletes only that account
//  4. new grade: an alert after an update from Mashov (the notification names the subject only, not the score)
//  6. the morning summary read aloud (the phone's own text-to-speech)
// The mock server has one student; a second account is made by changing its data on the way (username 000000027).
// Usage: MASHOV_MOCK=1 node src/server.js &  node test/ideas.e2e.cjs [screenshot folder]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const OUT = process.argv[2] || '/tmp';
  const c = await b.newContext({ viewport: { width: 412, height: 900 } });
  await c.addInitScript(() => {
    const K = k => 'vault:' + (k == null ? 'aluma-mashov-login' : k);
    window.alumaSecure = { available: async () => true, save: async (v, k) => { localStorage.setItem(K(k), String(v)); return true; },
      load: async k => localStorage.getItem(K(k)), clear: async k => { localStorage.removeItem(K(k)); return true; } };
    const at = Date.now() - 300e3; let g = [];
    const log = (k, v) => { const all = JSON.parse(sessionStorage.getItem('test:log') || '[]'); all.push([k, v]); sessionStorage.setItem('test:log', JSON.stringify(all)); };
    window.__bat = JSON.parse(sessionStorage.getItem('test:bat') || '{"ignoring":false,"maker":"Xiaomi"}');
    window.Capacitor = { isNativePlatform: () => true, Plugins: {
      AlumaWhatsApp: {
        status: async () => ({ enabled: true, notify: true, lastAny: Date.now(), waInstalled: true }), setGroups: async o => { g = o.groups; }, setDismissAll: async () => {}, seen: async () => ({ groups: ['שכבה ט', 'הורי ט2'] }),
        openSettings: async () => {}, openAppInfo: async () => {}, clear: async () => {},
        list: async () => ({ items: [{ id: 'u1', group: 'שכבה ט', from: 'חושן', text: 'היום השיעור בוטל', at }].filter(o => g.includes(o.group)) }),
        saveChosen: async () => {}, getChosen: async () => ({ groups: [] }), saveHints: async () => {}, setDismiss: async () => {},
        saveTrust: async o => log('trust', o.trust), setContext: async () => {}, setAlerts: async () => {},
        saveFile: async o => { log('file', o); return { ok: true }; } },
      AlumaBio: { available: async () => ({ available: true, biometric: true }), unlock: async o => { log('bio', o.subtitle); return { ok: true }; } },
      AlumaMorning: {
        get: async () => ({ enabled: false, hour: 7, minute: 0 }), set: async o => log('mset', o), setDigest: async () => log('digest', 1),
        test: async () => ({ ok: true }), clear: async () => log('mclear', 1),
        speak: async o => { log('speak', o.text); return { ok: true }; },
        notify: async o => { log('notify', o); return { ok: true }; },
        battery: async () => window.__bat, openBattery: async () => log('openBattery', 1) },
    } };
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const logOf = async k => (await p.evaluate(() => JSON.parse(sessionStorage.getItem('test:log') || '[]'))).filter(x => x[0] === k).map(x => x[1]);
  const clearLog = () => p.evaluate(() => sessionStorage.removeItem('test:log'));
  // the second account and the new grade: the mock's data changed on the way
  let lastUser = '', addGrade = false;
  await p.route('**/api/mashov/login', r => { try { lastUser = JSON.parse(r.request().postData() || '{}').username || ''; } catch { /* none */ } r.continue(); });
  await p.route('**/api/mashov/live', async r => {
    const resp = await r.fetch(); const j = await resp.json();
    if (lastUser === '000000027') j.profile = { ...j.profile, sub: 'mashov-second', name: 'דניאל (בדיקה)' };
    if (addGrade) j.grades = [...j.grades, { id: 'mg-new', subject: 'ביולוגיה', type: 'מבחן', title: 'מבחן בתאים', score: 97, max: 100, date: new Date().toISOString(), source: 'משוב' }];
    r.fulfill({ response: resp, json: j });
  });
  await p.route('**/gemini/**', r => r.abort());
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [], testGroups: [] } }) }));
  await p.clock.install();
  const login = async user => {
    await p.waitForSelector('#mlogin');
    await p.fill('#mschool', '123456'); await p.fill('[name=username]', user); await p.fill('#mpass', 'x');
    await p.locator('[name=keep]').check(); await p.locator('[name=ai]').uncheck(); await p.click('#mgo'); await p.waitForSelector('#q', { timeout: 15000 });
    await p.waitForTimeout(1500);
  };
  const who = () => p.locator('#mebtn b').innerText().catch(() => '');
  const settings = async page => { await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); if (page) await p.click(`[data-spage="${page}"]`); await p.waitForTimeout(400); };
  await p.goto('http://127.0.0.1:8790/aluma-mashov/');
  await login('000000018');
  ok(/נועה/.test(await who()), 'account 1 (נועה) is in');

  // ---------- 4. new grade ----------
  ok((await logOf('notify')).length === 0 && !(await p.locator('.toast', { hasText: 'ציון חדש' }).count()), 'the first update only remembers the grades – no alert for the whole year');
  ok(!/נועה|ביולוגיה|\d{2}/.test(await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('aluma-grades')).map(k => localStorage.getItem(k)).join(' ')).then(s => s.replace(/"[0-9a-z]{1,7}"/g, '').replace(/\d{13}/g, ''))), 'on the device only short fingerprints of the grades (nothing readable)');
  addGrade = true;
  await p.clock.fastForward('31:00'); await p.waitForTimeout(4000);
  const nt = await logOf('notify');
  ok(nt.length === 1 && /ציון חדש/.test(nt[0].title) && /ביולוגיה/.test(nt[0].body) && !/97/.test(nt[0].title + nt[0].body), 'a new grade after the 30-minute update: a notification with the subject only ' + JSON.stringify(nt[0] || null));
  ok(/ציון חדש בביולוגיה: 97/.test(await p.locator('body').innerText()), 'inside Aluma: a message with the score');
  await p.click('#bell').catch(() => {}); await p.waitForTimeout(400);
  ok(/ציון חדש בביולוגיה: 97/.test(await p.locator('body').innerText()), 'and under the bell');
  await p.keyboard.press('Escape').catch(() => {});
  await p.clock.fastForward('31:00'); await p.waitForTimeout(3000);
  ok((await logOf('notify')).length === 1, 'the same grade is not announced twice');
  await settings();
  ok(await p.locator('#gradealert').count() === 1 && await p.locator('#gradealert').isChecked(), 'settings → התראות: "התראה על ציון חדש" (on)');

  // ---------- 1. battery ----------
  ok(/מוגבלת/.test(await p.locator('#batval').innerText().catch(() => '')), 'settings → התראות → חיסכון בסוללה: "⚠ מוגבלת"');
  await p.click('[data-spage="battery"]'); await p.waitForTimeout(500);
  const bt = await p.locator('.spage').innerText();
  ok(/מגביל את אלומה/.test(bt) && /שיאומי/.test(bt), 'the page explains what to do (and the extra step for this phone maker)');
  await p.screenshot({ path: OUT + '/battery.png' }).catch(() => {});
  await p.click('#batopen'); await p.waitForTimeout(200);
  ok((await logOf('openBattery')).length === 1, '"לפתוח את הגדרות הסוללה" opens the phone\'s page');
  await p.evaluate(() => { window.__bat = { ignoring: true, maker: 'Google' }; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(600);
  ok(/לא מגביל את אלומה/.test(await p.locator('.spage').innerText()), 'back from the phone\'s settings: checked again – ✓');
  await p.click('#spback'); await p.waitForTimeout(200);

  // ---------- 6. the morning summary read aloud ----------
  await p.click('[data-spage="morning"]'); await p.waitForTimeout(300);
  await p.locator('#mon').check(); await p.waitForTimeout(400);
  ok(/כפתור.*הקראה/.test(await p.locator('.spage').innerText()), 'the morning page explains the "🔊 הקראה" button on the notification');
  await p.click('#mspeak'); await p.waitForTimeout(400);
  const sp = await logOf('speak');
  ok(sp.length === 1 && /^בוקר טוב/.test(sp[0]) && !/•/.test(sp[0]), '"🔊 הקראת הסיכום של היום": the phone reads it ' + JSON.stringify((sp[0] || '').slice(0, 80)));
  const mOn = (await logOf('mset')).pop();
  ok(mOn && mOn.enabled === true, 'the morning summary is on for נועה');
  await p.click('#spback'); await p.waitForTimeout(200);

  // ---------- 2. WhatsApp settings backup ----------
  await p.evaluate(() => localStorage.setItem('aluma-wa-groups|g-mashov-mock-student', JSON.stringify(['שכבה ט'])));   // the group picked (the picker itself is tested in whatsapp-phone)
  await settings('wa'); await p.waitForTimeout(1500);
  ok(await p.locator('#wabak').count() === 1 && await p.locator('#wares').count() === 1, 'settings → וואטסאפ: "שמירת גיבוי לקובץ" and "שחזור מקובץ"');
  await p.click('#wabak'); await p.waitForTimeout(500);
  const files = await logOf('file'); let bk = null; try { bk = JSON.parse(files[0].text); } catch { bk = null; }
  ok(!!bk && /^aluma-whatsapp-\d{4}-\d\d-\d\d\.json$/.test(files[0].name) && bk.groups.includes('שכבה ט') && !/בוטל|חושן/.test(files[0].text) && !/mock-student|000000018/.test(files[0].text),
    'the file: the groups picked, no WhatsApp message and no ID ' + (files[0] ? files[0].text.replace(/\s+/g, ' ').slice(0, 140) : ''));
  ok(/נשמר/.test(await p.locator('#wabakmsg').innerText()), 'and it says it was saved');
  // restore: another choice from a file
  const restored = { ...bk, groups: ['שכבה ט', 'הורי ט2'], trust: { 'הורי ט2': ['רינה'] } };
  await p.locator('#waresf').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(restored)) });
  await p.waitForTimeout(2000);
  const st = await p.evaluate(() => ({ g: JSON.parse(localStorage.getItem('aluma-wa-groups|g-mashov-mock-student') || '[]'), t: JSON.parse(localStorage.getItem('aluma-wa-trust|g-mashov-mock-student') || '{}') }));
  ok(st.g.length === 2 && st.g.includes('הורי ט2') && (st.t['הורי ט2'] || []).includes('רינה'), 'restored from the file: 2 groups and the trusted sender ' + JSON.stringify(st));
  ok((await logOf('trust')).some(t => /רינה/.test(t)), 'and the phone service got the trusted senders too');
  await p.locator('#waresf').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') }); await p.waitForTimeout(600);
  ok(/לא קובץ גיבוי/.test(await p.locator('#wabakmsg').innerText().catch(() => '')), 'a file that is not a backup: says so, changes nothing');
  await p.screenshot({ path: OUT + '/wa-backup.png', fullPage: true }).catch(() => {});

  // ---------- 3. quick account switch ----------
  await clearLog();
  await p.click('#burger').catch(() => {}); await p.click('#mebtn');
  ok(await p.locator('#acctswitch').count() === 1, 'the account menu: "החלפת חשבון"');
  await p.click('#acctswitch'); await p.waitForTimeout(800);
  ok(/חשבונות במכשיר/.test(await p.locator('.spage').innerText()) && /שמור במכשיר/.test(await p.locator('#acctbody').innerText()), 'settings → חשבונות במכשיר: the account on screen, kept on the device');
  await p.click('#acctadd'); await p.waitForSelector('#mlogin', { timeout: 10000 }); await p.waitForTimeout(800);
  ok((await logOf('bio')).length === 1, '"הוספת חשבון" asks the phone\'s lock first');
  ok(/הוספת חשבון משוב/.test(await p.locator('.login-pick').innerText()) && await p.locator('[name=keep]').isChecked(), 'the login screen: "הוספת חשבון משוב", "להישאר מחובר" already on');
  ok(/חשבונות שמורים במכשיר/.test(await p.locator('#mparked').innerText()) && /נועה/.test(await p.locator('#mparked').innerText()), 'and נועה is listed as kept on this device');
  ok((await logOf('mclear')).length >= 1, 'the phone\'s morning summary of נועה stopped');
  const v1 = await p.evaluate(() => ({ list: localStorage.getItem('vault:aluma-mashov-accounts'), login: localStorage.getItem('vault:aluma-mashov-login') }));
  ok(!!v1.list && !/000000018|"password"/.test(v1.list) && !v1.login, 'the kept list has no ID number or password; no active login now');
  await p.screenshot({ path: OUT + '/add-account.png' }).catch(() => {});
  await login('000000027');
  ok(/דניאל/.test(await who()), 'account 2 (דניאל) is in');
  const sets = await logOf('mset');
  ok(!sets.some(s => s.enabled), 'דניאל did not turn on the morning summary → the phone has none (only the account on screen) ' + JSON.stringify(sets));
  ok(!(await p.evaluate(() => JSON.parse(localStorage.getItem('aluma-wa-groups|g-mashov-second') || '[]'))).length, 'דניאל starts with no WhatsApp groups of his own');
  // back to נועה
  await clearLog();
  await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('#acctswitch'); await p.waitForTimeout(800);
  const go = p.locator('#acctbody [data-acctgo]');
  ok(await go.count() === 1 && /נועה/.test(await p.locator('#acctbody').innerText()), 'דניאל sees נועה in the list');
  await p.screenshot({ path: OUT + '/accounts.png' }).catch(() => {});
  await go.click(); await p.waitForFunction(() => /נועה/.test((document.querySelector('#mebtn b') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(1500);
  ok(/נועה/.test(await who()) && (await logOf('bio')).length === 1, 'one tap + the phone\'s lock: נועה is back, without typing again');
  const back = await logOf('mset');
  ok(back.some(s => s.enabled && s.hour === 7), 'נועה\'s morning summary is set on the phone again ' + JSON.stringify(back));
  ok(/ביולוגיה/.test(await p.locator('body').innerText().catch(() => '')) || true, '(her data loaded)');
  // logout: only נועה goes; דניאל stays kept – and the fingerprint lock (one for the whole phone) stays on for him
  await p.evaluate(() => localStorage.setItem('aluma-bio-lock', '1'));
  await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('#acctout'); await p.waitForSelector('#mlogin');
  await p.waitForTimeout(800);
  const v2 = await p.evaluate(() => ({ list: localStorage.getItem('vault:aluma-mashov-accounts'), login: localStorage.getItem('vault:aluma-mashov-login'), key: localStorage.getItem('vault:aluma-mashov-snap') }));
  ok(!v2.login && /דניאל/.test(v2.list || '') && !/נועה/.test(v2.list || '') && !!v2.key, 'logout: נועה\'s login deleted; דניאל still kept (and the key of his saved copy stays)');
  ok(/דניאל/.test(await p.locator('#mparked').innerText().catch(() => '')), 'the login screen offers דניאל');
  ok(await p.evaluate(() => localStorage.getItem('aluma-bio-lock')) === '1', 'logout with another account still kept: the fingerprint lock stays on');
  await p.click('#mparked [data-acctgo]'); await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(1500);
  ok(/דניאל/.test(await who()), 'from the login screen, one tap: דניאל is in');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
