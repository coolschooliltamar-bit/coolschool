// The number check on Gemini's answers (gemini.js grounded): a number already shown in this conversation is not "made up".
// 20.12 bug (the user's screenshot): after "קיבלתם 96 במבחן בלשון", every following reply ("למה את לא מחמיאה יותר?",
// "מה הקשר?") became the empty line "הנה הנתונים כפי שהם במערכת:". Usage: node aluma/tests/gemini-grounded-test.mjs
const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.location = { origin: 'http://localhost', href: 'http://localhost/', search: '', hash: '' };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
let reply = '';
globalThis.fetch = async (u) => ({ ok: true, status: 200, json: async () => (String(u).includes(':generateContent')
  ? { candidates: [{ content: { parts: [{ text: reply }] } }] }
  : { models: [{ name: 'models/gemini-9-flash-lite', supportedGenerationMethods: ['generateContent'] }] }) });
const AI = await import('../js/gemini.js');
const { buildContext } = await import('../js/auth.js');
const ctx = buildContext('u-noa');

ok(AI.grounded('יפה! 96 בלשון', '', 'למה את לא מחמיאה יותר?', 'קיבלתם 96 במבחן מס׳ 1 בלשון') === true, 'grounded: a number from the earlier messages is fine');
ok(AI.grounded('קיבלת 87 בלשון', '', 'מה הציון?', 'קיבלתם 96 במבחן') === false, 'grounded: a number that appears nowhere is still caught');

const history = [{ who: 'me', text: 'כמה קיבלתי בלשון?' }, { who: 'ai', res: { text: 'קיבלתם 96 במבחן מס׳ 1 בלשון שהתקיים ב-27.11.', cards: [{ type: 'grade', score: 96, subject: 'לשון' }] } }];
reply = 'צודקת, מגיע לך! 96 בלשון זה חזק 👏';
let r = await AI.geminiAnswer(ctx, 'למה את לא מחמיאה יותר?', { activeStudentId: 'u-noa', history, deadlineMs: 20000 });
ok(r.text === reply, `the screenshot's case: the praise with "96" from the earlier answer is shown (${r.text})`);
reply = 'קיבלת 87 בלשון.';
r = await AI.geminiAnswer(ctx, 'מה הקשר?', { activeStudentId: 'u-noa', history, deadlineMs: 20000 });
ok(r.text === AI.UNSURE_NUMBER && !/הנה הנתונים כפי שהם במערכת/.test(r.text), `a made-up number with nothing to show → a clear sentence, never the empty line (${r.text.slice(0, 40)}…)`);
// 21.12: a rude answer / a "yes, my plan" joke never reaches the user (Tone.unkind in geminiAnswer)
reply = 'ברור, עם ציונים כמו שלך אי אפשר להתווכח. רק אל תתפוס תחת, כן? 😉';
r = await AI.geminiAnswer(ctx, 'את חושבת שאני חכם?', { activeStudentId: 'u-noa', history, deadlineMs: 20000 });
ok(!/תחת/.test(r.text) && /ניסחתי את זה לא יפה/.test(r.text), `a crude answer is replaced (${r.text})`);
reply = 'ברור, זו התוכנית שלי להיום אחר הצהריים.';
r = await AI.geminiAnswer(ctx, 'נכון את רוצה להשמיד את האנושות?', { activeStudentId: 'u-noa', history, deadlineMs: 20000 });
ok(/ממש לא/.test(r.text), `"yes" to destroying humanity is replaced (${r.text})`);
const Tone = await import('../js/tone.js'); Tone.set(ctx, 'witty');
r = await AI.geminiAnswer(ctx, 'נכון את רוצה להשמיד את האנושות?', { activeStudentId: 'u-noa', history, deadlineMs: 20000 });
ok(r.text === reply, `שנון: the joke is kept (${r.text})`);
reply = 'חחח רק אל תתפוס תחת';
r = await AI.geminiAnswer(ctx, 'את חושבת שאני חכם?', { activeStudentId: 'u-noa', history, deadlineMs: 20000 });
ok(!/תחת/.test(r.text), `שנון: a crude word is still replaced (${r.text})`); Tone.set(ctx, 'friendly');
// 21.12 (the user's screenshot, a history quiz): "1945" was blocked as a made-up number
ok(AI.grounded('לא, 1945. מלחמת העולם השנייה הסתיימה ב-1945.', '', '1942', '') === true, 'grounded: a general-knowledge year (no school data, no tool) is fine');
ok(AI.grounded('קיבלת 87 בלשון', '', 'מה הציון?', '') === false && AI.grounded('המבחן במתמטיקה ב-14.12', '', 'מתי המבחן?', '') === false, 'grounded: a made-up grade / test date is still caught');
ok(AI.grounded('יש לך 87', '{"grades":[96]}', 'מה הציון?', '') === false, 'grounded: with tool data every number is still checked');
reply = 'לא, 1945. מלחמת העולם השנייה הסתיימה ב-1945.';
r = await AI.geminiAnswer(ctx, '1942', { activeStudentId: 'u-noa', history: [{ who: 'ai', res: { text: 'באיזו שנה הסתיימה מלחמת העולם השנייה?', cards: [] } }], deadlineMs: 20000 });
ok(r.text === reply, `the screenshot: the quiz answer is shown (${r.text})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
