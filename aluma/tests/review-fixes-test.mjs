// The fixes from the code review of 18.12 (one check per finding). Usage: node aluma/tests/review-fixes-test.mjs
const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
globalThis.sessionStorage = globalThis.localStorage;
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };

// 1) new grades: a failed grades fetch is recognised (app.js then skips the check)
const NG = await import('../js/new-grades.js');
ok(NG.gradesFailed(['ציונים: timeout']) && !NG.gradesFailed(['נוכחות: 500']) && !NG.gradesFailed([]) && !NG.gradesFailed(undefined), '1: a failed grades fetch is recognised ("ציונים: …" only)');

// 2, 3, 6, 7: the fast engine
const E = await import('../js/engine.js');
const { buildContext } = await import('../js/auth.js');
const ctx = buildContext('u-noa');
const ask = q => { const r = E.routeQuestion(ctx, q); return { r, a: E.answer(ctx, q, { activeStudentId: ctx.allowedStudentIds[0], intent: r.intent || undefined, routed: r.t }) }; };
E.setTools(false);
ok(!E.welcome(ctx).chips.some(c => E.TOOL_CHIP.test(c)) && E.TOOL_CHIP.test('בואי נתרגל'), '2: locked – the welcome has no "בואי נתרגל" (or any tool) chip');
ok(ask('כמה XP יש לי?').a.text === E.TOOLS_SOON && ask('כמה קלפים יש לי').a.text === E.TOOLS_SOON, '6: locked – XP / cards questions answer "coming soon"');
E.setTools(true);
ok(ask('כמה XP יש לי?').a.text.includes('XP') && ask('כמה XP יש לי?').a.text !== E.TOOLS_SOON, '6: open – the XP answer is as before');
ok(ask('אני חייבת לסגור את המחשב').r.intent !== 'assignments', '3: "אני חייבת לסגור את המחשב" is not about assignments');
ok(ask('צריך לסגור את העבודה בהיסטוריה').r.intent === 'assignments' && ask('מה אני צריכה לסגור השבוע').r.intent === 'assignments' && ask('יש לי משהו לסגור למחר').r.intent === 'assignments', '3: "לסגור" about schoolwork still means hand in');
ok(ask('ברור?').r.intent !== 'thanks' && ask('מושלם?').r.intent !== 'thanks' && ask('ברור').r.intent === 'thanks', '7: "ברור?" / "מושלם?" are questions, "ברור" is ok');
ok(!/ {2}/.test(ask('איזה אלופה אני').a.text), `7: no double space ("${ask('איזה אלופה אני').a.text}")`);

// 4: more than MAX accounts kept – the oldest one's saved login is deleted from the vault, not left behind
const vault = new Map();
globalThis.alumaSecure = { available: async () => true, save: async (v, k) => { vault.set(k, v); return true; }, load: async k => vault.get(k) ?? null, clear: async k => { vault.delete(k); } };
globalThis.fetch = async () => { throw new Error('no server in this test'); };
const M = await import('../js/mashov-live.js');
const slots = [];
for (let i = 1; i <= 7; i++) {
  vault.set('aluma-mashov-login', `login-${i}`); vault.set('aluma-mashov-keep', '1');
  ok(await M.park({ userId: `u${i}`, name: `חשבון ${i}` }), `4: account ${i} parked`);
  slots.push((await M.accounts()).find(a => a.userId === `u${i}`).slot);
}
const list = await M.accounts();
ok(list.length === 6 && !list.some(a => a.userId === 'u1'), '4: six accounts kept, the oldest left the list');
ok(!vault.has(`aluma-mashov-login|${slots[0]}`) && vault.get(`aluma-mashov-login|${slots[6]}`) === 'login-7', "4: the oldest account's saved login is deleted from the vault");

console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
