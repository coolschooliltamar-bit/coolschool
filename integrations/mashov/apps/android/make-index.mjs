// The phone app's start page, made from the site's aluma/index.html (the same steps every time):
// base aluma/, Mashov on, no Google, the app's own banner, and no update check (the app has its files inside).
// Usage: ALUMA_VERSION=2026.1217.1700 node integrations/mashov/apps/android/make-index.mjs <out/index.html>
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../../', import.meta.url));
let s = readFileSync(root + 'aluma/index.html', 'utf8');
// the pilot (aluma/js/pilot.js): ALUMA_VARIANT=R (the device draws A or B), or A / B for a fixed one; empty = a normal build
const V = process.env.ALUMA_VARIANT || ''; if (V && !['A', 'B', 'R'].includes(V)) throw new Error('ALUMA_VARIANT is R, A, B or empty');
const BETA = process.env.ALUMA_BETA === '1';   // "אלומה נסיונות" (aluma/js/beta.js)
const pilot = (V ? ` window.ALUMA_VARIANT = '${V}';` : '') + (BETA ? ' window.ALUMA_BETA = true;' : '');
// the app's own version (settings → עדכונים: "is there a newer one?" – aluma/js/app-files.js)
const VER = process.env.ALUMA_VERSION || ''; if (!/^\d{4}\.\d{4}\.\d{4}$/.test(VER)) throw new Error('ALUMA_VERSION like 2026.1217.1700');
const must = (re, what) => { if (!re.test(s)) throw new Error(`aluma/index.html changed – not found: ${what}`); };
must(/<meta charset="UTF-8">/, 'meta charset'); must(/<title>[^<]*<\/title>/, 'title');
s = s.replace('<meta charset="UTF-8">', '<meta charset="UTF-8">\n<base href="aluma/">\n<script>window.ALUMA_NO_GOOGLE = true; window.ALUMA_MASHOV = true; window.ALUMA_DIRECT = true; window.ALUMA_APP = { app: \'android\', version: \'' + VER + '\' };' + pilot + '</script>');
s = s.replace(/<title>[^<]*<\/title>/, BETA ? '<title>אלומה נסיונות</title>' : '<title>אלומה</title>');
s = s.replace("var K = 'aluma-ver';", "var K = 'aluma-ver-app';");
s = s.replace(/<div class="proto-banner">[^<]*<\/div>/, '<div class="proto-banner">אלומה · הסיסמה עוברת מהטלפון ישר למשוב ולא נשמרת</div>');
s = s.replace(/\(function \(\) \{\n    var K = 'aluma-ver-app';[\s\S]*?\}\)\(\);\n/, '');
// the assistant's floating window (AssistActivity opens this page with ?assist=1): see-through from the first moment
s = s.replace('</head>', `<script>if (/[?&]assist=1(&|$)/.test(location.search)) document.documentElement.classList.add('floating');</script>\n</head>`);
if (/aluma-ver-app/.test(s)) throw new Error('the update check is still in the page');
writeFileSync(process.argv[2] || 'index.html', s);
console.log('start page →', process.argv[2] || 'index.html');
