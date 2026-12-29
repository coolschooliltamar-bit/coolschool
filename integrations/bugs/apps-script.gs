/** @OnlyCurrentDoc */
// ^ Google then asks for access to THIS sheet only (29.12 – before, the permission screen asked for all the owner's sheets).
/**
 * Aluma – bug reports → this Google Sheet, in real time (24.12, the user's choice).
 * Paste into the sheet "אלומה – דיווחי באגים": Extensions → Apps Script, replace everything, Save,
 * then Deploy → New deployment → type "Web app" → Execute as: Me, Who has access: Anyone → Deploy.
 * Copy the web-app address (…/exec) and give it to the Aluma team – it goes in aluma/js/config.js BUG_REPORT_URL.
 *
 * The app (aluma/js/bugs.js) posts JSON: { token, id, version, platform, screen, account, text, chat }.
 * One row per report goes to the FIRST tab. Text is cut to safe lengths and never starts with = + - @
 * (so a report can never become a formula in the sheet).
 */
var TOKEN = 'aluma-bugs-1';   // the same as bugs.js – not a secret, it only keeps random posts out

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    if (!d || d.token !== TOKEN) return reply_({ ok: false });
    var lock = LockService.getScriptLock(); lock.waitLock(10000);
    try {
      var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
      sheet.appendRow([new Date(), clean_(d.id, 12), clean_(d.version, 30), clean_(d.platform, 40), clean_(d.screen, 40),
        clean_(d.account, 40), clean_(d.text, 2000), clean_(d.chat, 5000), 'חדש', '']);
    } finally { lock.releaseLock(); }
    return reply_({ ok: true });
  } catch (err) {
    return reply_({ ok: false });
  }
}

function clean_(v, max) {
  var s = String(v == null ? '' : v).slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;          // never a formula
}

function reply_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
