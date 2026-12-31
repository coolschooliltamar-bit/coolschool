// The microphone and English (server mocked). Usage: node aluma/tests/e2e-voice.cjs <screenshot dir> (needs python3 -m http.server 8765)
const { chromium, devices } = require('playwright');
const OUT = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  // a fake speech recognition: says the sentence in the chosen language
  const fakeSR = () => { window.SpeechRecognition = class { constructor() { this.lang = ''; } start() { window.__srLang = this.lang;
    const say = window.__say || (this.lang === 'en-US' ? 'what are my grades in math' : 'מה יש לי מחר');
    setTimeout(() => this.onresult && this.onresult({ results: [Object.assign([{ transcript: say }], { isFinal: true })] }), 200);
    setTimeout(() => this.onend && this.onend(), 300); } stop() {} }; };
  const page = async (opts, gem) => { const c = await b.newContext(opts); await c.addInitScript(fakeSR); const p = await c.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.errs = errs; p.gem = [];
    await p.route('https://aluma.aluma-school.workers.dev/**', async r => { const u = r.request().url();
      if (u.includes(':generateContent')) { p.gem.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: gem }] } }] }) }); }
      if (/\/v1beta\/models(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) });
      return r.fulfill({ status: 404, body: '{}' }); }); return p; };
  const p = await page({ ...devices['Pixel 7'] }, 'Here are your latest math grades.');
  await p.goto('http://localhost:8765/aluma-demo/?demo=student'); await p.waitForSelector('#q');
  ok(await p.locator('#qmic').count() === 1, 'phone: a microphone button in the message box');
  await p.click('#qmic'); await p.waitForTimeout(600); await p.click('#qmic'); await p.waitForTimeout(400);   // listens until pressed again
  ok(await p.inputValue('#q') === 'מה יש לי מחר' && await p.evaluate(() => window.__srLang) === 'he-IL', 'speaking Hebrew fills the box (nothing sent yet)');
  ok(await p.locator('.msg.me').count() === 0, 'nothing is sent before pressing send');
  await p.fill('#q', ''); await p.click('#vlang'); await p.click('#qmic'); await p.waitForTimeout(600); await p.click('#qmic'); await p.waitForTimeout(400);
  ok(await p.inputValue('#q') === 'what are my grades in math' && await p.evaluate(() => window.__srLang) === 'en-US', 'the language button switches to English');
  await p.screenshot({ path: OUT + '/voice-phone.png' });
  await p.press('#q', 'Enter'); await p.waitForTimeout(2500);
  const ans = await p.locator('.msg.ai .ai-text').last().innerText();
  ok(/grade/i.test(ans), 'an English question is answered in English (by Gemini): ' + ans.slice(0, 50));
  ok(p.gem.length && JSON.stringify(p.gem[0].systemInstruction).includes('אנגלית'), 'Gemini is told to answer in the language of the question');
  ok(await p.locator('.msg.me .bubble').last().getAttribute('dir') === 'auto', 'English text is shown left-to-right');
  // 31.12 (the user's bug): sent while still recording → the recording ends, the red button is gone and the words never come back
  await p.fill('#q', ''); const n0 = await p.locator('.msg.me').count(); await p.click('#qmic'); await p.waitForTimeout(250); const again = await p.inputValue('#q');
  await p.click('#ask .send'); await p.waitForTimeout(100);
  ok(again && !(await p.locator('#qmic.rec').count()), 'sending ends the recording');
  await p.waitForTimeout(1500); ok(await p.inputValue('#q') === '' && await p.locator('.msg.me').count() === n0 + 1, 'the sent words do not come back to the box');
  await p.click('#qmic'); await p.waitForTimeout(250); ok(await p.inputValue('#q') === again, 'and the next recording works'); await p.click('#qmic'); await p.waitForTimeout(200);
  // "רות סוף" at the end sends the question by itself
  await p.fill('#q', ''); await p.click('#vlang'); const before = await p.locator('.msg.me').count();
  await p.evaluate(() => { window.__say = 'מה יש לי מחר רות סוף'; });
  await p.click('#qmic'); await p.waitForTimeout(1500);
  const sent = await p.locator('.msg.me .bubble').last().innerText().catch(() => '');
  ok((await p.locator('.msg.me').count()) === before + 1 && sent.trim() === 'מה יש לי מחר', '"רות סוף" sends the question by itself, without the words: ' + sent);
  await p.evaluate(() => { window.__say = null; }); await p.waitForTimeout(2000);
  // phone menu: choosing a page closes it
  await p.click('#burger'); await p.waitForTimeout(300); ok(await p.evaluate(() => document.body.classList.contains('side-open')), 'phone: the menu opens');
  await p.locator('#side [data-go], #side .newchat, #side [data-conv]').first().click(); await p.waitForTimeout(300);
  ok(!(await p.evaluate(() => document.body.classList.contains('side-open'))), 'phone: choosing a page closes the menu');
  ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
  // no microphone permission → a window explaining where to allow it
  const nm = await b.newContext({ viewport: { width: 1200, height: 900 } });
  await nm.addInitScript(() => { window.SpeechRecognition = class { start() { setTimeout(() => { this.onerror && this.onerror({ error: 'not-allowed' }); this.onend && this.onend(); }, 100); } stop() {} }; });
  const q = await nm.newPage(); await q.goto('http://localhost:8765/aluma-demo/?demo=student'); await q.waitForSelector('#qmic');
  await q.click('#qmic'); await q.waitForSelector('#michelp', { timeout: 3000 }).catch(() => {});
  ok(await q.locator('#michelp ol li').count() >= 3, 'no permission → a window with the steps to allow the microphone');
  await q.click('#mhclose'); ok(await q.locator('#michelp').count() === 0, 'and it closes');
  // without Gemini (no server): simple English → the fast engine, answered in Hebrew with a note
  const n = await page({ viewport: { width: 1200, height: 900 } }, '');
  await n.addInitScript(() => { window.ALUMA_TEST_NO_AI = true; });
  await n.goto('http://localhost:8765/aluma-demo/?demo=student'); await n.waitForSelector('#q');
  const EN = await n.evaluate(async () => { const m = await import('./js/english.js'); return [m.toHebrew('what are my grades in math'), m.toHebrew('homework due tomorrow'), m.toHebrew('how many absences do I have'), m.toHebrew('when is the next english test')]; });
  ok(EN[0] === 'מה הציונים שלי במתמטיקה' && EN[1].startsWith('מה יש להגיש') && EN[2].startsWith('כמה חיסורים') && EN[3].startsWith('מתי המבחן הבא באנגלית'), 'simple English → Hebrew for the fast engine: ' + EN.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
