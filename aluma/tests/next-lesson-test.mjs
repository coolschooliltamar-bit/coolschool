// "מה השיעור הבא" goes by the clock (30.12: a Mashov account got the day's first lesson).
// Usage: node aluma/tests/next-lesson-test.mjs
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.sessionStorage = globalThis.localStorage;
const D = await import('../js/data.js'), G = await import('../js/google.js'), E = await import('../js/engine.js');
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const sun = new Date(); sun.setHours(0, 0, 0, 0); while (sun.getDay() !== 0) sun.setDate(sun.getDate() + 1);
const at = (d, h, m) => { const x = new Date(sun); x.setDate(x.getDate() + d); x.setHours(h, m, 0, 0); return x; };
const L = [['מתמטיקה', 8, 0, 8, 45], ['אנגלית', 8, 50, 9, 35], ['היסטוריה', 9, 50, 10, 35]];
const events = [0, 1].flatMap(d => [{ title: 'טיול', start: at(d, 0, 0).toISOString(), allDay: true, kind: 'event' }, ...L.map(([t, a, b, c, e], i) => ({ title: t, start: at(d, a, b).toISOString(), end: at(d, c, e).toISOString(), lesson: i + 1, location: `חדר 11${i}` }))]);
Object.assign(G.LIVE, { fetchedAt: new Date().toISOString(), source: 'משוב', calSource: 'משוב (מערכת שעות)', courses: [], assignments: [], grades: [], announcements: [], teachers: [], attendance: [], events, errors: [] });
const ctx = { userId: 'g-1', role: 'student', live: true, mashov: true, user: { id: 'g-1', name: 'Test User' }, allowedStudentIds: ['g-1'], classIds: [], scopes: { schedule: true, grades: true } };
const q = (when, text) => { D.tick(when.getTime()); const r = E.routeQuestion(ctx, text); return r.intent ? E.answer(ctx, text, { activeStudentId: 'g-1', intent: r.intent, routed: r.t }).text : `(Gemini: ${r.why})`; };
const has = (when, text, ...w) => { const a = q(when, text); ok(w.every(x => a.includes(x)), `${when.getHours()}:${String(when.getMinutes()).padStart(2, '0')} ${text} → ${a}`); };
has(at(0, 7, 0), 'מה השיעור הבא?', 'מתמטיקה', '08:00');
has(at(0, 8, 20), 'מה השיעור הבא?', 'אנגלית', 'היום ב-08:50', '30 דקות');
has(at(0, 9, 0), 'מה השיעור הבא שלי', 'היסטוריה', '09:50');
has(at(0, 9, 0), 'איזה שיעור יש לי עכשיו', 'אנגלית', '09:35');
has(at(0, 9, 40), 'מה יש לי עכשיו?', 'הפסקה', 'היסטוריה');
has(at(0, 9, 0), 'כמה זמן נשאר לשיעור', 'היסטוריה', '50 דקות');
has(at(0, 16, 48), 'מה השיעור הבא?', 'היום כבר אין', 'מחר ב-08:00', 'מתמטיקה');
E.setChangeOf(e => (e.title === 'אנגלית' ? { kind: 'cancelled' } : null));
has(at(0, 8, 20), 'מה השיעור הבא?', 'היסטוריה'); E.setChangeOf(() => null);
ok(D.lessonState(at(0, 8, 0), at(0, 8, 45), at(0, 9, 0)) === 'past' && D.lessonState(at(0, 8, 0), at(0, 8, 45), at(0, 8, 10)) === 'cur' && D.lessonState(at(0, 8, 0), at(0, 8, 45), at(1, 9, 0)) === '' && D.lessonState(at(0, 8, 0), null) === '', 'lessonState: past / now today only');
// the demo timetable too, when the app has been open since the morning
const demo = { userId: 'u-noa', role: 'student', user: { id: 'u-noa', name: 'נועה' }, allowedStudentIds: ['s-noa'], classIds: [], scopes: { schedule: true, grades: true, assignments: true } };
try { const S = (await import('../js/data.js')).STUDENTS; demo.allowedStudentIds = [S[0].id]; D.tick(at(0, 7, 0).getTime()); const f = () => E.answer(demo, 'מה השיעור הבא', { activeStudentId: S[0].id, intent: 'schedule', routed: ' מה השיעור הבא ' }).text; const a = f(); D.tick(at(0, 10, 0).getTime()); const b = f(); ok(a !== b, `demo: ${a} → ${b}`); } catch (e) { ok(false, 'demo ' + e.message); }
// what Gemini gets (other wordings): the time, the phone's hours, and which lesson is over / now / next
{
  const store = { 'aluma-gemini-key': 'x' }; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  globalThis.location = { origin: 'http://localhost', href: 'http://localhost/', search: '', hash: '' };
  const sent = []; let n = 0;
  globalThis.fetch = async (u, o) => ({ ok: true, status: 200, json: async () => { if (!String(u).includes(':generateContent')) return { models: [{ name: 'models/gemini-9-flash-lite', supportedGenerationMethods: ['generateContent'] }] };
    sent.push(JSON.parse(o.body)); return { candidates: [{ content: { parts: [n++ ? { text: 'השיעור הבא הוא היסטוריה ב-09:50. עכשיו 09:00.' } : { functionCall: { name: 'get_schedule', args: { day_offset: 0 } } }] } }] }; } });
  const AI = await import('../js/gemini.js'); D.tick(at(0, 9, 0).getTime());
  const r = await AI.geminiAnswer(ctx, 'תגידי, לאן אני הולך אחרי ההפסקה?', { activeStudentId: 'g-1', deadlineMs: 20000 });
  ok(/השעה עכשיו: 09:00/.test(JSON.stringify(sent[0].systemInstruction)), 'Gemini is told the time');
  const js = JSON.stringify(sent[1].contents), ev = js.match(/"title":"(מתמטיקה|אנגלית|היסטוריה)"[^}]*/g) || [];
  ok(ev.length === 3 && /"status":"past"/.test(ev[0]) && /"status":"now"/.test(ev[1]) && /"start":"09:50".*"status":"next"/.test(ev[2]), 'Gemini gets past / now / next: ' + ev.join(' | '));
  ok(/09:50/.test(r.text) && /09:00/.test(r.text), 'its answer with the time is shown: ' + r.text);
  D.tick(at(0, 14, 55).getTime()); ok(!AI.grounded('קיבלת 55 במבחן', '', 'מה הציון?', ''), 'the minutes of the clock do not let a made-up grade through');
}
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
