// STORE (3 Dec 2026): a Claude run that ended in an error must fail the task, not become its result.
// On 2 Dec two tasks were saved as done with "You've hit your 5-hour limit · resets 11:10pm" as the deliverable.
// failed(resultEvent) → a plain sentence when the run failed, or null when the result is real work.
// resumeAt(text, now) → when a usage limit resets (ms, local clock, plus a margin), or null.
// hold(task, err, now) → a task stopped by a usage limit goes back on the calendar for after the reset (at most
// MAX_HOLDS times), so the office's own clock (tickScheduled) runs it again. Sends are never held: the caller skips approve runs.

const LIMIT = /(hit your .{0,30}limit|usage limit (reached|hit)|rate limit|limit · resets|out of (extra )?usage|credit balance is too low)/i;
const MARGIN = 3 * 60 * 1000, MAX_HOLDS = 3;

export function failed(j) {
  if (!j || j.type !== 'result') return null;
  const text = String(j.result || '').trim();
  const short = text.length > 0 && text.length < 400; // a real deliverable is never a one-liner about limits
  if (short && LIMIT.test(text)) return `Claude's usage limit stopped the run (${text}). Run it again after the reset.`;
  if (j.is_error) return text ? `Claude stopped with an error: ${text.slice(0, 300)}` : `Claude stopped with an error (${j.subtype || 'no detail'})`;
  return null;
}

// "resets 5:10am" · "resets 11:10pm (Europe/Istanbul)" · "resets 17:30" → the next time the local clock shows it
export function resumeAt(text, now = Date.now()) {
  const m = /resets\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(String(text || ''));
  if (!m) return null;
  let h = +m[1]; const min = +(m[2] || 0), ap = (m[3] || '').toLowerCase();
  if (h > 23 || min > 59) return null;
  if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
  const d = new Date(now); d.setHours(h, min, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime() + MARGIN;
}

export function hold(task, err, now = Date.now()) {
  if (!err?.resumeAt || (task.limitHolds || 0) >= MAX_HOLDS) return false;
  const at = err.resumeAt, when = new Date(at).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  Object.assign(task, { state: 'scheduled', dueAt: at, limitHolds: (task.limitHolds || 0) + 1, error: false,
    result: `Paused: ${err.message} It starts again by itself at ${when}.` });
  delete task.doneAt;
  return true;
}
