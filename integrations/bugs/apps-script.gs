/** @OnlyCurrentDoc */
// ^ Google then asks for access to THIS sheet only (29.12 – before, the permission screen asked for all the owner's sheets).
/**
 * Aluma – bug reports + the pilot's usage numbers → this Google Sheet, in real time (24.12 / 29.12, the user's choice).
 * Paste into the sheet "אלומה – דיווחי באגים": Extensions → Apps Script, replace everything, Save, then
 * Deploy → Manage deployments → ✏️ → Version: New version → Deploy (the address stays the same).
 *
 * Bug reports (aluma/js/bugs.js): { token, id, version, platform, screen, account, text, chat } → a row in the FIRST tab.
 * Usage numbers (aluma/js/pilot.js): { token, id, version, platform, days: [{ day, variant, n, topics, model }] } →
 * tab "נתוני שימוש", one row per device per day. A repeated send updates the same row (the highest number stays).
 * Tab "סיכום" is worked out from it when the sheet is opened, or with the menu אלומה → עדכון הסיכום.
 * The admin page's daily summary (31.12): { token, key } → the same summary, for each day and for all of them. Only sums:
 * the devices' random codes and the bug reports never leave the sheet. Without the right code: nothing.
 * Text is cut to safe lengths and never starts with = + - @ (so nothing sent can become a formula in the sheet).
 */
var TOKEN = 'aluma-bugs-1';        // the same as bugs.js – not a secret, it only keeps random posts out
var USAGE_TOKEN = 'aluma-usage-1'; // the same as pilot.js
var READ_TOKEN = 'aluma-read-1';   // Aluma's admin page asks for the summary – only with the code of this sheet (menu אלומה → קוד לדף הניהול)
var USAGE_TAB = 'נתוני שימוש', SUMMARY_TAB = 'סיכום', MAX_ROWS = 20000;
var REAL_USE = 3;   // really used Aluma = asked at least 3 questions in the whole pilot (the user's choice, 29.12)
var COLS = [['entries', 'כניסות'], ['questions', 'שאלות'], ['b1', 'כפתור 1: מחר'], ['b2', 'כפתור 2: ציונים'], ['b3', 'כפתור 3: שיעורי בית'],
  ['b4', 'כפתור 4: הודעות'], ['typed', 'שאלות שנכתבו'], ['chips', 'הצעות מתחת לתשובה'], ['gemini', 'שאלות ש-Gemini ענה'], ['warm', 'אלומה ענתה, Gemini ניסח'],
  ['unknown', 'לא הבינה'], ['notit', 'לא מה ששאלתי'], ['up', 'תשובה טובה'], ['down', 'תשובה לא טובה'], ['login_ok', 'התחברויות'], ['login_fail', 'התחברויות שנכשלו'],
  ['errors', 'תקלות'], ['bugs', 'דיווחי באגים'], ['calls', 'פניות ל-Gemini'], ['tok_in', 'טוקנים נכנסים'], ['tok_out', 'טוקנים יוצאים']];
var FIXED = ['מזהה שורה', 'יום', 'קוד מכשיר', 'גרסת ניסוי', 'גרסת אפליקציה', 'מכשיר'];   // then COLS, then topics, model, updated
var TOPICS = ['ציונים', 'מערכת', 'השבוע', 'שיעורי בית', 'מבחנים', 'נוכחות', 'הודעות', 'מורים', 'מקצוע'];

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    if (d && d.token === READ_TOKEN) return reply_(read_(d.key));
    if (!d || (d.token !== TOKEN && d.token !== USAGE_TOKEN)) return reply_({ ok: false });
    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      if (d.token === USAGE_TOKEN) return reply_({ ok: usage_(d) });
      var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
      sheet.appendRow([new Date(), clean_(d.id, 12), clean_(d.version, 30), clean_(d.platform, 40), clean_(d.screen, 40),
        clean_(d.account, 40), clean_(d.text, 2000), clean_(d.chat, 5000), 'חדש', '']);
    } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
    return reply_({ ok: true });
  } catch (err) {
    return reply_({ ok: false });
  }
}

// ---------- the pilot's usage numbers ----------
function header_() { return FIXED.concat(COLS.map(function (c) { return c[1]; }), ['נושאים', 'מודל', 'עודכן']); }
function usageSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(USAGE_TAB);
  if (sh) return sh;
  sh = ss.insertSheet(USAGE_TAB, ss.getSheets().length);             // always after the bug reports, which stay the first tab
  sh.getRange('A:F').setNumberFormat('@');                           // text: a day or a code never turns into a date or a number
  sh.getRange(1, 1, 1, header_().length).setValues([header_()]).setFontWeight('bold');
  sh.setFrozenRows(1); sh.setRightToLeft(true); sh.hideColumns(1);
  return sh;
}
function num_(v, max) { v = Math.floor(Number(v)); return v > 0 ? Math.min(v, max) : 0; }
function usage_(d) {
  if (!/^d[a-z0-9]{10}$/.test(d.id) || !Array.isArray(d.days)) return false;
  var sh = usageSheet_(), last = sh.getLastRow(), at = {};
  if (last > 1) sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r, i) { at[r[0]] = i + 2; });
  d.days.slice(0, 7).forEach(function (x) {
    if (!x || !/^20\d\d-\d\d-\d\d$/.test(x.day) || (x.variant !== 'A' && x.variant !== 'B')) return;
    var key = d.id + '|' + x.day + '|' + x.variant, row = at[key], n = x.n || {}, t = x.topics || {};
    var old = row ? sh.getRange(row, 1, 1, header_().length).getValues()[0] : null;
    var nums = COLS.map(function (c, i) { var v = num_(n[c[0]], /^tok_/.test(c[0]) ? 1e8 : 1e4); return old ? Math.max(v, Number(old[FIXED.length + i]) || 0) : v; });
    var topics = TOPICS.filter(function (k) { return num_(t[k], 1e4); }).map(function (k) { return k + ': ' + num_(t[k], 1e4); }).join(', ');
    if (old && num_(n.questions, 1e4) < Number(old[FIXED.length + 1])) topics = old[FIXED.length + COLS.length];   // an old send that arrived late
    var model = /^gemini-[\w.-]{1,40}$/.test(x.model) ? x.model : (old ? old[FIXED.length + COLS.length + 1] : '');
    var line = [key, x.day, d.id, x.variant, clean_(d.version, 30), clean_(d.platform, 40)].concat(nums, [topics, model, new Date()]);
    if (row) sh.getRange(row, 1, 1, line.length).setValues([line]);
    else if (last < MAX_ROWS) { last = Math.max(last, 1) + 1; sh.getRange(last, 1, 1, line.length).setValues([line]); at[key] = last; }
  });
  return true;
}

// ---------- the summary: version A, version B and together ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('אלומה').addItem('עדכון הסיכום', 'updateSummary').addItem('קוד לדף הניהול', 'showKey').addItem('החלפת הקוד', 'newKey').addToUi();
  if (SpreadsheetApp.getActiveSpreadsheet().getSheetByName(USAGE_TAB)) updateSummary();
}
// ---------- the summary in Aluma's admin page ----------
function newKey() { PropertiesService.getScriptProperties().setProperty('READ_KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '')); showKey(); }
function showKey() {
  var k = PropertiesService.getScriptProperties().getProperty('READ_KEY'); if (!k) return newKey();
  SpreadsheetApp.getUi().alert('קוד לדף הניהול של אלומה', k + '\n\nמעתיקים אותו לדף הניהול ← הפיילוט – סיכום יומי. לא לשלוח אותו בצ\'אט.', SpreadsheetApp.getUi().ButtonSet.OK);
}
function read_(key) {
  var k = PropertiesService.getScriptProperties().getProperty('READ_KEY');
  if (!k || typeof key !== 'string' || key !== k) return { ok: false, why: 'key' };
  var ss = SpreadsheetApp.getActiveSpreadsheet(), src = ss.getSheetByName(USAGE_TAB), sum = ss.getSheetByName(SUMMARY_TAB), last = src ? src.getLastRow() : 0;
  var rows = last > 1 ? src.getRange(2, 1, last - 1, header_().length).getValues() : [];
  var price = sum ? sum.getRange('G1:G2').getValues().map(function (r) { return typeof r[0] === 'number' ? r[0] : ''; }) : ['', ''];
  var by = {}, first = {}; rows.forEach(function (r) { (by[r[1]] = by[r[1]] || []).push(r); if (Number(r[FIXED.length]) > 0 && (!first[r[2]] || r[1] < first[r[2]])) first[r[2]] = r[1]; });
  var days = Object.keys(by).sort().reverse().slice(0, 60);         // the last 60 days that have numbers
  return { ok: true, all: summaryRows_(rows, price[0], price[1]), days: days.map(function (d) { return { day: d, rows: summaryRows_(by[d], price[0], price[1], first) }; }) };
}
// first (one day only): the first day each device was used → "were here before" instead of the numbers that need several days
function summaryRows_(rows, priceIn, priceOut, first) {
  var iN = {}; COLS.forEach(function (c, i) { iN[c[0]] = FIXED.length + i; });
  var pick = [rows.filter(function (r) { return r[3] === 'A'; }), rows.filter(function (r) { return r[3] === 'B'; }), rows];
  var S = pick.map(function (rs) {
    var by = {}, s = { all: 0, old: 0, who: 0, days: 0, back: 0, topics: {}, tokAll: [], real: 0, realTok: 0, realQ: 0, few: 0 };
    COLS.forEach(function (c) { s[c[0]] = 0; });
    rs.forEach(function (r) {
      var d = by[r[2]] = by[r[2]] || { days: 0, tok: 0, q: 0 };
      COLS.forEach(function (c) { s[c[0]] += Number(r[iN[c[0]]]) || 0; });
      if (Number(r[iN.entries]) > 0) d.days++;
      d.q += Number(r[iN.questions]) || 0;
      d.tok += (Number(r[iN.tok_in]) || 0) + (Number(r[iN.tok_out]) || 0);
      String(r[FIXED.length + COLS.length] || '').split(', ').forEach(function (x) { var m = x.match(/^(.+): (\d+)$/); if (m) s.topics[m[1]] = (s.topics[m[1]] || 0) + Number(m[2]); });
    });
    Object.keys(by).forEach(function (id) { var d = by[id]; s.all++; if (d.days) { s.who++; if (first && rs[0] && first[id] < rs[0][1]) s.old++; s.days += d.days; s.tokAll.push(d.tok); if (d.days > 1) s.back++;
      if (d.q >= REAL_USE) { s.real++; s.realTok += d.tok; s.realQ += d.q; } else s.few++; } });
    s.buttons = s.b1 + s.b2 + s.b3 + s.b4; s.tok = s.tok_in + s.tok_out; s.local = Math.max(0, s.questions - s.gemini);
    s.cost = priceIn !== '' && priceOut !== '' ? (s.tok_in * priceIn + s.tok_out * priceOut) / 1e6 : null;
    return s;
  });
  var div = function (a, b) { return b ? Math.round(a / b * 100) / 100 : ''; }, pct = function (a, b) { return b ? Math.round(a / b * 100) + '%' : ''; };
  var row = function (name, f) { return [name].concat(S.map(f)); }, head = function (t) { return [t, '', '', '']; };
  return [['', 'גרסה א (עם כפתורים)', 'גרסה ב (בלי כפתורים)', 'ביחד'],
    head('שימוש'),
    row('מכשירים שפתחו את אלומה', function (s) { return s.all; }), row('מכשירים שהתחברו', function (s) { return s.who; }),
    first ? row('מתוכם: השתמשו גם ביום קודם', function (s) { return s.old; }) : row('חזרו ביום נוסף', function (s) { return pct(s.back, s.who); }),
    first ? null : row('ימי שימוש בממוצע', function (s) { return div(s.days, s.who); }),
    row('כניסות', function (s) { return s.entries; }), row('כניסות בממוצע לתלמיד', function (s) { return div(s.entries, s.who); }),
    row('שאלות', function (s) { return s.questions; }), row('שאלות בממוצע לתלמיד (כל מי שהתחבר)', function (s) { return div(s.questions, s.who); }),
    row('תלמידים ששאלו 3 שאלות או יותר', function (s) { return s.real; }), row('תלמידים ששאלו פחות מ-3 שאלות', function (s) { return s.few; }),
    row('שאלות בממוצע לתלמיד (מי ששאל 3 או יותר)', function (s) { return div(s.realQ, s.real); }),
    row('התחברויות שנכשלו', function (s) { return s.login_fail; }),
    head('כפתורי הפתיחה'),
    row('לחיצות על הכפתורים', function (s) { return s.buttons; }), row('מה יש לי מחר?', function (s) { return s.b1; }), row('ציונים אחרונים', function (s) { return s.b2; }),
    row('מה שיעורי הבית?', function (s) { return s.b3; }), row('מה ההודעות?', function (s) { return s.b4; }),
    head('איכות התשובות'),
    row('לחיצות על "לא מה ששאלתי"', function (s) { return s.notit; }), row('"לא מה ששאלתי" מתוך השאלות', function (s) { return pct(s.notit, s.questions); }),
    row('אלומה לא הבינה', function (s) { return s.unknown; }), row('סומנו "תשובה טובה"', function (s) { return s.up; }), row('סומנו "תשובה לא טובה"', function (s) { return s.down; }),
    row('תקלות באפליקציה', function (s) { return s.errors; }), row('דיווחי באגים', function (s) { return s.bugs; }),
    head('עלויות'),
    row('שאלות ש-Gemini ענה', function (s) { return s.gemini; }), row('שאלות שאלומה ענתה לבד', function (s) { return s.local; }),
    row('שיעור השאלות שאלומה ענתה לבד', function (s) { return pct(s.local, s.questions); }), row('מתוכן: Gemini רק ניסח את התשובה', function (s) { return s.warm; }),
    row('פניות ל-Gemini', function (s) { return s.calls; }), row('טוקנים נכנסים', function (s) { return s.tok_in; }), row('טוקנים יוצאים', function (s) { return s.tok_out; }),
    row('טוקנים בממוצע לתלמיד (מי ששאל 3 או יותר)', function (s) { return s.real ? Math.round(s.realTok / s.real) : ''; }), row('הכי הרבה טוקנים לתלמיד אחד', function (s) { return s.tokAll.length ? Math.max.apply(null, s.tokAll) : ''; }),
    row('עלות משוערת (דולר)', function (s) { return s.cost == null ? '' : Math.round(s.cost * 1e4) / 1e4; }), row('עלות משוערת לתלמיד, כל מי שהתחבר (דולר)', function (s) { return s.cost == null || !s.who ? '' : Math.round(s.cost / s.who * 1e4) / 1e4; }),
    head('נושאי השאלות (בתשובות של אלומה)')].concat(TOPICS.map(function (t) { return row(t, function (s) { return s.topics[t] || 0; }); })).filter(Boolean);
}
function updateSummary() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), src = ss.getSheetByName(USAGE_TAB); if (!src) return;
  var sh = ss.getSheetByName(SUMMARY_TAB), last = src.getLastRow();
  if (!sh) {
    sh = ss.insertSheet(SUMMARY_TAB, ss.getSheets().length); sh.setRightToLeft(true); sh.setColumnWidth(1, 270); sh.setColumnWidths(2, 3, 150); sh.setColumnWidth(6, 270);
    sh.getRange('F1:F2').setValues([['מחיר למיליון טוקנים נכנסים (דולר)'], ['מחיר למיליון טוקנים יוצאים (דולר)']]);   // G1, G2: written by the owner, kept
  }
  var price = sh.getRange('G1:G2').getValues().map(function (r) { return typeof r[0] === 'number' ? r[0] : ''; });
  var rows = last > 1 ? src.getRange(2, 1, last - 1, header_().length).getValues() : [];
  var out = summaryRows_(rows, price[0], price[1]);
  sh.getRange(1, 1, out.length, 4).setValues(out).setFontWeights(out.map(function (r, i) { var b = i === 0 || (r[1] === '' && r[2] === '' && r[3] === '' && /^(שימוש|כפתורי|איכות|עלויות|נושאי)/.test(r[0])) ? 'bold' : 'normal'; return [b, b, b, b]; }));
}

function clean_(v, max) {
  var s = String(v == null ? '' : v).slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;          // never a formula
}

function reply_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
