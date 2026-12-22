// Deterministic text matching. A word that is neither filler nor in the text never matches,
// so "no peanuts" and "non veg biryani" find nothing instead of the opposite of the request.
const filler = new Set(['a','an','the','some','something','anything','please','food','foods','dish','dishes','cuisine','item','items',
  'meal','meals','restaurant','restaurants']);
const aliases: Record<string,string> = { shrimp:'prawn', shrimps:'prawn', chili:'chilli', chilly:'chilli',
  biriyani:'biryani', biriyanis:'biryani', briyani:'biryani', sweets:'dessert' };

const split = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export const words = (text: string) => split(text).filter(w => !filler.has(w)).map(w => aliases[w] ?? w);

const plural = (many: string, one: string) => one.length > 2 && (many === one+'s' || many === one+'es' ||
  (one.endsWith('y') && many === one.slice(0,-1)+'ies'));
const same = (a: string, b: string) => a === b || plural(a,b) || plural(b,a);

/** Every wanted word appears in the text as a whole word, in any order. */
export function includesWords(text: string, wanted: string[]) {
  const present = split(text);
  return wanted.length > 0 && wanted.every(w => present.some(p => same(w,p)));
}

export function sameWords(a: string, b: string) {
  return a === b || (includesWords(a,words(b)) && includesWords(b,words(a)));
}

const spicy = '(?:spicy|teekh[aei]|tikh[aei])';
const mild = new RegExp(`\\b(?:(?:not|no|non|less|without|kam)[ -]+(?:too |very |so |that )?${spicy}|mild|milder)\\b`,'g');
const hot = new RegExp(`\\b(?:(?:very|extra|really) )?${spicy}\\b`,'g');
/** Takes words about heat out of a search term. They describe a dish and are never part of its name. */
export function taste(term: string) {
  const level = mild.test(term) ? 'mild' as const : hot.test(term) ? 'hot' as const : undefined;
  mild.lastIndex = hot.lastIndex = 0;
  return { level, rest: level ? term.replace(mild,' ').replace(hot,' ').replace(/\s+/g,' ').trim() : term };
}

type Diets = { veg_type: string, jain_friendly: boolean };
/** Dietary words narrow the dish by its declared fields. They never widen the stored diet. */
export function describes(text: string, dish: Diets, term: string) {
  const wanted = words(term);
  const rest = wanted.filter(w => !['veg','vegetarian','jain'].includes(w));
  if (rest.length < wanted.length && dish.veg_type !== 'veg') return false;
  if (wanted.includes('jain') && !dish.jain_friendly) return false;
  return wanted.length > 0 && (!rest.length || includesWords(text,rest));
}
