// Attachments: big documents, a photo and a scanned PDF go to Gemini; the admin login card. Server mocked.
// Usage: node aluma/tests/e2e-files.cjs <screenshot dir> (needs python3 -m http.server 8765)
const { chromium, devices } = require('playwright');
const OUT = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const ctx = await b.newContext({ ...devices['Pixel 7'] }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); const gem = [];
  await p.route('https://aluma.aluma-school.workers.dev/**', r => { const u = r.request().url();
    if (u.includes(':generateContent')) { gem.push(r.request().postData()); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'קראתי את הקובץ.' }] } }] }) }); }
    if (/\/v1beta\/models(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) });
    if (u.endsWith('/admin/login')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ admin: false }) });
    return r.fulfill({ status: 404, body: '{}' }); });
  await p.goto('http://localhost:8765/aluma-demo/?demo=student'); await p.waitForSelector('#q');
  const send = async (file, q) => { await p.setInputFiles('#qfile', file); await p.waitForTimeout(800); const a = await p.locator('#attach').innerText(); await p.fill('#q', q); await p.press('#q', 'Enter'); await p.waitForTimeout(2500); return a; };
  // a 12MB text document (was limited to 8MB)
  let a = await send({ name: 'big.txt', mimeType: 'text/plain', buffer: Buffer.alloc(12 * 1024 * 1024, 'שלום עולם ') }, 'תסכמי את הקובץ');
  ok(/big\.txt/.test(a) && !/גדול מדי/.test(a), '12MB document accepted');
  ok(gem.length && JSON.parse(gem.at(-1)).contents.at(-1).parts.at(-1).text.length > 100000, 'much more of its text reaches Gemini (was 8,000 characters)');
  // a photo (from the phone camera)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  a = await send({ name: 'IMG_2041.jpg', mimeType: 'image/png', buffer: png }, 'מה כתוב בתמונה?');
  const last = JSON.parse(gem.at(-1)); const inl = last.contents.at(-1).parts.find(x => x.inlineData);
  ok(inl && inl.inlineData.mimeType === 'image/png', 'a photo is sent to Gemini as an image');
  ok(/קראתי את הקובץ/.test(await p.locator('.msg.ai .ai-text').last().innerText()), 'and the answer is shown');
  // a scanned PDF (no text) → the PDF itself
  a = await send({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF') }, 'מה יש בדף?');
  const pin = JSON.parse(gem.at(-1)).contents.at(-1).parts.find(x => x.inlineData);
  ok(/scan\.pdf/.test(a) && pin && pin.inlineData.mimeType === 'application/pdf', 'a scanned PDF goes to Gemini as a PDF');
  ok(await p.locator('#qfile').getAttribute('accept').then(x => /image/.test(x)), 'photos can be picked (accept image/*)');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  // the admin login card
  const d = await (await b.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
  await d.route('https://aluma.aluma-school.workers.dev/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r.request().url().endsWith('/roles/me') ? { role: 'admin' } : { admin: false }) }));
  await d.goto('http://localhost:8765/aluma-demo/?demo=student'); await d.waitForSelector('#q'); await d.waitForTimeout(800);
  await d.click('#mebtn'); await d.click('[data-acct="admin"]'); await d.waitForSelector('.al-card');
  await d.fill('#apw', 'wrong-one'); await d.click('#ago'); await d.waitForTimeout(500);
  ok(/לא נכונים/.test(await d.locator('#amsg').innerText()), 'admin login card: a wrong password is explained');
  await d.screenshot({ path: OUT + '/admin-login.png' });
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
