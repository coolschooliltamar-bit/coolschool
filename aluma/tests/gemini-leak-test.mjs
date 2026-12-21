// 21.12 (the user's screenshot): the model's own thinking appeared in the answer ("המשתמש שואל… אני צריכה לענות…
// תשובה משוננת: …"). gemini.js shows only the real answer, asks once more when there is none, and never shows parts
// Google marks as thinking. Usage: node aluma/tests/gemini-leak-test.mjs
const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.location = { origin: 'http://localhost', href: 'http://localhost/', search: '', hash: '' };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
let replies = [], calls = 0;
globalThis.fetch = async (u) => ({ ok: true, status: 200, json: async () => {
  if (!String(u).includes(':generateContent')) return { models: [{ name: 'models/gemini-9-flash-lite', supportedGenerationMethods: ['generateContent'] }] };
  calls++; const r = replies.shift(); return { candidates: [{ content: { parts: Array.isArray(r) ? r : [{ text: r }] } }] }; } });
const AI = await import('../js/gemini.js');
const { buildContext } = await import('../js/auth.js');
const ctx = buildContext('u-noa');
const shot = 'המשתמש שואל "נכון סיני גי?" (כנראה מתכוון ל-ChatGPT או משהו דומה).\nאני אלומה, עוזרת ה-AI של בית הספר. אני צריכה לענות בקצרה, בשנינות ובקלילות, בלי לצאת מהדמות ובלי להגיד שאני ChatGPT.\nאני לא צריכה להפעיל שום כלי כי זו שאלה כללית על הזהות שלי.\n\nתשובה משוננת: לא, אני אלומה, הגרסה הבית-ספרית שלא תעשה לך שיעורי בית אבל כן תציל אותך ממבחנים בהפתעה.';
const real = 'לא, אני אלומה, הגרסה הבית-ספרית שלא תעשה לך שיעורי בית אבל כן תציל אותך ממבחנים בהפתעה.';
ok(AI.leaked(shot) && AI.unleak(shot) === real, 'the screenshot: the thinking is spotted and only the answer is kept');
const ask = async q => AI.geminiAnswer(ctx, q, { activeStudentId: 'u-noa', deadlineMs: 20000 });
replies = [shot]; calls = 0; let r = await ask('נכון סיני גי?');
ok(r.text === real && calls === 1, `in the chat: only the real answer (${r.text.slice(0, 30)}…)`);
replies = ['המשתמש שואל מה שלומי. אני צריכה לענות בקצרה.', 'הכול טוב, תודה! במה אפשר לעזור?']; calls = 0; r = await ask('מה שלומך?');
ok(r.text === 'הכול טוב, תודה! במה אפשר לעזור?' && calls === 2, 'thinking with no answer → asked once more');
replies = ['המשתמש שואל משהו.', 'המשתמש שואל שוב.']; calls = 0; r = await ask('מה?');
ok(!/המשתמש/.test(r.text) && calls === 2, `twice thinking → a short sentence, never the thinking (${r.text})`);
replies = [[{ text: 'צריך לבדוק מה הציון…', thought: true }, { text: 'שלום! במה אפשר לעזור?' }]]; r = await ask('היי');
ok(r.text === 'שלום! במה אפשר לעזור?', 'a part Google marks as thinking is never shown');
for (const t of ['יש לך מבחן בלשון ביום חמישי.', 'I need to know which subject you mean.', 'Let me know if you want more.', 'התשובה הנכונה היא ב.', 'המשתמש הראשי באפליקציה הוא ההורה.'])
  ok(!AI.leaked(t), 'a normal answer is not touched: ' + t);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
