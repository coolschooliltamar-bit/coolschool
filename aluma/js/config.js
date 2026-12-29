// Public configuration. The OAuth Client ID is public by design (it identifies the app).
// NEVER put a client secret or any API key with spending power in this file – the site is public.
export const GOOGLE_CLIENT_ID = '1054746371715-vpsff7knc52n61rmhgrgotf0ag3t90u2.apps.googleusercontent.com';

// Gemini API (spec 04, temporary AI engine). The API KEY is NOT stored here: each tester pastes it in
// Aluma's settings and it stays in their own browser. For everyone, deploy a small proxy that holds
// the key on a server and put its address here, e.g. 'https://aluma-ai.example.workers.dev'.
export const GEMINI_PROXY_URL = 'https://aluma.aluma-school.workers.dev';   // Aluma's Cloudflare Worker (aluma/server)
// Leave empty to pick the newest available "flash" model automatically.
export const GEMINI_MODEL = '';
// Warm phrasing (js/warm.js): after a fast answer, Gemini rewords it to sound more human. The numbers come
// from the data and are checked; if Gemini is slow or the wording fails a check, the plain answer stays.
// true = on. Set to false to turn it off at once.
export const WARM_PHRASING = true;
// Booth demo: a clear "התנתקות" button in the top bar (next to the theme button).
// true = shown. Set to false to go back to logout only from the account menu.
export const DEMO_LOGOUT_BUTTON = true;
// Bug reports (js/bugs.js, settings → "דיווח על באג"): the address of the Google Apps Script web app on the owner's
// "אלומה – דיווחי באגים" sheet (integrations/bugs/README.md). Empty = the settings page says it is not set up yet.
export const BUG_REPORT_URL = 'https://script.google.com/macros/s/AKfycbzL5IQs_8IL_uh0A07P_nnlir61WZ_hDOGHu1Evul6PpUboJa21IHkgY0v4DWiqIqd2/exec';
// "התחברות עם משוב" on the login screen. Mashov does not accept requests from other websites, so the login itself
// works only in Aluma's app; the button explains that and leads to the download. No password is ever typed on the site.
// The addresses to download the app from (https). Empty = its icon is gray and says "בקרוב".
// The APK is in this repo, in /app/ (outside /aluma/, which is copied into the app itself). To update it, replace the file.
// The Windows app is over GitHub's 100 MB file limit, so it is kept in parts (split -b 60000000 -d -a 1 Aluma.exe Aluma.exe.part)
// and joined by split-download.js. To update it, replace the parts AND size + sha256 here (keep it on one line, for the test).
export const MASHOV_APP = { android: 'https://coolschooliltamar-bit.github.io/coolschool/app/Aluma.apk', windows: { name: 'Aluma.exe', size: 115531327, sha256: '47eb272f74e3ffe658011168c67b8b9e824102b58f3a7d6eb6397ad4c7ee0794', parts: ['https://coolschooliltamar-bit.github.io/coolschool/app/Aluma.exe.part0', 'https://coolschooliltamar-bit.github.io/coolschool/app/Aluma.exe.part1'] } };
