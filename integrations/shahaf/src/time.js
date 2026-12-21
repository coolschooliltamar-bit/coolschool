// Dates in Israel's time zone, as plain strings: 'YYYY-MM-DD' for a day, 'HH:MM' for a time.
// Shahaf is an Israeli school system, so "today" and lesson times are Israel's – whatever the computer's own zone is.
export const ZONE = 'Asia/Jerusalem';
const DAY = 864e5;

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function parts(ms) {
  const o = {};
  for (const p of fmt.formatToParts(new Date(ms))) o[p.type] = p.value;
  return o;
}

// the day in Israel at this moment
export function ilDay(now = new Date()) {
  const p = parts(new Date(now).getTime());
  return `${p.year}-${p.month}-${p.day}`;
}

export const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T00:00:00Z'));
const ms = d => Date.parse(d + 'T00:00:00Z');
const str = t => new Date(t).toISOString().slice(0, 10);
export const addDays = (d, n) => str(ms(d) + n * DAY);
export const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
export const weekday = d => new Date(ms(d)).getUTCDay();            // 0 = Sunday
export const sunday = d => addDays(d, -weekday(d));                 // the school week starts on Sunday
export const compact = d => d.replace(/-/g, '');                    // 'YYYYMMDD' – Shahaf's own form

// a day and an Israeli wall-clock time → a real moment (ISO, UTC). Summer time is handled by the zone itself.
export function ilMoment(day, hhmm = '00:00') {
  const [y, m, d] = day.split('-').map(Number), [h, mi] = String(hhmm).split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, h || 0, mi || 0);
  let t = wall;
  for (let i = 0; i < 2; i++) {                                     // twice: the offset can differ on the day the clock moves
    const p = parts(t);
    const seen = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    t = t - (seen - wall);
  }
  return new Date(t).toISOString();
}

export const DAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
