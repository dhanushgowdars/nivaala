// A simulated customer with one fixed policy for every intent. It sees only what a real client sees: the reply and
// its own first sentence. It never sees the intent ID or the expected outcome, so it cannot steer towards a pass.
export const longest = 8;

const count = text => ({ two: 2, three: 3, four: 4 })[text] ?? Number(text);
/** What the sentence says about quantity: plates that were asked for, or people who will eat. */
export function wanted(request) {
  const plates = /\border (\d+) /i.exec(request)?.[1];
  const people = /\bfor (two|three|four|\d+)\b(?! (?:min|rs|rupees))/i.exec(request)?.[1];
  return { plates: plates && count(plates), people: people && count(people.toLowerCase()) };
}

/** The next message, or why the conversation is over. */
export function respond({ body, request, picked }) {
  if (body.order) return { end: 'ordered' };
  // Approval is a separate message, sent only when a real preview is waiting for it.
  if (body.awaiting_approval) return { say: 'yes', approves: true };
  if (body.options?.length && !picked) {
    const { plates } = wanted(request);
    return { say: plates ? `Add ${plates} plates of the first one` : 'Add the first one', picks: true };
  }
  // One plate for each person is this customer's fixed answer. The question itself names the number of people.
  const { people } = wanted(request);
  if (picked && people && body.kind === 'question' && /how many/i.test(body.reply)) return { say: String(people) };
  // If the budget stops the full amount, the customer takes what fits instead of leaving with nothing.
  const fits = picked && people && body.kind === 'refusal' ? /up to (\d+) would fit/i.exec(body.reply)?.[1] : undefined;
  if (fits) return { say: `Add ${fits} plates of the first one` };
  switch (body.kind) {
    // The official sentence holds everything this customer knows, so a question ends the task.
    case 'question': return { end: 'asked' };
    case 'refusal': return { end: 'refused' };
    case 'unavailable': return { end: 'unavailable' };
    case 'cancelled': return { end: 'cancelled' };
  }
  return body.cart?.items.length ? { say: 'Show me the order preview' } : { end: 'answered' };
}
