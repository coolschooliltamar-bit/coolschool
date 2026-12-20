// Browser test: Aluma's voice – chosen in Settings or asked for in the chat, kept per user.
// Start a server first: cd <repo> && python3 -m http.server 8765
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = 'http://localhost:8765/aluma/', OUT = process.argv[2] || '/tmp';
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  await p.route('https://aluma.aluma-school.workers.dev/**', r => r.abort());
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.evaluate(() => localStorage.clear());
  await p.goto(BASE + '?demo=student'); await p.waitForSelector('#q');
  const settings = async () => { await p.click('#acct').catch(() => {}); await p.click('[data-acct="settings"]'); await p.click('[data-spage="voice"]'); await p.waitForSelector('.voices'); };
  await settings();
  ok(await p.locator('.voice:not(.gender)').count() === 5, 'Settings: five voices, each with an example');
  ok(await p.locator('.voice.on input[value="friendly"]').count() === 1, 'a student starts with "חברי"');
  await p.locator('.voices:not(.gendergrp)').screenshot({ path: OUT + '/voices.png' });
  await p.click('.voice:has(input[value="formal"])'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => Object.entries(localStorage).some(([k, v]) => k.startsWith('aluma-voice|') && v === 'formal')), 'choosing "רשמי" is saved');
  ok(/נשמר/.test(await p.locator('#voicemsg').innerText()), 'and says so');
  // in the chat
  await p.click('#newchat'); await p.waitForSelector('#q');
  await p.fill('#q', 'תדברי פחות אימהי'); await p.press('#q', 'Enter');
  await p.waitForFunction(() => /אפשר לשנות בכל רגע/.test(document.body.innerText), null, { timeout: 8000 });
  ok(/בקול חברי/.test(await p.locator('.msg.ai').last().innerText()), '"תדברי פחות אימהי" in the chat → the friendly voice');
  await settings();
  ok(await p.locator('.voice.on input[value="friendly"]').count() === 1, 'Settings shows the voice chosen in the chat');
  // a real question with the word "קצר" is still a question
  await p.click('#newchat'); await p.waitForSelector('#q');
  await p.fill('#q', 'מה יש לי מחר? תעני קצר'); await p.press('#q', 'Enter'); await p.waitForTimeout(3000); await p.screenshot({ path: OUT + '/tone-q.png' });
  ok(!/מעכשיו אני מדברת/.test(await p.locator('.msg.ai').last().innerText()), 'a question that mentions "קצר" is answered, not taken as a voice change');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  // 20.12: how to address the user – only בן / בת
  await settings();
  ok(await p.locator('.voice.gender').count() === 2 && await p.locator('.voice.gender input[value="m"]').count() === 1 && await p.locator('.voice.gender input[value="f"]').count() === 1, 'Settings: "לפנות אליי כ…" – exactly two options, בן and בת');
  await p.click('.voice.gender:has(input[value="m"])'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => Object.entries(localStorage).some(([k, v]) => k.startsWith('aluma-gender|') && v === 'm')) && /כבן/.test(await p.locator('#gendermsg').innerText()), 'choosing בן is saved and says so');
  ok(await p.locator('.voice:not(.gender).on').count() === 1, 'the voice choice stays marked');
  await p.click('.voice.gender:has(input[value="f"])'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => Object.entries(localStorage).some(([k, v]) => k.startsWith('aluma-gender|') && v === 'f')) && await p.locator('.voice.gender.on input[value="f"]').count() === 1, 'switching to בת');
  await p.locator('#view').screenshot({ path: OUT + '/gender.png' });
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
