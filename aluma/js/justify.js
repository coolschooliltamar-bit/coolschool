// Justification requests (בקשת הצדקה) for an absence or a late arrival.
// Aluma never changes anything by itself: it lists the events that can be justified, the user picks them, a reason and
// an approval – once for all of them – and then:
//  - demo accounts: the request becomes a draft message to the homeroom teacher – sent only after "אישור ושליחה";
//  - a Mashov account: after "אישור ושליחה למשוב" Aluma sends the requests to Mashov itself (integrations/mashov/src/justify.js),
//    checks that they arrived, and each one can be cancelled;
//  - other real accounts (Google): the text is ready to copy.
import { STUDENTS, NOW, subjectName } from './data.js';
import * as T from './tools.js';
import { db, save } from './store.js';
import { g } from './auth.js';
import { LIVE } from './google.js';

export const REASONS = ['מחלה', 'תור לרופא / בדיקה', 'אירוע משפחתי', 'בעיה בתחבורה', 'אחר'];
// what Mashov asks with a justification: the kind of approval that backs it
export const APPROVALS = ['אישור הורים', 'אישור רפואי', 'אישור מורה', 'בלי אישור'];
const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const firstName = n => String(n || '').split(' ')[0];
const ymd = d => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// the lesson's day as Mashov wrote it (its own local date) – not the UTC part of an ISO time, which can be the day before
export const dayOf = e => (e.day && /^\d{4}-\d{2}-\d{2}$/.test(e.day) ? e.day : /^\d{4}-\d{2}-\d{2}$/.test(String(e.date)) ? String(e.date) : ymd(e.date));
export const keyOf = (sid, e) => `${sid}|${dayOf(e)}|${e.subject}|${e.status}`;
export const dayLabel = d => { d = new Date(d); return `יום ${DAYS[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}`; };
const store = () => { const d = db(); d.justify = d.justify || {}; return d.justify; };

// "תבקשי הצדקה על החיסור מיום חמישי", "אני רוצה להצדיק את האיחור", "תצדיק לדנה את החיסור"
// – not questions about justifications ("איך מבקשים הצדקה?", "האם החיסור שלי הוצדק?")
export function isJustifyRequest(ctx, text) {
  if (!ctx || !['student', 'parent'].includes(ctx.role)) return false;
  const t = String(text || '').replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim();
  // "הייתי חולה כל היום ביום שני", "דנה הייתה אצל רופא אתמול" – a reason + a day is also a request to justify
  const told = /(הייתי|היה|הייתה|היו) (חולה|חולים|אצל (ה)?רופא|בבדיקה|בבית חולים|באזכרה|בלוויה|בחתונה)/.test(t)
    && /(היום|אתמול|שלשום|יום (ראשון|שני|שלישי|רביעי|חמישי)|ב(ראשון|שני|שלישי|רביעי|חמישי)( |$)|\d{1,2}[./]\d{1,2}|כל היום|כל השבוע)/.test(t);
  if (told && !/^(איך|כמה|האם|למה|מה|מתי|מי)( |$)/.test(t)) return true;
  if (!/(הצדק|להצדיק|תצדיק|מצדיק|צדיק את)/.test(t)) return false;
  if (/^(איך|כמה|האם|למה|מה|מתי|מי|מותר)( |$)/.test(t) || /(הוצדק|מוצדק)/.test(t)) return false;
  if (/(תאשר|לאשר) (את )?ה?הצדקות/.test(t)) return false;
  return true;
}

// which days the user mentioned: אתמול / היום / שלשום / יום חמישי / 26.11
function datesIn(t, future = false) {
  const out = new Set(), base = new Date(NOW);
  const back = n => { const d = new Date(base); d.setDate(d.getDate() - n); return ymd(d); };
  if (future) {   // a request is about a day to come: מחר / מחרתיים / ביום רביעי / 3.12
    if (/מחרתיים/.test(t)) out.add(back(-2)); else if (/מחר/.test(t)) out.add(back(-1));
    DAYS.forEach((name, i) => { if (new RegExp(`(יום|ב)\\s?${name}`).test(t)) for (let n = 1; n <= 7; n++) { const d = new Date(base); d.setDate(d.getDate() + n); if (d.getDay() === i) { out.add(ymd(d)); break; } } });
    for (const m of t.matchAll(/(\d{1,2})[./](\d{1,2})(?!\d)/g)) { const d = new Date(base.getFullYear(), +m[2] - 1, +m[1]); if (d < base) d.setFullYear(d.getFullYear() + 1); out.add(ymd(d)); }
    return out;
  }
  if (/(^| )היום( |$)/.test(t)) out.add(back(0));
  if (/אתמול/.test(t)) out.add(back(1));
  if (/שלשום/.test(t)) out.add(back(2));
  DAYS.forEach((name, i) => { if (new RegExp(`(יום|ב|מ)\\s?${name}`).test(t)) { for (let n = 1; n <= 7; n++) { const d = new Date(base); d.setDate(d.getDate() - n); if (d.getDay() === i) { out.add(ymd(d)); break; } } } });
  for (const m of t.matchAll(/(\d{1,2})[./](\d{1,2})/g)) { const d = new Date(base.getFullYear(), +m[2] - 1, +m[1]); if (d > base) d.setFullYear(d.getFullYear() - 1); out.add(ymd(d)); }
  return out;
}
function approvalIn(t) {
  if (/אישור (רפואי|רופא|מרופא|מהרופא)|אישור מחלה/.test(t)) return 'אישור רפואי';
  if (/אישור (הורה|הורים|מההורים|מאמא|מאבא|של אמא|של אבא)/.test(t)) return 'אישור הורים';
  if (/אישור (מורה|מהמורה|מהמחנכת|מהמחנך|של המורה)/.test(t)) return 'אישור מורה';
  return '';
}
function reasonIn(t) {
  if (/(חול|מחלה|חום|שפעת|לא הרגש)/.test(t)) return 'מחלה';
  if (/(רופא|בדיקה|תור|מרפאה|קופת חולים|שיניים)/.test(t)) return 'תור לרופא / בדיקה';
  if (/(משפח|אזכרה|חתונה|לוויה|בר מצווה|בת מצווה|ברית)/.test(t)) return 'אירוע משפחתי';
  if (/(אוטובוס|הסעה|תחבורה|רכבת|פקק)/.test(t)) return 'בעיה בתחבורה';
  return '';
}

// "מחלה" (what the user said) → the school's reason with that meaning
const MEANS = { 'מחלה': /(מחל|חול|רפוא)/, 'תור לרופא / בדיקה': /(רופא|בדיק|רפוא|טיפול)/, 'אירוע משפחתי': /(משפח|אבל|שמח)/, 'בעיה בתחבורה': /(תחבור|הסע|אוטובוס)/ };
function matchReason(reasons, said) {
  if (!said) return '';
  const exact = reasons.find(x => x.name === said); if (exact) return exact.name;
  const re = MEANS[said]; const hit = re && reasons.find(x => re.test(x.name));
  return hit ? hit.name : '';
}

// the answer: a card with the events that can be justified
export function justifyAnswer(ctx, text, sid) {
  const reply = (t, extra = {}) => ({ text: t, cards: [], chips: [], ...extra });
  if (ctx.role === 'parent' && !sid) return reply('כדי לבקש הצדקה צריך קודם לקשר ילד בעזרת קוד מבית הספר (בהגדרות).');
  sid = sid || ctx.userId;
  let r;
  // the whole year, like "מה החיסורים שלי"
  try { r = T.getAttendance(ctx, { studentId: sid, days: 0 }); } catch (e) { return reply(e.message || 'אין לי גישה לנתוני הנוכחות.'); }
  if (!r || r.notConnected || !Array.isArray(r.data)) return reply('נתוני הנוכחות לא מחוברים בחשבון הזה, אז אני לא יכולה לראות את האירועים. אפשר לבקש הצדקה ישירות במשוב.');
  const done = store();
  const events = r.data.filter(e => ['absent', 'late'].includes(e.status) && !e.justified && !done[keyOf(sid, e)]);
  const who = ctx.role === 'parent' ? (STUDENTS.find(s => s.id === sid) || { name: '' }) : null;
  if (!events.length) {
    const all = r.data.filter(e => ['absent', 'late'].includes(e.status));
    const sent = all.filter(e => !e.justified && done[keyOf(sid, e)]).length;
    return reply(!all.length ? `אין${who ? ` ל${firstName(who.name)}` : ''} היעדרויות או איחורים השנה.`
      : `כל ${all.length} ההיעדרויות והאיחורים${who ? ` של ${firstName(who.name)}` : ''} השנה כבר מוצדקים${sent ? ` או שכבר נשלחה עליהם בקשה (${sent})` : ''}.`);
  }
  const t = String(text || ''), wanted = datesIn(t);
  const kind = /איחור|איחרתי|איחר/.test(t) && !/חיסור|היעדר|נעדר|חיסר/.test(t) ? 'late' : /חיסור|היעדר|נעדר|חיסר/.test(t) && !/איחור|איחר/.test(t) ? 'absent' : null;
  let picked = events.filter(e => (!wanted.size || wanted.has(dayOf(e))) && (!kind || e.status === kind));
  const matched = picked.length > 0 && (wanted.size > 0 || kind);
  if (!matched) picked = events.length === 1 ? events : [];
  const teachers = (() => { try { return T.listMyTeachers(ctx, { studentId: sid }); } catch { return []; } })();
  const homeroom = teachers.find(x => x.homeroom) || null;
  // a Mashov account: the school's own reasons (learned from Mashov) and the requests go to Mashov after the user's OK
  const send = !!ctx.mashov;
  const reasons = send ? (LIVE.justifyReasons || []).filter(x => x && Number.isFinite(x.id) && x.id > -1 && x.name) : [];
  const said = reasonIn(t);
  const card = {
    type: 'justify', studentId: sid, studentName: who ? who.name : '', mode: send ? 'send' : ctx.live ? 'copy' : 'draft',
    teacher: homeroom ? { id: homeroom.id, name: homeroom.name, gender: homeroom.gender } : null,
    reasons, reason: reasons.length ? (matchReason(reasons, said) || '') : said,
    approval: approvalIn(t) || (ctx.role === 'parent' ? 'אישור הורים' : ''), source: r.source || 'משוב',
    events: events.slice(0, 12).map(e => ({ key: keyOf(sid, e), date: dayOf(e), code: e.code ?? null, subject: e.subject, status: e.status, picked: picked.includes(e) })),
  };
  const intro = wanted.size && !matched ? 'לא מצאתי אירוע בתאריך שציינת. אלה האירועים שאפשר להצדיק – סמנו את הנכונים:'
    : picked.length > 1 ? `סימנתי ${picked.length} אירועים מאותו יום. ממלאים פעם אחת סיבה ואישור – ואני מכינה בקשה לכל אחד:`
    : picked.length ? 'סימנתי את האירוע שמצאתי. בחרו סיבה, ואני אנסח את הבקשה:' : 'על איזה אירוע לבקש הצדקה? סמנו, בחרו סיבה, ואני אנסח את הבקשה:';
  return reply(intro, { cards: [card] });
}

// the text of the request
// Mashov takes a justification per event: one short request for each, from the same reason / approval / detail
export function perEvent(ctx, card, picks, reason, approval, note) {
  const extra = String(note || '').trim();
  return picks.map(e => ({ key: e.key, label: `${dayLabel(e.date)} · ${subjectName(e.subject)} · ${e.status === 'absent' ? 'היעדרות' : 'איחור'}`,
    reason, approval, note: extra,
    text: [`סיבה: ${reason === 'אחר' ? extra : reason}`, approval && approval !== 'בלי אישור' ? `יש ${approval}` : '', reason !== 'אחר' && extra ? extra : ''].filter(Boolean).join('. ') + '.' }));
}
export function requestText(ctx, card, picks, reason, note, approval = '') {
  const parent = ctx.role === 'parent', stuFirst = firstName(card.studentName);
  const t = card.teacher;
  const greet = t ? `שלום ${t.name},` : 'שלום,';
  const lines = picks.map(e => `• ${dayLabel(e.date)} – ${subjectName(e.subject)} (${e.status === 'absent' ? 'היעדרות' : 'איחור'})`);
  const what = picks.every(e => e.status === 'late') ? (picks.length > 1 ? 'את האיחורים' : 'את האיחור') : picks.every(e => e.status === 'absent') ? (picks.length > 1 ? 'את ההיעדרויות' : 'את ההיעדרות') : 'את האירועים';
  const ask = parent ? `אבקש להצדיק ${what} של ${stuFirst}:` : `אבקש להצדיק ${what}:`;
  const why = (reason && reason !== 'אחר' ? `הסיבה: ${reason}.` : '') + (approval && approval !== 'בלי אישור' ? ` יש ${approval}.` : '');
  const extra = String(note || '').trim();
  const sign = parent ? `תודה,\n${ctx.user.name}${stuFirst ? ` (${g(ctx.user, 'אבא', 'אמא')} של ${stuFirst})` : ''}` : `תודה,\n${firstName(ctx.user.name)}`;
  return [greet, ask, ...lines, [why, extra].filter(Boolean).join(' '), sign].filter(Boolean).join('\n');
}

// demo: a draft to the homeroom teacher (sent only after the user's approval); remembers which events it covers
export function draft(ctx, card, picks, body) {
  if (!card.teacher) throw new Error('לא מצאתי מחנך/ת לשלוח אליו/ה.');
  const subject = 'בקשת הצדקה';
  const { actionId, confirmToken } = T.draftMessage(ctx, { studentId: card.studentId, teacherId: card.teacher.id, subject, body });
  const d = db(); d.justifyDrafts = d.justifyDrafts || {}; d.justifyDrafts[actionId] = picks.map(e => e.key); save();
  return { actionId, confirmToken, subject };
}
// after "אישור ושליחה": those events are no longer offered
export function sent(actionId) {
  const d = db(); const keys = (d.justifyDrafts || {})[actionId]; if (!keys) return;
  const s = store(); keys.forEach(k => { s[k] = { at: new Date().toISOString(), actionId }; }); delete d.justifyDrafts[actionId]; save();
}
export function copied(card, picks) { const s = store(); picks.forEach(e => { s[e.key] = { at: new Date().toISOString(), copied: true }; }); save(); }
// a request the user marked as sent in Mashov – not offered again
export function markSent(key) { const s = store(); s[key] = { at: new Date().toISOString(), sentInMashov: true }; save(); }
// a request that was cancelled – its event is offered again
export function unmark(key) { const s = store(); delete s[key]; save(); }

// ---------- other requests in Mashov: the same way – Aluma writes, the user approves (demo) or sends it in Mashov ----------
// kind → label, how to spot it, who gets it, what Aluma asks for, and the text
export const KINDS = {
  appeal: { label: 'ערעור על ציון', re: /(ערער|ערעור)/, to: 'subject', date: false, ph: 'על איזה מבחן או עבודה, ולמה',
    text: (s, d) => `אבקש לערער על הציון${s ? ` ב${s}` : ''}${d.detail ? ` – ${d.detail}` : ''}. אשמח לעבור יחד על הבדיקה כדי להבין מה לתקן.` },
  exempt: { label: 'בקשת פטור משיעור', re: /פטור/, to: 'subject', date: true, ph: 'מאיזה שיעור ולמה (למשל: אישור רפואי)',
    text: (s, d, x) => `אבקש פטור${x.parent ? ` עבור ${x.child}` : ''} משיעור${s ? ` ${s}` : ''}${d.date ? ` ב${dayLabel(d.date)}` : ''}.${d.detail ? ` הסיבה: ${d.detail}.` : ''}` },
  early: { label: 'אישור יציאה מוקדמת', re: /(יציאה מוקדמת|לצאת מוקדם|יוצא(ת)? מוקדם|ללכת מוקדם|אישור יציאה)/, to: 'homeroom', date: true, time: true, ph: 'הסיבה',
    text: (s, d, x) => `אבקש אישור ליציאה מוקדמת${x.parent ? ` של ${x.child}` : ''}${d.date ? ` ב${dayLabel(d.date)}` : ''}${d.time ? ` בשעה ${d.time}` : ''}.${d.detail ? ` הסיבה: ${d.detail}.` : ''}${x.parent ? ' אני מאשר/ת את היציאה.' : ''}` },
  extension: { label: 'בקשת הארכה בהגשה', re: /(הארכה|דחייה ב?הגשה|לדחות את ההגשה|לדחות הגשה|עוד זמן להגיש)/, to: 'subject', date: false, ph: 'איזו מטלה, ועד מתי',
    text: (s, d, x) => `${x.parent ? `רציתי לבקש עבור ${x.child}` : 'רציתי לבקש'} הארכה קצרה בהגשת המטלה${s ? ` ב${s}` : ''}${d.detail ? ` (${d.detail})` : ''}. אשמח לדעת אם זה אפשרי.` },
  accom: { label: 'בקשה לתוספת זמן / התאמות', re: /(תוספת זמן|התאמות)/, to: 'subject', date: false, ph: 'באיזה מבחן ולמה',
    text: (s, d, x) => `אבקש לבדוק אפשרות לתוספת זמן${x.parent ? ` עבור ${x.child}` : ''} במבחן${s ? ` ב${s}` : ''}.${d.detail ? ` ${d.detail}.` : ''}` },
  approve: { label: 'אישור השתתפות', re: /(אישור (ה)?השתתפות|לאשר את הטיול|תאשר(י)? את הטיול|לחתום על|תחתו?ם על|אישור לטיול|מאשר(ת)? השתתפות)/, to: 'homeroom', date: false, ph: 'במה (למשל: הטיול השנתי)',
    text: (s, d, x) => x.parent ? `אני מאשר/ת את השתתפות ${x.child} ${inIt(d.detail)}.` : `ההורים שלי מאשרים את ההשתתפות שלי ${inIt(d.detail)} (אישור חתום יגיע מהם).` },
  meeting: { label: 'בקשת פגישה / שיחה', re: /(לקבוע (פגישה|שיחה)|תקבע(י)? (לי )?(פגישה|שיחה)|בקשת פגישה|נפגש)/, to: 'homeroom', date: true, ph: 'על מה תרצו לדבר',
    text: (s, d, x) => `אשמח לקבוע שיחה${d.date ? ` – אולי ב${dayLabel(d.date)}` : ''}${d.detail ? `, בנושא: ${d.detail}` : ''}. מתי נוח לך?` },
};
const inIt = w => (w ? (/^ה/.test(w) ? 'ב' + w.slice(1) : 'ב' + w) : 'בפעילות');
const Q_START = /^(איך|כמה|האם|למה|מה|מתי|מי|מותר|אפשר|יש)( |$)/;
// which request is this (or null): "תגישי בקשה לפטור משיעור ספורט", "אני רוצה לערער על ציון", "תאשר את הטיול של יואב"
export function requestKind(ctx, text) {
  if (!ctx || !['student', 'parent'].includes(ctx.role)) return null;
  const t = String(text || '').replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (Q_START.test(t)) return null;
  for (const [k, v] of Object.entries(KINDS)) if (v.re.test(t)) { if (k === 'approve' && ctx.role !== 'parent' && !/הורי/.test(t)) continue; return k; }
  return null;
}
// "מה אפשר לעשות במשוב?" – the list of requests
export const isCatalog = (ctx, text) => !!ctx && ['student', 'parent'].includes(ctx.role) && /(פעולות|לעשות|בקשות|לבקש).*(במשוב|דרכך|דרך אלומה|איתך)|מה את יכולה לבקש/.test(String(text || ''));
export function catalogAnswer(ctx) {
  const chips = ['תבקשי הצדקה על חיסור', 'אני רוצה לערער על ציון', 'תגישי בקשה לפטור משיעור', 'אישור יציאה מוקדמת', 'תבקשי הארכה בהגשה', 'תבקשי תוספת זמן במבחן', 'לקבוע שיחה עם המחנכת'];
  if (ctx.role === 'parent') chips.splice(5, 0, 'לאשר את הטיול');
  return { text: 'אלה הבקשות שאני יכולה לנסח בשבילך. בכל אחת אני מנסחת, את/ה בודק/ת, ורק אחרי אישור שלך זה נשלח. בחשבון משוב, בקשות הצדקה נשלחות למשוב ישירות אחרי האישור שלך (ואפשר לבטל); שאר הבקשות מקבלים כנוסח מוכן לשליחה במשוב.', cards: [], chips };
}
function subjectIn(t, teachers) {
  const hit = teachers.find(x => (x.subjects || []).some(s => s && t.includes(s)) || (x.subjectIds || []).some(id => t.includes(subjectName(id))));
  return hit || null;
}
export function requestAnswer(ctx, kind, text, sid) {
  const K = KINDS[kind], reply = (t, extra = {}) => ({ text: t, cards: [], chips: [], ...extra });
  if (ctx.role === 'parent' && !sid) return reply('קודם צריך לקשר ילד בעזרת קוד מבית הספר (בהגדרות).');
  sid = sid || ctx.userId;
  const t = String(text || '');
  const teachers = (() => { try { return T.listMyTeachers(ctx, { studentId: sid }); } catch { return []; } })();
  const homeroom = teachers.find(x => x.homeroom) || null;
  const bySubject = subjectIn(t, teachers);
  const pick = K.to === 'homeroom' ? (homeroom || bySubject) : (bySubject || homeroom);
  const dates = [...datesIn(t, true)], tm = (t.match(/(\d{1,2}):(\d{2})/) || [])[0] || '';
  const who = ctx.role === 'parent' ? (STUDENTS.find(s => s.id === sid) || { name: '' }) : null;
  const detail = (t.match(/(?:בגלל|כי|מפני ש)\s?(.{3,60})$/) || [])[1] || '';   // only a reason the user gave – the rest has its own fields
  return reply(`${K.label}: מלאו את הפרטים, ואני אנסח.`, { cards: [{
    type: 'mreq', kind, label: K.label, studentId: sid, studentName: who ? who.name : '', mode: ctx.live ? 'copy' : 'draft',
    teachers: teachers.map(x => ({ id: x.id, name: x.name, gender: x.gender, role: x.homeroom ? (x.gender === 'f' ? 'מחנכת' : 'מחנך') : (x.subjects || []).join(', ') || 'מורה' })),
    teacherId: pick ? pick.id : '', date: dates[0] || '', time: tm, detail: detail.replace(/[?!.]+$/, ''),
  }] });
}
export function requestBody(ctx, card, { teacherId, date, time, detail }) {
  const K = KINDS[card.kind], parent = ctx.role === 'parent', child = firstName(card.studentName);
  const t = card.teachers.find(x => x.id === teacherId);
  const subj = t && !/מחנ/.test(t.role) ? t.role.split(',')[0] : '';
  const greet = t ? `שלום ${t.name},` : 'שלום,';
  const sign = parent ? `תודה,\n${ctx.user.name}${child ? ` (${g(ctx.user, 'אבא', 'אמא')} של ${child})` : ''}` : `תודה,\n${firstName(ctx.user.name)}`;
  return `${greet}\n${K.text(subj, { date, time, detail: String(detail || '').trim() }, { parent, child })}\n${sign}`;
}
export function requestDraft(ctx, card, teacherId, body) {
  if (!teacherId) throw new Error('בחרו למי לשלוח.');
  const subject = KINDS[card.kind].label;
  const { actionId, confirmToken } = T.draftMessage(ctx, { studentId: card.studentId, teacherId, subject, body });
  return { actionId, confirmToken, subject };
}
