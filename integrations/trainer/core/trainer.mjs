// Aluma's trainer: asks Aluma's fast engine (aluma/js/engine.js, run here in Node) made-up questions, finds what it does
// not understand, and teaches it – the same way users teach it (single word stems for a topic, never sentences).
// Rules (agreed with the owner, 18–19.12.2026):
//  • demo accounts only (u-noa student, u-avi parent) and made-up questions only – no real student, no WhatsApp;
//  • a lesson is kept only if it makes the question understood AND everything that was understood before still is
//    (the eval sets aluma/tests/router-eval-*.mjs + the night's own questions);
//  • lessons wait for the owner's approval in the morning – nothing reaches Aluma's users before that;
//  • special cases (a wrong topic, a word with two meanings, safety, Gemini unsure, a lesson that breaks something)
//    are never taught at night: they go to the morning list.
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { readdirSync } from 'node:fs';

// the topics the shared vocabulary may hold (as aluma/server/worker.js ROUTER_TOPICS) – "progress" (XP) is left out
// while the Tools are locked; 'ai' = a question that must NOT be answered fast (feelings, advice, explanations)
export const TOPICS = {
  grades: 'ציונים במבחנים ובעבודות שכבר קיבלתי',
  average: 'הממוצע שלי',
  assignments: 'מטלות והגשות: מה צריך להגיש, מה עוד פתוח',
  attendance: 'היעדרויות, חיסורים ואיחורים שלי',
  announcements: 'הודעות מהמורים',
  schedule: 'מערכת השעות: מה יש לי היום/מחר, מתי מתחיל ונגמר היום',
  teachers: 'מי המורה של מקצוע מסוים',
};
export const AI_TOPIC = 'ai';
export const AI_DESC = 'שאלות שאינן על נתונים אישיים: רגשות ולחץ, עצה איך ללמוד, הסבר של חומר לימודי, שיחה כללית';
export const TOPIC_NAMES = { grades: 'ציונים', average: 'ממוצע', assignments: 'מטלות', attendance: 'נוכחות', announcements: 'הודעות', schedule: 'מערכת שעות', teachers: 'מורים', ai: 'לא שאלה על נתונים', null: 'לא הבינה' };
const WHO = { student: 'u-noa', parent: 'u-avi' };
// words with more than one meaning in young people's Hebrew – a lesson with one of them waits for the owner
const AMBIG = ['סגור', 'סגר', 'אש', 'מת', 'הרג', 'שרפ', 'שרף', 'עפ', 'עף', 'נפל', 'חטפ', 'חטף', 'דפק', 'פצצ', 'קרע', 'פיצ', 'טס', 'שבר'];
const ambiguous = keys => keys.some(k => { const w = k.replace(/^~/, ''); return AMBIG.some(a => w === a || w.startsWith(a)); });

// ---------- which words a lesson may teach (19.12: the first night taught every unknown word – "על", "ממש", names…) ----------
// Only a word that marks the topic is taught: not a general word (GENERAL), not a short stem, not a word another topic
// already has, and – with Gemini – only one of the words Gemini named as the topic's words in that question.
const FIN = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
export const norm = w => String(w || '').replace(/^~/, '').replace(/[ךםןףץ]/g, c => FIN[c]).replace(/[^\u05D0-\u05EA]/g, '');
const forms = w => { const n = norm(w); return /^[הובלמשכ]/.test(n) && n.length > 3 ? [n, n.slice(1)] : [n]; };   // with / without one prefix letter
export const GENERAL = new Set(`על עלי עליי עליו עליה עלינו אל אלי אליי אליו אליה זה זאת זו הזו הזה הזאת אלה האלה כאלה כזה כזאת ממש נכון נכונה אבל בגלל גלל
  שוב עוד כבר רק גם אם כי מה מי מתי איך למה איפה כמה איזה איזו אני אתה את הוא היא אנחנו הם הן שלי שלך שלו שלה שלנו שלהם לי לך לו לה לנו ממני ממך ממנו
  ממנה יש אין היה היתה היו יהיה אפשר צריך צריכה צריכים רוצה רוצים יודע יודעת יודעים יכול יכולה תוכל תוכלי תגידי תגיד תראי תעזרי תבדקי בדוק לבדוק תסדרי
  תסדר תזכירי תזכיר אמור אמורה אמורים עושים עושה עוש לעשות שאעשה דבר דברים משהו מישהו מישו כל כלום הכל טוב טובה רע מהר לאט נראה נראית חושב חושבת מבין
  מבינה קשר בקשר לגבי גבי בבקשה תודה אחי אחותי יאללה וואלה סתם בדיוק דיוק כרגע עכשיו היום מחר אתמול השבוע שבוע חודש שנה השנה לגמרי גמרי יחסית בכלל כלל
  עדיין כאן שם פה אחרי לפני בין נשאר נשארו השלים להשלים שלום אלומה מאמי חמודה נו הלאה לאה תור בתור ליין יין דד שאר כלשהו כלשהי כלשהם שאני שהוא שהיא
  אותי אותך אותו אותה אותנו אותן אותם איתי איתך איתו שלום בסדר באמת אמת מצב סטטוס דחוף בדחיפות דחיפות קטע הקטע רגע שנייה מספיק יותר פחות הרבה קצת מאוד
  ממש תמיד אף פעם פעמים ביחד לבד עם בלי שום אולי כנראה ברור בטוח שוב ככה כך איכשהו אמרו אמר אמרה כתבו כתב כתבה שלחו שלח שלחה הגיד להגיד יגיד תגידו
  לחץ בלחץ לחוץ לחוצה מלחיץ מלחיצה מטורף מטורפת סיוט נורא נוראי איום מעצבן מעצבנת עצוב עצובה שמח שמחה מפחד פוחד פוחדת מפחיד בהלם הלם מאוכזב מאוכזבת
  מבואס מבואסת מתבאס מרגש מרגשת לחצ מלך מלכה תותח תותחית אלוף אלופה גרוע גרועה דפוק דפוקה הזוי הזויה מוזר מוזרה`
  .split(/\s+/).filter(Boolean).map(norm));
const general = k => forms(k).some(f => GENERAL.has(f) || f.length < 3);
// "common" words (19.12): the general words still missing after the topic word – shared as "known, no topic" (engine.js
// COMMON). Never these (the same list as worker.js COMMON_BLOCK): a question with them must stay with Gemini.
export const COMMON_BLOCK = new Set(('בגלל למה מדוע איך כדי אם האם לא אל אין אבל רק בלי חוץ מלבד עצוב לחוץ לחץ מפחד פוחד פוחדת מטורף סיוט נורא ' +
  'מאוכזב מאוכזבת בהלם מבואס מבואסת שונא שונאת אוהב אוהבת מעצבן מעצבנת הזוי מוזר דפוק גרוע עזרה תעזרי תסבירי הסבר הסבירי לנסח תנסחי לכתוב תכתבי ' +
  'צריך צריכה עצובה לחוצה מפחדת הוגן הוגנת לשפר טיפים זה אומר דורש דורשת לעשות לדחות מרגיש מרגישה כועס כועסת קשה חולה מחלה מת התעצבן מתעצבן עצבן מרגש מרגשת מלך מלכה תותח תותחית אלוף אלופה נמאס מבאס מדהים מושלם שמח שמחה עצבני עצבנית בוכה דיכאון חרדה').split(' '));
// also with one prefix letter off and a feminine / plural ending off ("הזויה" → הזוי, "ובגלל" → בגלל). Same as worker.js.
const commonForms = w => [w, w.replace(/^[והבלמשכ]/, '')].flatMap(x => [x, x.replace(/(ה|ת|ים|ות)$/, '')]).flatMap(x => [x, x.replace(/[כמנפצ]$/, c => ({ 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' }[c]))]);   // + final letter (התעצבנ → התעצבן)
export const commonOk = w => /^[\u05D0-\u05EA]{2,20}$/.test(w) && !commonForms(w).some(x => COMMON_BLOCK.has(x));
const cueMatch = (k, cue) => { const a = forms(k); return cue.some(c => forms(c).some(b => a.some(x => x.length >= 3 && b.length >= 3 && (x === b || (b.startsWith(x) && b.length - x.length <= 2) || (x.startsWith(b) && x.length - b.length <= 2))))); };
// the engine gives each word and then (maybe) its "~skeleton"; a skeleton goes with its word
function pairs(keys) { const out = []; for (const k of keys) { if (k.startsWith('~') && out.length && !out[out.length - 1].skel) out[out.length - 1].skel = k; else out.push(k.startsWith('~') ? { word: null, skel: k } : { word: k, skel: null }); } return out; }
export function pickKeys(keys, { cue = null, other = new Set() } = {}) {
  // Gemini's words: phrases are split ("פורטל של בית הספר" → פורטל…). No usable word from Gemini → nothing is taught
  // (the filters alone let names / "שכחתי" / "תוציאי" in – checked 19.12 on the first night's 173 questions)
  if (cue) cue = cue.flatMap(c => String(c || '').split(/[\s,/]+/)).filter(c => norm(c).length >= 3 && !general(c));
  const keep = [];
  for (const p of pairs(keys)) {
    const w = p.word || p.skel;
    if (general(w) || other.has(w) || (p.skel && other.has(p.skel))) continue;
    if (cue && !cueMatch(w, cue)) continue;
    if (p.word) keep.push(p.word);
    if (p.skel && norm(p.skel).length >= 3 && !general(p.skel)) keep.push(p.skel);
  }
  return keep;
}

export function emptyState() {
  return { v: 1, seen: [], lessons: [], specials: [], accepted: {}, uploaded: {}, nights: [], current: null };
}
const uid = () => Math.random().toString(36).slice(2, 10);
const addKeys = (map, intent, keys) => { const s = new Set(map[intent] || []); keys.forEach(k => s.add(k)); map[intent] = [...s]; };
// a lesson's words: [topic, keys] and, if any, ['common', general words]
const parts = l => [[l.intent, l.keys || []], ...(l.common && l.common.length ? [['common', l.common]] : [])];
const mergeVocab = (...maps) => { const out = {}; for (const m of maps) for (const [it, words] of Object.entries(m || {})) for (const w of (Array.isArray(words) ? words : Object.keys(words))) (out[it] = out[it] || {})[w] = 1; return out; };

// ---------- Aluma's engine, in Node ----------
export async function loadAluma(alumaDir) {
  const mem = new Map();
  const st = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), clear: () => mem.clear() };
  globalThis.localStorage = st; globalThis.sessionStorage = st;
  const u = f => pathToFileURL(join(alumaDir, 'js', f)).href;
  const E = await import(u('engine.js')), A = await import(u('auth.js')), S = await import(u('store.js'));
  E.setTools && E.setTools(false);                 // as the apps today: the Tools are locked
  return { E, A, S };
}
// the eval sets: [[uid, question, want]] – want is a topic or 'ai'
export async function loadEvals(evalDir) {
  const rows = [];
  for (const f of readdirSync(evalDir).filter(f => /^router-eval-[a-z]+\.mjs$/.test(f)).sort()) {
    const { EVAL } = await import(pathToFileURL(join(evalDir, f)).href);
    for (const [u, list] of Object.entries(EVAL || {})) for (const [q, want] of list) rows.push([u, q, want]);
  }
  return rows;
}

// ---------- the trainer ----------
export async function createTrainer({ alumaDir, evalDir, state = emptyState(), shared = {} }) {
  const { E, A, S } = await loadAluma(alumaDir);
  const evals = await loadEvals(evalDir);
  const ctxs = {}; const ctxOf = who => (ctxs[who] = ctxs[who] || A.buildContext(WHO[who] || who));
  const route = (q, who) => { const r = E.routeQuestion(ctxOf(who), q); return r && r.intent ? r.intent : null; };
  const good = (got, want) => (want === AI_TOPIC ? !got : got === want);
  let base = shared;
  const apply = (extra = {}) => E.setSharedVocab(mergeVocab(base, state.uploaded, state.accepted, extra));
  // what must keep working: every eval row that passes now (routing only)
  let keep = [];
  function baseline() { apply(); keep = evals.filter(([u, q, want]) => want !== 'progress' && good(route(q, u), want)); return { total: evals.length, ok: keep.length }; }
  const night = () => state.lessons.filter(l => l.status !== 'rejected').map(l => [l.who, l.q, l.intent]);   // the lessons' own questions
  // the lessons' own questions count only if they are understood right BEFORE the new lesson (20.12 bug: 3 old lessons whose
  // questions were never understood – e.g. "...תעדר מחר בגלל רופא" – were "broken" by every new lesson: 376 of 406 'breaks')
  let nightKeep = [];
  const holdNight = () => { nightKeep = night().filter(([u, q, want]) => good(route(q, u), want)); };
  const broken = () => [...keep, ...nightKeep].filter(([u, q, want]) => !good(route(q, u), want));

  // teach one question: the engine's own lesson (rememberHit) gives the word stems, the local lesson is undone, and the
  // stems are tested as shared words – exactly what users' phones would get
  function tryLesson(q, intent, who, cue = null) {
    apply(); holdNight();   // what works now, before this lesson
    const L0 = JSON.stringify(S.db().routerLearn || null);
    let keys = [];
    E.setLearnSink(p => { if (p && p.vote === 1 && p.intent === intent) keys.push(...p.keys); });
    try { E.rememberHit(ctxOf(who), q, intent); } finally { E.setLearnSink(null); }
    S.db().routerLearn = JSON.parse(L0) || undefined;
    const have = new Set([...(state.accepted[intent] || []), ...(state.uploaded[intent] || []), ...Object.keys((base || {})[intent] || {})]);
    // words another topic already has (shared, sent or tonight's) are not taught here – one word, one topic
    const other = new Set(Object.keys(TOPICS).filter(t => t !== intent).flatMap(t => [...(state.accepted[t] || []), ...(state.uploaded[t] || []), ...Object.keys((base || {})[t] || {})]));
    keys = pickKeys([...new Set(keys)], { cue, other }).filter(k => !have.has(k));
    apply({ [intent]: keys });
    let rr = E.routeQuestion(ctxOf(who), q), common = [];
    const missingOf = r => { const m = /^unexplained: (.+)$/.exec((r && r.why) || ''); return m ? m[1].split(', ').filter(Boolean) : []; };
    if (!rr || rr.intent !== intent) {
      // Aluma answers fast only when EVERY word is known. The words still missing are general words: up to 3 of them, all
      // allowed (commonOk, no digits, not another topic's word) → tried as "common" (known, no topic) and kept if it helps
      const miss = missingOf(rr);
      if (miss.length && miss.length <= 3 && miss.every(w => commonOk(w) && !other.has(w))) {
        apply({ [intent]: keys, common: miss }); rr = E.routeQuestion(ctxOf(who), q);
        if (rr && rr.intent === intent) common = miss;
      }
      if (!common.length) {
        apply();
        if (!keys.length && !miss.length) return { ok: false, why: 'nothing' };
        return { ok: false, why: 'no-help', keys, missing: miss.filter(w => !/\d/.test(w)).slice(0, 6) };
      }
    }
    if (!keys.length && !common.length) { apply(); return { ok: false, why: 'nothing' }; }
    const bad = broken();
    if (bad.length) { apply(); return { ok: false, why: 'breaks', keys, common, bad: bad.slice(0, 5).map(([, bq, bw]) => ({ q: bq, want: bw })) }; }
    return { ok: true, keys, common };
  }
  const keepLesson = (q, intent, who, keys, extra = {}) => {
    addKeys(state.accepted, intent, keys); if (extra.common && extra.common.length) addKeys(state.accepted, 'common', extra.common);
    if (extra.common && !extra.common.length) delete extra.common;
    const l = { id: uid(), q, intent, who, keys, at: new Date().toISOString(), night: state.current && state.current.id, status: 'new', ...extra };
    state.lessons.push(l); apply(); return l;
  };
  const special = (item, kind, detail = {}) => { const s = { id: uid(), q: item.q, want: item.want, got: item.got ?? null, who: item.who, kind, ...detail, at: new Date().toISOString(), night: state.current && state.current.id, status: 'open' };
    state.specials.push(s); return s; };

  // one question of the night → { result: 'ok' | 'learned' | 'special' | 'skip' | 'miss' }
  function judge(item) {
    const { q, want, who } = item;
    if (E.answer && E.answer.safety && E.answer.safety(ctxOf(who), q)) return { result: 'special', s: special(item, 'safety') };   // never taught at night
    const got = route(q, who); item.got = got;
    if (good(got, want)) return { result: 'ok' };
    if (want === AI_TOPIC || got) return { result: 'special', s: special(item, 'wrong') };   // answered fast with the wrong topic – a fix in the code
    return { result: 'miss' };                                                               // not understood → may be taught (after Gemini agrees)
  }
  function teach(item) {
    const r = tryLesson(item.q, item.want, item.who, item.cue || null);
    if (r.ok && ambiguous(r.keys)) { apply(); return { result: 'special', s: special(item, 'ambiguous', { keys: r.keys }) }; }
    if (r.ok) return { result: 'learned', l: keepLesson(item.q, item.want, item.who, r.keys, { common: r.common || [] }) };
    if (r.why === 'breaks') return { result: 'special', s: special(item, 'breaks', { keys: r.keys, common: r.common, bad: r.bad }) };
    // the general words that kept a question from being understood: counted for the owner (they belong in Aluma's code –
    // VOCAB.common – after a person checks them, not in a topic's shared words)
    if (r.why === 'no-help' && r.missing && r.missing.length) {
      const mw = (state.missingWords = state.missingWords || {});
      for (const w of r.missing) { const x = mw[w] || { n: 0, ex: item.q }; x.n++; mw[w] = x; }
      const top = Object.entries(mw).sort((a, b) => b[1].n - a[1].n);
      if (top.length > 400) state.missingWords = Object.fromEntries(top.slice(0, 300));
    }
    return { result: 'skip', why: r.why };
  }

  // ---------- the morning ----------
  function approve(id, yes) {
    const l = state.lessons.find(x => x.id === id); if (!l || l.status === 'uploaded') return l;
    l.status = yes ? 'approved' : 'rejected';
    if (!yes) {   // its words leave the test vocabulary, unless another lesson still uses them
      for (const [it, ks] of parts(l)) {
        const still = new Set(state.lessons.filter(x => x !== l && x.status !== 'rejected').flatMap(x => parts(x).filter(([i]) => i === it).flatMap(([, k]) => k)));
        state.accepted[it] = (state.accepted[it] || []).filter(k => !ks.includes(k) || still.has(k));
      }
      apply();
    }
    return l;
  }
  // a special case the owner decided: teach it as `intent` (tested like a night lesson) or ignore it
  function decide(id, intent) {
    const s = state.specials.find(x => x.id === id); if (!s || s.status !== 'open') return { ok: false, why: 'gone' };
    if (!intent) { s.status = 'ignored'; return { ok: true }; }
    if (!TOPICS[intent]) return { ok: false, why: 'topic' };
    const r = tryLesson(s.q, intent, s.who);
    if (!r.ok) return { ok: false, why: r.why, bad: r.bad };
    keepLesson(s.q, intent, s.who, r.keys, { status: 'approved', fromSpecial: s.id, common: r.common || [] }); s.status = 'taught';
    return { ok: true, keys: r.keys, common: r.common || [] };
  }
  // what to send to the server: the approved lessons not sent yet
  function toUpload() {
    const by = {}; for (const l of state.lessons.filter(x => x.status === 'approved')) for (const [it, ks] of parts(l)) addKeys(by, it, ks);
    return Object.entries(by).map(([intent, keys]) => ({ intent, keys }));
  }
  function uploaded() {
    for (const l of state.lessons.filter(x => x.status === 'approved')) { l.status = 'uploaded'; for (const [it, ks] of parts(l)) addKeys(state.uploaded, it, ks); }
    const live = new Set(state.lessons.filter(x => x.status === 'new' || x.status === 'approved').flatMap(x => parts(x).flatMap(([it, ks]) => ks.map(k => it + '|' + k))));
    for (const it of Object.keys(state.accepted)) state.accepted[it] = state.accepted[it].filter(k => live.has(it + '|' + k));
    apply();
  }
  // ---------- the phone: the night's results wait on the server for the owner's approval in Aluma (דף ניהול) ----------
  // Sent once each (l.phone / s.phone). What is decided on the PC is "closed" on the server (so the phone stops showing it),
  // and what is decided on the phone comes back here (applyPhone). Only made-up questions and single words are sent.
  function forPhone() {
    return { lessons: state.lessons.filter(l => l.status === 'new' && !l.phone).map(l => ({ id: l.id, q: l.q, intent: l.intent, keys: l.keys, ...(l.common ? { common: l.common } : {}) })),
      specials: state.specials.filter(x => x.status === 'open' && !x.phone).map(x => ({ id: x.id, q: x.q, kind: x.kind, want: x.want, got: x.got, label: x.label,
        ...(x.kind === 'breaks' ? { keys: x.keys || [], common: x.common || [], bad: (x.bad || []).slice(0, 3) } : {}) })) };   // 'breaks': which words were tried and which check questions they broke
  }
  function markPhone({ lessons = [], specials = [] }) {
    const a = new Set(lessons.map(x => x.id)), b = new Set(specials.map(x => x.id));
    for (const l of state.lessons) if (a.has(l.id)) l.phone = true;
    for (const x of state.specials) if (b.has(x.id)) x.phone = true;
  }
  const decidedHere = l => (l.status === 'approved' || l.status === 'uploaded' ? 'approved' : l.status === 'rejected' ? 'rejected' : null);
  function toClose() {
    return [...state.lessons.filter(l => l.phone && !l.closed && decidedHere(l)).map(l => ({ id: l.id, status: decidedHere(l) })),
      ...state.specials.filter(x => x.phone && !x.closed && x.status !== 'open').map(x => ({ id: x.id, status: 'ignored' }))];
  }
  function closed(list) { const ids = new Set(list.map(x => x.id)); for (const x of [...state.lessons, ...state.specials]) if (ids.has(x.id)) x.closed = true; }
  const askIds = () => [...state.lessons.filter(l => l.phone && !l.closed && l.status === 'new'), ...state.specials.filter(x => x.phone && !x.closed && x.status === 'open')].map(x => x.id);
  // decisions made on the phone: an approved lesson is already live on the server (its words count as uploaded)
  function applyPhone(decisions = []) {
    let n = 0;
    for (const d of decisions) {
      const l = state.lessons.find(x => x.id === d.id), sp = state.specials.find(x => x.id === d.id);
      if (l && l.status === 'new') {
        if (d.status === 'approved') { l.status = 'uploaded'; for (const [it, ks] of parts(l)) addKeys(state.uploaded, it, ks); }
        else if (d.status === 'rejected') approve(l.id, false);
        l.closed = true; n++;
      } else if (sp && sp.status === 'open' && d.status === 'ignored') { sp.status = 'ignored'; sp.closed = true; n++; }
    }
    if (n) apply();
    return n;
  }
  // how well the night's questions are understood now (with the lessons) – for the morning summary
  function rate(items) { apply(); const n = items.length || 1; return Math.round(100 * items.filter(i => good(route(i.q, i.who), i.want)).length / n); }
  const canon = q => E.canonical(q).trim();
  return { E, state, evals, baseline, judge, teach, approve, decide, toUpload, uploaded, forPhone, markPhone, toClose, closed, askIds, applyPhone, rate, canon, route, setShared: v => { base = v || {}; apply(); }, keepCount: () => keep.length };
}

// ---------- where the questions come from ----------
const TOPIC_KEYS = [...Object.keys(TOPICS), AI_TOPIC];
// Gemini writes made-up questions for a topic, in young people's Hebrew
export function geminiSource(gemini, { perCall = 20 } = {}) {
  let turn = 0;
  const schema = { type: 'ARRAY', items: { type: 'STRING' } };
  return {
    name: 'gemini',
    async next() {
      const topic = TOPIC_KEYS[turn % TOPIC_KEYS.length], who = turn % 4 === 3 ? 'parent' : 'student'; turn++;
      const asker = who === 'parent' ? 'הורה של תלמיד/ה בחטיבה או בתיכון בישראל' : 'תלמיד/ה בחטיבה או בתיכון בישראל (גיל 12–18)';
      const prompt = `כתוב ${perCall} שאלות קצרות ושונות זו מזו ש${asker} היה כותב/ת בצ'אט לעוזרת ה-AI של בית הספר ("אלומה").
הנושא: ${topic === AI_TOPIC ? AI_DESC : TOPICS[topic]}.
כתוב כמו שבאמת כותבים בווטסאפ: שפה מדוברת, סלנג של צעירים, קיצורים, בלי סימן שאלה לפעמים, ולפעמים טעות כתיב קטנה. שאלה אחת לכל פריט, עד 12 מילים.
${who === 'parent' ? 'ההורה שואל/ת על הילד/ה שלו/ה.' : 'התלמיד/ה שואל/ת על עצמו/ה.'}
אל תכתוב שמות של אנשים אמיתיים, מספרי טלפון או ת"ז. אל תחזור על אותו ניסוח. החזר מערך JSON של מחרוזות בלבד.`;
      const out = await gemini.json(prompt, schema);
      return (Array.isArray(out) ? out : []).map(String).map(s => s.trim()).filter(s => s && s.length <= 120).slice(0, perCall).map(q => ({ q, want: topic, who }));
    },
    // Gemini checks the topic of the questions Aluma did not understand (it wrote them – a second look catches a bad label)
    async verify(items) {
      if (!items.length) return [];
      const keys = TOPIC_KEYS, list = keys.map(k => `${k} = ${k === AI_TOPIC ? AI_DESC : TOPICS[k]}`).join('\n');
      const prompt = `לכל שאלה מהרשימה, בחר את הנושא המתאים ביותר מתוך:\n${list}\nunsure = אי אפשר לדעת / יכול להיות שני נושאים.
אם עיקר השאלה הוא רגש, לחץ, בקשת עצה או ניסוח הודעה – הנושא הוא ai, גם אם מוזכרים בה ציונים, מורים או הודעות.
words = המילים מתוך השאלה (בדיוק כמו שהן כתובות בה) שמראות על הנושא. לא מילים כלליות (מה, יש, ממש, על, תגידי), לא שמות של אנשים, לא שמות של מקצועות, לא רגשות, לא זמנים (היום, מחר, השבוע). אם אין מילה כזאת – מערך ריק.
החזר מערך JSON של אובייקטים {topic, words}, באותו סדר ובאותו אורך.\n\n${items.map((x, i) => `${i + 1}. ${x.q}`).join('\n')}`;
      const out = await gemini.json(prompt, { type: 'ARRAY', items: { type: 'OBJECT', properties: { topic: { type: 'STRING' }, words: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['topic', 'words'] } }, { temperature: 0 });
      return items.map((_, i) => { const o = (out || [])[i]; return typeof o === 'string' ? { topic: o, words: null } : { topic: String((o && o.topic) || 'unsure'), words: Array.isArray(o && o.words) ? o.words.map(String).slice(0, 6) : [] }; });
    },
  };
}
// without Gemini: new forms of the eval questions (fillers, slang openers, small typos) – their topic is known
export function templateSource(evals, { perCall = 20, seed = 1 } = {}) {
  let s = seed; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pool = evals.filter(([u, , want]) => (u === 'u-noa' || u === 'u-avi') && (TOPICS[want] || want === AI_TOPIC));
  const OPEN = ['אחי ', 'יו ', 'תגידי ', 'שאלה ', 'רגע ', 'אלומה ', 'ת׳גידי ', 'בקיצור ', ''], CLOSE = ['', ' אחי', ' בבקשה', ' נו', ' ?', ' ??', ' יא'];
  const TYPO = [[/ק/, 'כ'], [/ט/, 'ת'], [/א/, 'ע'], [/ו(?=\S)/, ''], [/י(?=\S)/, ''], [/ה$/, 'א']];
  const vary = q => { let x = q.replace(/[?!.]+$/, ''); if (rnd() < 0.5) { const [re, to] = TYPO[Math.floor(rnd() * TYPO.length)]; x = x.replace(re, to); }
    return (OPEN[Math.floor(rnd() * OPEN.length)] + x + CLOSE[Math.floor(rnd() * CLOSE.length)]).trim(); };
  return { name: 'templates', async next() {
    const out = []; for (let i = 0; i < perCall && pool.length; i++) { const [u, q, want] = pool[Math.floor(rnd() * pool.length)]; out.push({ q: vary(q), want, who: u === 'u-avi' ? 'parent' : 'student' }); }
    return out; }, async verify(items) { return items.map(i => i.want); } };
}

// ---------- a night ----------
// opts: { max, endAt (ms) } · emit(event) · stop() → true to stop · persist() after every batch
// budget: Gemini requests for the whole night (each batch = 2: write + check). With a budget the batches are spread evenly
// until endAt (no rush, no hitting Google's daily limit). max = 0 / Infinity: no question limit – only the end hour.
export async function runNight(trainer, source, { max = 2000, endAt = Infinity, budget = Infinity, emit = () => {}, stop = () => false, persist = () => {}, sleep = ms => new Promise(r => setTimeout(r, ms)), now = () => Date.now() } = {}) {
  if (!max) max = Infinity;
  const st = trainer.state;
  if (!st.current) st.current = { id: uid(), start: new Date(now()).toISOString(), asked: 0, ok: 0, learned: 0, specials: 0, skipped: 0, items: [], source: source.name, startRate: null };
  const cur = st.current;
  const base = trainer.baseline(); cur.keep = base.ok;
  const seen = new Set(st.seen);
  let fails = 0, empty = 0, quota = 0, reason = null;   // fails: errors in a row · empty: batches with nothing new · quota: Google's limit in a row
  const usesGemini = source.name === 'gemini';
  cur.requests = cur.requests || 0;
  // Google's limit (429): the daily limit → stop for tonight ('quota-day'); a per-minute limit → wait what Google asks
  // (10 s – 5 min; 1 min if it does not say) and go on; 12 in a row → 'quota'. Returns true = stop.
  const onQuota = async e => {
    if (e.daily) { reason = 'quota-day'; return true; }
    if (++quota >= 12) { reason = 'quota'; return true; }
    const ms = Math.min(300000, Math.max(10000, e.retryMs || 60000));
    emit({ type: 'wait', why: e.message, fails: quota, quota: true, waitMs: ms, quotaId: e.quotaId || '', cur });   // with cur: the window shows the wait even before the first question (20.12 – it showed only "מתחילה…")
    await pause(ms); return false;
  };
  const pause = async ms => { for (let t = 0; t < ms && !stop() && now() < endAt; t += 1000) await sleep(Math.min(1000, ms - t)); };
  // with a Gemini budget: spread the rest of the budget evenly over the time left (e.g. 900 requests from 23:00 to 07:00)
  const pace = async t0 => {
    if (!usesGemini || budget === Infinity || endAt === Infinity) return;
    const left = Math.max(1, Math.floor((budget - cur.requests) / 2)), gap = (endAt - now()) / left - (now() - t0);
    if (gap > 1000) await pause(gap);
  };
  emit({ type: 'start', cur });
  while (!reason) {
    if (stop()) { reason = 'stopped'; break; }
    if (cur.asked >= max) { reason = 'max'; break; }
    if (now() >= endAt) { reason = 'time'; break; }
    if (usesGemini && cur.requests + 2 > budget) { reason = 'budget'; break; }
    const t0 = now();
    let batch;
    try { if (usesGemini) cur.requests++; batch = await source.next(); fails = 0; }   // quota resets only after a full round (below)
    catch (e) {
      if (e.badKey) { reason = 'bad-key'; break; }
      if (e.quota) { if (await onQuota(e)) break; continue; }
      if (++fails >= 10) { reason = 'gemini'; break; }
      cur.lastErr = String(e.code || 'other').slice(0, 12);   // shown on the phone (main.cjs → status 'last')
      emit({ type: 'wait', why: e.message, fails, code: cur.lastErr, cur });
      await pause(Math.min(60000, 5000 * 2 ** (fails - 1)));
      continue;
    }
    const fresh = [];
    for (const it of batch) { const c = trainer.canon(it.q); if (!c || seen.has(c)) continue; seen.add(c); fresh.push(it); }
    if (!fresh.length) { if (++empty >= 10) { reason = 'no-new'; break; } await pace(t0); continue; }
    empty = 0;
    const misses = [];
    for (const it of fresh) {
      if (cur.asked >= max) break;
      cur.asked++;
      const r = trainer.judge(it);
      if (r.result === 'ok') cur.ok++;
      else if (r.result === 'special') cur.specials++;
      else misses.push(it);
      if (cur.items.length < 3000) cur.items.push({ q: it.q, want: it.want, who: it.who });
    }
    let labels = [];
    if (!misses.length) quota = 0;
    if (misses.length) {
      try { if (usesGemini) cur.requests++; labels = await source.verify(misses); quota = 0; }
      catch (e) {
        // Google's limit while checking: these questions are dropped (not "unsure" special cases – 19.12, they filled the list)
        if (e.quota) { if (await onQuota(e)) break; for (const it of misses) seen.delete(trainer.canon(it.q)); continue; }
        labels = misses.map(() => 'unsure');
      }
    }
    misses.forEach((it, i) => {
      const l = labels[i], lab = typeof l === 'object' && l ? l.topic : l;
      const why = k => { cur.why = cur.why || {}; cur.why[k] = (cur.why[k] || 0) + 1; };   // why a question was not learned (shown on the PC)
      if (lab === AI_TOPIC && it.want !== AI_TOPIC) { cur.skipped++; why('ai'); return; }   // Gemini wrote a feelings / advice question – not a data question: nothing to teach, no special case
      if (lab !== it.want) { why(lab === 'unsure' ? 'unsure' : 'other-topic'); trainer.state.specials.push({ id: uid(), q: it.q, want: it.want, got: null, who: it.who, kind: 'unsure', label: lab, at: new Date(now()).toISOString(), night: cur.id, status: 'open' }); cur.specials++; return; }
      if (l && typeof l === 'object' && Array.isArray(l.words)) it.cue = l.words;
      const r = trainer.teach(it);
      if (r.result === 'learned') cur.learned++; else if (r.result === 'special') { cur.specials++; why(r.s ? r.s.kind : 'special'); } else { cur.skipped++; why(r.why || 'skip'); }
      emit({ type: 'item', q: it.q, want: it.want, result: r.result });
    });
    st.seen = [...seen].slice(-20000);
    emit({ type: 'progress', cur: { ...cur, items: undefined } });
    persist();
    await sleep(0);   // let the app's messages in (the stop button) between batches
    await pace(t0);
  }
  cur.end = new Date(now()).toISOString(); cur.reason = reason;
  cur.endRate = trainer.rate(cur.items);
  cur.startRate = cur.asked ? Math.round(100 * cur.ok / cur.asked) : 0;
  const { items, ...summary } = cur;
  st.nights.push(summary); if (st.nights.length > 60) st.nights.shift();
  st.current = null; persist();
  emit({ type: 'end', night: summary });
  return summary;
}
