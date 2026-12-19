// Aluma's trainer, without Electron: a night with a pretend Gemini, the lessons, the special cases, the morning and the
// upload (to a pretend server). Usage: node integrations/trainer/test/trainer-test.mjs
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createTrainer, runNight, emptyState, templateSource, TOPICS } from '../core/trainer.mjs';
import { makeGemini, rankModels } from '../core/gemini.mjs';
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

console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
