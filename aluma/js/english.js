// English questions.
//  - With Gemini: an English question goes to Gemini, which answers in English (see the system prompt).
//  - Without Gemini (e.g. the Mashov apps with AI off): simple English questions are turned into the Hebrew the fast
//    engine knows ("what are my grades in math" → "מה הציונים שלי במתמטיקה"); the answer is in Hebrew.
export function isEnglish(t) {
  const lat = (String(t).match(/[a-z]/gi) || []).length, heb = (String(t).match(/[֐-׿]/g) || []).length;
  return (lat >= 3 && lat > heb * 2) || (lat >= 2 && !heb && /^[a-z!?.\s]+$/i.test(String(t).trim()));   // also "hi"
}
const SUBJ = [[/\bmath(s|ematics)?\b/, 'מתמטיקה'], [/\benglish\b/, 'אנגלית'], [/\bhistory\b/, 'היסטוריה'], [/\bscience\b/, 'מדעים'],
  [/\bliterature\b/, 'ספרות'], [/\bbible\b/, 'תנ"ך'], [/\bhebrew\b/, 'לשון'], [/\b(pe|sport|sports|gym)\b/, 'חינוך גופני'], [/\bgeography\b/, 'גאוגרפיה'], [/\bcivics\b/, 'אזרחות']];
const WHEN = [[/\bday after tomorrow\b/, 'מחרתיים'], [/\btomorrow\b/, 'מחר'], [/\btoday|tonight\b/, 'היום'], [/\bnext week\b/, 'בשבוע הבא'], [/\bthis week|week\b/, 'השבוע'], [/\b(this )?month\b/, 'החודש'],
  [/\bsunday\b/, 'ביום ראשון'], [/\bmonday\b/, 'ביום שני'], [/\btuesday\b/, 'ביום שלישי'], [/\bwednesday\b/, 'ביום רביעי'], [/\bthursday\b/, 'ביום חמישי'], [/\bfriday\b/, 'ביום שישי']];
// "my son / my daughter / my kids" (a parent, training 28.12): the Hebrew question is about that child, not "me"
const KID = [[/\bmy (sons?|boys?)\b/, 'הבן שלי', 'לבן שלי'], [/\bmy (daughters?|girls?)\b/, 'הבת שלי', 'לבת שלי'], [/\bmy (kids|children)\b/, 'הילדים שלי', 'לילדים שלי']];
function forKid(t, he) {
  const k = KID.find(([r]) => r.test(t));
  if (!he || !k) return he;
  if (/ יש לי( |$)/.test(he)) return he.replace(/ יש לי( |$)/, ` יש ${k[2]}$1`);
  if (/^מתי אני (מסיים|מתחיל)/.test(he)) return he.replace(/^מתי אני (מסיים|מתחיל)/, `מתי ${k[1]} $1`);
  if (/ שלי( |$)/.test(he)) return he.replace(/ שלי( |$)/, ` של ${k[1]}$1`);
  return `${he} של ${k[1]}`;
}
export function toHebrew(text) { const t0 = String(text || '').toLowerCase().replace(/[?!.,']/g, ' ').replace(/\s+/g, ' ').trim(); return forKid(t0, toHebrew0(text)); }
function toHebrew0(text) {
  const t = String(text || '').toLowerCase().replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim();
  const subj = (SUBJ.find(([r]) => r.test(t)) || [])[1], when = (WHEN.find(([r]) => r.test(t)) || [])[1];
  const inSubj = subj ? ` ב${subj}` : '', at = when ? ` ${when}` : '';
  // why / how / advice / writing → only the language model can answer that (the user gets the 'turn on AI' message)
  if (/\b(why|how (can|do|should|to)|explain|should i|help me|write|advice|tips?|improve|better|worried|stressed)\b/.test(t)) return null;
  // a teacher (training 28.12): "who did not submit", "how many students are in my class"
  if (/\b(didn t|did not|didnt|hasn t|has not|havent|haven t|have not)\b/.test(t) && /\b(submit|submitted|hand in|handed in|turn in|turned in)\b/.test(t)) return 'מי לא הגיש';
  if (/\bhow many students\b/.test(t)) return 'כמה תלמידים יש בכיתה';
  if (/\b(hi|hello|hey)\b/.test(t) && t.split(' ').length <= 3) return 'שלום';
  if (/\b(thanks|thank you|thx|ok|okay|cool|great|nice)\b/.test(t) && t.split(' ').length <= 3) return 'תודה';
  if (/^xp$/.test(t)) return 'כמה xp יש לי';
  // round 41 (student English): exact meanings the general rules below got wrong
  if (/\bhow (am i|is my (sons?|daughters?|kids?|child|boy|girl)) doing\b/.test(t) && subj) return `מה המצב שלי ב${subj}`;                         // was → Gemini
  if (/\b(next|now|current)\b/.test(t) && /\b(class|lesson|period)\b/.test(t)) return `מה השיעור הבא${inSubj}`;   // was "tomorrow"
  if (/\b(any|new)\b/.test(t) && /\bnew\b/.test(t) && /\b(grades?|scores?|marks?)\b/.test(t)) return `יש לי ציונים חדשים${inSubj}`;
  if (/\b(last|latest|recent)\b/.test(t) && /\b(test|exam|quiz)\b/.test(t) && /\b(get|got|grade|score|mark)\b/.test(t)) return `מה קיבלתי במבחן האחרון${inSubj}`;
  if (/\b(overdue|late)\b/.test(t) && /\b(anything|something|homework|assignments?|work)\b/.test(t)) return 'יש לי מטלות באיחור';
  if (/\b(do i have|is there|have i got)\b/.test(t) && /\bschool\b/.test(t) && when) return `יש לי לימודים${at}`;
  // round 46: "when do i finish today" (no word "school"), "how many grades do i have in math"
  if (/\b(what time|when)\b/.test(t) && /\bi\b/.test(t) && /\b(finish|end|get out|done)\b/.test(t)) return `מתי אני מסיים${at || ' היום'}`;
  if (/\bhow many\b/.test(t) && /\b(grades|scores|marks)\b/.test(t) && !when) return `כמה ציונים יש לי${inSubj}`;
  if (/\baverage|gpa\b/.test(t)) return `מה הממוצע שלי${inSubj}`;
  if (/\b(exam|exams|test|tests|quiz|quizzes)\b/.test(t) && /\b(when|next|upcoming|any|have|is there|are there)\b/.test(t) && !/\b(grade|score|mark|get|got)\b/.test(t)) return `מתי המבחן הבא${inSubj}${at}`;
  if (/\b(grade|grades|score|scores|mark|marks|got|get)\b/.test(t)) return `מה הציונים שלי${inSubj}${at}`;
  if (/\b(late|lateness|tardies)\b/.test(t)) return `כמה איחורים יש לי${at}`;
  if (/\b(absence|absences|absent|missed|attendance|miss)\b/.test(t)) return `כמה חיסורים יש לי${inSubj}${at}`;
  if (/\b(homework|assignment|assignments|due|submit|hand in|tasks?)\b/.test(t)) return `מה יש להגיש${at || ''}${inSubj}`.trim();
  if (/\bwho\b/.test(t) && /\bteacher|teaches\b/.test(t)) return subj ? `מי המורה ל${subj}` : 'מי המחנכת שלי';
  if (/\b(messages?|announcements?|news|updates?)\b/.test(t) || (/\bteachers?\b/.test(t) && /\b(post|posted|wrote|write|sent|send)\b/.test(t))) return 'מה ההודעות';   // "did my teacher post anything" (training 28.12)
  if (/\b(what time|when)\b/.test(t) && /\b(school|classes|day)\b/.test(t) && /\b(start|starts|begin|begins)\b/.test(t)) return `מתי אני מתחיל${at || ' מחר'}`;   // "what time does school start tomorrow"
  if (/\bwhen\b/.test(t) && /\b(school|classes|day)\b/.test(t) && /\b(end|ends|finish|finishes|over|out)\b/.test(t)) return `מתי אני מסיים${at || ' היום'}`;   // "when does school end today" (training 28.12)
  if (/\b(schedule|timetable|classes|lessons|lesson|class)\b/.test(t) || /\bwhat do i have\b/.test(t)) return `מה יש לי${at || ' מחר'}`;
  return null;
}
export const NO_AI_NOTE = 'בלי AI אני עונה בעברית · Without AI I answer in Hebrew.';
export const NOT_UNDERSTOOD = 'Sorry – without AI I understand only short English questions, for example: "my grades in math", "homework due tomorrow", "my schedule tomorrow", "how many absences do I have". Turning on AI help lets me answer anything in English.';
