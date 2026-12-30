// A real PDF, a Word file and a text file are attached to a question with the Mashov login (server: MASHOV_MOCK=1) – their TEXT is read.
// Usage: node test/file-upload.e2e.cjs [screenshot dir]
const { chromium } = require('playwright'), path = require('path');
const JSZip = path.join(__dirname, '../../../vendor/jszip.min.js');
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch(), mk = await b.newPage();
  await mk.setContent(`<h1>The revolution began in 1789</h1><p>${'Some more text about it. '.repeat(20)}</p>`);
  const pdf = await mk.pdf(); await mk.addScriptTag({ path: JSZip });
  const docx = Buffer.from(await mk.evaluate(async () => {
    const z = new JSZip(), W = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    z.file('[Content_Types].xml', `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${W}.main+xml"/></Types>`);
    z.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    z.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>דף עבודה מומצא</w:t></w:r></w:p></w:body></w:document>');
    return z.generateAsync({ type: 'base64' });
  }), 'base64');
  const p = await (await b.newContext()).newPage(); await p.goto('http://localhost:8790/aluma-mashov/');
  await p.fill('#mschool', '123456'); await p.fill('#muser', '1'); await p.fill('#mpass', 'x'); await p.click('#mgo');
  await p.waitForSelector('#qfile', { state: 'attached' });
  for (const [name, mimeType, buffer] of [['a.txt', 'text/plain', Buffer.from('hello')], ['a.pdf', 'application/pdf', pdf], ['a.docx', '', docx]]) {
    await p.setInputFiles('#qfile', { name, mimeType: mimeType || 'application/octet-stream', buffer });
    await p.waitForFunction(n => { const x = document.querySelector('#attach .att'); return x && !/קוראת/.test(x.innerText) && (x.classList.contains('err') || x.innerText.includes(n)); }, name);
    ok(!(await p.$('#attach .err')), `${name} attached: ${(await p.innerText('#attach')).trim().split('\n')[0]}`);
  }
  // attached is not enough: a PDF that cannot be read is sent to Gemini whole, without a word → its text must be there
  const text = await p.evaluate(async files => { const S = await import('/aluma/js/studio.js'), out = []; for (const [n, d] of files) out.push(await S.fileToText(new File([Uint8Array.from(atob(d), c => c.charCodeAt(0))], n))); return out; }, [['a.pdf', pdf.toString('base64')], ['a.docx', docx.toString('base64')]]);
  ok(/revolution began in 1789/.test(text[0]), 'the PDF\'s text is read'); ok(/דף עבודה מומצא/.test(text[1]), 'the Word file\'s text is read');
  await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
