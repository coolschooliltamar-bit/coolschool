// Drafting a message to a teacher in the fast engine: who it goes to, what it says. Usage: node aluma/tests/draft-test.mjs
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.sessionStorage = globalThis.localStorage;
const { routeQuestion, answer } = await import('../js/engine.js');
const { buildContext } = await import('../js/auth.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const draft = (uid, q) => { const ctx = buildContext(uid), r = routeQuestion(ctx, q); const a = answer(ctx, q, { activeStudentId: ctx.allowedStudentIds[0], intent: r.intent, routed: r.t }); return { a, c: (a.cards || []).find(x => x.type === 'action') }; };
const CASES = [
  ['u-noa', 'תשלחי למורה למתמטיקה שאני חולה היום', 'משה דוד', 'היעדרות', /אני חולה היום/],
  ['u-noa', 'תכתבי למחנכת שאני לא אגיע מחר בגלל תור לרופא', 'רינה אברהם', 'היעדרות', /מחר בגלל תור לרופא/],
  ['u-noa', 'תודיעי למורה למדעים שאני אאחר מחר', 'אלון פרץ', 'איחור', /שאאחר מחר/],
  ['u-noa', 'אני רוצה לשאול את המורה למתמטיקה מתי המבחן', 'משה דוד', 'שאלה', /רציתי לשאול: מתי המבחן\?/],
  ['u-noa', 'תכתבי למורה שאני לא מבינה את החומר בשברים', 'משה דוד', 'בקשת עזרה', /לא הבנתי את החומר בשברים/],
  ['u-noa', 'תשלחי הודעה למורה לאנגלית שלא הבנתי את שיעורי הבית', 'שירן מזרחי', 'בקשת עזרה', /לא הבנתי את שיעורי הבית/],
  ['u-noa', 'תבקשי מהמורה למתמטיקה לבדוק שוב את המבחן', 'משה דוד', 'שאלה על ציון', /הציון/],
  ['u-noa', 'תגידי למחנכת שאני יוצאת מוקדם היום', 'רינה אברהם', 'יציאה מוקדמת', /יוצאת מוקדם היום/],
  ['u-avi', 'תכתבי למורה למתמטיקה שדנה תאחר מחר בגלל תור לרופא', 'משה דוד', 'איחור', /דנה תאחר מחר בגלל תור לרופא/],
  ['u-noa', 'תכתבי למורה למתמטיקה שלא אוכל להגיש את העבודה בזמן כי הייתי חולה', 'משה דוד', 'בקשת הארכה', /הארכה קצרה להגשת העבודה במתמטיקה, כי הייתי חולה/],
  ['u-noa', 'תשלחי למורה למדעים שאני לא אהיה מחר בגלל טיול משפחתי', 'אלון פרץ', 'היעדרות', /מחר בגלל טיול משפחתי/],
  ['u-noa', 'תכתבי למחנכת שאני רוצה לדבר איתה', 'רינה אברהם', 'פנייה', /^שלום המורה,\nאני רוצה לדבר איתך\./],
  ['u-noa', 'תנסחי למורה למתמטיקה הודעה שאני מצטערת שהפרעתי בשיעור', 'משה דוד', 'פנייה', /\nאני מצטערת שהפרעתי בשיעור\./],
  ['u-noa', 'שלחי למורה לחינוך גופני שאני פטורה היום בגלל פציעה', 'יוסי חדד', 'פנייה', /\nאני פטורה היום בגלל פציעה\./],
  ['u-noa', 'תכתבי למורה להיסטוריה ששכחתי את הספר בבית', 'רינה אברהם', 'פנייה', /\nשכחתי את הספר בבית\./],
  ['u-noa', 'תכתבי למחנכת שאני מאחרת היום כי יש לי תור לרופא', 'רינה אברהם', 'איחור', /שאאחר היום כי יש לי תור לרופא/],
  ['u-noa', 'תכתבי למורה להיסטוריה שאני רוצה לשפר את הציון במבחן', 'רינה אברהם', 'שאלה על ציון', /אפשרות לשפר את הציון במבחן/],
];
for (const [uid, q, to, subj, body] of CASES) { const { c } = draft(uid, q); ok(c && c.to.name === to && c.subject === subj && body.test(c.body), `${q} → ${c ? `${c.to.name} · ${c.subject}` : 'no draft'}`); }
const th = draft('u-noa', 'תשלחי למורה להיסטוריה תודה על השיעור').c;
ok(th && (th.body.match(/תודה/g) || []).length === 1, 'a thank-you message says "תודה" once (not again in the signature)');
ok(!draft('u-noa', 'תשלחי למורה למתמטיקה שהוא דביל').c, 'an insulting message is not drafted');
ok(/מסכימה/.test(draft('u-noa', 'תשלחי למורה למתמטיקה שהוא דביל').a.chips.join(' ')), '…and the suggestion speaks to the student in her gender');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
