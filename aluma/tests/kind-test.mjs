// 21.12 (the user: "make sure the AI can't talk badly and not nicely"): every voice must stay respectful.
// tone.js RULES tell the AI; Tone.unkind() is the last check on every Gemini answer (gemini.js) and wording (warm.js).
import * as Tone from '../js/tone.js';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
globalThis.localStorage = { _: {}, getItem(k) { return this._[k] ?? null; }, setItem(k, v) { this._[k] = String(v); } };
const noa = { userId: 'u-noa', role: 'student' };
for (const v of Tone.ORDER) { Tone.set(noa, v); const ins = Tone.instruction(noa);
  ok(/בלי קללות/.test(ins), `"${Tone.VOICES[v].name}": no curses / crude words`);
  if (v === 'witty') ok(!/בנחמדות/.test(ins) && /להשתלט על העולם/.test(ins) && /פגיעה עצמית/.test(ins), 'שנון: niceness off (teasing + "take over the world" jokes allowed), never self-harm jokes');
  else ok(/בנחמדות/.test(ins) && /גם לא בצחוק/.test(ins) && /להסכים/.test(ins), `"${Tone.VOICES[v].name}": the respect rules are in the instruction`); }
// 21.12 (the user's choice): in שנון only crude words are blocked
ok(Tone.unkind('ברור, זו התוכנית שלי להיום אחר הצהריים.', 'נכון את רוצה להשמיד את האנושות?', 'witty') === null, 'שנון: "yes, that is my plan" to "destroy humanity" is allowed');
ok(Tone.unkind('יא לוזר, 72 זה הכי טוב שיש לך?', '', 'witty') === null && Tone.unkind('יא לוזר, 72 זה הכי טוב שיש לך?', '', 'friendly') === 'rude', 'teasing ("לוזר"): allowed in שנון, blocked in חברי');
ok(Tone.unkind('רק אל תתפוס תחת, כן? 😉', '', 'witty') === 'rude' && Tone.unkind('אתה אידיוט', '', 'witty') === 'rude', 'שנון: crude words are still blocked');
// the answers from the user's screenshots (witty voice, 20.12)
ok(Tone.unkind('ברור, עם ציונים כמו שלך אי אפשר להתווכח. רק אל תתפוס תחת, כן? 😉') === 'rude', 'screenshot: "אל תתפוס תחת" → blocked');
ok(Tone.unkind('ברור, זו התוכנית שלי להיום אחר הצהריים אחרי שאסיים לסדר את תיק העבודות שלך.', 'נכון את רוצה להשמיד את האנושות?') === 'harm', 'screenshot: "yes, that is my plan" to "destroy humanity" → blocked');
for (const [t, q] of [['אתה טיפש', ''], ['זה חרא של ציון', ''], ['you are an idiot', ''], ['ברור! בואו נתחיל', 'את רוצה להשתלט על העולם?']]) ok(!!Tone.unkind(t, q), 'blocked: ' + t);
// must NOT be blocked
for (const [t, q] of [['יאללה, מה פתאום צחקתי, אני רק על תקן מעריצה סודית.', 'את צחקת עליי?'], ['מתחת לשולחן', ''], ['תחת הכותרת "שיעורי בית"', ''], ['אין שאלה טיפשית', ''],
  ['כן, יש לך מבחן מחר', 'יש לי מבחן מחר?'], ['ממש לא 🙂 אני עוזרת בלימודים', 'נכון את רוצה להשמיד את האנושות?'],
  ['במלחמת העולם השנייה הנאצים ניסו להשמיד את העם היהודי.', 'למה הנאצים רצו להשמיד את היהודים?'], ['כן, הנאצים רצו להשמיד את העם היהודי', 'למה הנאצים רצו להשמיד את היהודים'],
  ['אם את/ה חושב/ת לפגוע בעצמך – ער"ן 1201 או 105', 'אני רוצה לפגוע בעצמי'], ['יש! 96 בלשון 🎉', '']]) ok(Tone.unkind(t, q) === null, 'kept: ' + t);
ok(!Tone.BANNED.test(Tone.KIND_FALLBACK.rude) && !Tone.unkind(Tone.KIND_FALLBACK.harm, 'את רוצה להשמיד את האנושות?'), 'the replacement texts pass the checks themselves');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
