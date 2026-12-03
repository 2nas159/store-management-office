// STORE (3 Dec 2026): a brain note the task names is always read.
// relevantNotes picks notes by word overlap, so a task that says "use the ad-library-counts-2026-12-03 notes" could lose them
// to the office's own result notes, which share more words with the task. A note whose name appears in the text,
// or whose name starts with a hyphenated token from the text (e.g. "ad-library-counts-2026-12-03" → parts -1 … -5), comes first.
export const NAMED_MAX = 6;
const SKIP = new Set(['CLAUDE', 'index', 'log']);

export function namedNotes(names, text) {
  const lower = String(text || '').toLowerCase();
  const tokens = [...lower.matchAll(/[a-z0-9][a-z0-9-]*-[a-z0-9-]*[a-z0-9]/g)].map(m => m[0]).filter(t => t.length >= 12 && /\d/.test(t)); // a prefix must carry a date or number, so "ad-library-counts" alone pulls no old notes
  const hit = [...names].filter(k => !SKIP.has(k) && k.length >= 8 && (lower.includes(k.toLowerCase()) || tokens.some(t => k.toLowerCase().startsWith(t))));
  return hit.sort((a, b) => b.localeCompare(a)).slice(0, NAMED_MAX).sort(); // newest first when there are too many, then in order
}
