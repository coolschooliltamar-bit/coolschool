#!/usr/bin/env node
// Local check of the Shahaf pilot: logs in with your .env credentials and prints the four functions' JSON.
//   node test-shahaf-pilot.mjs           real account (from .env)
//   node test-shahaf-pilot.mjs --mock    invented data, no credentials
//   node test-shahaf-pilot.mjs --shape   the raw field NAMES and types only (no values) – safe to share for fixing the parser
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { AuthManager, configFromEnv } from './src/auth.js';
import { getDailySchedule, getScheduleChanges, getUpcomingExams, getSchoolEvents } from './src/shahaf.js';
import { ilDay } from './src/time.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
try { process.loadEnvFile(join(HERE, '.env')); } catch { /* no .env file */ }
if (args.has('--mock')) { process.env.SHAHAF_MOCK = '1'; process.env.SHAHAF_CLASS ||= "ט'2"; }

// the structure of a value without the value itself (only types, so no names leak)
function shape(v, depth = 0) {
  if (Array.isArray(v)) return v.length ? [shape(v[0], depth + 1)] : [];
  if (v && typeof v === 'object') return depth > 9 ? 'object' : Object.fromEntries(Object.keys(v).sort().map(k => [k, shape(v[k], depth + 1)]));
  return v === null ? 'null' : typeof v;
}

const step = async (name, fn) => {
  const t0 = Date.now();
  try { const r = await fn(); console.log(`✓ ${name} (${Date.now() - t0} ms)`); return r; }
  catch (e) { console.log(`✗ ${name}: ${e.message}`); return undefined; }
};

let cfg;
try { cfg = configFromEnv(); } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
const auth = new AuthManager(cfg);
console.log(`בדיקת פיילוט שחף – ${cfg.mock ? 'נתונים מומצאים' : `סמל מוסד ${cfg.schoolId}`}\n`);

const login = await step('התחברות', () => auth.ensure());
if (login === undefined && !auth.loggedIn) process.exit(2);
console.log(`  בית הספר: ${auth.client.session.schoolName} · שלוחה ${auth.client.session.campus} (מתוך ${auth.client.session.campuses.length})`);

if (!auth.cls) {
  const list = await step('רשימת כיתות', () => auth.run(c => c.classes()));
  if (list) console.log(`\nלא נבחרה כיתה. כתבו אחת מאלה ב-SHAHAF_CLASS בקובץ .env:\n  ${list.map(c => c.name).join(' · ')}`);
  process.exit(list ? 0 : 3);
}
console.log(`  כיתה: ${auth.cls.name} (מזהה ${auth.cls.id})\n`);

if (args.has('--shape')) {
  const raw = await step('מבנה appdata', () => auth.run(c => c.week(auth.cls.id, ilDay())));
  if (raw !== undefined) {
    console.log(`views: ${raw.views.map(v => v && v.t).join(' | ')}`);   // the views' titles (מערכת, שינויים…) – no personal data
    console.log(JSON.stringify(shape(raw), null, 2));
  }
  process.exit(raw ? 0 : 3);
}

const out = {
  getDailySchedule: await step('getDailySchedule()', () => getDailySchedule(auth)),
  getScheduleChanges: await step('getScheduleChanges(7)', () => getScheduleChanges(auth, { days: 7 })),
  getUpcomingExams: await step('getUpcomingExams(30)', () => getUpcomingExams(auth, { days: 30 })),
  getSchoolEvents: await step('getSchoolEvents(14)', () => getSchoolEvents(auth, { days: 14 })),
};
console.log('\n' + JSON.stringify(out, null, 2));
const ok = Object.values(out).filter(v => v !== undefined).length;
console.log(`\n${ok}/4 פונקציות עבדו · התחברויות: ${auth.logins}`);
process.exit(ok === 4 ? 0 : 3);
