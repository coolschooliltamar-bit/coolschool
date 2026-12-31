// Mock mode (MASHOV_MOCK=1): invented data in the same raw shape Mashov returns, so the page, the CLI and the tests
// work with no credentials and no network. Every name here is made up – no real student data.
import { MashovError } from './client.js';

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
      { lessonId: 14, lessonDate: day(-2), lesson: 3, subjectName: 'היסטוריה', homework: 'לקרוא עמודים 40–43' },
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

// invented schools for the mock mode (school codes are made up)
export const MOCK_SCHOOLS = [
  { id: 111111, name: 'חטיבת ביניים אלומה – הדגמה', years: [2026, 2027] },
  { id: 222222, name: 'תיכון השקמה – הדגמה', years: [2026, 2027] },
  { id: 333333, name: 'בית ספר רמת החורש – הדגמה', years: [2027] },
];

export class MockClient {
  constructor({ failNext = 0 } = {}) { this.session = null; this.failNext = failNext; this.data = rawFixtures(); }
  async login() { this.session = { userId: 'mock-student', csrf: 'x', cookie: 'x', at: Date.now(), children: 0, name: 'נועה (נתונים מומצאים)', cls: { code: 'ט', num: '2' }, semel: '111111', userType: null, schoolUserType: null, teacher: (globalThis.process && process.env && process.env.MASHOV_MOCK_TEACHER === '1') || globalThis.ALUMA_MOCK_TEACHER === true, student: true }; return { userId: 'mock-student', children: 0, name: this.session.name }; }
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
  async cancelJustification(id) {
    const i = this.data.justificationRequests.findIndex(j => String(j.requestId) === String(id));
    if (i < 0) throw new MashovError('משוב החזיר שגיאה 404', { status: 404 });
    return this.data.justificationRequests.splice(i, 1)[0];
  }
}
