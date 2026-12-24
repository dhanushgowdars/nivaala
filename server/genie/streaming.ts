import { asksSafety, delicate } from './claims.js';
import { baseName, escaped, grounded, honest, imitatesPreview, mentioned, type Facts } from './grounding.js';
import type { Dish } from './types.js';
import { language } from './understand.js';

// Decides which part of a model's answer may be shown before the answer is complete. Raw model text never leaves the server.
// A sentence goes out early only when it is finished, true on its own and cannot be changed by what follows. The first one that
// does not qualify ends the early part, so the order stays right, and the rest waits for the checks of the whole answer.

/** What a sentence may not be about when it is shown early: orders, the cart, comparisons, preparation, or something denied. */
const later = new RegExp([
  /\b(?:orders?|ordered|ordering|cart|basket|placed?|confirm\w*|cancel\w*|approv\w*|add(?:ed|ing)?|remov\w*|chang\w*|updat\w*|swap\w*|replac\w*|paid|pay|payment|deliver\w*|budget|limit|total)\b/,
  /\b(?:no|not|none|nothing|never|neither|nor|without|cannot|but|however|except|unless|although|if|only|unfortunately|sorry|nahi|nahin|mat|bina|lekin|par|agar|sirf)\b|n['’]t\b/,
  /\b(?:cheap|fast|quick|high|low|spic|mild|hot|clos|larg|small|light)(?:er|est|ier|iest)\b|\b(?:less|more|most|least|fewer|best|worst|same|both|all|every|each)\b|\bsabse\b/,
  /\b(?:made|cooked|prepared|stuffed|filled|topped|served|fresh\w*|homemade|organic|popular|bestsell\w*|recommended by)\b/,
  /\b(?:discount\w*|offers?|free|coupons?|refund\w*|fees?|charges?|calori\w*|protein|open|closed|available|sold out)\b/
].map(r => r.source).join('|'), 'i');
/** "Yes." means nothing without the question before it. */
const answer = /^\W*(?:yes|yeah|yep|no|nope|haan|han|ji|nahi|nahin|sure|of course|bilkul|absolutely|definitely|correct|right)\b/i;
const opener = /^\W*(?:hi|hello|hey|namaste|welcome|here (?:is|are)|great|good (?:choice|question|morning|afternoon|evening))\b/i;
/** A full stop that does not end a sentence. */
const short = /(?:\b(?:rs|inr|approx|mins?|no|vs|e\.g|i\.e|etc)|^\W*\d+)\.$/i;
const entry = /^\s*(?:[-*•#>|]|\d+[.)])/;

/** The first complete sentence and the space after it. A sentence is complete once the next one has begun. */
function sentence(text: string): { text: string, gap: string } | undefined {
  for (const m of text.matchAll(/\s+(?=\S)/g)) {
    const own = text.slice(0, m.index);
    if (m[0].includes('\n') || /[.!?]["')\]]?$/.test(own) && !short.test(own)) return { text: own, gap: m[0] };
  }
}

/** True when this sentence holds without any other: one known dish with its own price and time, a question, or a greeting. */
export function standsAlone(text: string, facts: Facts, lang: 'en' | 'hi') {
  if (text.length > 300 || entry.test(text) || /[{}<>`]/.test(text)) return false;
  const own = mentioned(text, facts.dishes);
  // Names are taken out first, so a dish called "Healthy Bowl" is not read as a claim about health.
  const names = [...new Set(facts.dishes.flatMap(d => [d.name, baseName(d.name), d.restaurant]))].filter(Boolean).sort((a, b) => b.length - a.length);
  const plain = text.replace(/[*_]/g, '');
  const rest = names.length ? plain.replace(new RegExp(names.map(escaped).join('|'), 'gi'), ' \uE000 ') : plain;
  const named = rest !== plain;
  if (delicate(rest) || later.test(rest) || answer.test(rest) || imitatesPreview(text) || !honest(text, { ...facts, edited: false, placed: false, cancelled: false })) return false;
  if (![undefined, lang].includes(language(text))) return false;
  // Named food that is not exactly one known dish, or a name no tool returned.
  if (named && own.length !== 1) return false;
  if (/(?<!^\W*)(?<![.!?:"“(]\s*)\b(?!(?:I|Genie|Nivaala|English|Hinglish|Hindi|Indian|Rs|INR)\b)\p{Lu}\p{L}+/u.test(rest)) return false;
  const digits = [...rest.replace(/(\d),(\d)/g, '$1$2').matchAll(/\d+(?:\.\d+)?/g)].map(m => Number(m[0]));
  if (!own.length) return !digits.length && (rest.trim().endsWith('?') || opener.test(rest));
  const [dish] = own as [Dish];
  // The price and the time have to be this dish's, not just any number seen in the conversation.
  const checked = grounded(text, { ...facts, dishes: [dish], about: [dish], amounts: [], minutes: [] });
  return !checked.dropped && checked.text === text.trim() && digits.every(n => [dish.price, dish.minutes].includes(n));
}

/** Passes on the sentences of one answer that may be seen before it is complete. */
export function releaser({ facts, lang, message, show }: { facts: Facts, lang: 'en' | 'hi', message: string, show: (text: string) => void }) {
  let rest = '';
  let gap = '';
  let shown = '';
  // In an answer about allergens or health even "Yes, it does." is a claim, so none of it is shown early.
  let open = !asksSafety(message) && !delicate(message);
  return {
    push(piece: string) {
      rest = shown || rest ? rest + piece : piece.trimStart();
      for (let next; open && (next = sentence(rest));) {
        if (shown.length + next.text.length > 1200 || !standsAlone(next.text, facts, lang)) { open = false; break; }
        const add = gap + next.text.trim();
        shown += add;
        show(add);
        gap = !next.gap.includes('\n') ? ' ' : next.gap.split('\n').length > 2 ? '\n\n' : '\n';
        rest = rest.slice(next.text.length + next.gap.length);
      }
    },
    /** What the person can already see of this answer. */
    get shown() { return shown; },
    /** The part of the whole answer that has not been shown. */
    remaining: () => rest.trim()
  };
}
export type Releaser = ReturnType<typeof releaser>;
