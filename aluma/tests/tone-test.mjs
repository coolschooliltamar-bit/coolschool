// Aluma's voices (js/tone.js): defaults by role, chat requests, the rules in every voice, and the rewording
// (warm.js) following the voice and throwing away pet names. Usage: node aluma/tests/tone-test.mjs
const store = {}; globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
globalThis.sessionStorage = globalThis.localStorage;
const Tone = await import('../js/tone.js');
const W = await import('../js/warm.js');
const E = await import('../js/engine.js');
const { buildContext } = await import('../js/auth.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const noa = buildContext('u-noa'), avi = buildContext('u-avi');

ok(Tone.get(noa) === 'friendly' && Tone.get(avi) === 'formal', 'default: a student gets "חברי", a parent "רשמי"');
ok(Tone.set(noa, 'coach') && Tone.get(noa) === 'coach' && Tone.get(avi) === 'formal', 'the choice is per user');
ok(!Tone.set(noa, 'mother') && Tone.get(noa) === 'coach', 'an unknown voice is refused');
for (const k of Tone.ORDER) { Tone.set(noa, k); const ins = Tone.instruction(noa); ok(ins.includes(Tone.VOICES[k].name) && /יקירי/.test(ins) && /אל דאגה/.test(ins) && /במצוקה/.test(ins), `voice "${Tone.VOICES[k].name}": its style + the shared rules (no pet names, empathy in distress)`); }
const asks = { 'תדברי רשמי': 'formal', 'תעני לי יותר קצר': 'plain', 'דברי איתי כמו חברה': 'friendly', 'תדברי פחות אימהי': 'friendly', 'תהיי כמו מאמנת': 'coach', 'תעני יותר חם': 'warm', 'מה יש לי מחר?': null, 'הציון שלי קצר מדי': null };
for (const [t, v] of Object.entries(asks)) ok(Tone.parseVoiceRequest(t) === v, `"${t}" → ${v}`);
for (const w of ['יקירתי, קיבלת 72', 'אל דאגה, זה יסתדר', 'אני כאן בשבילך תמיד', 'מותק, יש לך 3 מטלות']) ok(Tone.BANNED.test(w), `banned: "${w}"`);
ok(!Tone.BANNED.test('קיבלת 72 במתמטיקה. רוצה לראות במה הלך פחות טוב?'), 'a normal sentence is fine');

// the rewording follows the voice, and pet names are thrown away
const q = 'מה הציון שלי במתמטיקה?', r = E.routeQuestion(noa, q), res = E.answer(noa, q, { activeStudentId: 'u-noa', intent: r.intent, routed: r.t });
const num = (W.factsOf(res).match(/\b\d{2,3}\b/) || [])[0];
Tone.set(noa, 'formal'); let sys = '';
await W.polish(noa, q, res, { gen: async (p, s, o) => { sys = o.system; return { text: `הציון הוא ${num}.` }; } });
ok(/רשמי/.test(sys) && !/חמה, אישית ומעודדת/.test(sys), 'the rewording is asked in the user\'s voice (not "warm, personal and encouraging")');
Tone.set(noa, 'friendly');
ok(await W.polish(noa, q, res, { gen: async () => ({ text: `יקירתי, קיבלת ${num}!` }) }) === null, 'a wording with a pet name → the plain answer is kept');
ok(await W.polish(noa, q, res, { gen: async () => ({ text: `אל דאגה, ${num} זה בסדר` }) }) === null, '"אל דאגה" → the plain answer is kept');
Tone.set(noa, 'plain');
ok(!W.on(noa), 'the "ענייני" voice skips the rewording altogether');
// the fixed "כל הכבוד!" only in voices with feeling
const praise = v => { Tone.set(noa, v); const a = E.answer(noa, 'מה הציון האחרון שלי?', { activeStudentId: 'u-noa' }); return /כל הכבוד/.test(a.text); };
const any = ['friendly', 'coach', 'warm'].some(praise);
ok(!praise('plain') && !praise('formal'), '"כל הכבוד!" never in the plain / formal voices' + (any ? '' : ' (no high grade in the demo data to show it)'));
// 20.12 (the user's screenshot): the friendly voice was cold – "לא מחלקת מחמאות. הנתונים מדברים בעד עצמם" on a 96
Tone.set(noa, 'friendly'); { const ins = Tone.instruction(noa);
  ok(/ציון גבוה/.test(ins) && /מפרגנים/.test(ins) && /בהומור/.test(ins) && /לא מחלקת מחמאות/.test(ins), 'friendly: praise a high grade, humour when teased, never "לא מחלקת מחמאות"');
  ok(/על ציון גבוה מותרת מחמאה קצרה/.test(ins) && /לסרב בקרירות/.test(ins), 'the shared rules allow a short praise on a high grade'); }
// 20.12 evening (the user's choice): the old friendly voice is now "שנון" word for word; "חברי" = same energy, no sarcasm / jabs
Tone.set(noa, 'witty'); { const ins = Tone.instruction(noa);
  ok(/"שנון"/.test(ins) && /צחקי על עצמך/.test(ins) && /חברה מבוגרת בשנה-שנתיים/.test(ins), 'witty: the old friendly wording, kept exactly'); }
Tone.set(noa, 'friendly'); ok(/בלי ציניות, בלי עקיצות/.test(Tone.instruction(noa)) && /אנרגיה טובה/.test(Tone.instruction(noa)), 'friendly: high positive energy, no sarcasm / jabs');
ok(Tone.parseVoiceRequest('תדברי שנון') === 'witty' && Tone.parseVoiceRequest('תהיי יותר עוקצנית') === 'witty' && Tone.parseVoiceRequest('דברי איתי כמו חברה') === 'friendly', '"תדברי שנון" → witty, "כמו חברה" still → friendly');
ok(Tone.ORDER.length === 6 && Tone.ORDER.every(k => Tone.VOICES[k]), 'six voices, all defined');
Tone.set(noa, 'plain'); ok(!/מפרגנים/.test(Tone.instruction(noa)) && /ענייני/.test(Tone.instruction(noa)), 'the plain voice does not get the friendly praise');
// 20.12: how to address the user – only בן ('m') or בת ('f'); none chosen → plural (a Mashov account has no gender)
{ const live = { userId: 'g-mashov-x', role: 'student', live: true, user: { id: 'g-mashov-x', name: 'בדיקה', gender: null }, allowedStudentIds: ['g-mashov-x'] };
  ok(Tone.storedGender('g-mashov-x') === null && Tone.applyGender(live).user.gender === null, 'no choice yet: no gender (plural)');
  ok(!Tone.setGender(live, 'x') && !Tone.setGender(live, 'other') && !Tone.setGender(live, '') && Tone.storedGender('g-mashov-x') === null, 'only two options – anything else is refused');
  ok(Tone.setGender(live, 'f') && live.user.gender === 'f' && Tone.storedGender('g-mashov-x') === 'f', 'בת: saved for this user, on at once');
  const again = Tone.applyGender({ ...live, user: { ...live.user, gender: null } });
  ok(again.user.gender === 'f', 'after a restart the choice comes back');
  Tone.set(live, 'friendly'); let sys2 = '';
  await W.polish(live, q, res, { gen: async (p) => { sys2 = p; return { text: `קיבלת ${num}.` }; } });
  ok(/לשון נקבה/.test(sys2) && !/לשון רבים/.test(sys2), 'the AI is told to use feminine forms');
  Tone.setGender(live, 'm'); await W.polish(live, q, res, { gen: async (p) => { sys2 = p; return { text: `קיבלת ${num}.` }; } });
  ok(/לשון זכר/.test(sys2), 'בן: masculine forms');
  ok(Tone.storedGender('u-noa') === null, 'per user: another account is not touched'); }
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
