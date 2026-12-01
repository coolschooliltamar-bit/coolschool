// The microphone where the browser has no speech recognition (the Windows app, Firefox): the words appear while
// speaking (Gemini every ~2s), asked once before the first use. Fake microphone + mocked Gemini.
// Usage: node aluma/tests/e2e-voice-live.cjs (needs python3 -m http.server 8765)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ viewport: { width: 1200, height: 900 }, permissions: ['microphone'] });
  await c.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const words = ['מה', 'מה יש לי', 'מה יש לי מחר', 'מה יש לי מחר בבוקר']; let n = 0, calls = 0;
  await p.route('https://aluma.aluma-school.workers.dev/**', r => { const u = r.request().url();
    if (u.includes(':generateContent')) { calls++; const t = words[Math.min(n++, words.length - 1)]; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ text: t }) }] } }] }) }); }
    if (/\/v1beta\/models(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] }) });
    return r.fulfill({ status: 404, body: '{}' }); });
  await p.goto('http://localhost:8765/aluma-demo/?demo=student'); await p.waitForSelector('#qmic');
  let asked = 0; p.on('dialog', d => { asked++; d.accept(); });
  await p.click('#qmic'); await p.waitForTimeout(4800);
  const during = await p.inputValue('#q');
  ok(during.length > 0 && calls >= 1, `words appear while speaking: "${during}" (${calls} updates)`);
  await p.waitForTimeout(2500); const later = await p.inputValue('#q');
  ok(later.length > during.length, `and keep growing: "${later}"`);
  await p.click('#qmic'); await p.waitForTimeout(1500);
  ok(await p.locator('.msg.me').count() === 0, 'nothing is sent before pressing send');
  ok(asked <= 1, 'asked at most once before the first use (Gemini is on in the demo, so maybe not at all)');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
