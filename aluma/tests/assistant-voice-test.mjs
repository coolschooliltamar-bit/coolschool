// 30.12 (the user: "her Hebrew is terrible and I can't hold a conversation"): what the phone's assistant SAYS and what it
// takes from what was HEARD (assistant.js forEar / spoken / clean). Run: node aluma/tests/assistant-voice-test.mjs
import { forEar, spoken, clean, sayTime } from '../js/assistant.js';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
ok(sayTime('08', '00') === 'שמונה' && sayTime('08', '30') === 'שמונה וחצי' && sayTime('11', '25') === 'אחת עשרה 25' && sayTime('13', '15') === 'אחת ורבע', 'times in words');
ok(forEar('מחר ב-08:00') === 'מחר בשמונה', '"ב-08:00" → "בשמונה"');
ok(forEar('ביום חמישי (31.12) – מחר') === 'ביום חמישי – מחר', 'no date after a day name');
ok(forEar('עד 4.1') === 'עד 4 בינואר' && forEar('ציון 88.5') === 'ציון 88.5', 'a date in words, a decimal number left');
const next = spoken({ text: 'השיעור הבא: **מחר ב-08:00** – מתמטיקה, חדר 110.', cards: [{ type: 'schedule', lessons: [{ start: '08:00', subject: 'math' }, { start: '08:50', subject: 'history' }] }] });
ok(next === 'השיעור הבא: מחר בשמונה, מתמטיקה, חדר 110.', `an answer is not followed by the whole day: ${next}`);
const list = spoken({ text: 'הציונים האחרונים:', cards: [{ type: 'grade', subject: 'math', title: 'משוואות', score: 84 }] });
ok(/משוואות: 84/.test(list), 'a text that opens the cards reads them');
ok(!/\d{1,2}:\d{2}|\*\*/.test(spoken({ text: 'היום יש לך 6 שיעורים, 08:00–13:20.', cards: [] })), 'no "08:00" or ** left');
ok(clean('היי אלומה תגידי לי מה יש לי מחר') === 'מה יש לי מחר', 'her name and "תגידי לי" dropped');
ok(clean('את יכולה להגיד לי מתי המבחן הבא?') === 'מתי המבחן הבא', '"את יכולה להגיד לי" dropped');
ok(clean('אממ אוקיי מה יש לי היום אלומה') === 'מה יש לי היום', 'fillers + her name at the end');
ok(clean('אלומה') === 'אלומה', 'only her name stays as it is');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
