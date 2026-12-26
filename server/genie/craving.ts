import { categories, foodOf, kindOf, type Suit } from '../commerce/taxonomy.js';
import { sameWords, words } from '../commerce/text.js';
import type { Dish } from './types.js';
import { clean } from './understand.js';

// What the person is hungry for, read from their own words: something filling, light, sweet, a snack or hot food. A model tends to turn
// "meetha kuch" into a dish called Desserts and "a filling lunch" into nothing at all. This turns both into a filter on the kind of food,
// which says nothing about portions or nutrition.

const negated = (text: string, word: string) => new RegExp(` (?:no|not|without|nothing|dont want|bina) (?:(?:a|an|any|too|very|so|that|something) )*(?:${word}) | (?:${word}) (?:wal[aei] )?(?:kuch )?(?:nahi|nahin|mat|na) `).test(text);
const sweet = '(?:sweets?|meeth[aei]|mithai|desserts?)(?! (?:corn|potato\\w*|lime|and sour))';
const heavy = 'filling|heavy|hearty|substantial|bhari|(?:full|proper|big|square) meal|(?:pet|pait) bhar\\w*(?: (?:ke|kar|jaye))?|bhar ?pet';
/** Great hunger asks for a real meal, unless anything at all will do. */
const starved = '(?:very|really|so|super|bahut|zor(?: ki| se)?) (?:hungry|bhook\\w*)|starving|(?:zor(?:o|on)? (?:ki|se) )bhook\\w*';
const gentle = 'light|lighter|halk[aei](?: phulk[aei])?';
const snack = 'snacks?|snacky|munch\\w*|nibble\\w*|chai (?:ke )?(?:saath|sath|time)|tea ?time';

/** The kind of food these words ask for, or nothing when they do not say. */
export function wants(message: string): Suit[] | undefined {
  // "Something sweet after dinner" is about the sweet.
  const text = ` ${clean(message)} `.replace(/ (?:after|before) (?:my |the )?(?:breakfast|lunch|dinner|meal) | (?:breakfast|lunch|dinner|khan[ae]) ke baad /g, ' ');
  const says = (word: string) => new RegExp(` (?:${word}) `).test(text);
  if (says(sweet)) return negated(text, sweet) ? ['savoury'] : ['dessert'];
  const meal = (['breakfast', 'lunch', 'dinner'] as const).filter(m => says(m) && !negated(text, m));
  const time: Suit[] = meal.length === 1 ? [meal[0]!] : [];
  if (says(heavy)) return negated(text, heavy) ? ['light', ...time] : ['filling', ...time];
  if (says(starved) && !/ (?:whatever|anything|kuch bhi|jo bhi) /.test(text)) return ['filling', ...time];
  if (says(gentle)) return negated(text, gentle) ? ['filling', ...time] : ['light', ...time];
  if (says(snack)) return negated(text, snack) ? ['meal'] : ['snacks'];
  return undefined;
}

/** Words that say what kind of food is meant and are no name of a dish. */
const kinds = new Set(`dessert desserts sweet sweets meetha meethi meethe mithai snack snacks snacky filling heavy hearty substantial light lighter halka halki halke phulka hungry bhook bhookh
  lunch dinner breakfast meal meals food foods khana something anything kuch koi wala wali wale full proper big nashta late night veg vegetarian spicy teekha teekhi`.split(/\s+/));
/** True when a "dish" of the model is only a description. */
export const onlyKind = (dish: string) => { const all = clean(dish).split(' ').filter(Boolean); return all.length > 0 && all.every(w => kinds.has(w)); };

const heat = '(?:spicy|teekh[aei]|tikh[aei]|chatpat[aei]|masaledar|mirch(?:i|iwala)?)';
/** The person asks for hot food. "Less spicy" and "teekha nahi" ask for the opposite, and "zyada teekha nahi" too. */
export const wantsHeat = (message: string) => {
  const text = ` ${clean(message)} `;
  return new RegExp(` ${heat} `).test(text) && !new RegExp(` (?:less|not|no|non|without|kam|bina|isnt|dont|mild|how) (?:(?:too|very|so|that|zyada|bahut|want|like|eat|anything|something) )*${heat} | ${heat} (?:wal[aei] )?(?:(?:zyada|bahut|bilkul|bhi|khana) )*(?:nahi|nahin|mat|na|kam) | (?:is|are|was|will|kya) (?:\\w+ ){1,3}${heat} `).test(text);
};

export type Relation = 'different' | 'similar';
/** "Something else" wants another kind of food, "something similar" the same kind again. "More options" only turns the page and is not among these. */
export function relation(message: string): Relation | undefined {
  const text = ` ${clean(message)} `;
  if (/ (?:similar|same kind|same type|(?:something|anything|more|others?|ones?|dish\w*) like (?:this|that|it|these)|like (?:this|that) one|(?:is|us|iss|in|un)(?:ke|ki|ka)? (?:jais[aei]|tarah)|ais[aei] hi) /.test(text)) return 'similar';
  if (/ (?:(?:something|anything|somewhat|what) else|(?:something|anything) (?:different|new|other)|different (?:dish\w*|food|things?|options?|cuisine|kind|type)|other (?:foods?|cuisines?|kinds?|types?)|(?:kuch|koi) (?:aur|alag|naya|dusr[aei]|doosr[aei])|aur kuch|(?:alag|dusr[aei]|doosr[aei]) (?:dish|khana|cheez\w*)|not (?:this|that|these)|(?:ye|yeh|woh?) (?:sab )?(?:nahi|nahin)) /.test(text) || /^ (?:different|alag) $/.test(text)) return 'different';
  return undefined;
}

export const kindOfDish = (d: Pick<Dish, 'name' | 'cuisine'>) => kindOf(d.name, d.cuisine);
export const families = (dishes: Pick<Dish, 'name' | 'cuisine'>[]) => [...new Set(dishes.map(d => kindOfDish(d).family))];
/** The browse category with this name, which looks at the dish and not at its kitchen. */
export const categoryNamed = (cuisine: string) => categories.find(c => sameWords(c.toLowerCase(), cuisine.toLowerCase()))?.toLowerCase();
/** Whether the message itself names one of these words, so the dish is not only the model's idea. */
export const spokenOf = (message: string, dish: string) => { const said = new Set(words(clean(message))); return words(dish).some(w => said.has(w) || said.has(w + 's') || said.has(w.replace(/s$/, ''))); };

/** Up to `most` dishes in their order: each kind of food and each kitchen once before one comes twice. fill: a kitchen may fill what is left.
    The same food again, from another kitchen or in another size, is no choice of its own. It only joins when there are fewer than three foods,
    as after "show me masala dosa", where the kitchens are the choice. A shorter list is better than one dish four times.
    once: never the same food twice, for a list that others join. */
export function varied(dishes: Dish[], most: number, fill = true, once = false) {
  const kinds = new Set<string>(), kitchens = new Set<string>(), eaten = new Set<string>(), chosen = new Set<Dish>();
  const pass = (fits: (family: string, kitchen: string, name: string) => boolean) => { for (const d of dishes) {
    const { family } = kindOfDish(d);
    if (chosen.size < most && !chosen.has(d) && fits(family, d.restaurant_id, foodOf(d.name))) { chosen.add(d); kinds.add(family); kitchens.add(d.restaurant_id); eaten.add(foodOf(d.name)); }
  } };
  pass((family, kitchen) => !kinds.has(family) && !kitchens.has(kitchen));
  // Three kinds are a choice, even when one kitchen makes two of them.
  pass(family => kinds.size < 3 && !kinds.has(family));
  pass((_, kitchen, name) => !kitchens.has(kitchen) && !eaten.has(name));
  if (fill) pass((_, __, name) => !eaten.has(name));
  if (!once && eaten.size < 3) { pass((_, kitchen) => !kitchens.has(kitchen)); if (fill) pass(() => true); }
  return dishes.filter(d => chosen.has(d));
}
