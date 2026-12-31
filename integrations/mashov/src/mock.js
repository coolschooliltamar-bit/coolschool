// Mock mode (MASHOV_MOCK=1): invented data in the same raw shape Mashov returns, so the page, the CLI and the tests
// work with no credentials and no network. Every name here is made up – no real student data.
import { MashovError, kidsOf } from './client.js';

const day = (n, h = 9) => { const d = new Date(); d.setHours(h, 0, 0, 0); d.setDate(d.getDate() + n); return d.toISOString(); };

export function rawFixtures() {
  return {
    grades: [
      { gradingEventId: 1, subjectName: 'מתמטיקה', gradingEvent: 'מבחן – משוואות', gradeType: 'מבחן', grade: 78, eventDate: day(-3), timestamp: day(-2), teacherName: 'משה דוד', groupName: 'מתמטיקה ט׳2', studentGuid: 'x', gradeTypeId: 1, gradingPeriod: 1 },
      { gradingEventId: 2, subjectName: 'אנגלית', gradingEvent: 'בוחן אוצר מילים', gradeType: 'בוחן', grade: 92, eventDate: day(-6), timestamp: day(-5), teacherName: 'שירן מזרחי', groupName: 'אנגלית ט׳2' },
      { gradingEventId: 3, subjectName: 'היסטוריה', gradingEvent: 'עבודה – המהפכה הצרפתית', gradeType: 'עבודה', grade: null, rangeGrade: 'טוב מאוד', eventDate: day(-10), teacherName: 'רינה אברהם' },
      { gradingEventId: 5, subjectName: 'אנגלית', gradingEvent: 'עבודה – כתיבה', gradeType: 'עבודה', grade: 0, eventDate: day(-1), teacherName: 'שירן מזרחי' },
      { gradingEventId: 4, subjectName: 'מדעים', gradingEvent: 'מבחן – התא', gradeType: 'מבחן', grade: 85, eventDate: day(-40), teacherName: 'יעל כהן' },
    ],
    homework: [
      { lessonId: 11, lessonDate: day(1), lesson: 2, subjectName: 'מתמטיקה', groupName: 'מתמטיקה ט׳2', homework: '<p>דף עבודה 7 – <b>שאלות 1–5</b></p>' },
      { lessonId: 12, lessonDate: day(3), lesson: 4, subjectName: 'אנגלית', homework: 'Read pages 12–14' },
      { lessonId: 13, lessonDate: day(-20), lesson: 1, subjectName: 'מדעים', homework: 'שיעורי בית ישנים' },
    ],
    timetable: [1, 2, 3, 4, 5].flatMap(d => [
      { timeTable: { groupId: 100 + d, day: d, lesson: 1, roomNum: '110' }, groupDetails: { groupId: 100 + d, groupName: 'מתמטיקה ט׳2', subjectName: 'מתמטיקה', groupTeachers: [{ teacherName: 'משה דוד' }] } },
      { timeTable: { groupId: 200 + d, day: d, lesson: 2, roomNum: '111' }, groupDetails: { groupId: 200 + d, groupName: 'אנגלית ט׳2', subjectName: 'אנגלית', groupTeachers: [{ teacherName: 'שירן מזרחי' }] } },
      { timeTable: { groupId: 300 + d, day: d, lesson: 3, roomNum: '112' }, groupDetails: { groupId: 300 + d, groupName: 'היסטוריה ט׳2', subjectName: 'היסטוריה', groupTeachers: [{ teacherName: 'רינה אברהם' }] } },
    ]),
    behave: [
      { lessonDate: day(-2), lesson: 3, subject: 'היסטוריה', achvaName: 'חיסור', achvaCode: 1, justified: -1, justificationId: -1, teacherName: 'רינה אברהם' },
      { lessonDate: day(-5), lesson: 1, subject: 'מתמטיקה', achvaName: 'איחור', achvaCode: 2, justified: -1, justificationId: -1 },
      { lessonDate: day(-6), lesson: 2, subject: 'אנגלית', achvaName: 'השתתפות פעילה', achvaCode: 9, justified: false, justificationId: -1 },
      { lessonDate: day(-50), lesson: 2, subject: 'אנגלית', achvaName: 'חיסור', achvaCode: 1, justified: 1, justificationId: 3, justification: 'אישור הורים' },
      { lessonDate: day(-60), lesson: 1, subject: 'מדעים', achvaName: 'חיסור', achvaCode: 1, justified: 0, justificationId: 0, justification: 'לא מוצדק' },
    ],
    justificationRequests: [],
    bells: [
      { lessonNumber: 1, startTime: '08:00', endTime: '08:45' },
      { lessonNumber: 2, startTime: '08:50', endTime: '09:35' },
      { lessonNumber: 3, startTime: '09:50', endTime: '10:35' },
    ],
    conversations: [
      { conversationId: 'c1', subject: 'תזכורת: טיול שנתי', sendTime: day(-1), isNew: true, hasAttachments: true, messages: [{ senderName: 'רינה אברהם' }] },
      { conversationId: 'c2', subject: 'שינוי בחדר לשיעור אנגלית', sendTime: day(-2), isNew: false, hasAttachments: false, messages: [{ senderName: 'שירן מזרחי' }] },
      { conversationId: 'c3', subject: 'ציוני המבחן במתמטיקה', sendTime: day(-4), isNew: false, hasAttachments: false, senderName: 'משה דוד' },
    ],
  };
}

// the kinds of approval, as Mashov lists them (invented school, same shape)
const MOCK_TYPES = [
  { justification: 'ללא הערות', hidden: false, justificationId: -1, displayOrder: -1 },
  { justification: 'לא מוצדק', hidden: false, justificationId: 0, displayOrder: 0 },
  { justification: 'אישור רפואי', hidden: false, justificationId: 1, displayOrder: 1 },
  { justification: 'אישור מחנך', hidden: false, justificationId: 2, displayOrder: 2 },
  { justification: 'אישור הורים', hidden: false, justificationId: 3, displayOrder: 3 },
  { justification: 'איחור אחרי 18', hidden: true, justificationId: 5, displayOrder: 5 },
  { justification: 'הרחקה', hidden: false, justificationId: 7, displayOrder: 7 },
];

const mockOn = (env, glob) => (globalThis.process && process.env && process.env[env] === '1') || globalThis[glob] === true;
// invented schools for the mock mode (school codes are made up)
export const MOCK_SCHOOLS = [
  { id: 111111, name: 'חטיבת ביניים אלומה – הדגמה', years: [2026, 2027] },
  { id: 222222, name: 'תיכון השקמה – הדגמה', years: [2026, 2027] },
  { id: 333333, name: 'בית ספר רמת החורש – הדגמה', years: [2027] },
];

// 31.12: invented accounts by the username typed on the login screen – anything else is the student, as before.
//   222222226 a parent of two · 333333334 a teacher only (the students' application refuses) · 444444442 a parent who also teaches
export const MOCK_USERS = { parent: '222222226', teacher: '333333334', both: '444444442' };
const G = n => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const KIDS = [{ childGuid: G(101), privateName: 'דנה', familyName: 'לדוגמה', classCode: 'ט', classNum: 2 }, { childGuid: G(102), privateName: 'יואב', familyName: 'לדוגמה', classCode: 'ז', classNum: 1 }];
const iso = n => day(n).slice(0, 10);
const localDay = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// one invented "Mashov" for every client of this process (a parent's children and the two roles see the same one)
export const mockWorld = () => ({
  sent: {}, lessons: {}, files: {}, answers: {}, seq: 500,
  mail: {
    c1: { conversationId: 'c1', subject: 'תזכורת: טיול שנתי', preventReply: false, messages: [{ messageId: 'm1', conversationId: 'c1', senderId: G(901), senderName: 'רינה אברהם', sendTime: day(-1),
      body: '<div>שלום לכולם,<br>הטיול יוצא ביום ראשון ב-<b>7:30</b> משער בית הספר.</div><p>להביא כובע ומים &amp; כריך.</p><script>window.__evil=1</script><img src=x onerror="window.__evil=1"><a href="https://example.org/tiyul">לפרטים</a>', files: [{ fileId: 'f1', fileName: 'אישור הורים.pdf' }] }] },
    c2: { conversationId: 'c2', subject: 'שינוי בחדר לשיעור אנגלית', messages: [{ messageId: 'm2', conversationId: 'c2', senderId: G(902), senderName: 'שירן מזרחי', sendTime: day(-2), body: '<p>מהיום לומדים בחדר 204.</p>', files: [], preventReply: true }] },
    c3: { conversationId: 'c3', subject: 'ציוני המבחן במתמטיקה', messages: [{ messageId: 'm3', conversationId: 'c3', senderId: G(903), senderName: 'משה דוד', sendTime: day(-4), body: 'הציונים עלו למשוב.', files: [] }] },
  },
  recipients: [
    { displayName: 'מורים', valueType: 'None', targetType: 'None', isGroup: true },
    { displayName: 'מורים/רינה אברהם', value: G(901), valueType: 'User', targetType: 'User', isGroup: false, comment: 'מחנכת' },
    { displayName: 'מורים/משה דוד', value: G(903), valueType: 'User', targetType: 'User', isGroup: false },
    { displayName: 'כיתות/ט 2', value: 77, valueType: 'Group', targetType: 'Students', isGroup: true },
  ],
});
let WORLD = null;
export const resetMock = () => { WORLD = mockWorld(); return WORLD; };
const world = () => WORLD || resetMock();

export class MockClient {
  constructor({ failNext = 0, username = '', data = null, options = {} } = {}) { this.session = null; this.failNext = failNext; this.username = String(username || ''); this.options = options; this.data = data || rawFixtures(); }
  // a parent's child: the second one has other data, so a mix-up is noticed
  as(kid) {
    const second = kid.guid === KIDS[1].childGuid;
    if (second && !this.kidData) { const d = rawFixtures(); d.grades = [{ gradingEventId: 21, subjectName: 'מדעים', gradingEvent: 'מבחן – חומר ואנרגיה', gradeType: 'מבחן', grade: 64, eventDate: day(-2), teacherName: 'יעל כהן' }]; d.behave = []; d.homework = []; this.kidData = d; }
    const c = new MockClient({ username: this.username, data: second ? this.kidData : this.data });
    c.session = this.session && { ...this.session, userId: kid.guid, name: kid.name, cls: kid.cls }; return c;
  }
  async login({ app = 'students' } = {}) {
    const u = this.username, base = { csrf: 'x', cookie: 'x', at: Date.now(), semel: '111111', userType: null, schoolUserType: null, options: { outgoingMail: true, denyJustify: false, topicRequired: false, ...this.options } };
    const no = () => { throw new MashovError('תעודת זהות, סיסמה או סמל מוסד שגויים', { status: 401 }); };
    if (app === 'teachers') {
      if (u !== MOCK_USERS.teacher && u !== MOCK_USERS.both) no();
      this.session = { ...base, userId: G(950), ownId: G(950), children: 0, name: 'אורן לדוגמה', cls: null, role: 'teacher', teacher: true, student: false };
      return { userId: G(950), children: 0, name: this.session.name };
    }
    if (u === MOCK_USERS.teacher) no();
    if (u === MOCK_USERS.parent || u === MOCK_USERS.both) {
      const kids = kidsOf(KIDS);
      this.session = { ...base, userId: kids[0].guid, ownId: G(940), ownName: 'גלית לדוגמה', children: 2, kids, name: kids[0].name, cls: kids[0].cls, role: 'parent', teacher: false, student: false };
      return { userId: kids[0].guid, children: 2, name: kids[0].name };
    }
    this.session = { userId: 'mock-student', csrf: 'x', cookie: 'x', at: Date.now(), children: 0, name: 'נועה (נתונים מומצאים)', cls: { code: 'ט', num: '2' }, semel: '111111', userType: null, schoolUserType: null, role: 'student', ownId: 'mock-student', options: base.options, teacher: (globalThis.process && process.env && process.env.MASHOV_MOCK_TEACHER === '1') || globalThis.ALUMA_MOCK_TEACHER === true, student: true }; return { userId: 'mock-student', children: 0, name: this.session.name }; }
  logout() { this.session = null; }
  // the invented school: by default WITHOUT Shahaf ('' – like many real schools), so the Mashov tests see Mashov's own
  // timetable; with MASHOV_MOCK_SHAHAF=1 (or window.ALUMA_MOCK_SHAHAF in the phone mode) it has a Shahaf site, and
  // Aluma connects to it by itself (test/shahaf-offer.e2e.cjs)
  async coolSite() {
    const on = (globalThis.process && process.env && process.env.MASHOV_MOCK_SHAHAF === '1') || globalThis.ALUMA_MOCK_SHAHAF === true;
    return on ? 'https://demo.shahaf.site' : '';
  }
  async schools() { return structuredClone(MOCK_SCHOOLS); }
  async #get(key) {
    if (!this.session) throw new MashovError('אין סשן פעיל', { status: 401 });
    if (this.failNext > 0) { this.failNext--; throw new MashovError('הסשן פג תוקף', { status: 401 }); }   // to test re-login
    return structuredClone(this.data[key]);
  }
  grades() { return this.#get('grades'); }
  homework() { return this.#get('homework'); }
  timetable() { return this.#get('timetable'); }
  bells() { return this.#get('bells'); }
  behave() { return this.#get('behave'); }
  async conversations(take = 20) { return (await this.#get('conversations')).slice(0, take); }
  // justification requests: kept in memory, in the same shape Mashov uses (a request without a kind of approval or an
  // event is saved empty by the real Mashov – here it is refused, so a test notices)
  async justificationTypes() { await this.#get('bells'); return structuredClone(MOCK_TYPES); }
  async requestJustification(body) {
    if (!this.session) throw new MashovError('אין סשן פעיל', { status: 401 });
    if (!(body.requestedJustification > 0) || !(body.eventCode > 0)) throw new MashovError('משוב החזיר שגיאה 400', { status: 400 });
    const j = { requestId: (this.seq = (this.seq || 150) + 1), studentId: 1, eventCode: body.eventCode, requestedJustification: body.requestedJustification, userGuid: body.userGuid,
      requestTime: new Date().toISOString(), startDate: body.startDate, endDate: body.endDate, startLesson: body.startLesson, endLesson: body.endLesson, requestStatus: 0, requestComment: body.requestComment };
    this.data.justificationRequests.push(j); return structuredClone(j);
  }
  // ---------- 31.12: the rest of the actions, in the shapes Mashov uses ----------
  #in() { if (!this.session) throw new MashovError('אין סשן פעיל', { status: 401 }); return world(); }
  #no() { throw new MashovError('הסשן פג תוקף', { status: 403 }); }
  async justificationRequests() { this.#in(); return structuredClone([...this.data.justificationRequests, ...(this.data.oldRequests || (this.data.oldRequests = [
    { requestId: 90, eventCode: 1, requestedJustification: 1, startDate: `${iso(-30)}T00:00:00`, endDate: `${iso(-30)}T00:00:00`, startLesson: 1, endLesson: 1, requestComment: 'הייתי חולה', requestStatus: 2, requestFilesMetadata: [{ fileId: 'jf', fileName: 'אישור.pdf' }] },
    { requestId: 91, eventCode: 2, requestedJustification: 2, startDate: `${iso(-33)}T00:00:00`, endDate: `${iso(-33)}T00:00:00`, startLesson: 1, endLesson: 1, requestComment: 'האוטובוס איחר', requestStatus: 3, requestFilesMetadata: [] }]))]); }
  async uploadJustificationFile(id, f) { this.#in(); const r = [...this.data.justificationRequests, ...(this.data.oldRequests || [])].find(x => String(x.requestId) === String(id)); if (!r) throw new MashovError('משוב החזיר שגיאה 404', { status: 404 }); (r.requestFilesMetadata = r.requestFilesMetadata || []).push({ fileId: `f${Date.now()}`, fileName: f.name }); return {}; }
  async timetableChanges() {
    this.#in(); if (!mockOn('MASHOV_MOCK_CHANGES', 'ALUMA_MOCK_CHANGES') && !this.options.changes) return { isEnabled: false, changes: [], cancellations: [] };
    let n = 1; while (new Date(`${localDay(n)}T12:00:00`).getDay() > 4) n++;                       // the next school day
    const d = localDay(n), w = new Date(`${d}T12:00:00`).getDay() + 1;
    return { isEnabled: true, changes: [{ action: 0, groupId: 100 + w, groupName: 'מתמטיקה ט׳2', lessonDate: `${d}T00:00:00`, lesson: 1, teacherName: 'דורית לוין' }, { action: 4, groupId: 999, groupName: 'תגבור מדעים', lessonDate: `${d}T00:00:00`, lesson: 4, teacherName: 'יעל כהן' }],
      cancellations: [{ groupId: 200 + w, lessonDate: `${d}T00:00:00`, lesson: 2 }] };
  }
  async conversation(id) { const c = this.#in().mail[id]; if (!c) throw new MashovError('משוב החזיר שגיאה 404', { status: 404 }); return structuredClone({ ...c, messages: c.messages.filter(m => m.sendTime) }); }
  async mailMessage(id) { for (const c of Object.values(this.#in().mail)) { const m = c.messages.find(x => x.messageId === id); if (m) return structuredClone(m); } throw new MashovError('משוב החזיר שגיאה 404', { status: 404 }); }
  async mailFile() { this.#in(); return { type: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.4 demo') }; }
  async mailRecipients() { const r = this.#in().recipients; return structuredClone(this.session.role === 'teacher' ? r : r.slice(0, 3)); }
  async saveDraft(m) { const w = this.#in(), id = `m${++w.seq}`, cid = m.conversationId || `c${w.seq}`, d = { ...structuredClone(m), messageId: id, conversationId: cid, senderId: this.session.ownId, senderName: this.session.ownName || this.session.name, sendTime: null, files: [] };
    (w.mail[cid] = w.mail[cid] || { conversationId: cid, subject: m.subject, messages: [] }).messages.push(d); return structuredClone(d); }
  async sendMail(id, m) { const w = this.#in(); for (const c of Object.values(w.mail)) { const d = c.messages.find(x => x.messageId === id); if (d) { Object.assign(d, structuredClone(m), { sendTime: new Date().toISOString(), senderId: this.session.ownId, senderName: this.session.ownName || this.session.name }); return structuredClone(d); } } throw new MashovError('משוב החזיר שגיאה 404', { status: 404 }); }
  async deleteDraft(id) { const w = this.#in(); for (const c of Object.values(w.mail)) c.messages = c.messages.filter(x => x.messageId !== id); return {}; }
  async recallMail(id) { return this.deleteDraft(id); }
  async activities() { this.#in(); if (this.session.role !== 'parent') return []; return [
    { activityId: 31, activityName: 'טיול שנתי לצפון', activityType: 1, description: '<p>יוצאים ליומיים. <b>לינה באכסניה</b>.</p>', activityStartDate: day(9), activityEndDate: day(10), endAnswerDate: day(5), activityData: JSON.stringify({ questions: [{ id: 1, question: 'טלפון לשעת חירום' }] }) },
    { activityId: 32, activityName: 'סיור במוזיאון', activityType: 1, description: 'סיור בוקר', activityStartDate: day(-1), activityEndDate: day(-1), endAnswerDate: day(-3) }]; }
  async activityAnswers(id) { const w = this.#in(); return KIDS.map(k => ({ userId: k.childGuid, child: k, schoolActivityAnswer: w.answers[`${id}|${k.childGuid}`] || null })); }
  async answerActivity(id, a) { const w = this.#in(); if (this.session.role !== 'parent' || a.userId !== this.session.ownId || a.studentGuid !== this.session.userId) this.#no(); w.answers[`${id}|${this.session.userId}`] = structuredClone(a); return structuredClone(a); }
  async teacherTimetable() { this.#in(); return [1, 2, 3, 4, 5, 6, 7].flatMap(d => [1, 3].map(n => ({ timeTable: { groupId: 500 + n, day: d, lesson: n, roomNum: '12' }, groupDetails: { groupId: 500 + n, groupName: n === 1 ? 'אזרחות י׳1' : 'אזרחות י׳3', subjectName: 'אזרחות', subjectId: 8 } }))); }
  async teacherFillIns() { this.#in(); return [{ tempTimeTable: { lesson: 2, lessonDate: `${localDay(0)}T00:00:00` }, groupDetails: { group: { groupId: 601, groupName: 'ספרות ח׳2' }, groupTeachers: [] } }]; }
  async teacherEvents() { this.#in(); return [{ code: 1, name: 'חיסור', hidden: false, justifiable: 1, displayOrder: 1 }, { code: 2, name: 'איחור', hidden: false, justifiable: 1, displayOrder: 2 }, { code: 9, name: 'השתתפות פעילה', hidden: false, justifiable: 0, displayOrder: 3 }, { code: 40, name: 'אירוע ישן', hidden: true, justifiable: 0, displayOrder: 4 }]; }
  async groupStudents() { this.#in(); return [[201, 'אלון', 'דמיוני'], [202, 'ברק', 'דמיוני'], [203, 'גל', 'בדיונית']].map(([n, privateName, familyName]) => ({ studentGuid: G(n), privateName, familyName, classCode: 'י', classNum: 1 })); }
  async findLesson(g, d, n) { const l = this.#in().lessons[`${g}|${d}|${n}`]; return l ? structuredClone(l.lessonLog) : null; }
  async lessonBehave(id) { const l = Object.values(this.#in().lessons).find(x => x.lessonLog.lessonID === id); if (!l) throw new MashovError('משוב החזיר שגיאה 404', { status: 404 }); return structuredClone({ achvaEvents: l.achvaEvents, achvaRemarks: l.achvaRemarks }); }
  async saveLesson(b) { const w = this.#in(); if (this.session.role !== 'teacher') this.#no(); const l = structuredClone(b); l.lessonLog.lessonID = l.lessonLog.lessonID || ++w.seq; w.lessons[`${l.lessonLog.groupId}|${l.lessonLog.lessonDate.slice(0, 10)}|${l.lessonLog.lesson}`] = l; return structuredClone(l); }
  async cancelJustification(id) {
    const i = this.data.justificationRequests.findIndex(j => String(j.requestId) === String(id));
    if (i < 0) throw new MashovError('משוב החזיר שגיאה 404', { status: 404 });
    return this.data.justificationRequests.splice(i, 1)[0];
  }
}
