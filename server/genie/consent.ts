// Consent is decided here, never by the model. The whole message must be an approval.
// Word lists stay small on purpose: an unknown word means ask again, never buy.
const phrases = /\b(place (?:the |my |this )?order|place it|go ahead|order (?:kar do|kardo|karo|kar dijiye|kar do))\b/g;
const strong = new Set(['yes', 'yeah', 'yep', 'yup', 'haan', 'haanji', 'han', 'confirm', 'confirmed', 'approve', 'approved', 'हाँ', 'हां']);
const filler = new Set(['ji', 'please', 'ok', 'okay', 'sure', 'theek', 'thik', 'hai', 'bhai', 'order', 'it', 'this', 'karo', 'now']);
const refusals = new Set(['no', 'nope', 'nahi', 'nahin', 'nahi ji', 'no thanks', 'cancel', 'cancel it', 'stop', 'not now',
  'mat karo', 'nahi mat karo', 'order mat karo', 'abhi nahi', 'do not order', 'dont order', 'नहीं']);

// Friendly, but not a decision to pay. The preview stays and the user is asked again.
const acknowledgements = new Set(['ok', 'okay', 'k', 'okk', 'sure', 'y', 'ya', 'yess', 'ha', 'ji', 'good', 'great', 'nice', 'fine', 'cool', 'perfect', 'alright', 'all right',
  'looks good', 'looks fine', 'looks great', 'look good', 'sounds good', 'that looks good', 'ok looks good', 'okay looks good', 'ok good', 'ok fine', 'ok great', 'ok sure', 'ok cool', 'thats fine', 'thats good', 'thats right', 'right', 'correct', 'done', 'proceed', 'ok proceed',
  'do it', 'ok do it', 'yes do it', 'lets do it', 'kar do', 'kardo', 'ok kar do', 'theek hai', 'thik hai', 'thik', 'theek', 'ok theek hai', 'accha', 'acha', 'achha', 'acha hai', 'sahi hai', 'badhiya', 'chalega', '👍', '👌', '✅']);

const clean = (message: string) => message.normalize('NFKC').toLowerCase().replace(/['’]/g, '')
  .replace(/[\s.,!।]+/g, ' ').trim();

export function isApproval(message: string) {
  const text = clean(message);
  if (text.length > 60) return false;
  let approved = false;
  // "do" means both "do" and "two" in Hinglish, so it only counts inside "kar do".
  const rest = text.replace(phrases, () => { approved = true; return ' '; })
    .replace(/\b(?:haan|yes|han) kar do\b/g, () => { approved = true; return ' '; });
  for (const word of rest.split(' ').filter(Boolean)) {
    if (strong.has(word)) approved = true;
    else if (!filler.has(word)) return false;
  }
  return approved;
}

/** Neither yes nor no. Never counts as approval. */
export const acknowledges = (message: string) => !isApproval(message) && acknowledgements.has(clean(message).replace(/[\u{1F3FB}-\u{1F3FF}\uFE0F]/gu, ''));
export const isRefusal = (message: string) => refusals.has(clean(message));
