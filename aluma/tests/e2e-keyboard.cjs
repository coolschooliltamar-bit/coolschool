// The keyboard on a phone (31.12): after sending, the writing box is not focused by itself; on a PC it is.
// Usage: node aluma/tests/e2e-keyboard.cjs   (needs python3 -m http.server 8765 --bind 127.0.0.1)
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  await Promise.all([['phone', devices['Pixel 7'], false], ['PC', { viewport: { width: 1200, height: 800 } }, true]].map(async ([name, dev, want]) => {
    const p = await (await b.newContext(dev)).newPage(); await p.route('https://aluma.aluma-school.workers.dev/**', r => r.abort());
    await p.goto('http://localhost:8765/aluma-demo/?demo=student'); await p.waitForSelector('#q');
    await p.evaluate(() => { window.__f = 0; document.addEventListener('focusin', e => { if (e.target.id === 'q') window.__f++; }); });
    const on = () => p.evaluate(() => document.activeElement?.id === 'q');
    for (const how of ['button', 'enter']) {
      await p.click('#q'); await p.fill('#q', 'ציונים אחרונים'); const n = await p.locator('.msg.ai .fb').count(); await p.evaluate(() => { window.__f = 0; });
      if (how === 'enter') await p.press('#q', 'Enter'); else await p.click('#ask .send');
      const during = await on(); await p.waitForFunction(k => document.querySelectorAll('.msg.ai .fb').length > k && !document.querySelector('.thinking,.typing'), n, { timeout: 20000 }); await p.waitForTimeout(400);
      ok(want ? await on() : !during && !await on() && await p.evaluate(() => window.__f) === 0, `${name}, sent with ${how}: ${want ? 'the box is ready for the next question' : 'the keyboard closes and stays closed'}`);
    }
    if (!want) { await p.click('#q'); ok(await on(), 'phone: a tap on the box opens it'); }
  }));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
