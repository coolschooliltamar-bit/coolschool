// 31.12: what a student, a parent or a teacher does in Mashov, done from Aluma. One list for both homes of the bridge: the
// local server (POST /api/mashov/act/<name>) and the phone app (aluma/js/mashov-direct.js).
// Rules (agreed with the user):
//  - only what Mashov itself lets this account do; a refusal is passed on as it is, with no guess about the reason;
//  - nothing is sent before the user saw it and pressed the approval button (the page's job) and
//  - after every sending the thing is read again from Mashov: `ok` means "it is really there", never just "200";
//  - names of students (a teacher's class) and the text of messages stay between Mashov and this device – never to an AI.
import { MashovError, MashovClient } from './client.js';
import { loginEither, AuthManager } from './auth.js';

const SOFT = { soft: true };
const list = v => (Array.isArray(v) ? v : []);
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const bad = m => new MashovError(m, { status: 400 });
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const MAX_FILE = 10 * 1024 * 1024;

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', ndash: '–', mdash: '—', rlm: '', lrm: '', bull: '•' };
// a message body (HTML written by somebody else) → plain text: no tag, script or picture ever reaches the page
export function htmlToText(html) {
  return String(html ?? '').replace(/<(script|style|head|title)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<a\b[^>]*?href\s*=\s*["']?(https?:\/\/[^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a\s*>/gi, (m, u, t) => { const x = t.replace(/<[^>]+>/g, '').trim(); return !x || x === u ? u : `${x} (${u})`; })
    .replace(/<blockquote\b[^>]*>/gi, '\n———\n').replace(/<hr\b[^>]*>/gi, '\n').replace(/<li\b[^>]*>/gi, '\n• ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|h\d|ul|ol|blockquote|table)\s*>/gi, '\n').replace(/<\/td\s*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => { if (e[0] === '#') { const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : ''; } return ENT[e.toLowerCase()] ?? m; })
    .replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const escHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const textToHtml = t => String(t).trim().split(/\n/).map(l => `<p>${escHtml(l) || '&nbsp;'}</p>`).join('');
const plain = s => htmlToText(s).replace(/\s+/g, ' ').trim();

// ---------- files ----------
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
function fileOf(f) {
  const name = String((f && f.name) || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(-120), data = String((f && f.data) || '');
  if (!name || !data) throw bad('לא נבחר קובץ');
  if (data.length > MAX_FILE * 1.4) throw bad('הקובץ גדול מדי (עד 10MB)');
  let bytes; try { bytes = unb64(data); } catch { throw bad('הקובץ לא נקרא'); }
  return { name, type: /^[\w.+-]+\/[\w.+-]+$/.test(f.type || '') ? f.type : 'application/octet-stream', bytes };
}

// ---------- messages ----------
const files = m => list(m && m.files).map(f => ({ id: f.fileId, name: String(f.fileName || 'קובץ') })).filter(f => f.id != null);
async function message(a, { id }) {
  if (!id) throw bad('חסר מזהה ההודעה');
  const me = a.client.session, c = await a.run(x => x.conversation(id), SOFT);
  if (!c || !Array.isArray(c.messages)) throw bad('משוב לא החזיר את תוכן ההודעה');
  return { id: String(c.conversationId ?? id), subject: String(c.subject || ''), noReply: !!c.preventReply || c.messages.some(m => m && m.preventReply), canWrite: canWrite(a),
    messages: c.messages.filter(m => m && m.sendTime).map(m => ({ id: m.messageId, from: String(m.senderName || ''), date: m.sendTime, mine: !!me && [me.ownId, me.userId].includes(m.senderId), text: htmlToText(m.body), files: files(m) })) };
}
async function file(a, { message: m, file: f, name }) {
  if (!m || !f || !name) throw bad('חסרים פרטי הקובץ');
  const r = await a.run(c => c.mailFile(m, f, name), SOFT);
  if (r.bytes.length > 20 * 1024 * 1024) throw bad('הקובץ גדול מדי. אפשר להוריד אותו באתר של משוב.');
  return { name: String(name), type: r.type.split(';')[0], data: b64(r.bytes) };
}
// the school can switch off messages written by students and parents (Mashov: hasParentsOutgoingMail)
const canWrite = a => { const s = a.client.session || {}; return s.role === 'teacher' || !s.options || s.options.outgoingMail !== false; };
const person = r => r && String(r.valueType) === 'User' && r.value;
const group = r => r && r.value !== undefined && r.value !== null && !['User', 'None', 'undefined'].includes(String(r.valueType));
// only the people (for staff: also the groups) Mashov lists for this account
async function rawRecipients(a) {
  const teacher = (a.client.session || {}).role === 'teacher';
  return list(await a.run(c => c.mailRecipients(), SOFT)).filter(r => person(r) || (teacher && group(r)));
}
const keyOf = r => `${r.valueType}|${r.targetType}|${r.value}`;
async function recipients(a) {
  if (!canWrite(a)) return { allowed: false, recipients: [] };
  const seen = new Set();
  return { allowed: true, recipients: (await rawRecipients(a)).filter(r => { const k = keyOf(r); if (seen.has(k)) return false; seen.add(k); return true; })
    .map(r => { const p = String(r.displayName || '').split('/').map(x => x.trim()).filter(Boolean); return { key: keyOf(r), name: p.pop() || '', in: p.join(' / '), group: !person(r), note: String(r.comment || '') }; }).filter(r => r.name) };
}
async function send(a, { to = [], subject, body, reply }) {
  const text = String(body || '').trim(), me = a.client.session || {};
  if (!text) throw bad('ההודעה ריקה');
  if (text.length > 20000) throw bad('ההודעה ארוכה מדי');
  if (!canWrite(a)) throw bad('בית הספר לא פתח במשוב שליחת הודעות מהחשבון הזה');
  let msg;
  if (reply) {                                           // an answer: to whoever wrote the message, in the same conversation – as Mashov's own "reply"
    const c = await a.run(x => x.conversation(reply), SOFT), all = list(c && c.messages).filter(m => m.sendTime);
    const last = [...all].reverse().find(m => m.senderId && ![me.ownId, me.userId].includes(m.senderId));
    if (!last) throw bad('אין בשיחה הזאת הודעה של מישהו אחר שאפשר להשיב לה');
    if (c.preventReply || last.preventReply) throw bad('השולח חסם תשובות להודעה הזאת');
    msg = { conversationId: last.conversationId ?? c.conversationId, subject: last.subject || c.subject,
      recipients: [{ displayName: last.senderName, targetType: 'User', value: last.senderId, valueType: 'User' }],
      body: `${textToHtml(text)}<blockquote data-message-id="${escHtml(last.messageId)}"><hr /><small>${escHtml(last.senderName || '')} - ${escHtml(new Date(last.sendTime).toLocaleString('he-IL'))}</small><br />${last.body || ''}</blockquote>` };
  } else {
    const want = new Set(list(to).map(String)), rs = want.size ? (await rawRecipients(a)).filter(r => want.delete(keyOf(r))) : [];
    if (!rs.length) throw bad('בחרו למי לשלוח');
    if (want.size) throw bad('אחד הנמענים לא מופיע ברשימה של משוב');
    if (!String(subject || '').trim()) throw bad('כתבו נושא להודעה');
    msg = { subject: String(subject).trim().slice(0, 200), body: textToHtml(text), recipients: rs };
  }
  msg = { cc: [], bcc: [], isNew: true, isDeleted: false, ...msg };
  const d = await a.run(c => c.saveDraft(msg), SOFT);        // Mashov's own order: a draft first, then "send" on it
  if (!d || !d.messageId) throw bad('משוב לא פתח הודעה חדשה, ולכן שום דבר לא נשלח');
  const full = { ...msg, ...d, body: msg.body, recipients: msg.recipients, subject: msg.subject, senderName: undefined, sendOnBehalf: false }; delete full.sendTime;
  const drop = () => a.run(c => c.deleteDraft(d.messageId), SOFT).catch(() => {});
  let back;
  try { back = await a.run(c => c.sendMail(d.messageId, full), SOFT); }
  catch (e) { if (e.status) { await drop(); throw e; } back = null; }   // refused: the draft goes too. No answer at all: it may have arrived – look
  const id = (back && back.messageId) || d.messageId;
  let seen = null; try { seen = await a.run(c => c.mailMessage(id), SOFT); } catch { seen = null; }
  const ok = !!(seen && seen.sendTime && plain(seen.body).includes(plain(textToHtml(text)).slice(0, 200)));
  return { ok, id, conversation: (seen && seen.conversationId) || (back && back.conversationId) || d.conversationId || null, to: msg.recipients.map(r => r.displayName) };
}
// taking a sent message back (Mashov's own "recall"). ok = Mashov accepted it; whoever read it already, read it
async function recall(a, { id }) {
  if (!id) throw bad('חסר מזהה ההודעה');
  await a.run(c => c.recallMail(id), SOFT);
  return { ok: true };
}

// ---------- justification requests: their status, and a file (a doctor's note) ----------
const STATUS = ['sent', 'working', 'approved', 'rejected'];
export function requestOf(r, kinds = new Map()) {
  return { id: r.requestId, kind: kinds.get(num(r.requestedJustification)) || null, code: num(r.eventCode), from: String(r.startDate || '').slice(0, 10), to: String(r.endDate || '').slice(0, 10),
    lesson: num(r.startLesson), lessonTo: num(r.endLesson), text: plain(r.requestComment), status: STATUS[num(r.requestStatus) ?? 0] || 'sent',
    answer: plain(r.replyComment ?? r.requestReply ?? r.reply ?? ''), by: String(r.answeredBy || r.replierName || ''), files: list(r.requestFilesMetadata).map(f => String(f.fileName || f.name || 'קובץ')) };
}
async function requests(a, { now = new Date() } = {}) {
  const y = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;      // the school year
  const [raw, types] = await Promise.all([a.run(c => c.justificationRequests({ start: `${y}-08-01`, end: `${y + 1}-07-31` }), SOFT), a.run(c => c.justificationTypes(), SOFT).catch(() => [])]);
  const kinds = new Map(list(types).map(t => [num(t.justificationId), String(t.justification || '').trim()]));
  return { requests: list(raw).map(r => requestOf(r, kinds)).sort((p, q) => q.from.localeCompare(p.from) || (num(q.id) ?? 0) - (num(p.id) ?? 0)), denied: !!((a.client.session || {}).options || {}).denyJustify };
}
async function requestFile(a, { id, file: f }) {
  if (id === undefined || id === null || id === '') throw bad('חסר מזהה הבקשה');
  const x = fileOf(f), count = async () => { const r = (await requests(a)).requests.find(q => String(q.id) === String(id)); return r ? r.files.length : -1; };
  const before = await count(); if (before < 0) throw bad('הבקשה לא נמצאה במשוב');
  await a.run(c => c.uploadJustificationFile(id, x), SOFT);
  return { ok: (await count()) > before, name: x.name };
}

// ---------- trips and activities a parent approves ----------
const ANSWER = { yes: 1, health: 2, no: 3 };              // Mashov: approved / approved with health conditions / denied
const answerOf = v => Object.keys(ANSWER).find(k => ANSWER[k] === num(v)) || null;
const parseData = s => { try { const o = typeof s === 'string' ? JSON.parse(s) : s; return o && Array.isArray(o.questions) ? o.questions : []; } catch { return []; } };
export function activityOf(x, guid, answers, now = new Date()) {
  const mine = list(answers).find(r => r && [r.userId, r.child && r.child.childGuid].includes(guid)) || null, ans = mine && mine.schoolActivityAnswer;
  const end = x.endAnswerDate ? new Date(x.endAnswerDate) : null, closed = !!end && !isNaN(end) && end < now;
  return { id: x.activityId, title: plain(x.activityName || x.name || x.title || '') || 'פעילות', text: htmlToText(x.description), from: x.activityStartDate || null, to: x.activityEndDate || null, until: x.endAnswerDate || null, closed, mine: !!mine,
    answer: ans ? answerOf(ans.answer) : null, remark: ans ? plain(ans.remark) : '', questions: parseData(x.activityData).map((q, i) => ({ id: q.id ?? i, text: plain(q.question ?? q.text ?? q.title ?? '') || `שאלה ${i + 1}` })) };
}
async function activities(a, { now = new Date() } = {}) {
  const guid = a.client.session.userId, raw = list(await a.run(c => c.activities(), SOFT));
  const out = await Promise.all(raw.map(async x => { let ans, unknown = false; try { ans = await a.run(c => c.activityAnswers(x.activityId), SOFT); } catch { unknown = true; } return { ...activityOf(x, guid, ans, now), unknown }; }));   // unknown: shown, and said that the answer could not be read
  return { activities: out.filter(x => x.mine || x.unknown).sort((p, q) => String(p.from).localeCompare(String(q.from))), canAnswer: a.client.session.role === 'parent' };
}
async function answerActivity(a, { id, answer, remark = '', answers = {} }) {
  const s = a.client.session;
  if (s.role !== 'parent') throw bad('רק הורה, מהחשבון שלו, יכול לאשר פעילות');
  if (!ANSWER[answer]) throw bad('בחרו תשובה');
  const text = String(remark).trim();
  if (text.length > 250) throw bad('ההערה ארוכה מדי (עד 250 תווים)');
  if (answer === 'health' && !text) throw bad('כתבו מה המגבלה הבריאותית');
  const x = (await activities(a)).activities.find(q => String(q.id) === String(id));
  if (!x) throw bad('הפעילות לא נמצאה במשוב');
  if (x.closed) throw bad('המועד לתשובה כבר עבר');
  const missing = x.questions.find(q => !String(answers[q.id] ?? '').trim());
  if (missing && answer !== 'no') throw bad(`חסרה תשובה: ${missing.text}`);
  await a.run(c => c.answerActivity(id, { activityId: x.id, studentGuid: s.userId, userId: s.ownId, answer: ANSWER[answer], remark: text,
    ...(x.questions.length ? { answerData: JSON.stringify({ questions: x.questions.map(q => ({ answer: String(answers[q.id] ?? ''), id: q.id })) }) } : {}) }), SOFT);
  const now = (await activities(a)).activities.find(q => String(q.id) === String(id));
  return { ok: !!now && now.answer === answer && now.remark === text, answer: now ? now.answer : null };
}

// ---------- a teacher's lessons ----------
const teacherOnly = a => { if ((a.client.session || {}).role !== 'teacher') throw bad('הפעולה הזאת פתוחה רק לחשבון מורה במשוב'); };
async function teacherDay(a, { day, now = new Date() }) {
  teacherOnly(a);
  const d = DAY.test(day || '') ? day : ymd(now), wd = new Date(`${d}T12:00:00`).getDay() + 1;
  const [plan, extra, bells] = await Promise.all([a.run(c => c.teacherTimetable(), SOFT), a.run(c => c.teacherFillIns(), SOFT).catch(() => []), a.run(c => c.bells(), SOFT).catch(() => [])]);
  const bell = n => list(bells).find(b => num(b.lessonNumber ?? b.lesson) === n) || {};
  const row = (n, g, room, fill) => ({ groupId: num(g.groupId), group: String(g.groupName || g.subjectName || 'קבוצה'), subject: String(g.subjectName || ''), lesson: n, room: room || null, start: bell(n).startTime || null, end: bell(n).endTime || null, fillIn: fill });
  const rows = [...list(plan).filter(t => num((t.timeTable || {}).day) === wd).map(t => row(num(t.timeTable.lesson), { ...t.groupDetails, groupId: t.timeTable.groupId ?? (t.groupDetails || {}).groupId }, t.timeTable.roomNum, false)),
    ...list(extra).filter(t => String((t.tempTimeTable || {}).lessonDate || '').slice(0, 10) === d).map(t => { const g = (t.groupDetails || {}).group || t.groupDetails || {}; return row(num(t.tempTimeTable.lesson), g, t.tempTimeTable.roomNum, true); })];
  return { day: d, lessons: rows.filter(r => r.groupId !== null && r.lesson !== null).sort((p, q) => p.lesson - q.lesson) };
}
const sid = l => (l ? num(l.lessonID ?? l.lessonId) : null);
const logOf = raw => { const x = Array.isArray(raw) ? raw[0] : raw, l = x && (x.lessonLog || x); return l && (sid(l) !== null || l.groupId !== undefined) ? l : null; };
async function rawLesson(a, { groupId, day, lesson }) {
  const g = num(groupId), n = num(lesson);
  if (g === null || n === null || !DAY.test(day || '')) throw bad('חסרים פרטי השיעור');
  const log = logOf(await a.run(c => c.findLesson(g, day, n), SOFT));
  const id = sid(log), saved = id !== null && id > 0;
  const beh = saved ? (await a.run(c => c.lessonBehave(id), SOFT)) || {} : {};
  return { g, n, day, log, id: saved ? id : null, events: list(beh.achvaEvents), remarks: list(beh.achvaRemarks) };
}
const studentsOf = raw => list(raw).map(s => ({ guid: s.studentGuid, name: [s.familyName, s.privateName].filter(Boolean).join(' ').trim(), cls: [s.classCode, s.classNum].filter(v => v !== undefined && v !== null && v !== '').join(''), code: s.classCode, num: s.classNum })).filter(s => s.guid)
  .sort((p, q) => p.name.localeCompare(q.name, 'he'));
const kindsOf = raw => list(raw).filter(k => !k.hidden && num(k.code) !== null).sort((p, q) => (num(p.displayOrder) ?? 0) - (num(q.displayOrder) ?? 0)).map(k => ({ code: num(k.code), name: String(k.name || ''), justifiable: k.justifiable, must: num(k.mandatoryGroupId) || 0 }));
async function lesson(a, q) {
  teacherOnly(a);
  const [l, studs, kinds] = await Promise.all([rawLesson(a, q), a.run(c => c.groupStudents(num(q.groupId), q.day), SOFT), a.run(c => c.teacherEvents(), SOFT)]);
  const ev = {}; for (const e of l.events) (ev[e.studentGuid] = ev[e.studentGuid] || []).push(num(e.eventCode));
  const rem = {}; for (const r of l.remarks) if (r.remarkText) rem[r.studentGuid] = r.remarkText;
  return { had: lessonSig(l), reported: l.id !== null, topic: String((l.log && l.log.remark) || ''), homework: htmlToText(l.log && l.log.homeWork), canceled: !!l.log && l.log.tookPlace === false,
    students: studentsOf(studs).map(({ guid, name, cls }) => ({ id: guid, name, cls, events: ev[guid] || [], remark: rem[guid] || '' })), kinds: kindsOf(kinds), needsMore: !!((a.client.session || {}).options || {}).topicRequired };
}
// marks: { studentGuid: [codes] } – the whole class as it is on the screen. What Aluma does not show (a hidden kind of event,
// the remarks, whether an absence was already justified, the lesson's files and methods) is kept exactly as it was.
async function saveLesson(a, { groupId, day, lesson: n, topic = '', homework = '', marks = {}, remarks = null, had = null }) {
  teacherOnly(a);
  const [l, studs, kindsRaw, plan] = await Promise.all([rawLesson(a, { groupId, day, lesson: n }), a.run(c => c.groupStudents(num(groupId), day), SOFT), a.run(c => c.teacherEvents(), SOFT), a.run(c => c.teacherTimetable(), SOFT).catch(() => [])]);
  if (day > ymd(new Date())) throw bad('אי אפשר לדווח על שיעור שעוד לא היה');
  if (l.log && l.log.tookPlace === false) throw bad('השיעור מסומן במשוב כשיעור שלא התקיים. משנים את זה במשוב עצמו.');
  const sig = lessonSig(l);
  if (had !== null && had !== undefined && had !== sig) throw bad('השיעור השתנה במשוב מאז שנפתח כאן. פתחו אותו שוב כדי לא לדרוס את השינוי.');
  const class_ = studentsOf(studs), kinds = new Map(kindsOf(kindsRaw).map(k => [k.code, k]));
  const must = [...kinds.values()].filter(k => k.must > 0).map(k => k.code);
  const events = [];
  for (const s of class_) {
    const want = new Set(list(marks[s.guid]).map(num));
    if (must.length && !must.some(c => want.has(c))) throw bad(`בית הספר דורש לסמן נוכחות לכל תלמיד. חסר סימון: ${s.name}`);
    const old = l.events.filter(e => e.studentGuid === s.guid);
    for (const e of old) if (!kinds.has(num(e.eventCode))) events.push(e);
    for (const code of want) {
      const k = kinds.get(code); if (!k) throw bad('סוג אירוע שלא קיים במשוב');
      const was = old.find(e => num(e.eventCode) === code);
      events.push({ classCode: s.code, classNum: s.num, eventCode: code, eventName: k.name, justifiable: k.justifiable, justified: was && num(was.justified) !== null ? was.justified : -1, reporterGuid: a.client.session.userId, studentGuid: s.guid, studentName: s.name });
    }
  }
  for (const e of l.events) if (!class_.some(s => s.guid === e.studentGuid)) events.push(e);
  const notes = l.remarks.filter(r => r.remarkText && !(remarks && r.studentGuid in remarks)).map(r => ({ studentGuid: r.studentGuid, remarkText: r.remarkText }));
  if (remarks) for (const s of class_) { const t = String(remarks[s.guid] ?? '').trim(); if (t.length > 255) throw bad(`ההערה על ${s.name} ארוכה מדי`); if (t) notes.push({ studentGuid: s.guid, remarkText: t }); }
  const gd = (list(plan).find(t => num((t.timeTable || {}).groupId) === num(groupId)) || {}).groupDetails || {};
  const me = a.client.session.userId, x = l.log || {};
  const oldHw = htmlToText(x.homeWork), hw = String(homework).trim();
  const lessonLog = { files: [], subjectId: gd.subjectId, lessonMethods: [], lessontype: 1, reporterGuid: me, reportedById: me, ...x, groupId: num(groupId), lesson: num(n), lessonDate: x.lessonDate || `${day}T00:00:00`,
    homeWork: hw === oldHw && x.homeWork ? x.homeWork : hw, remark: String(topic).trim(), tookPlace: true };
  await a.run(c => c.saveLesson({ lessonLog, achvaEvents: events, achvaRemarks: notes }), SOFT);
  // read again: every mark, the topic and the homework must be what was sent
  const now = await rawLesson(a, { groupId, day, lesson: n });
  const key = e => `${e.studentGuid}:${num(e.eventCode)}`, sent = events.map(key).sort().join(), got = now.events.map(key).sort().join();
  const note = r => `${r.studentGuid}:${String(r.remarkText).trim()}`;
  return { ok: now.id !== null && sent === got && plain(now.log.remark) === plain(topic) && plain(now.log.homeWork) === plain(hw) && notes.map(note).sort().join('|') === now.remarks.filter(r => r.remarkText).map(note).sort().join('|'),
    marksOk: sent === got, saved: now.id !== null };
}
const lessonSig = l => `${l.id ?? 0}|${l.events.map(e => `${e.studentGuid}:${e.eventCode}`).sort().join(',')}`;

// ---------- the two roles of one person ----------
// role/try: does the same login work in Mashov's other application too? Asked once (the page remembers the answer).
export const roleOf = m => (m && m.client.session && m.client.session.role === 'teacher' ? 'teacher' : 'student');
async function role(state, { to = null, look = false }) {
  const a = state.auth, cur = roleOf(a), want = to || (cur === 'teacher' ? 'student' : 'teacher');
  if (want === cur) return { role: cur, ok: true };
  let o = state.other;
  if (!o || roleOf(o) !== want || !o.client.session) {
    if (a.cfg.external) return { ok: false, role: cur, needLogin: true };        // logged in on Mashov's own site: no password here to try with
    o = new AuthManager({ ...a.cfg, app: want === 'teacher' ? 'teachers' : 'students' });
    try { await o.ensure(); } catch (e) { if (e.isAuth) return { ok: false, role: cur, refused: true }; throw e; }
    state.other = o;
  }
  if (!look) { state.auth = o; state.other = a; }
  return { ok: true, role: look ? cur : want };
}

const ACTIONS = { message, file, recipients, send, recall, requests, 'request-file': requestFile, activities, 'answer-activity': answerActivity, 'teacher-day': teacherDay, lesson, 'save-lesson': saveLesson };
export const isAction = n => n === 'role' || Object.hasOwn(ACTIONS, n);
// state: { auth, other } – body.student: which child (a parent)
export async function act(state, name, body = {}) {
  if (!state.auth) throw new MashovError('לא מחוברים למשוב', { status: 401 });
  if (!isAction(name)) throw bad('פעולה לא מוכרת');
  delete body.now;                                            // only tests choose the clock
  try {
    if (name === 'role') return await role(state, body);
    await state.auth.ensure();
    return await ACTIONS[name](forStudent(state.auth, body.student), body);
  } catch (e) {
    if (e instanceof MashovError && e.status === 403) throw bad('משוב לא מאפשר את הפעולה הזאת בחשבון שלך');
    throw e;
  }
}
// a parent's request is about one child; anybody else: themselves
export const forStudent = (auth, student) => { const s = auth.client.session; return s && s.role === 'parent' ? auth.kid(student || s.userId) : auth; };
export { loginEither, MashovClient };
