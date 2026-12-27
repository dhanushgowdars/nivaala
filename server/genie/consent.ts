import { respell } from './spelling.js';

// Consent is decided here, never by the model. The whole message must be an approval.
// Word lists stay small on purpose: an unknown word means ask again, never buy.
const phrases = /\b(place (?:the |my |this )?order|confirm (?:the |my |this )order|place it|go ahead with (?:the |my |this )?order|go ahead and (?:place|confirm|order) (?:it|this|(?:the |my )?order)|go ahead|order place (?:kar do|kardo|karo|kar dijiye)|i approve(?: (?:it|this|(?:the |my |this )?order))?|order it|order (?:laga|pakka kar) (?:do|dijiye)|order (?:kar do|kardo|karo|kar dijiye|kar do))\b/g;
/** A yes with "do it" right behind it. "Haan do kar do" asks for two, so nothing else may stand between. */
const together = /\b(?:(?:haan|haanji|yes|han)(?: (?:ji|bhai|yaar|please|bilkul|pakka|(?:theek|thik|sahi) hai))* (?:kar do|kardo|kar dijiye|mangwa do|mangwa dijiye)|confirm (?:kar do|kardo|kar dijiye))\b/g;
const strong = new Set(['yes', 'yeah', 'yep', 'yup', 'haan', 'haanji', 'han', 'confirm', 'confirmed', 'approve', 'approved', 'manzoor', 'हाँ', 'हां']);
const filler = new Set(['ji', 'please', 'ok', 'okay', 'sure', 'theek', 'thik', 'sahi', 'hai', 'bhai', 'yaar', 'bilkul', 'pakka', 'order', 'it', 'this', 'karo', 'now']);
const refusals = new Set(['no', 'nope', 'nahi', 'nahin', 'nahi ji', 'no thanks', 'cancel', 'cancel it', 'stop', 'not now',
  'mat karo', 'nahi mat karo', 'order mat karo', 'abhi nahi', 'do not order', 'dont order', 'नहीं']);

// Friendly, but not a decision to pay. The preview stays and the user is asked again.
const acknowledgements = new Set(['ok', 'okay', 'k', 'okk', 'sure', 'y', 'ya', 'yess', 'ha', 'ji', 'good', 'great', 'nice', 'fine', 'cool', 'perfect', 'alright', 'all right',
  'looks good', 'looks fine', 'looks great', 'look good', 'sounds good', 'that looks good', 'ok looks good', 'okay looks good', 'ok good', 'ok fine', 'ok great', 'ok sure', 'ok cool', 'thats fine', 'thats good', 'thats right', 'right', 'correct', 'done', 'proceed', 'ok proceed',
  'go for it', 'yes go for it', 'ok go for it', 'lets go', 'lets go for it', 'go on', 'works for me', 'that works', 'im good with that', 'send it', 'ship it', 'do it', 'ok do it', 'yes do it', 'lets do it', 'kar do', 'kardo', 'ok kar do', 'theek hai', 'thik hai', 'thik', 'theek', 'ok theek hai', 'accha', 'acha', 'achha', 'acha hai', 'sahi hai', 'badhiya', 'chalega', 'haa', 'haan', 'hn', 'hm', 'hmm', 'chalo', 'chalo theek hai', 'accha theek hai', 'acha theek hai', 'theek hai kar do', 'thik hai kar do', 'theek hai kardo', 'sahi', 'bilkul', 'ji bilkul', 'pakka', '👍', '👌', '✅']);

/** An explicit yes in Hindi letters is the same yes. Only these words are read here, so any other one still means that nobody agreed. */
const letters: [RegExp, string][] = ([['हाँ|हां', 'haan'], ['जी', 'ji'], ['ऑर्डर|आर्डर|ऑर्डर', 'order'], ['कर दो|कर दें|करदो', 'kar do'], ['कर दीजिए|कर दीजिये', 'kar dijiye'], ['करो|करें', 'karo'], ['लगा दो', 'laga do'], ['लगा दीजिए', 'laga dijiye'], ['मंज़ूर|मंजूर|मन्ज़ूर', 'manzoor'], ['है', 'hai'], ['कन्फर्म|कंफर्म', 'confirm'], ['प्लेस', 'place'], ['पक्का', 'pakka'], ['बिल्कुल|बिलकुल', 'bilkul'], ['ठीक है', 'theek hai'], ['कृपया|प्लीज', 'please']] as const)
  .map(([form, word]) => [new RegExp(`(?<![\\p{L}\\p{M}])(?:${form.normalize('NFC')})(?![\\p{L}\\p{M}])`, 'gu'), word]);
const hindi = (text: string) => letters.reduce((t, [form, word]) => t.replace(form, word), text.normalize('NFC'));
const clean = (message: string) => respell(hindi(message).normalize('NFKC').toLowerCase().replace(/['’]/g, ''))
  .replace(/[\s.,!।]+/g, ' ').trim();

export function isApproval(message: string) {
  const text = clean(message);
  if (text.length > 60) return false;
  // "Theek karo" asks for a correction.
  if (/\b(?:theek|thik|sahi) (?:se )?kar/.test(text)) return false;
  let approved = false;
  // "do" means both "do" and "two" in Hinglish, so it only counts inside "kar do".
  const rest = text.replace(phrases, () => { approved = true; return ' '; })
    .replace(together, () => { approved = true; return ' '; });
  for (const word of rest.split(' ').filter(Boolean)) {
    if (strong.has(word)) approved = true;
    else if (!filler.has(word)) return false;
  }
  return approved;
}

/** Neither yes nor no. Never counts as approval. */
export function acknowledges(message: string) {
  const text = clean(message).replace(/[\u{1F3FB}-\u{1F3FF}\uFE0F]/gu, '');
  // "Haan na" and "theek hai ji" say no more than without the last word.
  return !isApproval(message) && [text, text.replace(/(?: (?:ji|bhai|yaar|na|to|toh))+$/, '')].some(t => acknowledgements.has(t));
}
/** Every form of no that says nothing else. "Nahi, do kar do" is a change and no refusal. */
const no = /\b(?:(?:order )?(?:mat|nahi|nahin) (?:karo|karna|kijiye|chahiye)(?: hai)?|(?:order )?(?:rehne|jaane) (?:do|dijiye)|band karo|nahi|nahin|naa|no|nope)\b/g;
export function isRefusal(message: string) {
  const text = clean(message), rest = text.replace(no, ' ');
  return refusals.has(text) || rest !== text && rest.split(' ').every(w => !w || ['ji', 'bhai', 'yaar', 'abhi', 'please'].includes(w));
}
