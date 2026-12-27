import { classified } from '../commerce/taxonomy.js';
import { includesWords, words } from '../commerce/text.js';
import { plain } from './spelling.js';

// What a person may not or does not want to eat, read from their own words. The menus declare seven allergens and no ingredients, so three
// kinds of words are told apart: a declared allergen ("dairy", "peanut"), a food that belongs to one ("cheese" is dairy), and an ingredient
// no menu records ("sesame", "onion"). The first two are enforced. The third is never passed over in silence: dishes with it in the name are
// left out, and the reply says that nothing more can be checked.

export const vocabulary: Record<string, string[]> = {
  peanut: ['peanut', 'moongfali', 'mungfali', 'moongphali', 'mungphali', 'groundnut', 'singdana'], nut: ['peanut', 'tree_nut'],
  tree_nut: ['tree_nut'], cashew: ['tree_nut'], kaju: ['tree_nut'], almond: ['tree_nut'], badam: ['tree_nut'], hazelnut: ['tree_nut'], pecan: ['tree_nut'],
  walnut: ['tree_nut'], akhrot: ['tree_nut'], pista: ['tree_nut'], pistachio: ['tree_nut'],
  dairy: ['dairy'], milk: ['dairy'], doodh: ['dairy'], lactose: ['dairy'],
  gluten: ['gluten'], wheat: ['gluten'], maida: ['gluten'], gehun: ['gluten'], soy: ['soy'], soya: ['soy'],
  egg: ['egg'], anda: ['egg'], ande: ['egg'],
  shellfish: ['shellfish'], prawn: ['shellfish'], shrimp: ['shellfish'], crab: ['shellfish'], jhinga: ['shellfish'], lobster: ['shellfish']
};
for (const word of vocabulary.peanut!.slice(1)) vocabulary[word] = ['peanut'];
vocabulary.peanut = ['peanut'];

/** Foods that are made of a declared allergen. "Allergic to cheese" means dairy. "No cheese on it" is a wish about one food. */
const made: Record<string, string> = Object.fromEntries(([
  ['dairy', 'cheese paneer ghee butter makhan makkhan curd dahi yogurt yoghurt cream malai khoya mawa buttermilk chaas lassi raita whey casein'],
  ['gluten', 'semolina sooji suji rava barley rye bread'], ['soy', 'tofu soybean'], ['egg', 'omelette omelet mayonnaise mayo'], ['shellfish', 'seafood squid oyster mussel clam scallop']
] as const).flatMap(([allergen, foods]) => foods.split(' ').map(food => [food, allergen])));
/** Ingredients no menu records, with the words a dish may carry in its name. */
const ingredients: Record<string, string[]> = Object.fromEntries(('onion pyaaz pyaz kanda|garlic lehsun lahsun lasun|mushroom khumb|brinjal baingan eggplant aubergine|tomato tamatar|potato aloo alu|coconut nariyal|sesame til|mustard sarson rai|corn makka bhutta|' +
  'coriander dhaniya cilantro|chickpea chana chole|fish machli machhli|beef|pork|mutton|lamb gosht|capsicum|pea matar|spinach palak|cabbage|cauliflower gobi|lentil dal|rajma|sugar cheeni|honey|msg ajinomoto|sulphite sulfite|celery|lupin|kiwi|banana|mango|ginger adrak|vinegar|jaggery gud')
  .split('|').flatMap(group => { const all = group.split(' '); return all.map(word => [word, all]); }));

const single = <T>(list: Record<string, T>, word: string): T | undefined => {
  for (const form of [word, word.replace(/ies$/, 'y'), word.replace(/es$/, ''), word.replace(/s$/, '')]) if (Object.hasOwn(list, form)) return list[form];
};
const root = (word: string) => Object.hasOwn(made, word) || Object.hasOwn(ingredients, word) ? word : word.replace(/(?<=(?:o|h))es$|s$/, '');

// A restriction in Devanagari holds too, although replies come in English and Hinglish.
const devanagari = Object.entries({ moongfali: 'मूंगफली|मूँगफली', dairy: 'डेयरी|डेरी', doodh: 'दूध', paneer: 'पनीर', cheese: 'चीज़|चीज', ghee: 'घी', butter: 'मक्खन|बटर', dahi: 'दही', cream: 'मलाई|क्रीम', gluten: 'ग्लूटेन', gehun: 'गेहूं|गेहूँ|गेंहू', maida: 'मैदा', soya: 'सोया', anda: 'अंडा|अण्डा|अंडे|अण्डे|अंडों',
  jhinga: 'झींगा|झींगे', kaju: 'काजू', badam: 'बादाम', akhrot: 'अखरोट', pista: 'पिस्ता', nuts: 'मेवा|मेवे|नट्स', onion: 'प्याज|प्याज़', garlic: 'लहसुन', sesame: 'तिल', allergy: 'एलर्जी|ऐलर्जी|एलर्जिक', bina: 'बिना|बगैर', nahi: 'नहीं|नही', mat: 'मत', se: 'से', hai: 'है|हैं', aur: 'और', ya: 'या', ke: 'के', ki: 'की', ka: 'का',
  koi: 'कोई', bhi: 'भी', wala: 'वाला|वाली|वाले', mujhe: 'मुझे|मुझको', parhez: 'परहेज', khata: 'खाता|खाती|खाते', chahiye: 'चाहिए|चाहिये', jain: 'जैन', shakahari: 'शाकाहारी' })
  .map(([word, list]) => [word, new RegExp(`(?<![\\p{L}\\p{M}])(?:${list})(?![\\p{L}\\p{M}])`, 'gu')] as const);
export const latin = (message: string) => /\p{Script=Devanagari}/u.test(message) ? devanagari.reduce((t, [word, pattern]) => t.replace(pattern, word), message.normalize('NFC')) : message;

const never = '(?:cannot|can not|cant|could not|must not|mustnt|should not|shouldnt|do not|dont|never|unable to|not (?:able|allowed|supposed) to)';
const adverb = '(?: (?:ever|really|usually|normally|actually|even|also|personally))?';
const some = '(?: (?:me|us|it|any|anything|something|some|food|foods|dish|dishes|items?))*(?: (?:with|containing|that has|that have|having|made with|made of|in it))?';
/** Phrases that say the same become one cue. What only sounds like a restriction goes first. */
const cues: [RegExp, string][] = [
  // "Jisme dairy ho wo mat dikhao": the "wo" is the food just named.
  [/\b(?:ho|hoti?|hota|hai) (?:\| )?(?:wo|woh|vo|unko|usko|unhe|use|usse|aisa|aisi) (?=(?:\w+ ){0,2}(?:mat|nahi|nahin|na|hata\w*|nikal\w*)\b)/g, ' '], [/\bnikaal/g, 'nikal'], [/\b(wal[aei]) khan[ae]\b/g, '$1'],
  // "Do not list milk", "jinme doodh likha hai": what a menu lists is what is in it.
  [/\b(?:do not|dont|does not|doesnt|not) (?:list|lists|mention|declare|show|contain|include)s?\b/g, 'without'], [/\b(?:that|which) (?:list|lists|mention|mentions|contain|contains|include|includes|have|has)\b|\blisting\b|\b(?:jin|jis)(?:me|mein|ke|ki)?\b|\b(?:likh[aie]|listed|unhe|unko|usko)\b/g, ' '],
  [/\bpeanut butter\b/g, 'peanut'], [/\b(almond|soya?|coconut|oat) milk\b/g, '$1'],
  [/\b(?:dont|do not) have (?:any |an? )?(?:\w+ ){0,2}(?:allerg(?:y|ies)|intolerances?)\b|\bhave no (?:\w+ ){0,2}(?:allerg(?:y|ies)|intolerances?)\b|\bno (?:known |food )?allergies\b/g, ' , '],
  [/\bno longer (?=allergic|intolerant|sensitive)/g, 'not '], [/\b(?:dont|do not|never|no need to) (?:avoid|skip|exclude|leave out)\b/g, 'include'],
  [/\b(?:why|if|when) (?:cant|cannot|can not|dont|do not)\b|\b(?:you|they|we|it|kitchens?|restaurants?) (?:dont|do not|cant|cannot|can not|never)\b|\bdont you\b/g, 'why'],
  [/\b(?:allergic|allergy|allergies|intolerant|intolerance|sensitive|sensitivity|(?:a )?(?:bad |severe )?reactions?|react (?:badly )?) ?to\b/g, 'allergic'],
  [new RegExp(`\\b${never}${adverb} (?:have|eat|take|consume|tolerate|digest|touch|drink|do|handle|stomach)${some}\\b`, 'g'), 'zcannot'],
  [new RegExp(`\\b(?:dont|do not|never|not)${adverb} (?:want|like|need|give|add|put|show|include|serve|send|get|use|recommend|suggest)(?: to (?:eat|have|order|get|see))?${some}\\b`, 'g'), 'without'],
  [/\b(?:stay|keep|steer) (?:away|clear) (?:from|of)|\bleave out\b|\bhold the\b|\b(?:nothing|not anything) (?:with|containing)\b|\b(?:anything|everything) (?:but|except)\b|\bother than\b|\bfree (?:of|from)\b|\bnot containing\b/g, 'without'],
  [/\bnot (?:a|much of a|a big) fan of\b|\bstop (?:showing|giving|suggesting)(?: me)?\b/g, 'without'], [/\bkeep (?:the |all )?(\w+) (?:out|away)\b/g, 'without $1'],
  [/\b(?:is|are) (?:not (?:good|safe|okay|ok)|bad|dangerous|harmful|poison|a problem|forbidden|off limits)(?: for me)?\b|\b(?:get|feel|fall|got|am) (?:very |really )?(?:sick|ill|unwell|hives|itchy|rashes)\b/g, 'zsick'],
  [/\b(?:makes?|made|gives?|gave) me (?:very |really )?(?:sick|ill|unwell|vomit|hives|an? rash|rashes)\b|\b(?:upsets?|hurts?) my stomach\b|\b(?:does ?nt|does not|do not|dont) (?:suit|agree with) (?:me|my stomach)\b|\btriggers? (?:my|me|an?) \w+/g, 'zsick'],
  [/\b(?:avoid|skip|exclude) (?:kar\w*|kro)\b|\b(?:hata|nikal|chhod) (?:do|de|dena|ke|kar|dijiye)\b|\b(?:hatao|hatake|hatake|nikalo|chhodo)\b/g, 'zminus'], [/\bmana (?:hai|kiya)\b/g, 'zsick']
];
// `strong` words come from people who may not eat something, the others also from people who would rather not.
const before = { strong: new Set(['allergic', 'zcannot']), weak: new Set(['no', 'without', 'avoid', 'exclude', 'skip', 'bina', 'except', 'non', 'minus']) };
const after = { strong: new Set(['allergy', 'allergic', 'intolerant', 'intolerance', 'dikkat', 'problem', 'parhez', 'pareshani', 'reaction', 'zsick']), weak: new Set(['nahi', 'nahin', 'mat', 'na', 'free', 'bina', 'alawa', 'zminus', 'removed', 'excluded']) };
const connectors = new Set(['and', 'or', 'aur', 'ya', 'to', 'any', 'at', 'all', 'bilkul', 'koi', 'kuch', 'bhi', 'se', 'ke', 'ki', 'ka', 'hai', 'wala', 'wali', 'wale', 'also', 'mujhe', 'an', 'a', 'the', 'have', 'i', 'nor', '|',
  'product', 'products', 'item', 'items', 'thing', 'things', 'stuff', 'food', 'foods', 'dish', 'dishes', 'anything', 'everything', 'meal', 'meals', 'options', 'option', 'based', 'cheez', 'cheezein', 'cheezen', 'cheeze', 'cheezo', 'cheezon', 'chiz', 'chize', 'chizen', 'chizein', 'cheej', 'cheejen', 'chij', 'chijen', 'sab', 'sabhi', 'saari', 'sari', 'saare', 'sare', 'bani', 'bana', 'bane', 'hui', 'hua', 'hue', 'made', 'with', 'containing', 'like', 'or', 'severe', 'severely', 'badly', 'very']);
const negative = new Set(['not', 'no', 'nahi', 'nahin']);
const eats = /^(?:kha\w*|le|leta|leti|lete|pee\w*|pi\w*|pacht\w*|hazam|suit)$/;
const listed = (word: string) => single(vocabulary, word);
const food = (word: string) => listed(word) ?? single(made, word) ?? single(ingredients, word);
/** Words of real dishes. In "no butter chicken" the butter belongs to a name. */
const named = new Set(classified.flatMap(name => name.split(' ')));

export type Avoided = {
  /** Declared allergens to enforce. */ allergens: string[],
  /** Foods the person named that are enforced as the allergen they belong to. */ broad: { said: string, as: string }[],
  /** Named as something they may not have, and recorded by no menu. */ untracked: string[],
  /** Foods that a dish may not carry in its name, as the person said them. See spellings. */ leave: string[]
};

/** Clear statements only, and they only ever tighten. held: names of dishes in the cart, so "paneer hata do" can mean the dish there. */
export function avoided(message: string, held: string[] = []): Avoided {
  let text = plain(latin(message))
    // "No, egg fried rice" answers a question. It does not exclude egg.
    .replace(/^\s*(no|nahi|nahin)\s*[,.!]/, ' ').replace(/[,.;!?\n]+/g, ' | ').replace(/tree[ -]?nuts?/g, 'tree_nut').replace(/[^\p{L}\p{N}_|]+/gu, ' ');
  for (const [phrase, cue] of cues) text = text.replace(phrase, cue);
  const found = new Set<string>(), broad = new Map<string, string>(), untracked = new Set<string>(), leave = new Set<string>();
  const all = text.replaceAll('|', ' | ').split(/\s+/).filter(Boolean);
  const inCart = (word: string) => held.some(name => name.toLowerCase().split(/[^\p{L}]+/u).some(w => w === word || w + 's' === word));
  /** The first cue on one side, over connecting words and other foods of the same list. */
  const cue = (i: number, step: 1 | -1): 'strong' | 'weak' | undefined => {
    const set = step < 0 ? before : after;
    for (let at = i + step; at >= 0 && at < all.length; at += step) {
      const word = all[at]!, strong = set.strong.has(word);
      if (strong || set.weak.has(word)) {
        // "not allergic to soy" and "soy allergy nahi hai" are not restrictions.
        if (step < 0 ? word === 'allergic' && negative.has(all[at - 1] ?? '') : strong && word !== 'zsick' && negative.has(all[at + 1] ?? '')) return;
        if (word === 'zminus' && inCart(all[i]!)) return;
        // "Paneer nahi khata" says what a person eats, "paneer nahi chahiye" what they want now.
        return strong || step > 0 && /^nahin?$/.test(word) && eats.test(all[at + 1] ?? '') ? 'strong' : 'weak';
      }
      if (!connectors.has(word) && !food(word)) return;
    }
  };
  all.forEach((word, i) => {
    if (!food(word)) return;
    // "No egg fried rice" still excludes egg. That is the safe reading.
    const how = [cue(i, -1), cue(i, 1)], strong = how.includes('strong');
    if (!strong && !how.includes('weak')) return;
    const allergens = listed(word), as = single(made, word), other = single(ingredients, word), name = root(word);
    if (allergens) return allergens.forEach(a => found.add(a));
    // "No butter chicken" turns down a dish by its name, which is for the search to read.
    if (!strong && named.has(all[i + 1] ?? '') && !food(all[i + 1]!)) return;
    if (as && strong) { found.add(as); broad.set(name, as); }
    if (name === 'seafood') { found.add('shellfish'); leave.add('fish'); if (strong) untracked.add('fish'); return; }
    if (as && !strong) leave.add(name);
    if (other) { if (strong) untracked.add(name); leave.add(name); }
  });
  if (/\beggless\b/.test(text)) found.add('egg');
  if (/\bvegan\b/.test(text)) { found.add('dairy'); found.add('egg'); }
  if (/(?<!\b(?:not|no) (?:a )?)\bc(?:o)?eliac\b/.test(text)) found.add('gluten');
  for (const word of unknown(text)) { untracked.add(word); leave.add(word); }
  return { allergens: [...found], broad: [...broad].map(([said, as]) => ({ said, as })), untracked: [...untracked].slice(0, 5), leave: [...leave] };
}

/** Every way a menu may write this food. */
export const spellings = (food: string) => single(ingredients, food) ?? [food];
/** The dish says in its name that this food is in it. Nothing follows from a name without it. */
export const carries = (dish: string, food: string) => spellings(food).some(word => includesWords(dish, words(word)));

/** Words behind "allergic to" and in front of "allergy" that are no food known here. */
function unknown(text: string) {
  const list = /(?<!(?:not|no) )\ballergic ([^|]+)/.exec(text)?.[1] ?? /([a-z]+)(?: se)? allergy(?! nahi)/.exec(text)?.[1] ?? '';
  const ignored = /^(food|foods|my|an|a|the|any|no|have|some|please|items?|things?|stuff|products?|nuts?|tree|me|give|order|show|want|under|in|for|with|is|am|are|hai|mujhe|se|has|severe|bad|meri|mera|koi|this|that|it|so|i|but|get|find|kuch|wali|wala|jo|nahi|hoon|only|declared|other|certain|all|everything|z\w+)$/;
  return list.split(/\band\b|\bor\b|\baur\b|\bya\b/).map(part => {
    const all = part.trim().split(/\s+/), at = all.findIndex(w => !ignored.test(w));
    // "Red meat" is one food, and so is "food colouring".
    const said = at < 0 || at > 2 ? [] : all.slice(at, at + 2).filter((w, i) => !i || !ignored.test(w) && !food(w));
    return said.length && !food(said[0]!) && /^\p{L}{3,}$/u.test(said[0]!) ? said.join(' ') : '';
  }).filter(Boolean).slice(0, 3);
}

/** Whether the words name this food without turning it down, so an earlier "no paneer" no longer holds. */
export const wantsAgain = (message: string, word: string) => carries(plain(latin(message)), word) && !avoided(message).leave.includes(word);

/** Whether the person's own words back a restriction the model proposed but the reader above missed. */
export const mentionsAvoidance = (message: string) =>
  /\b(no|not|non|without|avoid|allerg\w*|intoleran\w*|sensitiv\w*|free|nahi|nahin|mat|bina|alawa|problem|dikkat|parhez|mana|cannot|cant|dont|never|except|minus|coeliac|celiac|reaction|sick|ill)\b/i.test(plain(latin(message)));
