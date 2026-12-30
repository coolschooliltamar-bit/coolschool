// Roles + admin panel (server mocked), composer at the bottom, phone file upload. Usage: node aluma/tests/e2e-roles.cjs <screenshot dir> (needs python3 -m http.server 8765)
const { chromium, devices } = require('playwright');
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const roles = [], wa = [], wt = [], wtm = []; let logged = false;
  const mock = async page => page.route('https://aluma.aluma-school.workers.dev/**', async r => {
    const u = new URL(r.request().url()), body = JSON.parse(r.request().postData() || '{}');
    const j = d => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(d) });
    if (u.pathname === '/roles/me') return j({ role: roles.find(x => 'd:' + x.hint === body.id)?.role || 'user' });
    if (u.pathname === '/admin/login') return j(body.secret === 'pw-123' ? (logged = true, { admin: true, master: true, token: 'x', exp: Date.now() + 3600e3 }) : { admin: false });
    if (u.pathname === '/admin/roles') return j({ roles: roles.map(x => ({ ...x, idh: 'a'.repeat(32), updated_at: new Date().toISOString() })) });
    if (u.pathname === '/admin/wa/list') return j({ rows: wa });
    if (u.pathname === '/admin/wa/set') { wa.push({ idh: 'b'.repeat(32), kind: body.kind, hint: '••••••018', groups: body.groups.map(g => g.trim()).filter(Boolean), updated_at: new Date().toISOString() }); return j({ ok: true }); }
    if (u.pathname === '/admin/wa/test/list') return j({ groups: wt.map(name => ({ name })), msgs: wtm });
    if (u.pathname === '/admin/wa/test/set') { if (body.remove) wt.splice(wt.indexOf(body.name), 1); else { wt.push(body.name); wtm.push({ grp: body.name, sender: 'לביא', text: 'בדיקה 1 2 3', at: Date.now(), recv_at: new Date().toISOString(), who: '••••••018' }); } return j({ ok: true }); }
    if (u.pathname === '/admin/set') { roles.push({ kind: body.kind, hint: body.id, role: body.role }); return j({ ok: true, code: body.role === 'admin' ? 'ABCD-EFGH-JKMN' : null }); }
    return r.fulfill({ status: 404, body: '{}' });
  });
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  // phone: new chat composer at the bottom, file input usable
  const ph = await b.newContext({ ...devices['Pixel 7'] }); const p = await ph.newPage(); await mock(p);
  await p.goto('http://localhost:8765/aluma-demo/?demo=student'); await p.waitForSelector('#q');
  const vh = p.viewportSize().height, box = await p.locator('.composer form').boundingBox();
  ok(box.y + box.height > vh - 120, `phone: composer at the bottom (bottom ${Math.round(box.y + box.height)} of ${vh})`);
  const fi = p.locator('#qfile'); ok(await fi.isVisible() || (await fi.boundingBox()) !== null, 'phone: file input is in the page (not display:none)');
  await fi.setInputFiles({ name: 'msf:1234', mimeType: 'text/plain', buffer: Buffer.from('שלום עולם') });
  await p.waitForTimeout(400); ok(/msf:1234/.test(await p.locator('#attach').innerText()) && !(await p.locator('#attach .err').count()), 'a phone file without an extension is read');
  await fi.setInputFiles({ name: 'scan', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 x') });
  await p.waitForTimeout(1500); const at = await p.locator('#attach').innerText(); ok(!/אפשר להעלות קובץ טקסט/.test(at), 'a PDF without extension is recognised as PDF (' + at.trim().slice(0, 40) + ')');
  await p.screenshot({ path: OUT + '/phone-chat.png' });
  // desktop
  const d = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); await mock(d);
  await d.goto('http://localhost:8765/aluma-demo/?demo=student&dev=1'); await d.waitForSelector('#q');
  const db = await d.locator('.composer form').boundingBox(); ok(db.y + db.height > 800 - 130, `desktop: composer at the bottom (${Math.round(db.y + db.height)})`);
  await d.screenshot({ path: OUT + '/desktop-chat.png' });
  await d.evaluate(() => document.querySelector('[data-go="settings"], .nav[data-v="settings"]')?.click());
  if (!(await d.locator('#gkey, [data-spage="ai"]').count())) { await d.goto('http://localhost:8765/aluma-demo/?dev=1'); await d.evaluate(() => { const s = JSON.parse(localStorage.getItem('aluma-demo-session') || '{}'); s.view = 'settings'; localStorage.setItem('aluma-demo-session', JSON.stringify(s)); }); await d.reload(); }
  await d.click('[data-spage="ai"]').catch(() => {}); await d.waitForSelector('#gkey', { timeout: 5000 });
  await d.fill('#gkey', 'nope'); await d.click('#aiform button.primary'); await d.waitForTimeout(800);
  ok(!(await d.locator('#adminpanel').count()), 'a wrong password does not open the panel');
  await d.fill('#gkey', 'pw-123'); await d.click('#aiform button.primary'); await d.waitForSelector('#adminpanel');
  ok(true, 'the admin password opens the admin panel');
  await d.selectOption('#rkind', 'd'); await d.selectOption('#rdemo', 'u-avi'); await d.selectOption('#rrole', 'admin'); await d.click('#roleform button');
  await d.waitForSelector('.admin-code'); ok(/ABCD-EFGH-JKMN/.test(await d.locator('.admin-code').innerText()), 'making an admin shows the code once');
  await d.waitForTimeout(400); ok(/אבי כהן/.test(await d.locator('#rolelist').innerText()), 'the list shows the demo user by name');
  await d.locator('#adminpanel').screenshot({ path: OUT + '/admin-panel.png' });
  // WhatsApp: read only, given groups
  await d.selectOption('#wkind', 'm'); await d.fill('#wid', '000000018'); await d.click('#waform button');
  await d.waitForTimeout(500); ok(/המשתמש בוחר/.test(await d.locator('#wamsg').innerText()) && /המשתמש בוחר/.test(await d.locator('#walist').innerText()), 'WhatsApp: an ID number is allowed (read only); the user picks the groups');
  // test groups: add one, the message that arrived shows in the panel
  await d.fill('#wtname', 'בדיקה אלומה'); await d.click('#wtform button'); await d.waitForTimeout(500);
  ok(/בדיקה אלומה/.test(await d.locator('#wtgroups').innerText()) && /בדיקה 1 2 3/.test(await d.locator('#wtmsgs').innerText()), 'WhatsApp test group: added, and its message shows in the admin panel');
  await d.locator('#wapanel').screenshot({ path: OUT + '/admin-whatsapp.png' });
  const m = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(); await mock(m);
  roles.push({ kind: 'd', hint: 'u-noa', role: 'dev' });
  await m.goto('http://localhost:8765/aluma-demo/?demo=student'); await m.waitForTimeout(1200);
  ok(!(await m.locator('[data-go="tools"]').count()), 'a developer role does NOT open the Tools (locked for everyone; only the developer switch)');
  ok(!(await m.evaluate(() => document.body.classList.contains('dev'))), 'but does not get the developer view (Gemini key etc.)');
  // the demo school admin: settings in the account menu, the Gemini key field without developer mode
  const sa = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); await mock(sa);
  await sa.goto('http://localhost:8765/aluma-demo/?demo=admin'); await sa.waitForSelector('#mebtn');
  await sa.click('#mebtn'); await sa.click('[data-acct="settings"]'); await sa.click('[data-spage="ai"]'); await sa.waitForSelector('#gkey', { timeout: 5000 });
  ok(!(await sa.evaluate(() => document.body.classList.contains('dev'))), 'school admin: the key field is there without developer mode');
  await sa.fill('#gkey', 'pw-123'); await sa.click('#aiform button.primary'); await sa.waitForSelector('#adminpanel');
  await sa.click('#mebtn'); ok(await sa.locator('[data-acct="admin"]').count() === 1, 'school admin: "דף ניהול" in the account menu');
  ok(true, 'school admin: the admin password opens the admin panel');
  // the same on the regular site (/aluma/), signed in with the demo school-admin account
  const ra = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); await mock(ra);
  await ra.goto('http://localhost:8765/aluma/'); await ra.waitForSelector('[data-login="u-admin"]'); await ra.click('[data-login="u-admin"]');
  await ra.waitForSelector('#mebtn'); await ra.click('#mebtn'); await ra.click('[data-acct="settings"]'); await ra.click('[data-spage="ai"]'); await ra.waitForSelector('#gkey', { timeout: 5000 });
  await ra.fill('#gkey', 'pw-123'); await ra.click('#aiform button.primary'); await ra.waitForSelector('#adminpanel');
  ok(true, '/aluma/ (regular site): Michael Rosen → settings → password → admin page');
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
