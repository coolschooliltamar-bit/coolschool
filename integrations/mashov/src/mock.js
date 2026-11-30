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
      { lessonId: 13, lessonDate: day(-20), lesson: 1, subjectName: 'מדעים', homework: 'שיעורי בית ישנים' },
    ],
    timetable: [1, 2, 3, 4, 5].flatMap(d => [
      { timeTable: { groupId: 100 + d, day: d, lesson: 1, roomNum: '110' }, groupDetails: { groupId: 100 + d, groupName: 'מתמטיקה ט׳2', subjectName: 'מתמטיקה', groupTeachers: [{ teacherName: 'משה דוד' }] } },
      { timeTable: { groupId: 200 + d, day: d, lesson: 2, roomNum: '111' }, groupDetails: { groupId: 200 + d, groupName: 'אנגלית ט׳2', subjectName: 'אנגלית', groupTeachers: [{ teacherName: 'שירן מזרחי' }] } },
      { timeTable: { groupId: 300 + d, day: d, lesson: 3, roomNum: '112' }, groupDetails: { groupId: 300 + d, groupName: 'היסטוריה ט׳2', subjectName: 'היסטוריה', groupTeachers: [{ teacherName: 'רינה אברהם' }] } },
    ]),
    behave: [
      { lessonDate: day(-2), lesson: 3, subject: 'היסטוריה', achvaName: 'חיסור', justified: false, teacherName: 'רינה אברהם' },
      { lessonDate: day(-5), lesson: 1, subject: 'מתמטיקה', achvaName: 'איחור', justified: false },
      { lessonDate: day(-6), lesson: 2, subject: 'אנגלית', achvaName: 'השתתפות פעילה', justified: false },
      { lessonDate: day(-50), lesson: 2, subject: 'אנגלית', achvaName: 'חיסור', justified: true },
    ],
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

// invented schools for the mock mode (school codes are made up)
export const MOCK_SCHOOLS = [
  { id: 111111, name: 'חטיבת ביניים אלומה – הדגמה', years: [2026, 2027] },
  { id: 222222, name: 'תיכון השקמה – הדגמה', years: [2026, 2027] },
  { id: 333333, name: 'בית ספר רמת החורש – הדגמה', years: [2027] },
];

export class MockClient {
  constructor({ failNext = 0 } = {}) { this.session = null; this.failNext = failNext; this.data = rawFixtures(); }
  async login() { this.session = { userId: 'mock-student', csrf: 'x', cookie: 'x', at: Date.now(), children: 0, name: 'נועה (נתונים מומצאים)' }; return { userId: 'mock-student', children: 0, name: this.session.name }; }
  logout() { this.session = null; }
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
}
