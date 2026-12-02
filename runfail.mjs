// STORE (3 Dec 2026): a Claude run that ended in an error must fail the task, not become its result.
// On 2 Dec two tasks were saved as done with "You've hit your 5-hour limit · resets 11:10pm" as the deliverable.
// failed(resultEvent) → a plain sentence when the run failed, or null when the result is real work.

const LIMIT = /(hit your .{0,30}limit|usage limit (reached|hit)|rate limit|limit · resets|out of (extra )?usage|credit balance is too low)/i;

export function failed(j) {
  if (!j || j.type !== 'result') return null;
  const text = String(j.result || '').trim();
  const short = text.length > 0 && text.length < 400; // a real deliverable is never a one-liner about limits
  if (short && LIMIT.test(text)) return `Claude's usage limit stopped the run (${text}). Run it again after the reset.`;
  if (j.is_error) return text ? `Claude stopped with an error: ${text.slice(0, 300)}` : `Claude stopped with an error (${j.subtype || 'no detail'})`;
  return null;
}
