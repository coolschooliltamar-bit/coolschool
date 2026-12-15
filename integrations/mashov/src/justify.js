// Sending justification requests (בקשות הצדקה) to Mashov – only after the user pressed "אישור ושליחה" in Aluma.
// The request is exactly what Mashov's own site sends (checked against the site's network log):
//   PUT /students/{id}/justificationRequests
//   { eventCode, requestedJustification, startDate, endDate, startLesson, endLesson, requestComment, requestFiles: '', requestStatus: 0, userGuid }
// and Mashov answers with the saved request ({ requestId, … }). One request per absence (its own lesson), like the site.
// A request counts as received only when Mashov's answer has a requestId and the same event, kind of approval, day
// and comment that were sent.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// Mashov's kinds of approval for this school: [{ id, name }] – without "ללא הערות" (-1), "לא מוצדק" (0), hidden ones,
// and "הרחקה" (a suspension is not something a student asks for)
export function approvalTypes(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter(t => t && !t.hidden && num(t.justificationId) > 0 && String(t.justification || '').trim() && !/הרחקה/.test(t.justification))
    .sort((a, b) => (num(a.displayOrder) ?? 0) - (num(b.displayOrder) ?? 0))
    .map(t => ({ id: Number(t.justificationId), name: String(t.justification).trim() }));
}

// items: [{ day: 'YYYY-MM-DD', code (the event's achvaCode), lesson }]; reasonId: the kind of approval; remark: what the teacher reads
export async function sendJustifications(auth, { items = [], reasonId = null, remark = '' } = {}) {
  const type = num(reasonId), text = String(remark || '').trim().slice(0, 500);
  if (!(type > 0)) throw new Error('בחרו סוג אישור מהרשימה של משוב');
  if (!text) throw new Error('כתבו בקצרה את הסיבה – המורה יראה אותה');
  const list = [], seen = new Set();
  for (const it of Array.isArray(items) ? items.slice(0, 40) : []) {
    const code = num(it && it.code), lesson = num(it && it.lesson);
    if (!it || !DAY.test(String(it.day)) || !(code > 0)) continue;
    const k = `${it.day}|${code}|${lesson ?? ''}`;
    if (!seen.has(k)) { seen.add(k); list.push({ day: it.day, code, lesson }); }
  }
  if (!list.length) throw new Error('לא נבחרו אירועים לשליחה');
  const results = [];
  for (const it of list) {
    const body = { eventCode: it.code, requestedJustification: type, requestComment: text,
      startDate: `${it.day}T00:00:00`, endDate: `${it.day}T00:00:00`,
      startLesson: it.lesson ?? 0, endLesson: it.lesson ?? 15 };   // no lesson: the whole day, as Mashov records it
    const r = { day: it.day, code: it.code, lesson: it.lesson };
    try {
      const back = await auth.run(c => c.requestJustification(body));
      r.id = back && back.requestId !== undefined && back.requestId !== null ? back.requestId : null;
      // received = Mashov saved it with what was sent (not just "200")
      r.ok = r.id !== null && num(back.eventCode) === it.code && num(back.requestedJustification) === type
        && String(back.startDate || '').slice(0, 10) === it.day && String(back.requestComment || '').trim() === text;
      if (!r.ok) r.error = 'משוב לא אישר שהבקשה נקלטה כמו שנשלחה – בדקו בבקשות ההצדקה במשוב';
    } catch (e) { r.ok = false; r.id = null; r.error = e.message || 'השליחה נכשלה'; }
    results.push(r);
    if (!r.ok && !results.some(x => x.ok)) {   // the first one did not go through: stop – don't send the rest the same way
      for (const rest of list.slice(results.length)) results.push({ day: rest.day, code: rest.code, lesson: rest.lesson, ok: false, id: null, skipped: true, error: 'לא נשלח (הבקשה הקודמת לא נקלטה)' });
      break;
    }
  }
  return { results };
}

export async function cancelJustification(auth, { id } = {}) {
  if (id === undefined || id === null || id === '') throw new Error('חסר מזהה הבקשה');
  await auth.run(c => c.cancelJustification(id));
  return { ok: true };
}
