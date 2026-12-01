// Evaluation set K (1.12.2026, written before running it): days with no school, far dates, holidays and the
// calendar – the fast engine answers what it knows (the timetable) and leaves the rest to the model.
export const EVAL = {
  'u-noa': [
    ['מה יש לי בשבת', 'schedule'], ['מה יש לי ביום שישי', 'schedule'], ['יש לימודים מחר', 'schedule'], ['מה יש לי בעוד שבוע', 'ai'],
    ['מתי חופש חנוכה', 'ai'], ['מתי נגמרת השנה', 'ai'], ['כמה ימים נשארו לחופש', 'ai'], ['יש בית ספר בחנוכה', 'ai'],
    ['מה המבחנים עד סוף החודש', 'exams'], ['מה יש להגיש עד סוף החודש', 'assignments'], ['מה היה לי אתמול', 'schedule'], ['איזה שיעורים היו היום', 'schedule'],
  ],
  'u-avi': [['מה יש לדנה בשבת', 'schedule'], ['מתי אסיפת הורים', 'ai'], ['מתי יש יום הורים', 'ai']],
};
