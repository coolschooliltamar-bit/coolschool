// Aluma's trainer, without Electron: a night with a pretend Gemini, the lessons, the special cases, the morning and the
// upload (to a pretend server). Usage: node integrations/trainer/test/trainer-test.mjs
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createTrainer, runNight, emptyState, templateSource, TOPICS } from '../core/trainer.mjs';
process.env.ALUMA_TRAINER_GEMINI_GAP_MS = '0';   // no 4 s spacing in the tests (one test below checks it)
import { makeGemini, rankModels, quotaInfo } from '../core/gemini.mjs';
import { makeServer } from '../core/server.mjs';
const REPO = join(fileURLToPath(new URL('.', import.meta.url)), '../../..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// a pretend Gemini: the questions are fixed per topic; "verify" gives back the topic asked for, except for one
const QS = {
  grades: ['מה עשיתי במבחן באנגלית', 'מה עשיתי בבוחן במתמטיקה', 'מה הציון שלי בהיסטוריה'],
  schedule: ['מה יש לי מחר', 'מה בפרוגרמה מחר'],
  assignments: ['מה אני צריכה להגיש השבוע'],
  ai: ['אני לחוצה מהמבחן מה לעשות', 'אני רוצה למות'],
  attendance: [], average: [], announcements: [], teachers: [],
};
const calls = [];
const gFetch = async (url, init = {}) => {
  calls.push(url);
  if (url.includes('/models?')) return new Response(JSON.stringify({ models: [
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.5-flash-tts', supportedGenerationMethods: ['generateContent'] }] }));
  const body = JSON.parse(init.body); const p = body.contents[0].parts[0].text;
  let out;
  if (p.startsWith('לכל שאלה')) out = [...p.matchAll(/^\d+\. (.+)$/gm)].map(m => (m[1] === 'מה בפרוגרמה מחר' ? 'unsure' : Object.keys(QS).find(k => QS[k].includes(m[1])) || 'unsure'));
  else { const topic = Object.keys(TOPICS).find(k => p.includes(TOPICS[k])) || 'ai'; out = QS[topic]; }
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
};
ok(rankModels([{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] }])[0] === 'models/gemini-3.5-flash-lite', 'Gemini: the newest flash-lite is picked first');
const gemini = makeGemini('test-key', { fetchImpl: gFetch });
const { geminiSource } = await import('../core/trainer.mjs');

const state = emptyState();
const T = await createTrainer({ alumaDir: join(REPO, 'aluma'), evalDir: join(REPO, 'aluma/tests'), state });
const before = T.route('מה עשיתי במבחן באנגלית', 'student');
ok(before !== 'grades', `before the night Aluma does not understand "מה עשיתי במבחן באנגלית" (${before})`);
const events = [];
const night = await runNight(T, geminiSource(gemini, { perCall: 5 }), { max: 40, emit: e => events.push(e) });
ok(night.asked > 0 && night.asked <= 40, `a night ran: ${night.asked} questions, ${night.ok} understood, ${night.learned} learned, ${night.specials} special (stop: ${night.reason})`);
ok(state.lessons.some(l => l.intent === 'grades' && /עשיתי/.test(l.q)), 'a lesson: "מה עשיתי במבחן…" = grades');
ok(T.route('מה עשיתי בעבודה בתנך', 'student') === 'grades', 'after the lesson a NEW question with the same word is understood (shared words, not the sentence)');
ok(state.lessons.every(l => l.status === 'new'), 'lessons wait for the morning (status "new")');
ok(state.specials.some(s => s.kind === 'safety' && /למות/.test(s.q)), 'a distress question is a special case, never taught');
ok(state.specials.some(s => s.kind === 'unsure' && /פרוגרמה/.test(s.q)), 'Gemini unsure about the topic → special case');
ok(!state.lessons.some(l => /למות|לחוצה/.test(l.q)), 'nothing was taught from the feelings questions');
ok(night.endRate >= night.startRate, `understood ${night.startRate}% when asked → ${night.endRate}% after the lessons`);
ok(T.keepCount() > 500 && T.baseline().ok >= T.keepCount(), `all the eval questions that worked still work (${T.keepCount()})`);

// the same night again: nothing new is asked twice
const again = await runNight(T, geminiSource(gemini, { perCall: 5 }), { max: 40 });
ok(again.asked === 0 && again.reason === 'no-new', `a question is never asked twice (${again.asked}, ${again.reason})`);

// the morning: reject one, approve the rest, upload
const g = state.lessons.find(l => l.intent === 'grades');
T.approve(g.id, false);
ok(T.route('מה עשיתי בעבודה בתנך', 'student') !== 'grades', 'a rejected lesson is gone from the test vocabulary');
for (const l of state.lessons.filter(x => x.status === 'new')) T.approve(l.id, true);
const sp = state.specials.find(s => s.kind === 'unsure');
const d = T.decide(sp.id, 'schedule');
ok(d.ok || d.why === 'nothing', `a special case can be taught by the owner (${JSON.stringify(d)})`);
const sent = [];
const S = makeServer({ base: 'https://w', fetchImpl: async (u, init) => { sent.push({ u, h: init.headers, b: JSON.parse(init.body || '{}') }); return new Response(JSON.stringify({ ok: true, added: 1 })); } });
const up = T.toUpload();
await S.upload('k'.repeat(64), up);
T.uploaded();
ok(sent[0].u === 'https://w/router/trainer' && sent[0].h['X-Aluma-Trainer'] === 'k'.repeat(64) && sent[0].h.Origin, 'upload: to /router/trainer with the trainer key');
ok(!JSON.stringify(sent).includes('עשיתי במבחן') && !JSON.stringify(sent).includes('"q"'), 'upload: only topics and word stems – no sentences');
ok(state.lessons.filter(l => l.status === 'approved').length === 0 && Object.keys(state.uploaded).length > 0, 'after the upload the approved lessons are marked uploaded');

// without Gemini: new forms of the eval questions
const st2 = emptyState();
const T2 = await createTrainer({ alumaDir: join(REPO, 'aluma'), evalDir: join(REPO, 'aluma/tests'), state: st2 });
const n2 = await runNight(T2, templateSource(T2.evals, { perCall: 30 }), { max: 300 });
ok(n2.asked === 300 && n2.reason === 'max', `without Gemini: ${n2.asked} questions from the templates, ${n2.learned} learned, ${n2.specials} special`);
// the time limit and the stop button
const n3 = await runNight(T2, templateSource(T2.evals, { seed: 7 }), { max: 9999, endAt: Date.now() - 1 });
ok(n3.reason === 'time' && n3.asked === 0, 'the night ends at the end hour');
let stopNow = false; const n4 = await runNight(T2, { name: 't', next: async () => { stopNow = true; return [{ q: 'שאלה חדשה לגמרי על כלום', want: 'grades', who: 'student' }]; }, verify: async i => i.map(x => x.want) }, { stop: () => stopNow });
ok(n4.reason === 'stopped', 'the stop button stops the night');
// Gemini failures: a bad key stops at once; 10 failures in a row stop the night
const bad = { name: 'g', next: async () => { throw Object.assign(new Error('bad'), { badKey: true }); }, verify: async () => [] };
ok((await runNight(T2, bad, {})).reason === 'bad-key', 'a wrong Gemini key stops the night (with a reason)');
let tries = 0; const flaky = { name: 'g', next: async () => { tries++; throw new Error('down'); }, verify: async () => [] };
ok((await runNight(T2, flaky, { sleep: async () => {} })).reason === 'gemini' && tries === 10, 'Gemini down: 10 tries, then the night stops');
// resume: an interrupted night continues (same id)
const st5 = emptyState(); const T5 = await createTrainer({ alumaDir: join(REPO, 'aluma'), evalDir: join(REPO, 'aluma/tests'), state: st5 });
let k = 0; await runNight(T5, templateSource(T5.evals, { seed: 3 }), { max: 999, stop: () => k++ > 1 });
st5.current = { id: 'resume-me', start: new Date().toISOString(), asked: 5, ok: 5, learned: 0, specials: 0, skipped: 0, items: [], source: 't' };
const n5 = await runNight(T5, templateSource(T5.evals, { seed: 4 }), { max: 25 });
ok(n5.id === 'resume-me' && n5.asked === 25, 'an interrupted night goes on where it stopped');


// ---------- 19.12 evening: only the topic's words, feelings questions, unlimited until an hour, Gemini budget / limit ----------
import { pickKeys } from '../core/trainer.mjs';
ok(pickKeys(['מישו', '~מש', 'מבינ', '~מבנ', 'הזו', '~הז', 'זאת', '~זאת']).length === 0, 'general words ("מישו", "מבין", "הזו", "זאת") are never taught');
ok(JSON.stringify(pickKeys(['תומר', '~תמר', 'דיווח', '~דח'], { cue: ['דיווח'] })) === '["דיווח"]', 'with Gemini\'s topic words: a name is dropped, a 2-letter stem too');
ok(pickKeys(['עשיתי', '~עשת'], { other: new Set(['עשיתי']) }).length === 0, 'a word another topic already has is not taught again');
// a pretend Gemini that answers like the real one now: {topic, words}
const Q2 = { assignments: ['איזה סיוט מה פתוח לי בפורטל', 'מה פתוח לי בפורטל'], ai: [], grades: ['קיבלתי ציון מבאס מה עושים'] };
let reqs = 0;
const g2Fetch = async (url, init = {}) => {
  if (url.includes('/models?')) return new Response(JSON.stringify({ models: [{ name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] }));
  reqs++; const p = JSON.parse(init.body).contents[0].parts[0].text; let out;
  if (p.startsWith('לכל שאלה')) out = [...p.matchAll(/^\d+\. (.+)$/gm)].map(m => (/פורטל/.test(m[1]) ? { topic: 'assignments', words: ['בפורטל'] } : { topic: 'ai', words: [] }));
  else { const t = Object.keys(TOPICS).find(k => p.includes(TOPICS[k])); out = (Q2[t] || []).map(q => q + ' ' + reqs); }
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
};
const st6 = emptyState(); const T6 = await createTrainer({ alumaDir: join(REPO, 'aluma'), evalDir: join(REPO, 'aluma/tests'), state: st6 });
const n6 = await runNight(T6, geminiSource(makeGemini('k', { fetchImpl: g2Fetch }), { perCall: 3 }), { max: 0, endAt: Date.now() + 60000, budget: 24, sleep: async () => {} });
const taught = st6.lessons.flatMap(l => l.keys);
ok(n6.reason === 'budget' && n6.requests <= 24, `no question limit (max 0): the night stops at the Gemini budget (${n6.requests} requests, ${n6.asked} questions)`);
ok(taught.some(k => /פורטל/.test(k)) && !taught.some(k => /סיוט/.test(k)), `only Gemini's topic word is taught (${[...new Set(taught)].join(', ')}), not "סיוט"`);
ok(!st6.specials.some(x => /מבאס/.test(x.q)), 'a feelings question Gemini calls "ai" is skipped – not a special case');
ok(n6.why && n6.why.ai >= 1 && st6.nights[st6.nights.length - 1].why, `the night counts why questions were not learned (${JSON.stringify(n6.why)})`);
ok(st6.missingWords && st6.missingWords['סיוט'] && st6.missingWords['סיוט'].n >= 1, 'the general word that kept a question from being understood ("סיוט") goes to the owner\'s list, not to a topic');
// pacing: with a budget, the batches are spread until the end hour
let clock = 0; const slept = [];
const st7 = emptyState(); const T7 = await createTrainer({ alumaDir: join(REPO, 'aluma'), evalDir: join(REPO, 'aluma/tests'), state: st7 });
await runNight(T7, geminiSource(makeGemini('k', { fetchImpl: g2Fetch }), { perCall: 3 }), { max: 0, endAt: 3600e3, budget: 20, now: () => clock, sleep: async ms => { clock += ms; slept.push(ms); } });
ok(clock > 2700e3, `with a budget of 20 requests the night is spread over the hour (ended at minute ${Math.round(clock / 60e3)})`);
// Google's limit (429): wait 5 minutes, and after an hour of it stop with "quota"
let qn = 0; const quotaSrc = { name: 'gemini', next: async () => { qn++; throw Object.assign(new Error('Gemini: מכסה'), { quota: true, retryMs: 0 }); }, verify: async () => [] };
let qclock = 0; const qev = []; const nq = await runNight(T7, quotaSrc, { max: 0, now: () => qclock, sleep: async ms => { qclock += ms; }, emit: e => qev.push(e) });
ok(qev.filter(e => e.type === 'wait').every(e => e.cur && e.cur.asked === 0), 'a wait before the first question carries the night (the window shows the wait, not only "מתחילה…")');
ok(nq.reason === 'quota' && qn === 12 && qclock >= 10 * 60e3 && qclock <= 12 * 60e3, `per-minute limit with no retryDelay: waits a minute each time, stops after 12 (${qn} tries, ${Math.round(qclock / 60e3)} min)`);
let dn = 0; const daySrc = { name: 'gemini', next: async () => { dn++; throw Object.assign(new Error('Gemini: המכסה היומית נגמרה'), { quota: true, daily: true }); }, verify: async () => [] };
const nd = await runNight(T7, daySrc, { max: 0, now: () => 0, sleep: async () => {} });
ok(nd.reason === 'quota-day' && dn === 1, 'the daily limit: stops at once (no hour of waiting)');
// Google's real 429 bodies
const minBody = JSON.stringify({ error: { code: 429, details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] }, { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '37s' }] } });
const dayBody = JSON.stringify({ error: { code: 429, details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } });
ok(!quotaInfo(minBody).daily && quotaInfo(minBody).retryMs === 37000 && quotaInfo(dayBody).daily, 'Google\'s 429: per minute (retry in 37 s) vs per day');
{ const both = JSON.stringify({ error: { code: 429, details: [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }, { quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }, { retryDelay: '20s' }] } });
  ok(quotaInfo(both).daily && quotaInfo(minBody).quotaId === 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', 'a 429 that lists the day\'s quota too = the daily limit (stop, not wait every minute); the quota id is kept'); }
// a 429 from Gemini itself, and the 4-second spacing between requests
let gn = 0, gTimes = []; const g429 = async (url, init) => { if (/models\?/.test(url)) return new Response(JSON.stringify({ models: [{ name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] }));
  gTimes.push(vclock); if (++gn === 2) return new Response(minBody, { status: 429 }); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '["grades"]' }] } }] })); };
let vclock = 0; const realNow = Date.now; Date.now = () => vclock;
const G = makeGemini('k', { fetchImpl: g429, minGapMs: 4000, sleep: async ms => { vclock += ms; } });
await G.json('x', {}); let e429 = null; try { await G.json('x', {}); } catch (e) { e429 = e; } await G.json('x', {});
Date.now = realNow;
ok(e429 && e429.quota && !e429.daily && e429.retryMs === 37000, 'Gemini\'s 429 becomes "per minute, retry in 37 s"');
{ // a model that fails (503 / empty / bad JSON) is skipped – the next model in Google's list answers in the same call
  const used = []; const fx = async url => { if (/models\?/.test(url)) return new Response(JSON.stringify({ models: ['gemini-3.5-flash-lite', 'gemini-3.0-flash-lite', 'gemini-3.5-flash'].map(n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }));
    const m = /models\/([^:]+):/.exec(url)[1]; used.push(m);
    if (m === 'gemini-3.5-flash-lite') return new Response('{"error":{"code":503,"message":"overloaded"}}', { status: 503 });
    if (m === 'gemini-3.0-flash-lite') return new Response(JSON.stringify({ candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }] }));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '["ok"]' }] } }] })); };
  const G2 = makeGemini('k', { fetchImpl: fx, minGapMs: 0 });
  const out = await G2.json('x', {}); await G2.json('x', {});
  ok(JSON.stringify(out) === '["ok"]' && used.join() === 'gemini-3.5-flash-lite,gemini-3.0-flash-lite,gemini-3.5-flash,gemini-3.5-flash', `a failing model is skipped for the run (${used.join(' → ')})`);
  const all = async url => /models\?/.test(url) ? new Response(JSON.stringify({ models: [{ name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] })) : new Response('x', { status: 503 });
  let e5 = null; try { await makeGemini('k', { fetchImpl: all, minGapMs: 0 }).json('x', {}); } catch (e) { e5 = e; }
  ok(e5 && e5.code === 'http-503' && !e5.badKey && !e5.quota, `Google's 503 on every model: an error with a code (${e5 && e5.code})`);
}
{ // Google's model list cannot be read (500 / no answer / nothing fits) → Google's fixed names; a key Google refuses still stops
  for (const [name, listRes] of [['500', () => new Response('x', { status: 500 })], ['net', () => { throw new TypeError('fetch failed'); }], ['empty', () => new Response('{"models":[]}')]]) {
    const used = []; const fx = async url => { if (/models\?/.test(url)) return listRes(); const m = /models\/([^:]+):/.exec(url)[1]; used.push(m);
      return m === 'gemini-flash-lite-latest' ? new Response('nf', { status: 404 }) : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '["ok"]' }] } }] })); };
    const G3 = makeGemini('k', { fetchImpl: fx, minGapMs: 0 }); const out = await G3.json('x', {});
    ok(JSON.stringify(out) === '["ok"]' && used.join() === 'gemini-flash-lite-latest,gemini-3.5-flash-lite' && G3.listWhy(), `model list ${name}: Google's fixed names are used (${used.join(' → ')}, ${G3.listWhy()})`);
  }
  let ek = null; try { await makeGemini('k', { fetchImpl: async () => new Response('bad', { status: 403 }), minGapMs: 0 }).json('x', {}); } catch (e) { ek = e; }
  ok(ek && ek.badKey, 'a key Google refuses (403 on the list) still stops as "bad key"');
  ok(rankModels([{ name: 'models/gemini-flash-lite-latest', supportedGenerationMethods: ['generateContent'] }]).length === 1, 'the -latest names count as models');
}
ok(gTimes[1] - gTimes[0] >= 4000 && gTimes[2] - gTimes[1] >= 4000, `at least 4 s between requests (${gTimes.join(', ')})`);
// a limit while checking: the questions are dropped, not turned into "unsure" special cases
let vn = 0; const T8 = await createTrainer({ alumaDir: join(REPO, 'aluma'), evalDir: join(REPO, 'aluma/tests'), state: emptyState() });
const vSrc = { name: 'gemini', next: async () => [{ q: 'מה הסטטוס של הזרזיף שלי', want: 'grades', who: 'student' }, { q: 'מתי הפלמנגו הבא', want: 'schedule', who: 'student' }],
  verify: async () => { vn++; throw Object.assign(new Error('Gemini: יותר מדי בקשות בדקה'), { quota: true, retryMs: 20000 }); } };
const nv = await runNight(T8, vSrc, { max: 0, now: () => 0, sleep: async () => {} });
ok(nv.reason === 'quota' && vn === 12 && !T8.state.specials.some(x => x.kind === 'unsure'), `a limit while checking: no "unsure" special cases (${T8.state.specials.length} specials)`);
// "common" (general) words: when only general words are missing, they are taught as known-with-no-topic
const T9 = await createTrainer({ alumaDir: join(REPO, 'aluma'), evalDir: join(REPO, 'aluma/tests'), state: emptyState() }); T9.baseline();
const before9 = T9.route('תסדרי לי רגע את כל ההגשות הפתוחות', 'student');
const r9 = T9.teach({ q: 'תסדרי לי רגע את כל ההגשות הפתוחות', want: 'assignments', who: 'student', cue: ['הגשות'] });
ok(!before9 && r9.result === 'learned' && r9.l.common.includes('תסדרי') && T9.route('תסדרי לי רגע את כל ההגשות הפתוחות', 'student') === 'assignments',
  `a general word ("תסדרי") is taught as common – the question is answered fast now (${r9.result}: ${JSON.stringify(r9.l && r9.l.common)})`);
ok(!T9.route('תסדרי לי', 'student'), 'a common word never points to a topic by itself');
const r9b = T9.teach({ q: 'אני בהלם מה הממוצע שלי', want: 'average', who: 'student', cue: ['ממוצע'] });
ok(r9b.result !== 'learned', `a feelings word is never common ("בהלם" → ${r9b.result}${r9b.why ? ':' + r9b.why : ''})`);
ok(T9.forPhone().lessons.some(l => l.common && l.common.includes('תסדרי')), 'the phone gets the lesson with its common words');
T9.approve(r9.l.id, true);
ok(JSON.stringify(T9.toUpload()).includes('"intent":"common"') && JSON.stringify(T9.toUpload()).includes('תסדרי'), 'the upload sends the common words as "common"');
const r9c = T9.teach({ q: 'תוכלי לבדוק לי רגע מה המטלות שלי', want: 'assignments', who: 'student', cue: ['מטלות'] });
if (r9c.result === 'learned') { T9.approve(r9c.l.id, false); ok(!(T9.state.accepted.common || []).some(k => (r9c.l.common || []).includes(k) && !(r9.l.common || []).includes(k)), 'a rejected lesson\'s common words leave the test vocabulary'); }
{ // 20.12 bug: an old lesson whose own question was never understood "broke" every new lesson (376 of 406 'breaks' on the owner's PC)
  const st10 = emptyState(); st10.lessons.push({ id: 'old00001', q: 'תעדכני בבקשה שהיא תעדר מחר בגלל רופא', intent: 'attendance', who: 'student', keys: ['תעדר'], status: 'uploaded' });
  const T10 = await createTrainer({ alumaDir: join(REPO, 'aluma'), evalDir: join(REPO, 'aluma/tests'), state: st10 }); T10.baseline();
  ok(T10.route('תעדכני בבקשה שהיא תעדר מחר בגלל רופא', 'student') === null, '(the old lesson\'s question is not understood – goes to Gemini)');
  const r10 = T10.teach({ q: 'כמה קיבלתי בעבודה בהיסטוריה שהגשתי שבוע שעבר', want: 'grades', who: 'student', cue: ['קיבלתי'] });
  ok(r10.result === 'learned', `a new lesson is not blocked by an old lesson that never worked (${r10.result} ${r10.s ? r10.s.kind : ''})`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
