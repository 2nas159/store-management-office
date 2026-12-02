// STORE (2 Dec 2026): the tool calls of a run that came back as errors, kept on the task (and on each team piece) as
// `toolErrors`, so a block ("Unauthorized Access" from Chrome, a connector refusing) can be read afterwards word for word.
// Runs keep no transcript (--no-session-persistence); without this only the agent's own retelling of the error survived.
// Input is summarised, never stored whole: a browser_batch keeps its action names, anything else its first 160 characters.

const MAX_CALLS = 8, MAX_ERROR = 400, MAX_INPUT = 160;

function inputText(name, input) {
  if (!input || typeof input !== 'object') return '';
  if (Array.isArray(input.actions)) { // browser_batch: which steps, and the URLs it went to
    return input.actions.map(a => {
      const n = a?.name || '?', i = a?.input || {};
      return n + (i.action ? ':' + i.action : '') + (i.url ? ' ' + i.url : '');
    }).join(' → ').slice(0, MAX_INPUT * 3);
  }
  let s; try { s = JSON.stringify(input); } catch { s = ''; }
  return s.length > MAX_INPUT ? s.slice(0, MAX_INPUT) + '…' : s;
}

// calls: askX's [{ id, name, input, ok, error }] → [{ tool, error, input }], errors only, at most MAX_CALLS
export function failedCalls(calls = []) {
  return (Array.isArray(calls) ? calls : [])
    .filter(c => c && c.ok === false)
    .slice(0, MAX_CALLS)
    .map(c => ({ tool: String(c.name || '?'), error: String(c.error || 'the tool returned an error').slice(0, MAX_ERROR), input: inputText(c.name, c.input) }));
}

// a team's errors: every piece's, then the lead's, capped the same way
export const merge = (...lists) => lists.flat().filter(Boolean).slice(0, MAX_CALLS * 4);
