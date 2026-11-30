#!/usr/bin/env node
// Local check of the Mashov pilot: logs in with your .env credentials and prints the four functions' JSON.
//   node test-mashov-pilot.mjs           real account (from .env)
//   node test-mashov-pilot.mjs --mock    invented data, no credentials
//   node test-mashov-pilot.mjs --shape   the raw field NAMES and types only (no values) – safe to share for fixing field mapping
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { AuthManager, configFromEnv } from './src/auth.js';
import { getRecentGrades, getHomework, getRecentMessages, getDailySchedule } from './src/mashov.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
try { process.loadEnvFile(join(HERE, '.env')); } catch { /* no .env file */ }
if (args.has('--mock')) process.env.MASHOV_MOCK = '1';

// the structure of a value without the value itself
function shape(v, depth = 0) {
  if (Array.isArray(v)) return v.length ? [shape(v[0], depth + 1)] : [];
  if (v && typeof v === 'object') return depth > 3 ? 'object' : Object.fromEntries(Object.keys(v).sort().map(k => [k, shape(v[k], depth + 1)]));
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
console.log(`בדיקת פיילוט משוב – ${cfg.mock ? 'נתונים מומצאים' : `סמל מוסד ${cfg.schoolId}, שנה ${cfg.year}`}\n`);

const login = await step('התחברות', () => auth.ensure());
if (login === undefined && !auth.loggedIn) process.exit(2);

if (args.has('--shape')) {
  for (const [name, fn] of [['grades', c => c.grades()], ['homework', c => c.homework()], ['timetable', c => c.timetable()], ['bells', c => c.bells()], ['conversations', c => c.conversations(3)]]) {
    const raw = await step(`מבנה ${name}`, () => auth.run(fn));
    if (raw !== undefined) console.log(JSON.stringify(shape(raw), null, 2));
  }
  process.exit(0);
}

const out = {
  getRecentGrades: await step('getRecentGrades(14)', () => getRecentGrades(auth, { days: 14 })),
  getHomework: await step('getHomework(7)', () => getHomework(auth, { days: 7 })),
  getRecentMessages: await step('getRecentMessages(10)', () => getRecentMessages(auth, { limit: 10 })),
  getDailySchedule: await step('getDailySchedule()', () => getDailySchedule(auth)),
};
console.log('\n' + JSON.stringify(out, null, 2));
const ok = Object.values(out).filter(v => v !== undefined).length;
console.log(`\n${ok}/4 פונקציות עבדו · התחברויות: ${auth.logins}`);
process.exit(ok === 4 ? 0 : 3);
