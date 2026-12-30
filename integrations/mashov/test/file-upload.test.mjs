// Files in the apps (30.12, the user: "uploading files on the PC does not work"): the PDF / Word readers are served by the
// app's own server, and a photo of a few MB passes to Gemini's proxy (a pretend one here) – the limit was 2 MB.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/server.js';
const listen = s => new Promise(ok => { const x = s.listen(0, '127.0.0.1', () => ok(x)); });
test('files: the readers are there, a big photo passes, too big is refused', async () => {
  let got = 0;
  const proxy = await listen(http.createServer((q, r) => { got = 0; q.on('data', d => { got += d.length; }); q.on('end', () => { r.setHeader('content-type', 'application/json'); r.end('{"ok":true}'); }); }));
  const app = await listen(http.createServer(createApp({ auth: null }, { mock: true, geminiProxy: `http://127.0.0.1:${proxy.address().port}` })));
  const base = `http://localhost:${app.address().port}`;
  try {
    for (const f of ['pdf.min.js', 'pdf.worker.min.js', 'mammoth.browser.min.js']) { const r = await fetch(`${base}/vendor/${f}`); assert.equal(r.status, 200, f); assert.match(r.headers.get('content-type'), /javascript/); await r.arrayBuffer(); }
    const send = n => fetch(`${base}/gemini/v1beta/models/gemini-x:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(n) });
    assert.equal((await send(6e6)).status, 200); assert.equal(got, 6e6);
    assert.equal((await send(19e6)).status, 200); assert.equal(got, 19e6);
    assert.equal((await send(23e6)).status, 413);
  } finally { app.close(); proxy.close(); }
});
