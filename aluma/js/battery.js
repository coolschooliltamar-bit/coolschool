// Battery-optimization check (idea 1, the phone app only). Many phones stop apps in the background to save battery –
// then the morning summary may come late (or not at all) and WhatsApp updates may be missed. Android lets an app only
// ASK whether it is limited and open the right settings page; the user changes it there. Nothing is sent anywhere.
const plugin = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaMorning; };
export const supported = () => { const P = plugin(); return !!(P && P.battery); };
// → { limited: true|false, maker } | null (can't tell)
export async function status() {
  const P = plugin(); if (!P || !P.battery) return null;
  try { const r = await P.battery(); return { limited: !r.ignoring, maker: String(r.maker || '').toLowerCase() }; } catch { return null; }
}
// opens Android's battery page for Aluma (or the app's info page, if the phone has no such page)
export async function open() { const P = plugin(); if (P && P.openBattery) { try { await P.openBattery(); } catch { /* ignore */ } } }
// phones known to stop apps even more (their own "auto start" / "app launch" settings) – one extra line for them
const EXTRA = {
  xiaomi: 'בטלפוני שיאומי / רדמי / POCO: גם ב"הגדרות ← אפליקציות ← הפעלה אוטומטית" להדליק את אלומה.',
  redmi: 'בטלפוני שיאומי / רדמי / POCO: גם ב"הגדרות ← אפליקציות ← הפעלה אוטומטית" להדליק את אלומה.',
  poco: 'בטלפוני שיאומי / רדמי / POCO: גם ב"הגדרות ← אפליקציות ← הפעלה אוטומטית" להדליק את אלומה.',
  huawei: 'בטלפוני Huawei / Honor: גם ב"הגדרות ← סוללה ← הפעלת אפליקציות" לבחור באלומה "ניהול ידני" ולהדליק הכול.',
  honor: 'בטלפוני Huawei / Honor: גם ב"הגדרות ← סוללה ← הפעלת אפליקציות" לבחור באלומה "ניהול ידני" ולהדליק הכול.',
  samsung: 'בטלפוני סמסונג: גם ב"הגדרות ← טיפול בסוללה ← הגבלות שימוש ברקע" לוודא שאלומה לא ברשימת "אפליקציות במצב שינה".',
  oppo: 'בטלפוני OPPO / realme / OnePlus: גם בפרטי האפליקציה ← "שימוש בסוללה" להדליק "הרשאה לפעילות ברקע".',
  realme: 'בטלפוני OPPO / realme / OnePlus: גם בפרטי האפליקציה ← "שימוש בסוללה" להדליק "הרשאה לפעילות ברקע".',
  oneplus: 'בטלפוני OPPO / realme / OnePlus: גם בפרטי האפליקציה ← "שימוש בסוללה" להדליק "הרשאה לפעילות ברקע".',
  vivo: 'בטלפוני vivo: גם ב"הגדרות ← סוללה ← צריכת חשמל ברקע" לאפשר לאלומה.',
};
export const makerTip = maker => EXTRA[String(maker || '').toLowerCase()] || '';
