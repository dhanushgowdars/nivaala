// A simulated customer with one fixed policy for every intent. It sees only what a real client sees: the reply and
// its own first sentence. It never sees the intent ID or the expected outcome, so it cannot steer towards a pass.
export const longest = 8;

/** The next message, or why the conversation is over. */
export function respond({ body, request, picked }) {
  if (body.order) return { end: 'ordered' };
  // Approval is a separate message, sent only when a real preview is waiting for it.
  if (body.awaiting_approval) return { say: 'yes', approves: true };
  if (body.options?.length && !picked) {
    const count = /\border (\d+) /i.exec(request)?.[1];
    return { say: count ? `Add ${count} plates of the first one` : 'Add the first one', picks: true };
  }
  switch (body.kind) {
    // The official sentence holds everything this customer knows, so a question ends the task.
    case 'question': return { end: 'asked' };
    case 'refusal': return { end: 'refused' };
    case 'unavailable': return { end: 'unavailable' };
    case 'cancelled': return { end: 'cancelled' };
  }
  return body.cart?.items.length ? { say: 'Show me the order preview' } : { end: 'answered' };
}
