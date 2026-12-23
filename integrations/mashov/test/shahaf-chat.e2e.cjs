// 23.12 (the user's screenshot): "איך אני מחבר אותך לשחף?" / "את מחוברת לשחף?" went to Gemini, which knows nothing about
// Shahaf ("אין לי גישה אליה"). The app now answers from the real state, and opens the connect card when not connected.
// Usage: MASHOV_MOCK=1 MASHOV_MOCK_SHAHAF=1 node src/server.js &  node test/shahaf-chat.e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  let gem = 0; const urls = []; await p.route('**/gemini/**', r => { gem++; urls.push(r.request().url().replace(/\?.*/, '')); r.abort(); });
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x');
  await p.click('#mgo'); await p.waitForSelector('#q');
  await p.waitForFunction(() => document.body.innerText.includes('מערכת השעות מגיעה עכשיו משחף'), null, { timeout: 10000 }).catch(() => {});
  const ask = async q => { const n = await p.locator('.msg.ai').count(); await p.fill('#q', q); await p.keyboard.press('Enter');
    await p.waitForFunction(k => document.querySelectorAll('.msg.ai').length > k, n, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(400); return p.locator('.msg.ai').last().innerText(); };
  const g0 = gem;
  let a = await ask('את מחוברת לשחף?');
  ok(/כן, אני מחוברת לשחף/.test(a) && /ט'2/.test(a), 'connected: "כן, אני מחוברת לשחף" with the class (' + a.slice(0, 60) + ')');
  // disconnect in the settings, then ask how to connect
  await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="mashov"]'); await p.waitForSelector('#shconnect');
  await p.click('#shconnect'); await p.waitForFunction(() => /חיבור לשחף/.test((document.querySelector('#shconnect') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  await p.click('#newchat'); await p.waitForSelector('#q');
  a = await ask('איך אני מחבר אותך לשחף?');
  ok(/עוד לא מחוברת לשחף/.test(a) && /חיבור לשחף/.test(a), 'not connected: says so and points to the card');
  await p.waitForSelector('#shahafcard', { timeout: 8000 }).catch(() => {});
  ok(await p.locator('#shahafcard').count() === 1, 'the connect card opens above the conversation');
  // 23.12 (the user's recording): "יש לי שם משתמש וסיסמה לשחף" must give a place to type them
  await p.click('#shahafcard [data-sh=login]'); await p.waitForTimeout(300);
  ok(await p.locator('#shahafcard input[name=username]').count() === 1 && await p.locator('#shahafcard input[name=password]').count() === 1, 'the login way: username + password fields to type');
  ok(/הקלידו את הפרטים של שחף/.test(await p.innerText('#shahafcard')), 'and says what to type');
  await p.fill('#shahafcard input[name=username]', 'shahaf-user'); await p.fill('#shahafcard input[name=password]', 'shahaf-pass');
  await p.click('#shahafcard [type=submit]');
  await p.waitForFunction(() => /מערכת השעות מגיעה עכשיו משחף/.test(document.body.innerText) || /class="err"/.test((document.querySelector('#shahafcard') || {}).innerHTML || ''), null, { timeout: 10000 }).catch(() => {});
  const after = await p.innerText('body');
  ok(/מערכת השעות מגיעה עכשיו משחף/.test(after) || /שחף/.test(await p.locator('#shahafcard').innerText().catch(() => '')), 'submitting the Shahaf details: connected, or the card stays with a reason (' + (/(מערכת השעות מגיעה עכשיו משחף)/.test(after) ? 'connected' : 'card') + ')');
  ok(!urls.slice(g0).some(u => /generateContent/.test(u)), 'Gemini was not asked to answer' + (urls.slice(g0).length ? ' (other calls: ' + [...new Set(urls.slice(g0))].join(', ') + ')' : ''));
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await p.screenshot({ path: process.env.SHOT || '/tmp/claude-0/s/910236633401/scratchpad/shahaf-chat.png' });
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
