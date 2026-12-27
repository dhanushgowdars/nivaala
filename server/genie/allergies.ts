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
  dairy: ['dairy'], milk: ['dairy'], doodh: ['dairy'], lactose: ['dairy'], lactase: ['dairy'], lactaid: ['dairy'],
  gluten: ['gluten'], wheat: ['gluten'], maida: ['gluten'], gehun: ['gluten'], atta: ['gluten'], soy: ['soy'], soya: ['soy'],
  egg: ['egg'], anda: ['egg'], ande: ['egg'],
  shellfish: ['shellfish'], prawn: ['shellfish'], shrimp: ['shellfish'], crab: ['shellfish'], jhinga: ['shellfish'], lobster: ['shellfish'], crustacean: ['shellfish'], prawny: ['shellfish'], kekda: ['shellfish'], kekra: ['shellfish'], gehu: ['gluten']
};
for (const word of vocabulary.peanut!.slice(1)) vocabulary[word] = ['peanut'];
vocabulary.peanut = ['peanut'];

/** Foods that are made of a declared allergen. "Allergic to cheese" means dairy. "No cheese on it" is a wish about one food. */
const made: Record<string, string> = Object.fromEntries(([
  ['dairy', 'cheese paneer ghee butter makhan makkhan curd dahi yogurt yoghurt cream malai khoya mawa buttermilk chaas lassi raita whey casein cheesy creamy milky buttery'],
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

/** Meat in general, and animals by name. A few of them together mean meat as well. See `flesh` in Avoided. */
const meats = new Set(['nonveg', 'meat', 'meats', 'gosht', 'maans', 'mans', 'maas', 'mansahar', 'mansahari', 'maansahari', 'mansaahari', 'mansahaari', 'nonvegetarian']);
const animals: Record<string, string> = Object.fromEntries('chicken murga murgi murgh|mutton lamb bakra|fish machli machhli machi machhi|beef|pork|seafood'.split('|').flatMap(group => { const all = group.split(' '); return all.map(w => [w, all[0]!]); }));
const flesh = (word: string) => meats.has(word) || Object.hasOwn(animals, word);

/** "Penuts" beside an allergy is peanuts. Only words a letter away from a food of an allergen, and only where a limit is spoken of. */
const targets = [...Object.keys(vocabulary), ...Object.keys(made)].filter(w => w.length > 4 && w !== 'tree_nut');
const near = (a: string, b: string) => {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y || y.slice(1) === x || x.slice(1) === y.slice(1) || x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2);
};
const close = (text: string) => !/allerg|intoleran|avoid|without|parhez|\bbina\b|\bno\b|\bnahi\b|cant|cannot|\bfree\b/.test(text) ? text : text.replace(/\p{L}{5,}/gu, word => {
  const one = word.replace(/s$/, '');
  if (food(word) || flesh(word) || named.has(word) || named.has(one) || /^(?:other|there|these|bread|crave|cheap|cheaper|beach|butter|better|bitter|whey|treat|tofu|create|wheel|which|where|while|white|write|ghost)$/.test(word)) return word;
  return targets.find(t => near(one, t)) ?? word;
});

const never = '(?:cannot|can not|cant|could not|must not|mustnt|should not|shouldnt|do not|dont|never|unable to|not (?:able|allowed|supposed) to)';
const adverb = '(?: (?:ever|really|usually|normally|actually|even|also|personally))?';
const some = '(?: (?:me|us|it|any|anything|something|some|food|foods|dish|dishes|items?))*(?: (?:with|containing|that has|that have|having|made with|made of|in it))?';
/** Phrases that say the same become one cue. What only sounds like a restriction goes first. */
const cues: [RegExp, string][] = [
  [/\bnon ?veg(?:etarian)?\b/g, 'nonveg'],
  // What a food does to somebody, and that they keep away from it, however it is put.
  // "Doodh peene ke baad khujli": the eating between the food and what it does.
  [/\b(?:khane|khaane|khaney|peene|lene) (?:ke baad|se|par|pe)\b/g, 'se'],
  // "My throat gets itchy whenever I eat cashews": what the body does, and then the food.
  [/\b(?:itch\w*|swell\w*|swollen|rash\w*|hives|sick|ill|bloat\w*|vomit\w*|nause\w*|cramps?|breathless|breathing|wheez\w*|sneez\w*|burn\w*|closes?(?: up)?|tight\w*|acidity|migraines?|headaches?|unwell|hurts?|aches?|upset|react\w*|tingl\w*|numb)(?: \w+){0,3}? (?:when(?:ever)?|if|after|every time|each time|as soon as|once|from) (?:(?:(?:i|we) (?:\w+ )?)?(?:eat\w*|have|having|drink\w*|touch\w*|taste|tasting|consum\w*|smell\w*)|(?:there is|there are|theres?|its got|it has)(?: (?:even|any|some|a|bit|trace|traces|of|little))*)\b/g, 'allergic'],
  [/\b(?:can |could |will |would |might |may )?(?:sends?|sent|puts?|lands?|landed|kills?|killed|chokes?) (?:me|us)(?: \w+){0,3}?(?: hospital| er| emergency)?\b/g, 'zsick'],
  // "Anything that comes in a shell is out", "meat's off the table until Easter", "one bite of egg and I'm covered in welts".
  [/\b(?:nothing|not anything|no food|no seafood) (?:that |which )?(?:comes?|lives?|is|with|has|in)(?: \w+){0,2} shells?\b/g, 'without shellfish'],
  [/\b(?:anything|everything|food|creatures?|things?|stuff|seafood) (?:that |which )?(?:comes?|lives?|is|are|with|has|have|in)(?: \w+){0,2} shells?\b/g, 'shellfish'],
  [/\b(?:one|single|the (?:first|slightest|smallest|tiniest)) (?:single |tiny |small )?(?:bite|sip|spoon|spoonful|piece|crumb|drop|trace|whiff|taste) of\b(?= (?:\w+ ){1,3}(?:and|puts?|sends?|makes?|gives?|leaves?|means?|is enough|sets? off)\b(?!(?: \w+){0,4} (?:happy|heaven|smil\w*|love|good|better|great|full|done|hooked)\b))/g, 'allergic'],
  // "Allergy hai mujhe doodh se": the food comes behind it.
  [/\ballergy (?:(?:hai|hain|hoti|ho|jati|mujhe|humein|hume|usko|use|bahut|thodi) )*(?=(?!se\b)\w+(?: (?:aur|ya|and) \w+)? se\b)/g, 'allergic '],
  [/(?<=\w)s? off the table\b|\b(?:is|are) (?:completely |strictly |totally )?(?:out|off)\b(?= (?:\||for me|until|till|this)|\s*$)/g, ' zsick'],
  [/\bleaves? (?:me|us|him|her)(?: \w+){0,2} with\b/g, 'zsick'],
  [/\b(?:nahi|nahin|mat) (?:de|khila|pila) (?:sak\w*|pa\w*)\b|\b(?:de|khila|pila) (?:nahi|nahin) (?:sak\w*|pa\w*)\b/g, 'parhez'],
  // "I carry an EpiPen because of groundnuts", "X is on the do not eat list", "crab closes my airway".
  [/\b(?:epipens?|inhalers?|antihistamines?|steroids?|hospital\w*|emergency|allergist|ambulance)(?: \w+){0,3}? (?:because of|due to|for|from|after|over|thanks to)\b/g, 'allergic'],
  [/\b(?:is |are |s )?on (?:the |my |our |a |his |her )?(?:do not|dont|no|not|never|banned|ban|avoid|forbidden|black|cannot|cant)(?: (?:to|eat|have|touch|go))* ?list\b/g, 'zsick'],
  [/\b(?:close|shut|block|tighten|swell|choke|seize|burn|inflame)s?(?: up)? (?:my|our) (?:airways?|throat|lips?|tongue|mouth|face|chest|breath\w*|eyes?|skin)\b/g, 'zsick'],
  [/\b(?:varjit|varjat|nishedh\w*|nishiddh?|haram|paap|tyajya)(?: (?:hai|hain|mana|jata|maan\w*))*\b|\bka (?:to |toh )?(?:sawal|sawaal) hi nahin?\b/g, 'zsick'],
  [/\bkha(?:t[ei]|ne)? ?(?:hi|bhi)\b(?= (?:\w+ ){0,5}(?:phool\w*|phul\w*|sooj\w*|suj\w*|atak\w*|marod\w*|ulti\w*|khujl\w*|jhan\w*|sunn|chakkar|dard|kharab|gadbad|rash|gas|jalan))|\bkha (?:bhi )?(?:lu|lun|loon|liya|le|lo|leta|leti) (?:to|toh)\b/g, 'se'],
  [/\b(?:(?:mere|hamare|humare|apne) liye |for me |to me |ekdum |bilkul |pure |literally |like )*(?:zeh[ae]r|jah[ae]r|zahar|poison\w*|deadly|fatal|toxic|jaanleva|khatarnaa?k)(?: (?:hai|hain|jaisa|jaisi|barabar|(?:mere|hamare|humare) liye|for me|to me))*\b/g, 'zsick'],
  [/\b(?:i |we )?(?:get|got|have|had|develop|feel|fall|break out in|come out in|end up with)(?: \w+){0,2} (?:rash\w*|hives|itch\w*|swelling|sick|ill|bloated|bloating|cramps?|reactions?|nauseous|headaches?|acidity|migraines?) (?:from|by|with|after|because of|due to|when(?:ever)? i (?:eat|have|drink))(?: (?:eating|having|drinking))?\b/g, 'allergic'],
  [/\b(?:(?:really|just|simply|honestly|clearly|usually|often|sometimes) )?(?:does ?nt|doesnt|does not|do not|dont|did not|didnt|wont|will not|never)(?: \w+)? (?:suits?|agrees?|sits?|goes|go|works?)(?: (?:down|well|right|good|great|okay|too|so|very|at all))*(?: (?:with|for|on|in))? (?:me|us|my (?:stomach|tummy|body|system|gut|belly|skin))\b/g, 'zsick'],
  [/\b(?:upsets?|hurts?|bothers?|disturbs?|troubles?|messes(?: up)?|messes with|irritates?) (?:me|my (?:stomach|tummy|body|system|gut|belly|skin|throat))(?: up)?\b/g, 'zsick'],
  [/\b(?:makes?|made|gives?|gave|leaves?|causes?) (?:me|us)(?: \w+){0,3}? (?:sick|ill|unwell|vomit\w*|hives|rash\w*|itch\w*|sneez\w*|swell\w*|bloat\w*|nause\w*|cramps?|gas|headaches?|acidity|migraines?|trouble|problems?|choke|wheeze|breathless)\b/g, 'zsick'],
  [/\b(?:is|are) (?:a |an |strictly |totally |completely |absolutely )*(?:no go|no no|big no|hard no|strict no|off the table|not an option|not (?:allowed|permitted|possible|for me)|banned|prohibited|out of (?:the )?question|out for me)\b/g, 'zsick'],
  [/\b(?:quit|quitting|gave up|given up|giving up|give up|cut out|cutting out|cutting down on|swore off|laid off|stopped (?:eating|having|drinking|taking)|refrain(?:ing)? from|abstain(?:ing)? from|(?:need|have|want|like|trying|try|supposed|got) to (?:stay|keep|be) (?:off|away from|clear of)|(?:im|i am|we are|were|been|stay|staying|keep|keeping|being) (?:off|staying off|keeping off|staying away from|keeping away from))\b/g, 'zcannot'],
  [/\bse (?:\w+ )?(?:bach(?!pan|ch)\w*|do+r|dur)(?: (?:ke|kar|hi|rah\w*|reh\w*|chahti?|chahta|padta|karo|karna))*\b/g, 'parhez'],
  [/\b(?:suit|sut|soot|raas|hazam|pach\w*|digest|jamt\w*|allow(?:ed)?|manzoor)(?: (?:bhi|hi|bilkul|to))? (?:nahi|nahin|mat)\b|\bnahin? (?:suit|sut|jamt\w*|allow(?:ed)?|raas|digest)\b/g, 'zsick'],
  [/\bse (?:\w+ ){0,3}?(?:kharab|gadbad|khujl\w*|ulti\w*|rash\w*|daane|sujan|soojan|sooj\w*|suj\w*|phool\w*|phul\w*|fool\w*|ful\w*|atak\w*|marod\w*|jhan\w*|sunn|chakkar|jalan|gas|acidity|bi+maa?r|beemaa?r|tak?le+f|dard|reaction)\b/g, 'se dikkat'],
  [/\bband (?:hai|hain|h|chal\w*|kar\w*|rahe\w*|hi)\b|\bband(?=\s*(?:\||$))/g, 'parhez'], [/\b(?:favou?rite|pasandeeda)\b/g, 'pasand'],
  [/\b(?:chhod|chod|chhud[wv]a|chhorh|chhor|band|tyag) (?:kar )?(?:di\w*|rakh\w*|chuk\w*|ki\w+)\b/g, 'parhez'],
  [/\b(?:kha|le|pee|pi) (?:hi |bhi )?(?:nahi|nahin) (?:sak\w*|pa+t\w*)\b|\b(?:kha|le|pee|pi) (?:sak\w*|pa+t\w*) (?:hi |bhi )?nahin?\b/g, 'parhez'],
  // "Anda khana maine chhod diya". In "paneer khana hai, dal nahi" the eating is a wish, and it stays.
  [/\b(?:khana|khaana|peena) (?=(?:maine|humne|bilkul|parhez|zsick|chhod|chhud\w*|band)\b)/g, ''],
  [/\b(?:hona|ho|hoga|aana|aani|dalna|daalna|daalo|khana|khani|khane|lena|chahiye|dikhna)(?: (?:hi|bhi))? (nahi|nahin|mat)\b/g, '$1'], [/\bnaa\b/g, 'na'],
  // "Jisme dairy ho wo mat dikhao": the "wo" is the food just named.
  [/\b(?:ho|hoti?|hota|hai) (?:\| )?(?:wo|woh|vo|unko|usko|unhe|use|usse|aisa|aisi) (?=(?:\w+ ){0,2}(?:mat|nahi|nahin|na|hata\w*|nikal\w*)\b)/g, ' '], [/\bnikaal/g, 'nikal'], [/\b(wal[aei]) khan[ae]\b/g, '$1'],
  // "Do not list milk", "jinme doodh likha hai": what a menu lists is what is in it.
  [/\b(?:do not|dont|does not|doesnt|not) (?:list|lists|mention|declare|show|contain|include)s?\b/g, 'without'], [/\b(?:that|which) (?:list|lists|mention|mentions|contain|contains|include|includes|have|has)\b|\blisting\b|\b(?:jin|jis)(?:me|mein|ke|ki)?\b|\b(?:likh[aie]|listed|unhe|unko|usko)\b/g, ' '],
  [/\bpeanut butter\b/g, 'peanut'], [/\b(almond|soya?|coconut|oat) milk\b/g, '$1'],
  [/\b(?:dont|do not) have (?:any |an? )?(?:\w+ ){0,2}(?:allerg(?:y|ies)|intolerances?)\b|\bhave no (?:\w+ ){0,2}(?:allerg(?:y|ies)|intolerances?)\b|\bno (?:known |food )?allergies\b/g, ' , '],
  // "Doodh wali cheezon se allergy": the word between says nothing, however it is spelt or whatever it is, and it must not hide the food in front of it.
  [/\bch(?:i|ee)[zj](?:e|o|n|i)*\b/g, 'cheez'], [/\b(wal[aie]|k[aie]|bani|bane) (?!se\b)\w+ se (?=(?:\w+ ){0,2}(?:allergy|allergic|dikkat|problem|parhez|pareshani|reaction)\b)/g, '$1 se '],
  [/\bno longer (?=allergic|intolerant|sensitive)/g, 'not '], [/\b(?:dont|do not|never|no need to) (?:avoid|skip|exclude|leave out)\b/g, 'include'],
  [/\b(?:why|if|when) (?:cant|cannot|can not|dont|do not)\b|\b(?:you|they|we|it|kitchens?|restaurants?) (?:dont|do not|cant|cannot|can not|never)\b|\bdont you\b/g, 'why'],
  [/\b(?:allergic|allergy|allergies|intolerant|intolerance|sensitive|sensitivity|(?:a )?(?:bad |severe )?reactions?|react (?:badly )?) ?to\b/g, 'allergic'],
  [new RegExp(`\\b${never}${adverb} (?:have|eat|take|consume|tolerate|digest|touch|drink|do|handle|stomach)${some}\\b`, 'g'), 'zcannot'],
  [new RegExp(`\\b(?:dont|do not|never|not)${adverb} (?:want|like|need|give|add|put|show|include|serve|send|get|use|recommend|suggest)(?: to (?:eat|have|order|get|see))?${some}\\b`, 'g'), 'without'],
  [/\b(?:stay|keep|steer) (?:away|clear) (?:from|of)|\bleave out\b|\bhold the\b|\b(?:nothing|not anything) (?:with|containing)\b|\b(?:anything|everything) (?:but|except)\b|\bother than\b|\bfree (?:of|from)\b|\bnot containing\b/g, 'without'],
  [/\bnot (?:a|much of a|a big) fan of\b|\bstop (?:showing|giving|suggesting)(?: me)?\b/g, 'without'], [/\bkeep (?:the |all |any )?(\w+) (?:well |far |right )?(?:out|away)\b/g, 'without $1'],
  [/\b(?:is|are) (?:not (?:good|safe|okay|ok)|bad|dangerous|harmful|poison|a problem|forbidden|off limits)(?: for me)?\b|\b(?:get|feel|fall|got|am) (?:very |really )?(?:sick|ill|unwell|hives|itchy|rashes)\b/g, 'zsick'],
  [/\b(?:makes?|made|gives?|gave) me (?:very |really )?(?:sick|ill|unwell|vomit|hives|an? rash|rashes)\b|\b(?:upsets?|hurts?) my stomach\b|\b(?:does ?nt|does not|do not|dont) (?:suit|agree with) (?:me|my stomach)\b|\btriggers? (?:my|me|an?) \w+/g, 'zsick'],
  [/\b(?:avoid|skip|exclude) (?:kar\w*|kro)\b|\b(?:hata|nikal|chhod) (?:do|de|dena|ke|kar|dijiye)\b|\b(?:hatao|hatake|hatake|nikalo|chhodo)\b/g, 'zminus'], [/\bmana (?:hai|kiya)\b/g, 'zsick']
];
// `strong` words come from people who may not eat something, the others also from people who would rather not.
const before = { strong: new Set(['allergic', 'zcannot']), weak: new Set(['no', 'without', 'avoid', 'exclude', 'skip', 'bina', 'except', 'non', 'minus']) };
const after = { strong: new Set(['allergy', 'allergic', 'intolerant', 'intolerance', 'dikkat', 'problem', 'parhez', 'pareshani', 'reaction', 'zsick']), weak: new Set(['nahi', 'nahin', 'mat', 'na', 'free', 'bina', 'alawa', 'zminus', 'removed', 'excluded']) };
const connectors = new Set(['and', 'or', 'aur', 'ya', 'to', 'any', 'at', 'all', 'bilkul', 'koi', 'kuch', 'bhi', 'se', 'ke', 'ki', 'ka', 'hai', 'wala', 'wali', 'wale', 'also', 'mujhe', 'an', 'a', 'the', 'have', 'i', 'nor', '|',
  'product', 'products', 'item', 'items', 'thing', 'things', 'stuff', 'food', 'foods', 'dish', 'dishes', 'anything', 'everything', 'meal', 'meals', 'options', 'option', 'based', 'cheez', 'cheezein', 'cheezen', 'cheeze', 'cheezo', 'cheezon', 'chiz', 'chize', 'chizen', 'chizein', 'cheej', 'cheejen', 'chij', 'chijen', 'sab', 'sabhi', 'saari', 'sari', 'saare', 'sare', 'bani', 'bana', 'bane', 'hui', 'hua', 'hue', 'made', 'with', 'containing', 'like', 'or', 'dono', 'teeno', 'charo', 'both', 'really', 'just', 'simply', 'mere', 'mera', 'maine', 'humne', 'eating', 'drinking', 'having', 'usse', 'isse', 'unse', 'uski', 'uske', 'hamare', 'humare', 'yahan', 'ghar', 'mein', 'humari', 'hamari', 'oil', 'tel', 'tak', 'sauce', 'powder', 'paste', 'daana', 'dana', 'ek', 'even', 'flour', 'liye', 'me', 'hum', 'sirf', 'only', 'severe', 'severely', 'badly', 'very']);
const asksFor = /^(?:dikha\w*|chahiye|bata\w*|bhej\w*|mangwa\w*|lao|khila\w*|chaleg\w*)$/;
const negative = new Set(['not', 'no', 'nahi', 'nahin']);
const eats = /^(?:kha\w*|le|leta|leti|lete|pee\w*|pi\w*|pacht\w*|hazam|suit)$/;
const listed = (word: string) => single(vocabulary, word);
const food = (word: string) => listed(word) ?? single(made, word) ?? single(ingredients, word);
/** Words of real dishes. In "no butter chicken" the butter belongs to a name. */
const named = new Set(classified.flatMap(name => [...name.split(' '), ...plain(name).split(' ')]));

export type Avoided = {
  /** Declared allergens to enforce. */ allergens: string[],
  /** Foods the person named that are enforced as the allergen they belong to. */ broad: { said: string, as: string }[],
  /** Named as something they may not have, and recorded by no menu. */ untracked: string[],
  /** Foods that a dish may not carry in its name, as the person said them. See spellings. */ leave: string[],
  /** They turned down meat itself, or chicken together with another animal. */ flesh?: true
};

/** Clear statements only, and they only ever tighten. held: names of dishes in the cart, so "paneer hata do" can mean the dish there. */
export function avoided(message: string, held: string[] = []): Avoided {
  let text = close(plain(latin(message)))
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
      // "No chicken, mutton dikhao" asks for the mutton.
      if (step < 0 && word === '|' && asksFor.test(all[i + 1] ?? '') && !negative.has(all[i + 2] ?? '') && all[i + 2] !== 'mat') return;
      if (strong || set.weak.has(word)) {
        // "not allergic to soy" and "soy allergy nahi hai" are not restrictions.
        if (step < 0 ? word === 'allergic' && negative.has(all[at - 1] ?? '') : strong && word !== 'zsick' && negative.has(all[at + 1] ?? '')) return;
        if (word === 'zminus' && inCart(all[i]!)) return;
        // "Paneer nahi khata" says what a person eats, "paneer nahi chahiye" what they want now.
        return strong || step > 0 && /^nahin?$/.test(word) && eats.test(all[at + 1] ?? '') ? 'strong' : 'weak';
      }
      if (!connectors.has(word) && !food(word) && !flesh(word)) return;
    }
  };
  const turned = new Set<string>();
  all.forEach((word, i) => {
    // An animal in the name of a dish ("no butter chicken", "chicken biryani nahi") says nothing about meat.
    if (flesh(word) && (meats.has(word) || !(named.has(all[i + 1] ?? '') && !food(all[i + 1]!) && !flesh(all[i + 1]!)) && !(i && named.has(all[i - 1]!) && !flesh(all[i - 1]!) && !connectors.has(all[i - 1]!) && !before.weak.has(all[i - 1]!)))) {
      const how = [cue(i, -1), cue(i, 1)];
      if (how.some(Boolean)) { turned.add(meats.has(word) ? 'meat' : animals[word]!); if (!meats.has(word) && !food(word)) { leave.add(animals[word]!); if (how.includes('strong')) untracked.add(animals[word]!); } }
    }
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
  const 
    // Egg and chicken turned down together, with no other animal asked for, is a kitchen without meat as well.
    flesh_ = turned.has('meat') || turned.has('chicken') && (turned.size > 1 || found.has('egg') && !all.some(w => flesh(w) && !meats.has(w) && !turned.has(animals[w]!)));
  // A diet without meat covers every animal, so none needs to be looked for by its name.
  if (flesh_) for (const word of Object.keys(animals)) if (word !== 'seafood' || turned.has('meat')) { untracked.delete(word); leave.delete(word); }
  return { allergens: [...found], broad: [...broad].map(([said, as]) => ({ said, as })), untracked: [...untracked].slice(0, 5), leave: [...leave], ...(flesh_ ? { flesh: true as const } : {}) };
}

/** A limit that may have been meant and was not clear. foods: what it may be about, none when only an allergy was named. */
export type Doubt = { foods: { said: string, as: string }[] };
const allergicSaid = /\b(?:allerg\w*|intoleran\w*)\b/, unsureSaid = /\b(?:not sure|unsure|dont know|no idea|cant remember|pata nahi)\b[^.!?]*\b(?:can|could|should|allowed|safe|eat|have|kha\w*|sak\w*)\b/, allowedSaid = /\b(?:fine|ok|okay|good|safe|chaleg\w*|chalt\w*|the+k|pasand|favou?rite|love|loves|enjoy|sakt[aie] h\w+|prefer|craving|mann)\b/;
const wary = /^(?:react\w*|risk\w*|careful|cautious|sensitiv\w*|dhyaa?n|dhayan|khayal|khyal|sambhal\w*|savdhan\w*|khatra\w*|dar|darr|problem\w*|dikkat|issues?|trouble|avoid\w*|parhez|bach(?!pan|ch|t\b)\w*|suits?|sick|doctor|worried|afraid|scared|unsure|sure|sochn\w*|shaa?yad|maybe|condition|medical|elimination|scene|lafda|panga|immune|immunity)$/;
const foodsOf = (list: string[]) => list.flatMap(w => listed(w)?.map(as => ({ said: root(w), as })) ?? (single(made, w) ? [{ said: root(w), as: single(made, w)! }] : meats.has(w) ? [{ said: 'meat', as: 'meat' }] : []));
/** Foods of an allergen, and meat, that a message names in any way. */
export const mayMean = (message: string) => foodsOf(plain(latin(message)).replace(/tree[ -]?nuts?/g, 'tree_nut').replace(/\bnon ?veg(?:etarian)?\b/g, 'nonveg').split(/[^\p{L}\p{N}_]+/u));
export const permits = (message: string) => { const text = plain(latin(message)); return allowedSaid.test(text) && !/\b(?:not|nahin?|dont)\b/.test(text); };
/** The person may have named something they cannot eat, and the reader above did not take it as one. Food is not chosen on a guess: Genie asks. */
export function doubted(message: string, known: Avoided = avoided(message)): Doubt | undefined {
  if (known.allergens.length || known.broad.length || known.untracked.length || known.leave.length || known.flesh) return;
  const text = plain(latin(message)).replace(/tree[ -]?nuts?/g, 'tree_nut').replace(/\bnon ?veg(?:etarian)?\b/g, 'nonveg');
  // "Is there egg in it?" and "no allergies" say nothing about the person.
  const free = /\b(?:not|no|nahin?|without|never|koi|dont have|do not have) (?:\w+ ){0,2}(?:allerg\w*|intoleran\w*|problem\w*|dikkat|issues?|trouble|parhez|restrictions?)\b|\b(?:allerg\w*|intoleran\w*|problem\w*|dikkat|issues?|parhez)(?: (?!hai|hain|h|hoon|to|toh|isliye)\w+){0,2} (?:nahin?|nil|none)\b/;
  const parts = text.split(/[,;!?\n]+|\.(?!\d)/).map(p => p.replace(/[^\p{L}\p{N}_]+/gu, ' ').trim().split(' ').filter(Boolean)).filter(p => p.length);
  const some = (list: { said: string, as: string }[]) => list.filter((f, i) => list.findIndex(x => x.as === f.as) === i).slice(0, 4);
  const allergic = allergicSaid.test(text) && !free.test(text);
  if (allergic && !/\b(?:which|what|kaun\w*|kya|show|list)\b[^,.!?]*\ballergens?\b/.test(text) && !/\ballergens?\b/.test(text)) return { foods: some(parts.flatMap(foodsOf)) };
  // Nobody speaks of lactose or gluten but to say that they keep off it, or that they need not.
  if (/\b(?:lactose|lactase|gluten)\b/.test(text) && !free.test(text) && !allowedSaid.test(text) && !/\?/.test(text.replace(/\b(?:lactose|lactase|gluten)\b[^?]*[.,!][^?]*\?/, '')) && !/\b(?:kis|kin|which|what|koi|any|kaun\w*)\b[^,.!?]*\b(?:lactose|gluten)\b/.test(text)) return { foods: some(parts.flatMap(foodsOf)) };
  if (unsureSaid.test(text) && parts.some(p => foodsOf(p).length)) return { foods: some(parts.flatMap(foodsOf)) };
  const unclear = parts.filter(p => {
    const said = p.join(' ');
    if (!foodsOf(p).length || free.test(said) || allowedSaid.test(said) && !/\bnot\b/.test(said)) return false;
    return p.some(w => wary.test(w));
  });
  return unclear.length ? { foods: some(unclear.flatMap(foodsOf)) } : undefined;
}

/** Every way a menu may write this food. */
export const spellings = (food: string) => single(ingredients, food) ?? [food];
/** The dish says in its name that this food is in it. Nothing follows from a name without it. */
export const carries = (dish: string, food: string) => spellings(food).some(word => includesWords(dish, words(word)));

/** Words behind "allergic to" and in front of "allergy" that are no food known here. */
function unknown(text: string) {
  const list = /(?<!(?:not|no) )\ballergic ([^|]+)/.exec(text)?.[1] ?? /([a-z]+)(?: se)? allergy(?! nahi)/.exec(text)?.[1] ?? '';
  const ignored = /^(food|foods|my|an|a|the|any|no|have|some|please|items?|things?|stuff|products?|nuts?|tree|me|give|order|show|want|under|in|for|with|is|am|are|hai|mujhe|se|has|severe|bad|meri|mera|koi|this|that|it|so|i|but|get|find|kuch|wal[aie]|jo|nahi|hoon|something|someone|somethings|reactions?|itn[aei]|kitn[aei]|bahut|zyada|sakht|gambhir|serious|deadly|crazy|life|threatening|purani|bachpan|thod[aei]|forgot|forget|kisi|kis|which|what|dont|know|remember|yaad|pata|only|declared|other|certain|all|everything|z\w+)$/;
  return list.split(/\band\b|\bor\b|\baur\b|\bya\b/).map(part => {
    const all = part.trim().split(/\s+/), at = all.findIndex(w => !ignored.test(w));
    // "Red meat" is one food, and so is "food colouring".
    const said = at < 0 || at > 2 ? [] : all.slice(at, at + 2).filter((w, i) => !i || !ignored.test(w) && !food(w));
    return said.length && !food(said[0]!) && /^\p{L}{3,}$/u.test(said[0]!) ? said.join(' ') : '';
  }).filter(Boolean).slice(0, 3);
}

/** Whether the words name this food without turning it down, so an earlier "no paneer" no longer holds. */
export const wantsAgain = (message: string, word: string) => carries(plain(latin(message)), word) && !avoided(message).leave.includes(word);

/** Words that name an allergen food, or meat, where nothing in the sentence turns it into the name of a dish on a menu. */
export const bareFood = (all: string[]) => all.some((w, i) => foodsOf([w]).length > 0 && !(named.has(w) && [all[i - 1], all[i + 1]].some(x => x && named.has(x) && !foodsOf([x]).length)));
/** Dishes that are nothing without the allergen, whatever a menu calls them. Read only where a limit may be meant: "no roti since the operation" is about wheat. */
const inside: Record<string, string> = Object.fromEntries(([['gluten', 'roti chapati chapatti phulka naan nan paratha parantha kulcha bhatura puri poori pasta noodle noodles pizza cake biscuit toast'], ['dairy', 'kheer rabri rabdi kulfi lassi rasmalai raita milkshake kadhi shrikhand sandesh'], ['egg', 'omlet omlette bhurji']] as const)
  .flatMap(([allergen, foods]) => foods.split(' ').map(food => [food, allergen])));
/** Every food a message names that somebody may have to leave out: those of an allergen, meat, animals, and what no menu records. */
export const eatables = (all: string[]) => all.flatMap(w => { const known = foodsOf([w]); return known.length ? known : Object.hasOwn(animals, w) ? [{ said: animals[w]!, as: animals[w]! }] : single(inside, w) ? [{ said: root(w), as: single(inside, w)! }] : single(ingredients, w) ? [{ said: root(w), as: single(ingredients, w)![0]! }] : []; });
/** Those that stand by themselves. In "butter chicken" and "chili paneer" they are the name of a dish. */
const once = (word: string) => word.replace(/(.)\1/g, '$1'), namedOnce = new Set([...named].map(once));
export const bareEatables = (all: string[]) => all.flatMap((w, i) => { const food = eatables([w]); return food.length && !(namedOnce.has(once(w)) && [all[i - 1], all[i + 1]].some(x => x && namedOnce.has(once(x)) && (!foodsOf([w]).length || !foodsOf([x]).length))) ? food : []; });
/** "Naan" and "kheer": the name of a dish, which a wish beside it asks for. */
export const isDish = (said: string) => !!single(inside, said);
/** The one name of an ingredient no menu records: "pyaz" is onion. */
export const ingredientOf = (word: string) => single(ingredients, word)?.[0];
export const isAnimal = (food: string) => Object.hasOwn(animals, food);
export const isAllergen = (as: string) => as === 'meat' || Object.values(vocabulary).some(list => list.includes(as));
/** A word of a dish on some menu. */
export const onMenus = (word: string) => named.has(word) || named.has(word.replace(/s$/, ''));
export { foodsOf };
/** Whether the person's own words back a restriction the model proposed but the reader above missed. */
export const mentionsAvoidance = (message: string) =>
  /\b(no|not|non|without|avoid|allerg\w*|intoleran\w*|sensitiv\w*|free|nahi|nahin|mat|bina|alawa|problem|dikkat|parhez|mana|cannot|cant|dont|never|except|minus|coeliac|celiac|reaction|sick|ill)\b/i.test(plain(latin(message)));
