// A Mashov account set as admin by its ID number gets "דף ניהול" and the Tools (the server answer is mocked).
// Usage: MASHOV_MOCK=1 node src/server.js & node test/admin-role.e2e.cjs
const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  let asked = null; await p.route('**/gemini/roles/me', async r => { asked = JSON.parse(r.request().postData() || '{}'); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: asked.id === 'm:000000018' ? 'admin' : 'user' }) }); });
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.click('#mgo');
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(1200);
  console.log('role asked with:', JSON.stringify(asked));
  await p.click('#mebtn'); console.log('"דף ניהול" in the menu:', await p.locator('[data-acct="admin"]').count() === 1);
  console.log('Tools on:', await p.locator('[data-go="tools"]').count() >= 1);
  await b.close(); })();
