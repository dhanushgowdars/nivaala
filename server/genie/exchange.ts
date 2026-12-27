import { words } from '../commerce/text.js';
import { baseName } from './grounding.js';
import { clean, comparison, unread } from './understand.js';

/** What one message says about giving up food of the cart for other food. */
export type Exchange = {
  /** The dishes of the cart its words fit. More than one: the person has to say which. */
  lines: any[],
  /** Portions that leave. Undefined when the words fit one portion and all of them. */
  count?: number,
  /** What is to come instead, in their words. Empty when they left it open. */
  want: string };

const counts: Record<string, number> = { one: 1, a: 1, an: 1, ek: 1, single: 1, two: 2, do: 2, three: 3, teen: 3, four: 4, char: 4, chaar: 4, five: 5, paanch: 5 };
const polite = /^(?:(?:please|pls|can you|could you|ok|okay|now|actually|genie|lets|i want to|i would like to|kya aap|bhai|yaar) )+/;
const forms = [
  /^(?:replace|swap|exchange|switch|substitute|change) (?:out )?(?<out>.+?) (?:with|for|to|by) (?<want>.+)$/,
  /^(?<out>.+?) (?:ki jagah|ke jagah|ke badle|ke bajaye?|(?:ko )?(?:hata|nikal|badal) ?(?:ke|kar)) (?<want>.+)$/,
  /^(?<out>.+?) ko (?<want>.+) se (?:badal\w*|badl\w*|replace|change|swap|exchange)(?: (?:kar )?(?:do|de|dena|dijiye|karo))*$/,
  /^(?:(?:give me|get me|i want|i would like|add|put|order) )?(?<want>.+?) (?:instead of|in place of|in exchange for) (?<out>.+)$/,
  /^(?:replace|swap|exchange|switch|substitute) (?:out )?(?<out>.+)$/,
  /^(?<out>.+?) (?:ko )?(?:badal\w*|badl\w*|replace|swap|exchange)(?: (?:kar )?(?:do|de|dena|dijiye|karo))*$/
];
/** Words around a dish that do not name it. */
const beside = new Set('of the my mine our mera mere meri these those this that them it in from cart basket order dish dishes item items plate plates portion portions piece pieces just only sirf bas any other wala wali wale ko mein se already current existing ones last remaining'.split(' '));
const every = /^(?:both|all|dono|saare|sare|sabhi|sab|every|each|entire|whole)$/;
const plain = (word: string) => word.replace(/(?<=[a-z]{3})s$/, '');

/** Reads "replace one of the dosas with something else". Undefined when no dish of the cart is meant, so nothing is ever guessed from a verb alone. */
export function exchangeOf(message: string, items: any[], focus?: string): Exchange | undefined {
  if (!items.length) return;
  const text = clean(message).replace(polite, '');
  for (const form of forms) {
    const { out, want = '' } = form.exec(text)?.groups ?? {};
    if (!out) continue;
    // "Change it to two" is about how many.
    if (/^(?:\d{1,2}|one|two|three|four|five|ek|do|teen|char)(?: (?:plates?|portions?|pieces?))?$/.test(want)) return;
    let count: number | undefined, all = false, many = false, pointed = false;
    const names: string[] = [];
    out.split(' ').forEach(w => {
      if (every.test(w)) all = true;
      else if (count === undefined && !names.length && (Object.hasOwn(counts, w) || /^\d{1,2}$/.test(w))) count = counts[w] ?? Number(w);
      else if (!beside.has(w)) names.push(w);
      else { pointed ||= /^(?:of|these|those|them|it|this|that|in|mein)$/.test(w); many ||= /^(?:these|those|them)$/.test(w); }
    });
    if (names.length > 5) continue;
    // Said without a name, "one of them" needs a number to be about portions. Without one, "replace it" is read elsewhere.
    const lines = names.length ? items.filter(i => { const own = new Set([...words(i.name), ...clean(i.name).split(' ')].map(plain)); return names.every(n => own.has(plain(n)) || own.has(n)); })
      : !pointed || count === undefined && !all ? [] : items.length === 1 ? items : items.filter(i => i.dish_id === focus);
    if (!lines.length) continue;
    // A name written out in full means that dish, although a longer name holds it too.
    const exact = lines.filter(i => clean(baseName(i.name)) === names.map(plain).join(' ')), of = exact.length === 1 && lines.length > 1 && !names.some(n => n !== plain(n)) ? exact : lines;
    if (of.length > 1) return { lines: of, ...(count === undefined ? {} : { count }), want };
    const held = of[0].quantity, plural = many || names.some(n => n !== plain(n));
    return { lines: of, ...(all || count === undefined && (held === 1 || plural) ? { count: held } : count !== undefined && count >= 1 && count <= held ? { count } : {}), want };
  }
}

/** How the new food is to compare with what leaves. Undefined when a word was not understood: then a model reads it. */
export function wishFor(want: string): { price?: 'same' | 'less', heat?: 'less' | 'more' } | undefined {
  const text = ` ${clean(want)} `, way = comparison(want)?.change;
  const known = new Set(`equally affordable priced pricing cost costing costs cheap budget daam similar equal equivalent else other another aur alag kisi cheez new taste tasty healthy comparable around about roughly same rate
    utna utne utni itna itne itni hi barabar inexpensive amount kam zyada less more spice at please wo woh jo but still also mild milder spicy spicier cheaper sasta saste sasti light filling veg vegetarian non nonveg from here there menu kitchen restaurant`.split(/\s+/));
  if (unread(want).some(w => !known.has(w))) return;
  return { ...(way === 'cheaper' ? { price: 'less' as const } : / (?:affordable|cheap|inexpensive|sast[aei]|budget) | (?:same|similar|equal|equally|equivalent|comparable|utn[aei]|itn[aei]|barabar) (?:hi |ke |ka )?(?:pric\w*|cost\w*|rate|daam|amount) | (?:pric\w*|cost\w*) (?:the )?(?:same|equal\w*|similar\w*) /.test(text) ? { price: 'same' as const } : {}),
    ...(way === 'milder' ? { heat: 'less' as const } : way === 'spicier' ? { heat: 'more' as const } : {}) };
}
