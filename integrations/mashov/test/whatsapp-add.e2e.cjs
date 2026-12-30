// Adding WhatsApp groups (30.12), on a pretend phone: several at once, a near name, an invite link, "share → Aluma",
// the offers, the chat, and the class code (its QR is really decoded, if jsqr + pngjs are given in ALUMA_QR_MODULES).
// Usage: MASHOV_MOCK=1 node src/server.js & node test/whatsapp-add.e2e.cjs <screenshot dir>
const { chromium, devices } = require('playwright');
const dir = process.argv[2] || '/tmp', LINK = 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv';
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ ...devices['Pixel 7'] });
  await c.addInitScript(() => {
    window.__seen = ['משפחה', 'הורי כיתה ט׳2', 'כדורגל', 'מתמטיקה ט׳2', 'הורי כיתה ט׳3']; window.__groups = []; window.__http = []; window.__names = { AbCdEfGhIjKlMnOpQrStUv: 'אנגלית ט&#039;2' };
    let shared = localStorage.getItem('test-shared') || ''; localStorage.removeItem('test-shared'); let onShared = null;
    window.__share = t => { shared = t; onShared && onShared({}); };
    window.Capacitor = { isNativePlatform: () => true, Plugins: {
      CapacitorHttp: { get: async o => { window.__http.push(o.url); const n = window.__names[o.url.split('/').pop()]; return { status: 200, data: `<html><head><meta property="og:title" content="${n || 'WhatsApp Group Invite'}" /></head></html>` }; } },
      AlumaWhatsApp: { status: async () => ({ enabled: true, lastAny: Date.now(), enabledAt: Date.now() - 1000 }), setGroups: async o => { window.__groups = o.groups; }, seen: async () => ({ groups: window.__seen }), list: async () => ({ items: [] }),
        openSettings: async () => {}, clear: async () => {}, takeShared: async () => { const text = shared; shared = ''; return { text }; }, addListener: (n, f) => { if (n === 'shared') onShared = f; }, shareText: async o => { window.__out = o.text; } } } };
  });
  const p = await c.newPage(); const errs = [], ai = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  p.on('request', r => { if (/\/gemini\//.test(r.url()) && r.postData()) ai.push(r.postData()); });
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: null }) }));
  const login = async () => { await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin, #q'); if (await p.locator('#mlogin').count()) { await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo'); } };
  const groups = () => p.evaluate(() => window.__groups), chat = async () => { await p.evaluate(() => document.querySelector('.newchat, #newchat')?.click()); await p.waitForSelector('#q'); };
  const say = async t => { const n = await p.locator('.msg.ai:not(.thinking)').count(); await p.fill('#q', t); await p.press('#q', 'Enter'); await p.waitForFunction(k => document.querySelectorAll('.msg.ai:not(.thinking)').length > k && document.querySelector('.msg.ai:last-child .wadd, .msg.ai:last-child .sent'), n, { timeout: 8000 }).catch(async e => { await p.screenshot({ path: `${dir}/wa-add-fail.png` }); throw new Error(t + ' → ' + (await p.innerText('#chat')).slice(-400)); }); };
  const settings = async () => { await p.evaluate(() => { document.querySelector('#burger')?.click(); }); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="wa"]'); await p.waitForSelector('#wasave'); };

  // shared from WhatsApp while Aluma was closed and signed out: after the login it opens by itself
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.evaluate(t => localStorage.setItem('test-shared', t), `Follow this link to join my WhatsApp group: ${LINK}?mode=ac_t`);
  await login(); await p.waitForSelector('#waincoming .pick input', { timeout: 20000 });
  ok(await p.inputValue('#waincoming .pick input') === "אנגלית ט'2" && await p.isChecked('#waincoming .pick input'), 'share → Aluma: the settings page opens with the group\'s name from the link, ticked');
  ok(!(await groups()).length, 'nothing is added before the user confirms');
  ok((await p.evaluate(() => window.__http)).join() === LINK, 'only the invite page itself is asked');
  await p.screenshot({ path: `${dir}/wa-add-share.png` });
  await p.click('#waincoming [data-wadd]'); await p.waitForFunction(() => window.__groups.length === 1); ok(/נוספה הקבוצה/.test(await p.innerText('#waincoming')), 'added after "הוספה"');

  // the settings: several at once, search, a near name
  await p.waitForSelector('#wasave'); await p.waitForTimeout(500);
  ok(/קשורות לבית הספר/.test(await p.innerText('#walists')) && (await p.locator('#walists .wa-pick').first().innerText()).includes('הורי כיתה ט׳2'), 'school groups first');
  await p.fill('#waadd', 'כיתה'); ok(await p.locator('#walists .pick:visible').count() === 2, 'the field filters the list');
  await p.click('#waall'); await p.fill('#waadd', ''); ok(await p.locator('#walists input:checked').count() === 3, '"mark all shown" ticks only what is shown');
  await p.locator('#walists input[value="הורי כיתה ט׳3"]').uncheck(); await p.locator('#walists input[value="הורי כיתה ט׳2"]').uncheck();
  await p.fill('#waadd', 'הורי ט2'); await p.click('#waaddb'); await p.waitForSelector('#waaddbox [data-g]');
  ok(await p.locator('#waaddbox [data-g]').first().innerText() === 'הורי כיתה ט׳2' && !/ט׳3/.test(await p.innerText('#waaddbox')), 'a near name: "did you mean", never another class');
  await p.screenshot({ path: `${dir}/wa-add-settings.png`, fullPage: true });
  await p.locator('#waaddbox [data-g]').first().click(); await p.fill('#waadd', 'ועד ט2'); await p.click('#waaddb'); await p.waitForFunction(() => /ועד ט2/.test(document.querySelector('#walists').innerText));
  await p.click('#wasave'); await p.waitForTimeout(1500);
  ok(JSON.stringify((await groups()).slice().sort()) === JSON.stringify(["אנגלית ט'2", 'הורי כיתה ט׳2', 'ועד ט2'].sort()), 'one save for all of them; a group not seen yet is kept too');

  // the offers above the conversation
  await p.evaluate(() => { window.__seen = [...window.__seen, 'ועד הורים כיתה ט׳2']; }); await settings(); await chat(); await p.waitForSelector('.wa-offer');
  const o = await p.innerText('.wa-offer'); ok(/ביקשת לקרוא את "ועד ט2"/.test(o) && /ועד הורים כיתה ט׳2/.test(o), 'the waiting name: "is this the group?"'); ok(/מתמטיקה ט׳2/.test(o) && !/משפחה|כדורגל/.test(o), 'new school groups are offered, private ones never');
  await p.screenshot({ path: `${dir}/wa-add-offer.png` });
  await p.click('[data-myes]'); await p.waitForFunction(() => window.__groups.includes('ועד הורים כיתה ט׳2')); ok(!(await groups()).includes('ועד ט2'), '"yes" puts the real name in place of the typed one');
  await p.waitForSelector('[data-fno]'); await p.click('[data-fno]'); await p.waitForFunction(() => !document.querySelector('.wa-offer')); await settings(); await chat(); await p.waitForTimeout(500); ok(!(await p.locator('.wa-offer').count()), '"no, thanks" is remembered');

  // deleted from the suggestions (30.12): the delete screen, "לא להציע לי שוב"
  await p.evaluate(() => { window.__seen = [...window.__seen, 'ספורט ט׳2', 'ביולוגיה ט׳2']; }); await settings(); await chat(); await p.waitForSelector('[data-fdel]'); await p.click('[data-fdel]'); await p.waitForSelector('#wadel[open]');
  ok(await p.isChecked('#wadelno') && await p.locator('#wadel .wa-pick input:checked').count() === 2, 'the delete screen: the offered groups + "do not offer again"'); await p.screenshot({ path: `${dir}/wa-del.png` });
  await p.locator('#wadel .wa-pick input[value="ביולוגיה ט׳2"]').uncheck(); await p.click('#wadelgo'); await p.waitForFunction(() => !document.querySelector('#wadel[open]') && !/ספורט ט/.test(document.querySelector('.wa-offer').innerText));
  ok(/ביולוגיה/.test(await p.innerText('.wa-offer')), 'only the ticked group is deleted, the other is still offered');
  await p.click('[data-fdel]'); await p.uncheck('#wadelno'); await p.click('#wadelgo'); await p.waitForFunction(() => !document.querySelector('.wa-offer'));
  await settings(); ok(!/ספורט ט|ביולוגיה/.test(await p.innerText('#walists')), 'neither is in the settings\' list');
  await p.locator('#walists input:checked').first().waitFor(); const was = (await groups()).length; await p.click('#wadelb'); await p.waitForSelector('#wadel[open]');
  ok(await p.locator('#wadel .wa-pick input:checked').count() === 0 && await p.isDisabled('#wadelgo') && !(await p.locator('#wadel .wa-pick input').evaluateAll(l => l.map(i => i.value))).includes('הורי כיתה ט׳2'), 'from the settings: nothing is ticked in advance, a group that is read is not there'); await p.click('#wadelx');
  ok((await groups()).length === was, 'the groups Aluma reads did not change');
  await p.reload(); await p.waitForSelector('#mlogin, #q'); await login(); await p.waitForSelector('#q'); await p.evaluate(() => { window.__seen = [...window.__seen, 'ספורט ט׳2', 'ביולוגיה ט׳2']; }); await settings(); await p.waitForTimeout(500);
  ok(/ביולוגיה/.test(await p.innerText('#walists')) && !/ספורט ט/.test(await p.innerText('#walists')), 'opened again: only the one without "do not offer again" is back');
  await p.click('#waback'); await p.waitForFunction(() => /ספורט ט/.test(document.querySelector('#walists')?.innerText || '')); ok(true, 'the deleted groups can be brought back');
  await p.evaluate(() => localStorage.setItem('aluma-wa-nope|g-mashov-mock-student', JSON.stringify(['ספורט ט2', 'ביולוגיה ט2', 'ספורט ט׳2', 'ביולוגיה ט׳2']))); await chat();

  // the chat
  await say('תוסיפי את הקבוצה מתמטיקה'); const last = p.locator('.msg.ai').last();
  ok(/התכוונת ל/.test(await last.innerText()) && !(await groups()).includes('מתמטיקה ט׳2'), 'the chat finds the group and asks'); await p.screenshot({ path: `${dir}/wa-add-chat.png` });
  await last.locator('[data-wadd]').click(); await p.waitForFunction(() => window.__groups.includes('מתמטיקה ט׳2')); ok(/נוספה הקבוצה/.test(await last.innerText()), 'added from the chat');
  await p.evaluate(() => { window.__names.ZyXwVuTsRqPoNmLkJiHgFe = 'פיזיקה'; }); await say('תוסיפי https://chat.whatsapp.com/ZyXwVuTsRqPoNmLkJiHgFe'); ok(/פיזיקה/.test(await last.innerText()), 'a link in the chat');
  ok(!/ZyXwVu/.test(await p.innerText('#chat')) && !/ZyXwVu/.test(await p.evaluate(() => JSON.stringify({ ...localStorage }))), 'the invite link is not kept in the history');
  await say('תוסיפי https://chat.whatsapp.com/DeadDeadDeadDeadDeadDe'); ok(/לא הצלחתי לקרוא/.test(await last.innerText()) && await last.locator('.wadd-f input').count() === 1, 'a dead link: says so and asks for the name');
  await say('תוסיפי קבוצות'); ok(await last.locator('[data-more] input').count() >= 2, 'no name: the known groups to tick');
  ok(!ai.some(x => /מתמטיקה ט|ZyXwVu|פיזיקה/.test(x)), 'nothing of it went to the AI');

  // text that is not a group
  await p.evaluate(() => window.__share('https://example.com/some-article')); await p.waitForSelector('.toast.err'); ok(/לא מצאתי כאן קבוצת/.test(await p.innerText('.toast.err')), 'another link: a short explanation');

  // the class code
  await settings(); await p.click('#washare'); await p.waitForSelector('.wa-qr svg'); await p.locator('#washarebox').scrollIntoViewIfNeeded(); const png = await p.locator('.wa-qr svg').screenshot({ path: `${dir}/wa-add-qr.png` });
  await p.click('[data-send]'); const url = (await p.evaluate(() => window.__out)).match(/https:\S+/)[0], want = await groups();
  if (process.env.ALUMA_QR_MODULES) { const m = process.env.ALUMA_QR_MODULES, { PNG } = require(m + '/pngjs'), jsQR = require(m + '/jsqr'), i = PNG.sync.read(png); const r = jsQR(new Uint8ClampedArray(i.data), i.width, i.height); ok(r && r.data === url, 'the QR code reads as the same link'); }
  const pg = await c.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.goto('http://127.0.0.1:8790/aluma/groups.html' + new URL(url).hash); await pg.waitForSelector('#l li');
  ok(JSON.stringify(await pg.locator('#l li').allInnerTexts()) === JSON.stringify(want), 'the page of the link lists the names'); const href = await pg.getAttribute('#open', 'href'); ok(/^intent:\/\/groups\?d=.+#Intent;scheme=aluma;package=il\.aluma\.app;end$/.test(href), 'its button opens the app'); await pg.screenshot({ path: `${dir}/wa-add-page.png` }); await pg.close();
  await p.locator('#walists input:checked').first().uncheck(); await p.click('#wasave'); await p.waitForTimeout(1500); const less = (await groups()).length;
  await p.evaluate(h => window.__share(h.replace('intent:', 'aluma:').split('#Intent')[0]), href); await p.waitForSelector('#waincoming [data-wadd]');
  ok(/קבוצות ששיתפו איתך/.test(await p.innerText('#waincoming')), 'the app opens on the shared list'); await p.click('#waincoming [data-wadd]'); await p.waitForFunction(n => window.__groups.length === n, less + 1); ok(true, 'the missing group is added, the others stay');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
