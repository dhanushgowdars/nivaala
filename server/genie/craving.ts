import { categories, foodOf, kindOf, type Suit } from '../commerce/taxonomy.js';
import { sameWords, words } from '../commerce/text.js';
import type { Dish } from './types.js';
import { digits } from './spelling.js';
import { clean } from './understand.js';

// What the person is hungry for, read from their own words: something filling, light, sweet, a snack or hot food. A model tends to turn
// "meetha kuch" into a dish called Desserts and "a filling lunch" into nothing at all. This turns both into a filter on the kind of food,
// which says nothing about portions or nutrition.

/** How people turn something down, before it and behind it. "Skip desserts" and "mithai rehne do" refuse as much as "no" does. */
const refusing = '(?:no|not|without|nothing|neither|nor|never|dont (?:want|need|like|fancy)|do not (?:want|need|like)|bina|skip|avoid|exclude|except|forget|leave out|hold|minus|anything but|other than|apart from|rather than|instead of|tired of|bored of|enough of)';
const refused = '(?:nahi|nahin|mat|na|rehne (?:do|de|dijiye|dena)|cho*dh?o|chhod\\w*|chod(?:o|ke|kar|na)|ke alawa|ke bina|ke bajaye|hata\\w*|skip|avoid|cancel)';
const negated = (text: string, word: string) => new RegExp(` ${refusing} (?:(?:a|an|any|the|too|very|so|that|something|more|my|all) )*(?:${word}) | (?:${word}) (?:wal[aei] |ko |se |to |toh |bhi |khan[ae] |khaana |food |meals? |dish\\w* |cheez\\w* )*(?:kuch |abhi |bilkul )?${refused} `).test(text);
const sweet = '(?:sweets?|meeth[aei]|mithai|desserts?)(?! (?:corn|potato\\w*|lime|and sour))';
const heavy = 'filling|heavy|hearty|substantial|bhari|(?:full|proper|big|square) meal|(?:pet|pait) bhar\\w*(?: (?:ke|kar|jaye))?|bhar ?pet';
/** Great hunger asks for a real meal, unless anything at all will do. */
const starved = '(?:very|really|so|super|bahut|zor(?: ki| se)?) (?:hungry|bhook\\w*)|starving|(?:zor(?:o|on)? (?:ki|se) )bhook\\w*';
const gentle = '(?:eat|have) (?:just |only )?a (?:little|bit)|a small (?:meal|bite|portion)|light|lighter|halk[aei](?: phulk[aei])?';
const snack = 'halk[aei] (?:si |phulki )?bhook|thod[aei] (?:si )?bhook|(?:little|bit) (?:hungry|peckish)|quick bites?|bites?|snacks?|snacky|munch\\w*|nibble\\w*|chai (?:ke )?(?:saath|sath|time)|tea ?time';

/** "I usually eat mild, but today something spicy": the habit says nothing about today. For taste and kind only. A diet or an allergy in the same words
    is read from the whole message, see restrictions.ts. */
export const forToday = (message: string) => message.replace(/\b(?:(?:i|we|main|hum|mai) )?(?:usually|normally|generally|mostly|aksar|hamesha|aam ?taur (?:par|pe))\b[^,.;!?]*?(?:[,.;]|\b(?:but|lekin|magar|par)\b)(?=.*\b(?:today|tonight|aaj|now|abhi|this time|is baar|iss baar)\b)/gi, ' ')
  .replace(/\b(?:unlike|instead of|not|different from) (?:my|the|our) (?:usual|normal|regular)(?: [a-z]+){0,2}?(?=$|[,.;!?]| (?:i|give|show|find|something|aaj|today)\b)/gi, ' ');

/** The kind of food these words ask for, or nothing when they do not say. */
export function wants(message: string): Suit[] | undefined {
  // "Something sweet after dinner" is about the sweet.
  const text = ` ${clean(forToday(message))} `.replace(/ (?:after|before) (?:my |the )?(?:breakfast|lunch|dinner|meal) | (?:breakfast|lunch|dinner|khan[ae]) ke baad /g, ' ')
    // "Halka khatta" is a little sour, and says nothing about the size of the meal.
    .replace(/ (?:halk[aei]|light|thod[aei]) (?=(?:khatt|teekh|tikh|meeth|namk|masal|spicy|sour|tangy|sweet|chatpat))/g, ' ');
  const says = (word: string) => new RegExp(` (?:${word}) `).test(text);
  if (says(sweet)) return negated(text, sweet) ? ['savoury'] : ['dessert'];
  const meal = (['breakfast', 'lunch', 'dinner'] as const).filter(m => says(m) && !negated(text, m));
  const time: Suit[] = meal.length === 1 ? [meal[0]!] : [];
  // "Bas nashta, poora khana nahi": something small, at whatever hour.
  if (/ (?:nashta|nashte|bite|bites|something small) /.test(text) && / (?:not|no|nahi) (?:\w+ ){0,3}(?:full|big|whole|proper|complete|poor[aei]|pur[aei]) (?:meal|khan[ae]) | (?:poor[aei]|pur[aei]|full|proper) (?:meal|khan[ae]) (?:nahi|mat) /.test(text)) return ['snacks'];
  if (says('halk[aei] (?:si |phulki )?bhook')) return ['snacks'];
  if (says(heavy)) return negated(text, heavy) ? ['light', ...time] : ['filling', ...time];
  if (says('main course|main dish|mains|proper food')) return ['meal', ...time];
  if (says(starved) && !/ (?:whatever|anything|kuch bhi|jo bhi) /.test(text)) return ['filling', ...time];
  if (says(gentle)) return negated(text, gentle) ? ['filling', ...time] : ['light', ...time];
  if (says(snack)) return negated(text, snack) ? ['meal'] : ['snacks'];
  if (says('salty|savou?ry|namkeen|namkin')) return negated(text, 'salty|savou?ry|namkeen|namkin') ? undefined : ['savoury'];
  return undefined;
}

/** Words that say what kind of food is meant and are no name of a dish. */
const kinds = new Set(`dessert desserts sweet sweets meetha meethi meethe mithai snack snacks snacky filling heavy hearty substantial light lighter halka halki halke phulka hungry bhook bhookh
  lunch dinner breakfast meal meals food foods khana something anything kuch koi wala wali wale crunchy crispy tangy creamy soft fresh smoky comforting khatta chatpata salty savoury namkeen kurkura full proper big nashta late night veg vegetarian spicy teekha teekhi`.split(/\s+/));
/** True when a "dish" of the model is only a description. */
export const onlyKind = (dish: string) => { const all = clean(dish).split(' ').filter(Boolean); return all.length > 0 && all.every(w => kinds.has(w)); };

const heat = '(?:spicy|teekh[aei]|tikh[aei]|masaledar|mirch(?:i|iwala)?)';
/** Rupees a range begins with: "between 200 and 300", "200 se 300 ke beech", "at least 250". It is a wish and no limit, so it can hide nothing that has no rival. */
export function lowest(message: string): number | undefined {
  const text = ` ${digits(clean(message.replace(/(?<=\d),(?=\d{3})/g, '').replace(/(\d{3,5})\s*[-–—]\s*(?=(?:₹|rs\.?)?\s*\d{3})/gi, '$1 to '))).replace(/ (?:rs|rupees?|rupaye|rupay|inr) /g, ' ')} `, n = '(\\d{2,5})';
  // "200-350" and "200 se 350 ki keemat" say it without another word. "Raise my limit 300 to 400" is no range of prices.
  const bare = !/ (?:raise|increase|limit|budget|badha\w*|change) /.test(text) && / (\d{3,5}) (?:to|se) (\d{3,5})(?! (?:min\w*|km|kcal|calor\w*)) /.exec(text)?.slice(1).map(Number);
  if (bare && bare[0]! < bare[1]!) return bare[0];
  const pair = new RegExp(` (?:between|from) ${n} (?:and|to|se|aur) ${n}(?! (?:min|km|star)) | ${n} (?:to|se|aur) ${n} (?:ke |rupee |rupaye )?(?:beech|bich|ke andar|range|tak) `).exec(text)?.slice(1).filter(Boolean).map(Number);
  if (pair?.length === 2) return pair[0]! < pair[1]! ? pair[0] : undefined;
  const from = new RegExp(` (?:at least|minimum|above|over|more than|not less than|kam se kam) ${n}(?! (?:min|km|star)) | ${n} (?:se upar|se zyada|or more|and above|plus)(?! (?:nahi|na|mat)) `).exec(text)?.slice(1).find(Boolean);
  return from && !/ (?:no|not|nothing|nahi|nahin) /.test(text) ? +from : undefined;
}
const anyHeat = '(?:spicy|spices?|spiciness|hot|heat|kick|teekh\\w*|tikh\\w*|mirch\\w*|masal[ae]dar)', strong = '(?:too|very|extremely|super|overly|crazy|insanely|so|that|zyada|jyada|bahut|bohot|ekdum|itn[aei])';
const between = [` (?:medium|moderate|moderately|mid|average|normal|balanced|decent) (?:level |amount )?(?:of )?${anyHeat} `, ` ${anyHeat} (?:level )?(?:ho |should be |is )?(?:medium|moderate|normal) `,
  ` (?:slightly|mildly|a (?:little|bit|touch|hint|tad|slight)(?: bit)?(?: of)?(?: a| an)?|little|thod[aei](?: sa| si| se)?|halk[aei](?: sa| si| se)|halki) (?!(?:less|kam) )${anyHeat} (?!kam |less |nahi |nahin |mat )`,
  ` ${anyHeat} (?:\\w+ ){0,3}?(?:but|lekin|par|magar|just|though|yet) (?:\\w+ ){0,2}?(?:not|nothing|isnt|nahi|na|never) (?:\\w+ ){0,2}?${strong} `, ` ${anyHeat} (?:\\w+ ){0,3}?(?:but|lekin|par|magar) (?:\\w+ ){0,2}?${strong} (?:\\w+ ){0,2}?(?:nahi|nahin|mat|na) `,
  ` (?:not|na|neither) (?:too |very |zyada )?(?:mild|bland|pheek[ai]) (?:\\w+ ){0,3}?(?:not|na|nor|or) (?:too |very |zyada )?${anyHeat} `, ` (?:not|na|neither) (?:too |very |zyada )?${anyHeat} (?:\\w+ ){0,3}?(?:not|na|nor|or) (?:too |very |zyada )?(?:mild|bland|pheek[ai]) `].map(p => new RegExp(p));
/** Some heat, and not much: "medium spicy", "spicy but not too spicy", "thoda teekha". Neither a wish for hot food nor for mild food. */
export const someHeat = (message: string) => { const text = ` ${clean(forToday(message))} `; return between.some(p => p.test(text)); };
/** The person asks for hot food. "Less spicy" and "teekha nahi" ask for the opposite, and "zyada teekha nahi" too. */
export const wantsHeat = (message: string) => {
  const text = ` ${clean(forToday(message))} `;
  return !someHeat(message) && new RegExp(` ${heat} `).test(text) && !new RegExp(` (?:less|not|no|non|without|kam|bina|isnt|dont|mild|how) (?:(?:too|very|so|that|zyada|bahut|want|like|eat|anything|something) )*${heat} | ${heat} (?:wal[aei] )?(?:(?:zyada|bahut|bilkul|bhi|khana) )*(?:nahi|nahin|mat|na|kam) | (?:is|are|was|will|kya) (?:\\w+ ){1,3}${heat} `).test(text);
};

export type Relation = 'different' | 'similar';
/** "Something else" wants another kind of food, "something similar" the same kind again. "More options" only turns the page and is not among these. */
export function relation(message: string): Relation | undefined {
  const text = ` ${clean(message)} `;
  if (/ (?:similar|same kind|same type|(?:something|anything|more|others?|ones?|dish\w*) like (?:this|that|it|these)|like (?:this|that) one|(?:is|us|iss|in|un)(?:ke|ki|ka)? (?:jais[aei]|tarah)|ais[aei] hi) /.test(text)) return 'similar';
  if (/ (?:(?:something|anything|somewhat|what) else|(?:something|anything) (?:different|new|other)|different (?:dish\w*|food|things?|options?|cuisine|kind|type)|other (?:foods?|cuisines?|kinds?|types?)|(?:kuch|koi) (?:aur|alag|naya|dusr[aei]|doosr[aei])|aur kuch|(?:alag|dusr[aei]|doosr[aei]) (?:dish|khana|cheez\w*|type|tarah|options?|suggestions?)|(?:pasand|psand) nahi (?:\w+ ){0,3}(?:alag|dusr[aei]|doosr[aei]|aur|else|other)|not (?:this|that|these)|(?:ye|yeh|woh?) (?:sab )?(?:nahi|nahin)) /.test(text) || /^ (?:different|alag) $/.test(text)) return 'different';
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
