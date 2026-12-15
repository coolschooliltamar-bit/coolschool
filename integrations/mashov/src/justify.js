// Sending justification requests (בקשות הצדקה) to Mashov – only after the user pressed "אישור ושליחה" in Aluma.
// Mashov takes a request for a span of days and one kind of event (absence / lateness), with a reason from the
// school's own list. Aluma sends one request per day and kind, then reads the list back from Mashov to check that
// every request really arrived – and a request can be cancelled from Aluma ("ביטול").
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const idOf = j => { if (!j || typeof j !== 'object') return null; for (const k of ['justificationRequestId', 'requestId', 'id']) if (j[k] !== undefined && j[k] !== null) return j[k]; return null; };

// items: [{ day: 'YYYY-MM-DD', code }]; reasonId: the reason's code in Mashov; remark: the text the teacher sees
export async function sendJustifications(auth, { items = [], reasonId = null, remark = '' } = {}) {
  const groups = new Map();
  for (const it of Array.isArray(items) ? items.slice(0, 40) : []) {
    if (!it || !DAY.test(String(it.day))) continue;
    const k = `${it.day}|${it.code ?? ''}`;
    if (!groups.has(k)) groups.set(k, { day: it.day, code: it.code ?? null });
  }
  if (!groups.size) throw new Error('לא נבחרו אירועים לשליחה');
  const text = String(remark || '').slice(0, 500);
  const results = [];
  for (const g of groups.values()) {
    const body = { startDate: `${g.day}T00:00:00`, endDate: `${g.day}T00:00:00`, remark: text, status: 0,
      ...(g.code !== null && g.code !== '' ? { achvaCode: Number(g.code) } : {}), ...(reasonId !== null && reasonId !== '' ? { justificationId: Number(reasonId) } : {}) };
    try {
      const r = await auth.run(c => c.requestJustification(body));
      results.push({ day: g.day, code: g.code, ok: true, id: idOf(r) });
    } catch (e) {
      results.push({ day: g.day, code: g.code, ok: false, error: e.message || 'השליחה נכשלה' });
      if (!results.some(x => x.ok)) {   // the first one failed: Mashov does not take it this way – stop, don't send the rest
        for (const rest of [...groups.values()].slice(results.length)) results.push({ day: rest.day, code: rest.code, ok: false, error: 'לא נשלח (הבקשה הקודמת נכשלה)', skipped: true });
        break;
      }
    }
  }
  // check with Mashov: each sent request should now be in the student's list
  const sent = results.filter(x => x.ok);
  if (sent.length) {
    const days = sent.map(x => x.day).sort();
    try {
      const list = await auth.run(c => c.justificationRequests(days[0], days[days.length - 1]));
      const arr = Array.isArray(list) ? list : [];
      for (const x of sent) {
        const hit = arr.find(j => String(j.startDate || '').slice(0, 10) === x.day && (x.code === null || j.achvaCode === undefined || String(j.achvaCode) === String(x.code)));
        x.verified = !!hit; if (hit && x.id === null) x.id = idOf(hit);
      }
    } catch { sent.forEach(x => { x.verified = null; }); }   // could not check – the answer says so
  }
  return { results };
}

export async function cancelJustification(auth, { id } = {}) {
  if (id === undefined || id === null || id === '') throw new Error('חסר מזהה הבקשה');
  await auth.run(c => c.cancelJustification(id));
  return { ok: true };
}
