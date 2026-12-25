// Keeps a real run inside its allowance. Every request that leaves this computer counts, also a failed one or a retry.
// Groq reports requests left today and tokens left this minute, never tokens left today, so those are added up here.
const day = 24 * 3600_000;

/** saved: calls of this run from earlier sessions, each {at, left?, tokens?}. */
export function allowance({ reserve, most, perCase, tokens = Infinity, tokensPerCase = 0, reports = true, saved = [], now = Date.now }) {
  let sent = saved.length, spent = saved.reduce((n, c) => n + (c.tokens ?? 0), 0), inCase = 0, blind = 0;
  const last = saved.findLast(c => c.left !== undefined && now() - c.at < day);
  let left = last && last.left - saved.slice(saved.indexOf(last) + 1).length;
  const short = need => sent + need > most ? `${most} requests are allowed for this run, ${sent} are used`
    : left !== undefined && left - need < reserve ? `${left} requests left today, ${reserve} are kept for production` : '';
  return {
    /** Before a task: there must be room for the most it may use, so it is not cut off halfway. */
    task() { inCase = 0; return short(perCase) || (spent + tokensPerCase > tokens ? `${tokens} tokens are allowed for this run, ${spent} are used` : ''); },
    /** Before each request. The first may go out without knowing the limits, because only an answer tells them. */
    call() {
      return short(1) || (inCase >= perCase ? `${perCase} requests are allowed for one task` : '') || (spent >= tokens ? `${tokens} tokens are allowed for this run` : '')
        || (reports && left === undefined && blind ? 'the provider did not report what is left' : '');
    },
    sent() { sent++; inCase++; if (left === undefined) blind++; else left--; },
    /** What the provider says is left also contains the use by others, such as production. */
    heard({ left: reported, tokens: used = 0 }) { if (reported !== undefined) left = reported; spent += used; },
    state: () => ({ sent, left, spent })
  };
}
