// Bug reports (24.12, the user's choice: "the simplest way that is still real time").
// Settings → "דיווח על באג" → one row in the owner's Google Sheet at once, through a small Google Apps Script web app
// bound to that sheet (integrations/bugs/apps-script.gs). No Aluma server and no Google keys on the way.
//
// What is sent: what the user wrote, the app's version, the kind of device, the screen and the kind of account.
// Only when the user ticks the box: the last 5 messages of the conversation – never WhatsApp content (it never leaves
// the phone), and ID numbers / e-mails / phone numbers are masked. Never a name, user id, password or token.
import { BUG_REPORT_URL } from './config.js';

export const TOKEN = 'aluma-bugs-1';               // not a secret: it only keeps random posts out of the sheet
export const MAX_TEXT = 2000, MAX_CHAT = 5;
const URL_ = () => globalThis.ALUMA_BUG_URL === 'none' ? '' : (globalThis.ALUMA_BUG_URL || BUG_REPORT_URL);   // ALUMA_BUG_URL: tests only (a page script cannot set it in the app); 'none' = pretend it is not set up
export const ready = (url = URL_()) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url || '');

// ID numbers (8–9 digits), e-mails and phone numbers out of anything that is sent
export function mask(s) {
  return String(s || '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[מייל]')
    .replace(/(?<!\d)(?:\+?972[-\s]?|0)5\d[-\s]?\d{3}[-\s]?\d{4}(?!\d)/g, '[טלפון]')
    .replace(/(?<!\d)\d{8,9}(?!\d)/g, '[מספר]');
}

// the last messages of the conversation, as plain lines ("אני: …" / "אלומה: …")
export function chatLines(messages, n = MAX_CHAT) {
  return (messages || []).slice(-n).map(m => {
    if (m.who === 'me') return 'אני: ' + mask(m.wa ? '[בקשה להוסיף קבוצת וואטסאפ – השם לא נשלח]' : m.text).slice(0, 400);
    const r = m.res || {};
    // WhatsApp content never leaves the phone (the same rule as gemini.js): keep only the part before it
    const t = r.waFrom != null ? (String(r.text || '').slice(0, r.waFrom).trim() || '[תשובה על וואטסאפ – התוכן לא נשלח]') : String(r.text || '');
    return 'אלומה: ' + mask(t).slice(0, 600);
  }).join('\n');
}

export function platform() {
  const C = globalThis.Capacitor, ua = (globalThis.navigator && navigator.userAgent) || '';
  if (C && C.isNativePlatform && C.isNativePlatform()) return 'אנדרואיד (אפליקציה)';
  if (globalThis.alumaMashov || /Electron/.test(ua)) return 'Windows (אפליקציה)';
  return /Android/.test(ua) ? 'דפדפן – אנדרואיד' : /iPhone|iPad/.test(ua) ? 'דפדפן – iOS' : 'דפדפן – מחשב';
}

const ROLE = { student: 'תלמיד/ה', parent: 'הורה', teacher: 'מורה', school_admin: 'הנהלה' };
export function build({ text, withChat = false, messages = [], ctx = {}, screen = '', version = '' }) {
  const kind = ctx.mashov ? 'משוב' : ctx.live ? 'Google' : 'דמו';
  return {
    token: TOKEN,
    id: Math.random().toString(36).slice(2, 8),
    version: String(version || '').slice(0, 30),
    platform: platform(),
    screen: String(screen || '').slice(0, 40),
    account: `${ROLE[ctx.role] || ''} · ${kind}`,
    text: mask(text).slice(0, MAX_TEXT),
    chat: withChat ? chatLines(messages) : '',
  };
}

// 'no-cors': the Apps Script answer comes from another address (a redirect), so the page cannot read it – the row is
// added anyway. A network failure still rejects, so "no internet" is reported to the user.
export async function send(report, { url = URL_(), fetchImpl = globalThis.fetch } = {}) {
  if (!ready(url)) throw new Error('הדיווח עוד לא הוגדר באפליקציה הזאת.');
  await fetchImpl(url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(report) });
  return report.id;
}
