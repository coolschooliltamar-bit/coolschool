// Browser test: Drive with the narrow drive.file permission – the "Drive" button opens Google's picker, and the
// picked file (a Google Doc here) is read and attached to the chat. Google is faked.
// Start a server first: cd <repo> && python3 -m http.server 8765
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = 'http://localhost:8765/aluma/';
const SCOPE = 'openid email profile https://www.googleapis.com/auth/classroom.courses.readonly https://www.googleapis.com/auth/drive.file';
const GIS = `window.google = window.google || {}; google.accounts = { oauth2: {
  initCodeClient: c => ({ requestCode: () => setTimeout(() => c.callback({ code: 'c' }), 10) }),
  initTokenClient: c => ({ requestAccessToken: () => setTimeout(() => c.callback({ access_token: 't', scope: c.scope }), 10) }), revoke: () => {} } };`;
const GAPI = `window.gapi = { load: (n, o) => { window.google = window.google || {};
  google.picker = { ViewId: { DOCS: 'docs' }, Action: { PICKED: 'picked', CANCEL: 'cancel' },
    DocsView: function () { this.setIncludeFolders = () => this; this.setSelectFolderEnabled = () => this; this.setMimeTypes = m => { window.__mimes = m; return this; }; },
    PickerBuilder: function () { let cb; const b = { addView: () => b, setOAuthToken: t => { window.__pt = t; return b; }, setAppId: a => { window.__app = a; return b; }, setLocale: () => b, setTitle: () => b,
      setCallback: f => { cb = f; return b; }, build: () => ({ setVisible: () => setTimeout(() => cb({ action: 'picked', docs: [{ id: 'doc1', name: 'סיכום היסטוריה', mimeType: 'application/vnd.google-apps.document' }] }), 20) }) }; return b; } };
  o.callback(); } };`;
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1200, height: 900 } });
  const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  const json = (r, o) => r.fulfill({ headers: H, contentType: 'application/json', body: JSON.stringify(o) });
  let exported = '';
  await c.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: GIS }));
  await c.route('https://apis.google.com/js/api.js', r => r.fulfill({ contentType: 'text/javascript', body: GAPI }));
  await c.route('https://aluma.aluma-school.workers.dev/**', r => { const u = new URL(r.request().url()).pathname;
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if (u === '/health') return json(r, { stay: true });
    if (u === '/auth/exchange') return json(r, { session: 'S'.repeat(64), access_token: 'AT', expires_in: 3599, scope: SCOPE });
    return json(r, {}); });
  await c.route('https://*.googleapis.com/**', r => json(r, {}));
  await c.route('https://www.googleapis.com/oauth2/v3/userinfo', r => json(r, { sub: 'g1', name: 'דנה בדיקה', email: 'd@example.com' }));
  await c.route('https://classroom.googleapis.com/**', r => json(r, { courses: [] }));
  await c.route('https://www.googleapis.com/drive/v3/files/**', r => { exported = r.request().url(); return r.fulfill({ headers: H, contentType: 'text/plain', body: 'המהפכה הצרפתית פרצה ב-1789.' }); });
  const p = await c.newPage(); await p.goto(BASE); await p.waitForSelector('#gsignin'); await p.waitForTimeout(400);
  await p.click('#gsignin'); await p.waitForSelector('#qdrive', { timeout: 10000 });
  ok(true, 'with Drive connected, the composer has a "Drive" button');
  await p.click('#qdrive'); await p.waitForSelector('.att:not(.err) .att-x', { timeout: 10000 });
  ok(/סיכום היסטוריה/.test(await p.locator('#attach').innerText()), 'the picked Google Doc is attached to the chat');
  ok(/\/files\/doc1\/export\?mimeType=text%2Fplain/.test(exported), 'a Google Doc is exported as text (only the picked file is read)');
  ok(await p.evaluate(() => window.__pt === 'AT' && window.__app === '1054746371715'), 'the picker gets the user\'s token and Aluma\'s project');
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
