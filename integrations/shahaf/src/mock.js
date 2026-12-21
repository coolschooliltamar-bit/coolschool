// Mock mode (SHAHAF_MOCK=1): invented data in the same raw shape Shahaf's app API returns, so the page, the CLI and
// the tests work with no credentials and no network. Every name here is made up – no real school or student data.
import { ShahafError } from './client.js';
import { addDays, sunday, compact, ilDay } from './time.js';

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const LETTER = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
const he = (d, i) => `יום ${LETTER[i]}, ${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const txt = (t, bold = false) => ({ t, s: { s: bold ? ':7::::bold::::0:0' : ':7::::::::0:0' } });

export const MOCK_CAMPUSES = [{ semel: 111111, code: 1, name: 'חטיבת ביניים אלומה – הדגמה' }, { semel: 999999, code: 4, name: 'בית ספר אחר – הדגמה' }];
export const MOCK_CLASSES = [{ Id: 501, Name: "ט'1" }, { Id: 502, Name: "ט'2" }, { Id: 503, Name: "ט'3" }];

const BELLS = [['08:00', '08:45'], ['08:50', '09:35'], ['09:50', '10:35'], ['10:40', '11:25'], ['11:45', '12:30']];
const PLAN = [   // Sunday … Thursday: [subject, teacher, room] per lesson
  [['מתמטיקה', 'משה דוד', '110'], ['אנגלית', 'שירן מזרחי', '111'], ['היסטוריה', 'רינה אברהם', '112'], ['מדעים', 'יעל כהן', 'מעבדה'], null],
  [['אנגלית', 'שירן מזרחי', '111'], ['מתמטיקה', 'משה דוד', '110'], ['ספרות', 'דנה לוי', '114'], ['חינוך גופני', 'אבי שמש', 'אולם'], ['מדעים', 'יעל כהן', 'מעבדה']],
  [['היסטוריה', 'רינה אברהם', '112'], ['מתמטיקה', 'משה דוד', '110'], ['תנ"ך', 'נועם בר', '113'], ['אנגלית', 'שירן מזרחי', '111'], null],
  [['מדעים', 'יעל כהן', 'מעבדה'], ['ספרות', 'דנה לוי', '114'], ['מתמטיקה', 'משה דוד', '110'], ['חינוך', 'רינה אברהם', '112'], ['אנגלית', 'שירן מזרחי', '111']],
  [['תנ"ך', 'נועם בר', '113'], ['היסטוריה', 'רינה אברהם', '112'], ['מתמטיקה', 'משה דוד', '110'], null, null],
];

// one week of app data, for a class – the same structure as view/<semel>/<campus>/appdata/
export function rawWeek(day, now = new Date()) {
  const start = sunday(day), dates = [0, 1, 2, 3, 4].map(i => addDays(start, i));
  const timetable = {
    t: 'מערכת',
    tb: { l: { date: compact(addDays(start, 7)) }, r: { date: compact(addDays(start, -7)) } },
    d: dates.map((d, i) => ({
      k: d.slice(5).replace('-', ''),
      r: BELLS.map(([s, e], n) => {
        const p = PLAN[i][n];
        return { h: [txt(String(n + 1)), txt(s), txt(e)], i: p ? [txt(p[0], true), txt(p[1]), txt(/^\d/.test(p[2]) ? `חדר ${p[2]}` : p[2])] : [] };
      }),
    })),
  };
  const today = ilDay(now);
  const changes = { t: 'שינויים', d: [{ r: [
    { h: [txt(he(dates[1], 1))], i: null },
    { h: [txt('שעור 3')], i: [txt('ספרות – השיעור מבוטל')] },
    { h: [txt('שעור 4')], i: [txt('חינוך גופני – מורה מחליפ/ה: גלית רון')] },
    { h: [txt(he(dates[3], 3))], i: null },
    { h: [txt('שעור 1')], i: [txt('מדעים – בחדר 204 במקום במעבדה')] },
    { h: [txt(`מעודכן לתאריך ${today.slice(8)}/${today.slice(5, 7)}/${today.slice(0, 4)} שעה 06:45`)], i: null },
  ] }] };
  const exams = { t: 'מבחנים', d: [{ r: [
    { h: [txt(he(dates[2], 2))], i: [txt('מתמטיקה – מבחן במשוואות'), txt('שעורים 2 - 3')] },
    { h: [txt(he(addDays(start, 8), 1))], i: [txt('אנגלית – בוחן אוצר מילים')] },
  ] }] };
  const events = { t: 'אירועים', d: [{ r: [
    { h: [txt(he(dates[4], 4))], i: [txt('טיול שנתי לירושלים'), txt('יציאה ב-07:30 מהשער הראשי')] },
  ] }] };
  const messages = { t: 'הודעות', d: [{ r: [{ h: [txt('הודעה לתלמידים')], i: [txt('ביום ראשון הקרוב הלימודים מתחילים בשעה 08:50')] }] }] };
  return { views: [timetable, changes, exams, events, messages], props: [] };
}

export class MockClient {
  // failNext: the next N calls answer "session expired" (to test re-login); weeksPublished: weeks ahead with data
  constructor({ failNext = 0, weeksPublished = 3, now = () => new Date() } = {}) {
    this.session = null; this.failNext = failNext; this.weeksPublished = weeksPublished; this.now = now; this.calls = 0;
  }
  async login({ schoolId = '111111', campus } = {}) {
    this.session = { token: 'mock', at: Date.now(), schoolId: String(schoolId || '111111') };
    const campuses = await this.campuses();
    const c = campus ? campuses.find(x => String(x.code) === String(campus)) : campuses[0];
    if (!c) { this.session = null; throw new ShahafError('סמל המוסד לא נמצא בחשבון הזה', { status: 400 }); }
    Object.assign(this.session, { campus: c.code, schoolName: c.name, campuses });
    return { schoolName: c.name, campus: c.code, campuses: campuses.length };
  }
  logout() { this.session = null; }
  #check() {
    this.calls++;
    if (!this.session) throw new ShahafError('אין סשן פעיל', { status: 401 });
    if (this.failNext > 0) { this.failNext--; throw new ShahafError('הסשן פג תוקף', { status: 401 }); }
  }
  async campuses() {
    this.#check();
    // mock mode accepts any school code: the invented school answers for it
    return MOCK_CAMPUSES.filter(s => s.semel === 111111).map(s => ({ code: s.code, name: s.name }));
  }
  async classes() { this.#check(); return MOCK_CLASSES.map(c => ({ id: c.Id, name: c.Name })); }
  async week(classId, day) {
    this.#check();
    if (!MOCK_CLASSES.some(c => c.Id === Number(classId))) throw new ShahafError('שחף דחה את הבקשה', { status: 502 });
    const ahead = (Date.parse(sunday(day)) - Date.parse(sunday(ilDay(this.now())))) / (7 * 864e5);
    if (ahead >= this.weeksPublished) throw new ShahafError('בית הספר לא פרסם את המידע הזה בשחף', { status: 404, code: 'NO_DATA' });
    return rawWeek(day, this.now());
  }
}
