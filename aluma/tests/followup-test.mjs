// Follow-ups (training 28.12): "ובאנגלית?" after a grade, "ומה הממוצע שם?", "ובהיסטוריה?" after homework → the full
// question of the same topic; anything else is left as it is (null). engine.js followUp.
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.sessionStorage = globalThis.localStorage;
const { followUp } = await import('../js/engine.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const G = { text: 'מה הציון שלי בלשון', intent: 'grades' };
ok(followUp(G, 'ובאנגלית?') === 'מה הציון שלי באנגלית', 'ובאנגלית? → the grade in English');
ok(followUp({ text: 'מה הציון שלי באנגלית', intent: 'grades' }, 'ומה הממוצע שם?') === 'מה הממוצע שלי באנגלית', 'ומה הממוצע שם? → the average of the same subject');
ok(followUp({ text: 'מה צריך להגיש השבוע', intent: 'assignments' }, 'ובהיסטוריה?') === 'מה צריך להגיש בהיסטוריה', 'ובהיסטוריה? after homework → homework in history');
ok(followUp({ text: 'מי המורה לאנגלית', intent: 'teachers' }, 'ולמתמטיקה?') === 'מי המורה למתמטיקה', 'ולמתמטיקה? → the teacher');
ok(followUp(G, 'וכמה חיסורים יש לי שם?') === 'כמה חיסורים יש לי בלשון', 'a new topic + "שם" → that topic in the same subject');
ok(followUp(G, 'ותודה רבה') === null && followUp(G, 'ואיך אני משפרת את הציון בלשון כדי שאצליח בבגרות בסוף') === null, 'not a follow-up (thanks / a long question) → left as is');
ok(followUp(null, 'ובאנגלית?') === null && followUp({ text: 'מה יש לי מחר', intent: 'schedule' }, 'ומחרתיים?') === null, 'no earlier fast answer / days (already handled) → left as is');
ok(followUp(G, 'מה הציון שלי באנגלית') === null, 'a full question (no "ו") → left as is');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
