// Bug reports (24.12, the user's choice): settings → "דיווח על באג" → a row in the owner's Google Sheet (js/bugs.js).
// Nothing private is sent: no name / id / password; WhatsApp content never; ID numbers, e-mails and phones masked.
import * as B from '../js/bugs.js';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const URL = 'https://script.google.com/macros/s/AKfycbx_test-123/exec';
ok(!B.ready('') && !B.ready('https://evil.example/exec') && B.ready(URL), 'ready() only for a Google Apps Script web-app address');
ok(B.mask('ת"ז 123456789, מייל a.b@gmail.com, טלפון 050-1234567') === 'ת"ז [מספר], מייל [מייל], טלפון [טלפון]', 'ID numbers, e-mails and phones are masked');
ok(B.mask('קיבלתי 96 בלשון ב-14.12') === 'קיבלתי 96 בלשון ב-14.12', 'grades and dates are left as they are');
const msgs = [{ who: 'me', text: 'מה חדש בוואטסאפ?' }, { who: 'ai', res: { text: 'יש 2 הודעות חדשות: מחר אין שיעור ראשון', waFrom: 0 } },
  { who: 'me', text: 'מה יש לי מחר?' }, { who: 'ai', res: { text: 'מחר: מתמטיקה, לשון' } }];
const lines = B.chatLines(msgs);
ok(!/אין שיעור ראשון/.test(lines) && /התוכן לא נשלח/.test(lines), 'WhatsApp content is never in the attached conversation');
ok(/אני: מה יש לי מחר\?/.test(lines) && /אלומה: מחר: מתמטיקה/.test(lines), 'the rest of the conversation is attached');
ok(B.chatLines([...Array(9)].map((_, i) => ({ who: 'me', text: 'q' + i }))).split('\n').length === 5, 'at most the last 5 messages');
const ctx = { userId: 'g-mashov-123', role: 'student', mashov: true, user: { name: 'נועה כהן', email: 'n@x.com' } };
const r = B.build({ text: 'התשובה ריקה, הת"ז שלי 123456789', withChat: false, messages: msgs, ctx, screen: 'צ׳אט', version: 'abc123' });
ok(r.chat === '' && r.account === 'תלמיד/ה · משוב' && r.screen === 'צ׳אט' && r.version === 'abc123' && r.token === B.TOKEN, 'the report: text, screen, version, account kind – no chat without the tick');
const all = JSON.stringify(r);
ok(!/נועה|g-mashov-123|n@x\.com|123456789/.test(all), 'no name, user id, e-mail or ID number anywhere in the report');
ok(B.build({ text: 'x', withChat: true, messages: msgs, ctx }).chat.length > 0, 'with the tick: the conversation is attached');
ok(B.build({ text: 'y'.repeat(5000), ctx }).text.length === B.MAX_TEXT, 'the text is cut to 2000 characters');
let sent = null; await B.send(r, { url: URL, fetchImpl: async (u, o) => { sent = { u, o }; return {}; } });
ok(sent && sent.u === URL && sent.o.method === 'POST' && sent.o.mode === 'no-cors' && JSON.parse(sent.o.body).id === r.id, 'sent once, as a plain POST to the web app');
let threw = false; try { await B.send(r, { url: '' }); } catch { threw = true; } ok(threw, 'not set up → a clear error, nothing sent');
threw = false; try { await B.send(r, { url: URL, fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }); } catch { threw = true; } ok(threw, 'no internet → the error reaches the page');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
