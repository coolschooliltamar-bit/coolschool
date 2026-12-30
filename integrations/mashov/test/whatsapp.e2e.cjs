// WhatsApp in Aluma (Mashov mode, fake app bridge + mocked server): an account the admin allowed links with a code,
// the updates of the approved groups appear as messages and in "שינויים במערכת". Usage: MASHOV_MOCK=1 node src/server.js & node test/whatsapp.e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ viewport: { width: 1200, height: 900 } });
  await c.addInitScript(() => {
    let state = 'off'; const at = new Date(Date.now() - 3600e3).toISOString();
    window.alumaWhatsApp = {
      groups: async () => (state === 'connected' ? ['הורי ט׳2', 'חברים'] : []), setGroups: async g => { window.__waGroups = g; return { state }; },
      start: async (phone, groups) => { window.__waStart = { phone, groups }; state = 'pairing'; setTimeout(() => { state = 'connected'; }, 1500); return { state, code: 'ABCD-1234' }; },
      status: async () => ({ state, code: state === 'pairing' ? 'ABCD-1234' : null }),
      list: async groups => state === 'connected' ? [{ id: '1', group: 'הורי ט׳2', from: 'המחנכת', text: 'מחר השיעור הראשון מבוטל, מתחילים ב-8:50', at }, { id: '2', group: 'חברים', from: 'x', text: 'סוד של חברים', at }].filter(u => groups.includes(u.group)) : [],
      logout: async () => { state = 'off'; },
    };
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [] } }) }));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo');
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(1000);
  await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="wa"]'); await p.waitForSelector('#waphone', { timeout: 5000 });
  ok(/וואטסאפ/.test(await p.locator('#waset').innerText()), 'settings show WhatsApp (the admin allowed this account)');
  await p.fill('#waphone', '050-1234567'); await p.click('#wago'); await p.waitForTimeout(400);
  ok(/ABCD-1234/.test(await p.locator('#waset').innerText()), 'a pairing code is shown with the steps');
  ok((await p.evaluate(() => window.__waStart)).phone === '972501234567', 'the number is sent in international form');
  await p.waitForSelector('#waoff', { timeout: 8000 }); ok(true, 'after confirming in the phone: connected, read only');
  ok((await p.locator('.wa-pick input').count()) === 2, 'the user sees the groups of this WhatsApp');
  await p.locator('.wa-pick input[value="הורי ט׳2"]').check(); await p.click('#wasave'); await p.waitForTimeout(1300);
  ok(JSON.stringify(await p.evaluate(() => window.__waGroups)) === '["הורי ט׳2"]', 'and picks one group – only it is read');
  await p.locator('#waset').screenshot({ path: process.argv[2] ? process.argv[2] + '/wa-settings.png' : '/tmp/wa-settings.png' });
  await p.click('[data-acct="settings"]').catch(() => {}); await p.evaluate(() => document.querySelector('.newchat, #newchat')?.click());
  await p.waitForSelector('#q');

  await p.fill('#q', 'יש שינויים במערכת?'); await p.press('#q', 'Enter'); await p.waitForTimeout(2500);
  const a1 = await p.locator('.msg.ai').last().innerText(); ok(/וואטסאפ/.test(a1) && /מבוטל/.test(a1) && !/סוד/.test(a1), '"שינויים במערכת" includes the change written in the group');
  await p.fill('#q', 'מה ההודעות'); await p.press('#q', 'Enter'); await p.waitForTimeout(2500);
  ok(/וואטסאפ – הורי ט׳2/.test(await p.locator('.msg.ai').last().innerText()), 'and the message is in "הודעות"');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
