// Shahaf's APP notifications on the phone (27.12, the user's choice – most students use the Shahaf app with the Ministry's
// login, which Aluma cannot use): settings → משוב → "לקרוא את ההתראות של אפליקציית שחף". A fake Android plugin plays the
// phone: notification access, and two notes the Shahaf app showed. They are understood like the WhatsApp updates
// (on the phone, never an AI) and labelled "שחף". Usage: MASHOV_MOCK=1 node src/server.js & node test/shahaf-notes.e2e.cjs
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ ...devices['Pixel 7'] });
  await c.addInitScript(() => {
    let enabled = false, on = false; const at = Date.now() - 600e3;
    window.__shOn = []; window.__opened = 0;
    window.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaWhatsApp: {
      status: async () => ({ enabled }), setGroups: async () => {}, seen: async () => ({ groups: [] }), list: async () => ({ items: [] }),
      openSettings: async () => { window.__opened++; setTimeout(() => { enabled = true; }, 300); }, openAppInfo: async () => {}, clear: async () => {},
      setContext: async () => {}, setAlerts: async () => {}, setHwAlerts: async () => {}, setDismiss: async () => {}, setDismissAll: async () => {}, getChosen: async () => ({}), saveChosen: async () => {},
      setShahafNotes: async o => { on = !!o.on; window.__shOn.push(on); return { on, enabled }; },
      shahafNotes: async () => ({ on, enabled, items: on && enabled ? [
        { id: 'n1', title: 'שינויים במערכת', text: 'מחר השיעור הראשון בוטל', at },
        { id: 'n2', title: 'שחף', text: 'הודעה חדשה מבית הספר', at } ] : [] }),
    } } };
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  let gem = 0; await p.route('**/gemini/v1beta/**', r => { gem++; r.abort(); });
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [] } }) }));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo');
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(1000);
  const settings = async () => { await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="mashov"]'); await p.waitForSelector('#mrefresh'); };
  await settings();
  ok(await p.locator('#shnotes').count() === 1 && !(await p.locator('#shnotes').isChecked()), 'settings → משוב: "לקרוא את ההתראות של אפליקציית שחף" (off by default)');
  // 1st time: no notification access yet → Android's page opens
  await p.locator('label:has(#shnotes)').click(); await p.waitForTimeout(1800);
  ok(/גישה להתראות/.test(await p.innerText('#shnmsg')) && await p.evaluate(() => window.__opened) === 1, 'no notification access: says so and opens the phone\'s settings');
  // back in Aluma (access given): turn it on again
  await p.locator('label:has(#shnotes)').click(); await p.waitForTimeout(300); await p.locator('label:has(#shnotes)').click(); await p.waitForTimeout(1500);
  ok(/מעכשיו אלומה קוראת את ההתראות של אפליקציית שחף/.test(await p.innerText('#shnmsg')), 'with access: on, with a clear note');
  await p.locator('#view').screenshot({ path: (process.argv[2] || '/tmp') + '/shahaf-notes.png' });
  // the chat: "מה יש לי מחר?" shows the Shahaf change under the timetable; the other note (no change) is not an alert
  await p.evaluate(() => document.querySelector('#newchat')?.click()); await p.waitForSelector('#q');
  await p.fill('#q', 'מה יש לי מחר?'); await p.press('#q', 'Enter'); await p.waitForTimeout(2500);
  const a = await p.locator('.msg.ai').last().innerText();
  const weekend = /אין לימודים|שבת|שישי/.test(a);
  ok(weekend || (/עדכון משחף/.test(a) && /אפליקציית שחף/.test(a)), 'the change from the Shahaf app is under tomorrow\'s timetable, labelled שחף' + (weekend ? ' (skipped: no lessons tomorrow)' : ''));
  ok(!/הודעה חדשה מבית הספר/.test(a), 'a note that is not a change is not shown as one');
  await p.fill('#q', 'את מחוברת לשחף?'); await p.press('#q', 'Enter'); await p.waitForTimeout(1500);
  ok(/קוראת את ההתראות של אפליקציית שחף/.test(await p.locator('.msg.ai').last().innerText()), '"את מחוברת לשחף?" – says it reads the Shahaf app\'s notifications');
  ok(gem === 0, 'nothing went to Gemini');
  // turning it off deletes what was kept
  await settings(); await p.locator('label:has(#shnotes)').click(); await p.waitForTimeout(800);
  ok(/נמחק/.test(await p.innerText('#shnmsg')) && (await p.evaluate(() => window.__shOn)).slice(-1)[0] === false, 'off: the phone is told, what was kept is deleted');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
