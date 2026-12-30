// The pilot's two versions and the numbers (29.12), against the pretend Mashov. Nothing leaves this machine.
// Usage: ALUMA_VARIANT=A MASHOV_MOCK=1 node src/server.js &  node test/pilot.e2e.cjs A [screenshot folder]   (again with B)
//        ALUMA_VARIANT=R … pilot.e2e.cjs R = the pilot's real app: the device draws A or B, and keeps it
const { chromium } = require('playwright');
(async () => {
  let V = process.argv[2] || 'A'; const DRAW = V === 'R', OUT = process.argv[3] || '/tmp';
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 412, height: 900 } })).newPage();
  const errs = [], sent = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { window.ALUMA_BUG_URL = 'https://script.google.com/macros/s/AKfycbx_test-123/exec'; });
  await p.route('**/gemini/**', r => {
    const u = r.request().url();
    if (/v1beta\/models(\?|$)/.test(u)) return r.fulfill({ json: { models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] } });
    if (/generateContent/.test(u)) return r.fulfill({ json: { candidates: [{ content: { role: 'model', parts: [{ text: 'שלום! אפשר לשאול אותי כל דבר על הלימודים.' }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 20, totalTokenCount: 1020 } } });
    return r.abort();
  });
  await p.route('https://script.google.com/**', r => { sent.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, body: '{}' }); });
  await p.goto(`http://127.0.0.1:${process.env.MASHOV_BRIDGE_PORT || 8790}/aluma-mashov/`); await p.waitForSelector('#mlogin');
  ok(/בלי שם ובלי תוכן השאלות/.test(await p.innerText('#mpilot')), 'the login screen says which numbers are sent');
  ok(await p.locator('[data-login], #reset').count() === 0 && !/דוגמה|דמה|אב-טיפוס/.test(await p.innerText('main.login')), 'no example accounts on the login screen');
  await p.screenshot({ path: `${OUT}/pilot-login.png`, fullPage: true });
  if (DRAW) { V = await p.evaluate(() => localStorage.getItem('aluma-pilot-v')); ok(/^[AB]$/.test(V), 'the device drew a version: ' + V); await p.reload(); await p.waitForSelector('#mlogin'); ok(await p.evaluate(() => localStorage.getItem('aluma-pilot-v')) === V, 'opened again: the same version'); }
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.click('#mgo'); await p.waitForSelector('#q', { timeout: 15000 });
  await p.waitForTimeout(1500);
  ok(await p.locator('.sug').count() === (V === 'A' ? 4 : 0), `version ${V}: ${V === 'A' ? 'four opening buttons' : 'no opening buttons'}`);
  await p.screenshot({ path: `${OUT}/pilot-${V}.png` });
  const idle = async n => { await p.waitForFunction(k => document.querySelectorAll('.msg.ai .fb').length >= k && !document.querySelector('.thinking,.typing'), n, { timeout: 40000 }); await p.waitForTimeout(300); };
  const type = async t => { await p.fill('#q', t); await p.keyboard.press('Enter'); };
  if (V === 'A') await p.locator('.sug').nth(1).click(); else await type('ציונים אחרונים');
  await idle(1); await type('תספרי לי למה כדאי ללמוד היסטוריה ומה אפשר לעשות עם זה אחר כך בחיים'); await idle(2);
  await p.locator('.fb [data-k=up]').last().click(); await p.locator('.fb [data-k=up]').last().click();
  await type('ציונים אחרונים'); await idle(3);
  ok(await p.locator('[data-full]').count() > 0, 'the button "לא מה ששאלתי" is there'); await p.locator('[data-full]').last().click(); await idle(4);
  const hide = () => p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await hide(); await p.waitForTimeout(500);
  const last = sent[sent.length - 1], n = last ? last.days[0].n : {};
  console.log('     ' + JSON.stringify(last));
  ok(last && last.days[0].variant === V && n.entries === 1 && n.login_ok === 1, 'one entry, one login, the version');
  ok(n.questions === 4 && (n.b2 || 0) === (V === 'A' ? 1 : 0) && n.chips === 1 && n.gemini === 2, 'questions, the button pressed, two answered by Gemini');
  ok(n.notit === 1 && n.up === 1, '"לא מה ששאלתי" once; the thumb once');
  ok(n.calls >= 2 && n.tok_in === n.calls * 1000 && n.tok_out === n.calls * 20, 'every Gemini call with its tokens');
  ok(!/היסטוריה|mock|123456|000000018/.test(JSON.stringify(sent)), 'no question text, user id, school or ID number');
  await p.evaluate(() => Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }));
  await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('[data-acct="settings"]');
  if (!await p.locator('#pilotnums').isVisible()) await p.locator('[data-spage]').filter({ hasText: 'פרטיות' }).first().click();
  await p.screenshot({ path: `${OUT}/pilot-settings.png` });
  await p.locator('#pilotnums').uncheck(); const before = sent.length;
  await hide(); await p.waitForTimeout(500);
  ok(sent.length === before && await p.evaluate(() => localStorage.getItem('aluma-pilot')) === null, 'turned off: the numbers are deleted and nothing is sent');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
