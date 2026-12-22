// Consent is decided here, never by the model. The whole message must be an approval.
// Word lists stay small on purpose: an unknown word means ask again, never buy.
const phrases = /\b(place (?:the |my |this )?order|place it|go ahead|order (?:kar do|kardo|karo|kar dijiye|kar do))\b/g;
const strong = new Set(['yes', 'yeah', 'yep', 'yup', 'haan', 'haanji', 'han', 'confirm', 'confirmed', 'approve', 'approved', 'हाँ', 'हां']);
const filler = new Set(['ji', 'please', 'ok', 'okay', 'sure', 'theek', 'thik', 'hai', 'bhai', 'order', 'it', 'this', 'karo', 'now']);
const refusals = new Set(['no', 'nope', 'nahi', 'nahin', 'nahi ji', 'no thanks', 'cancel', 'cancel it', 'stop', 'not now',
  'mat karo', 'nahi mat karo', 'order mat karo', 'abhi nahi', 'do not order', 'dont order', 'नहीं']);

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

export const isRefusal = (message: string) => refusals.has(clean(message));
