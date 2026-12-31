// 31.12: names, ID numbers, phones… never reach Gemini (private.js), checked on what is REALLY sent by gemini.js; and the
// careful answers: religion, "write my homework", tests that may be missing (careful.js). Made-up people only.
// Usage: node aluma/tests/private-test.mjs
const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.location = { origin: 'http://localhost', href: 'http://localhost/', search: '', hash: '' };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
let sent = [], replies = [];
globalThis.fetch = async (u, o) => ({ ok: true, status: 200, json: async () => {
  if (!String(u).includes(':generateContent')) return { models: [{ name: 'models/gemini-9-flash-lite', supportedGenerationMethods: ['generateContent'] }] };
  sent.push(o.body); const r = replies.shift(); return { candidates: [{ content: { parts: typeof r === 'function' ? r(o.body) : Array.isArray(r) ? r : [{ text: r }] } }] }; } });
const AI = await import('../js/gemini.js'), P = await import('../js/private.js'), C = await import('../js/careful.js');
const { LIVE } = await import('../js/google.js'); const { buildContext } = await import('../js/auth.js'); const Warm = await import('../js/warm.js');
const E = await import('../js/engine.js');
const ctx = { ...buildContext('u-noa') }; ctx.user = { ...ctx.user, name: 'אלמוג בדיוני' };
LIVE.announcements = [{ teacherName: 'דמיוני כרמית', body: 'x' }];
const ask = (q, history = []) => AI.geminiAnswer(ctx, q, { activeStudentId: 'u-noa', history, deadlineMs: 20000 });

replies = ['שלום [[P1]]!']; let r = await ask('אני אלמוג בדיוני, ת.ז. 123456782, טלפון 052-1234567 או 03-1234567, מייל a.b@example.com, גר ברחוב הדוגמה 12. תגידי לכרמית דמיוני ולאלמוג שלום');
for (const w of ['אלמוג', 'בדיוני', '123456782', '1234567', 'example.com', 'הדוגמה 12', 'כרמית', 'דמיוני']) ok(!sent.join().includes(w), `not sent: ${w}`);
ok(/לאלמוג|אלמוג/.test(r.text) && !/\[\[/.test(r.text), `the name is back in the answer (${r.text})`);
ok(sent[0].includes('הוסתרו ממך'), 'Gemini is told what the tokens are');
for (const id of ['12345678-2', '123 456 782', '+972 52-123-4567', '0521234567', '972521234567', 'ת.ז-123456782']) ok(!/\d{3}/.test(P.hideText(ctx, id)), `hidden: ${id}`);
for (const t of ['כמה זה 125 כפול 48?', 'מלחמת העולם השנייה נגמרה ב-1945', 'מה מהירות האור?', 'יש שיעור ב-08:00 בחדר 12', '3.14159265', '1,000,000', '2026-12-31T08:00:00.000Z'])
  ok(P.hideText({ user: { name: 'אור בדיוני' } }, t) === t, `left as is: ${t}`);
sent = []; replies = ['נעים להכיר']; await ask('מה שלומי?', [{ who: 'me', text: 'קוראים לי זרובבל ואני בכיתה ט' }, { who: 'ai', res: { text: 'היי זרובבל!' } }]);
ok(!sent.join().includes('זרובבל') && sent[0].includes('ואני בכיתה'), 'a name told in the chat is hidden, also later in the history');
// tools: a real tool result, and the same tokens in the second round
sent = []; replies = [[{ functionCall: { name: 'list_my_teachers', args: {} }, thoughtSignature: 'c2ln' }], 'אלה המורים שלך.']; await ask('מי המורים שלי?');
const { TEACHERS } = await import('../js/data.js');
ok(sent.length === 2 && !TEACHERS.some(t => sent[1].includes(t.name)) && /\[\[P\d+\]\]/.test(sent[1]) && sent[1].includes('c2ln'), 'a tool result goes with tokens; the signature is untouched');
// JSON callers and the warm wording
replies = ['{"text":"שלום [[P1]]"}']; const j = await AI.generateJSON('כתבי שלום לאלמוג בדיוני', { type: 'OBJECT' }); ok(j.text && !/\[\[/.test(j.text), 'JSON answers come back whole');
sent = []; replies = [b => [{ text: JSON.stringify({ text: `היי ${(b.match(/\[\[A\]\]/) || [''])[0]}, קיבלת 90.` }) }]]; const w = await Warm.polish(ctx, 'כמה קיבלתי?', { text: 'אלמוג בדיוני, קיבלת 90.', cards: [] });
ok(!sent.join().includes('אלמוג') && w && w.includes('90') && w.includes('אלמוג'), `warm wording still works (${w})`);
ok(P.hide(ctx, { contents: [{ parts: [{ inlineData: { mimeType: 'image/png', data: 'A123456782B 123456782' } }] }] }).contents[0].parts[0].inlineData.data === 'A123456782B 123456782', 'a file\'s bytes are not touched');

// religion
sent = []; for (const q of ['מותר להשתמש בטלפון בשבת?', 'מה ההלכה לגבי בשר וחלב?', 'איזו ברכה מברכים על בננה?', 'זה כשר?']) { r = await ask(q); ok(r.text === C.RULING_ANSWER, `ruling → a rabbi: ${q}`); }
ok(!sent.length, 'and nothing was sent');
for (const q of ['איך הכיתה הלכה במבחן?', 'הלכתי לרופא אתמול', 'מתי המבחן בתלמוד?', 'צריך להגיש את העבודה ביום ראשון?', 'אפשר לדחות את המבחן?', 'מותר להביא מחשבון למבחן?']) ok(!C.isRuling(q), `not a ruling: ${q}`);
replies = ['רש"י היה פרשן.']; r = await ask('מי היה רש"י?'); ok(r.note === C.RELIGION_NOTE, 'a learning question gets the "do not rely" note');
replies = ['פריז.']; r = await ask('מה בירת צרפת?'); ok(!r.note, 'another question gets none');
// homework
sent = []; for (const q of ['תכתבי לי חיבור על הסתיו', 'תפתרי את שיעורי הבית במתמטיקה', 'תעשי לי את העבודה בהיסטוריה', 'תכתבי במקומי תשובה לשאלה 3', 'תכתבי חיבור להגשה']) { r = await ask(q); ok(r.text === C.WORK_ANSWER, `not in the student's place: ${q}`); }
ok(!sent.length, 'and nothing was sent');
for (const q of ['איך כותבים חיבור?', 'תעזרי לי לכתוב חיבור', 'תכתבי הודעה למורה', 'מה שיעורי הבית?', 'תסבירי לי את התרגילים', 'תכיני לי תוכנית למידה', 'תכתבי בקשה להגשה מאוחרת של העבודה', 'תכתבי לי הודעה למורה בבקשה להגשה מאוחרת']) ok(!C.isDoMyWork(ctx, q), `allowed: ${q}`);
ok(!C.isDoMyWork({ role: 'teacher' }, 'תכתבי לי דף עבודה'), 'a teacher may ask for a worksheet');
// tests that may be missing
const live = { live: true, role: 'student' }; LIVE.errors = ['שיעורי בית: אין תשובה'];
ok(/לא כל המבחנים/.test(C.missingNote(live, 'מתי המבחן הבא?')), 'a question about tests: check in Mashov too');
ok(/שיעורי בית/.test(C.missingNote(live, 'מה יש להגיש?')) && !C.missingNote(live, 'מה הממוצע שלי?'), 'a source that failed is named, only where it matters');
ok(/נכון לאתמול/.test(C.missingNote(live, 'מה יש לי מחר?', { offline: { savedAt: 'x' }, when: () => 'אתמול' })), 'no internet: how old the data is');
ok(!C.missingNote({ live: false }, 'מתי המבחן הבא?') && !C.missingNote(live, 'כמה קיבלתי במבחן?'), 'not in the demo, not for a grade');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
