import type { Order } from './choice.js';
import { digits, plain, respell } from './spelling.js';

// Reads short, common messages without a model. Every word must be understood, so an unknown word
// means the model reads the message instead. This never grants consent. See consent.ts for that.
const counts: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, couple: 2, dozen: 12,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, paach: 5, chhe: 6, che: 6, chhah: 6, saat: 7, aath: 8, aat: 8,
  nau: 9, das: 10
};
const number = `(?:\\d{1,4}|${Object.keys(counts).join('|')})`;
const wala = '(?: (?:one|wal[aeiy]\\w*|option|item|dish|number|choice))?';
const ordinals: [RegExp, number | 'cheapest' | 'mildest' | 'spiciest' | 'fastest'][] = [
  [new RegExp(` (?:cheapest|sabse sast[aei]\\w*)${wala} `), 'cheapest'],
  [new RegExp(` (?:mildest|least spicy|sabse kam (?:teekh|tikh)\\w*)${wala} `), 'mildest'],
  [new RegExp(` (?:spiciest|most spicy|sabse (?:zyada |jyada )?(?:teekh|tikh)\\w*)${wala} `), 'spiciest'],
  [new RegExp(` (?:fastest|quickest|sabse jaldi(?: (?:aane|pahunchne|milne))?)${wala} `), 'fastest'],
  [new RegExp(` (?:first|1st|pehl[aei]\\w*|pahl[aei]\\w*)${wala} `), 1],
  [new RegExp(` (?:second|2nd|doosr[aei]|dusr[aei])${wala} `), 2],
  [new RegExp(` (?:third|3rd|teesr[aei]|tisr[aei])${wala} `), 3],
  [new RegExp(` (?:fourth|4th|chauth[aei])${wala} `), 4],
  [new RegExp(` (?:fifth|5th|paanchv\\w+|panchv\\w+)${wala} `), 5],
  [new RegExp(` (?:last|aakhri|akhri)${wala} `), -1]
];

// "Number 2", "option two", "2 number wala" and "2 wala" name a place in the list. "Number of plates" and "2 plates" are quantities.
const plates = '(?! (?:plates?|portions?|pieces?|servings?|more|aur|of|extra) )';
const upTo = '(?:[1-9]|[12]\\d|one|two|three|four|five|six|seven|eight|nine|ten)';
const numbered = [new RegExp(` (?:the )?(?:dish |item |option |choice |wala )?(?:number|num|nambar) (${number})(?= )${plates}${wala}(?= )`), new RegExp(` (?:the )?(?:option|choice|item|dish|entry|result) (${upTo})(?= )${plates}${wala}(?= )`),
  new RegExp(` (${number}) (?:number|num|nambar)(?= )${wala}(?= )`), / ([1-9]) wal[aeiy]\w*(?= )/];
/** The place in a list a message names by its number, and the message without it. Two numbers are for the model. */
function placed(text: string) {
  const hits: number[] = [];
  for (const pattern of numbered) for (let m; (m = pattern.exec(text)) && hits.length < 3;) {
    const n = value(m[1]!);
    if (n === undefined || n > 20) break;
    hits.push(n);
    text = text.replace(m[0], ' ');
  }
  return { hits, text };
}

const hot = '(?:spicy|teekh\\w*|tikh\\w*|mirch\\w*)';
const place = '(?:restaurants?|hotel|place|jagah|dukaan)';
// Longer phrases first. Each match is taken out before single words are read.
const phrases: [string, RegExp][] = [
  ['skip', new RegExp(` (?:(?:skip|avoid|exclude|leave|not|no|not from) (?:that|this|the same|is|us) ${place}(?: again)?|(?:is|us|iss|uss|ye|wo|same) ${place}(?: (?:se|ka|ke|ki|ko|wala))* (?:nahi|nahin|mat|chhod\\w*|hata\\w*|skip)|(?:koi )?(?:aur|dusr[aei]|doosr[aei]|alag|different|another|other|some other) ${place}) `)],
  ['clear', / (?:(?:clear|empty|reset) (?:my |the )?(?:whole )?(?:cart|basket)|(?:cart|basket) (?:ko )?(?:clear|empty|khali|saaf)|remove (?:everything|all)|sab (?:kuch )?hata\w*) /],
  ['done', / (?:(?:aur )?kuch nahi|nothing (?:else|more)|thats (?:all|it)|bas(?: (?:itna|yahi|ho gaya))?(?: hi)?|im done|i am done) /],
  ['view', / (?:whats in (?:my |the )?(?:cart|basket)|(?:show|view|see|check|open)(?: me)? (?:my |the )?(?:cart|basket)|(?:my |mera )?(?:cart|basket) (?:dikha\w*|mein kya hai|me kya hai|dekh\w*)) /],
  ['checkout', / (?:(?:take|bring|get) me to (?:the )?(?:check ?out|payment)|order (?:laga|place) (?:do|de|dijiye|dena)|order laga|check ?out|(?:show|dikha\w*)(?: me)? (?:the |my )?(?:order )?preview|(?:order )?(?:ka )?preview(?: dikha\w*)?|proceed(?: (?:to|with) (?:the |my )?(?:order|check ?out))?|place (?:the |my |this )?order|order (?:now|karna hai|kar ?do|karo|kar dijiye)) /],
  ['milder', new RegExp(` (?:(?:itn[aei]|utn[aei]) ${hot} (?:nahi|nahin|mat)|less ${hot}|not (?:so|too|that) ${hot}|milder|kam ${hot}|${hot} (?:thod[aei] )?kam) `)],
  ['spicier', new RegExp(` (?:more ${hot}|spicier|hotter|(?:zyada|jyada|aur) ${hot}) `)],
  ['cheaper', / (?:cheaper|less expensive|less costly|more affordable|lower price|(?:aur |thod[aei] |kuch )*sast[aei]\w*|(?<! \d+ (?:rs |rupees? |rupaye )?se )kam (?:daam|price|paise|paiso)) /],
  ['faster', / (?:faster|quicker|sooner|(?:aur |thod[aei] )*jaldi (?:wal\w+|aane wal\w+|aaye\w*)|aur jaldi) /],
  ['previous', / (?:(?:go back to |back to )?(?:the )?(?:previous|pichh?l[aei]\w*|one before|earlier)|go back|wapas) /],
  ['more', new RegExp(` (?:(?<n>${number}) (?:more|aur|extra|zyada)(?: (?:of|plates?|portions?))*|add another(?: (?:one|plate|portion))?|another (?:plate|portion)|ek aur) `)],
  ['similar', / (?:(?:something|anything|more|others?|dish\w*) (?:similar|like (?:this|that|it))|similar(?: (?:dish\w*|options?|ones?|food))?|(?:is|us|iss)(?:ke|ki) jais[aei]|ais[aei] hi) /],
  ['different', / (?:aur kuch(?: (?:hai|dikha\w*))?|something else|anything else|something different|(?:a )?different(?: (?:dish\w*|food|one))?|(?:some |any )?other (?:foods?|cuisines?|kinds?|types?)(?: of food)?|(?:alag|dusr[aei]|doosr[aei]) (?:khana|cheez\w*)|kuch (?:aur|alag|naya)|koi (?:aur|dusr\w+|doosr\w+)|not (?:this|that)(?: one)?|(?:ye|yeh|wo)(?: wal[aei])? nahi(?: chahiye)?) /],
  ['another', / (?:(?:dusr|doosr)[aei] (?:dikha\w*|batao)|another(?: options?)?|aur (?:options?|dishes)|show(?: me)? more(?: options?| dishes| choices)?|(?:more|other) (?:options?|dishes|choices)|aur dikha\w*|next(?: one)?) /]
];

const ways: [Extract<Change, 'cheaper' | 'milder' | 'spicier' | 'faster' | 'similar'>, RegExp][] = [
  ['milder', new RegExp(` (?:(?:tone|turn|bring|dial) (?:it |down |the )*(?:heat|spice|mirch\\w*)(?: down)?|less (?:heat|spice)|(?:itn[aei]|utn[aei]) ${hot} (?:nahi|nahin|mat)|less ${hot}|milder|kam ${hot}|${hot} kam|(?:too|so|very|bahut|zyada|itn[aei]|kaafi) ${hot}(?! (?:chahiye|do|de|dikha\\w*|khana)))(?= )`)],
  ['spicier', new RegExp(` (?:more ${hot}|spicier|hotter|zyada ${hot}(?= (?:chahiye|do|de|dikha))|not ${hot} enough)(?= )`)],
  ['cheaper', / (?:cheaper|less (?:expensive|costly|pricey)|(?:aur |thod[aei] )?sast[aei]|(?:too|so|very|bahut|zyada|itn[aei]|kaafi) (?:expensive|costly|pricey|steep|mehe?ng[aei]|mahang[aei]|much money)|out of my budget)(?= )/],
  ['faster', / (?:faster|quicker|sooner|(?:too|so|very|bahut|zyada|itn[aei]|kaafi) (?:slow|long|late|der|time)|takes? too long|jaldi wal[aei])(?= )/],
  ['similar', / (?:(?:more |something |anything )?(?:like|similar to)|jais[aei])(?= )/]
];
const places: Record<string, number> = { first: 1, '1st': 1, pehla: 1, pehle: 1, pehli: 1, second: 2, '2nd': 2, doosra: 2, doosre: 2, doosri: 2, dusra: 2, dusre: 2, dusri: 2, third: 3, '3rd': 3, teesra: 3, teesre: 3, teesri: 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5, last: -1, aakhri: -1, akhri: -1 };
/** A comparison with what is on the list, or a complaint about it. place: the listed one it names. whole: nothing else was said, so it is about the list. */
export function comparison(message: string) {
  const text = ` ${clean(message)} `, found = ways.filter(([, w]) => w.test(text));
  if (found.length !== 1) return;
  const [change, pattern] = found[0]!, rest = text.replace(pattern, ' ').trim().split(' ').filter(Boolean);
  const at = rest.findIndex(w => Object.hasOwn(places, w)), place = at < 0 ? undefined : places[rest[at]!];
  const left = rest.filter((w, i) => i !== at && !filler.has(w) && !vague.has(w) && !small.has(w) && !pronoun.test(w) && !verbs.some(([, v]) => v.test(w)) && !/^(?:than|more|any|much|way|bit|these|those|all|ones?|item|options?|takes?|all|se|hai|hain|which|that)$/.test(w));
  return { change, ...(place === undefined ? {} : { place }), whole: !left.length };
}

const verbs: [string, RegExp][] = [
  ['remove', /^(?:remove|delete|hata\w*|nikal\w*|drop)$/],
  ['add', /^(?:add|daal\w*|dal|dalo|include|put|rakh\w*|lelo|lena|lunga|lungi|take|want|chahiye|chaiye|give|get|have|le|bhej\w*)$/],
  ['show', /^(?:show|dikha\w*|see|batao)$/],
  ['order', /^(?:order|buy|book|mangwa\w*|manga\w*)$/],
  ['change', /^(?:change|update|modify|edit|badal\w*|badl\w*|adjust|increase|decrease|reduce|badha\w*|ghata\w*|replace|swap|exchange)$/],
  ['set', /^(?:make|set|kar|karo|kardo|karna|karke|bana\w*|keep)$/]
];
const pronoun = /^(?:it|this|that|these|those|isko|ise|isse|isi|usi|usko|use|ye|yeh|wo|woh|iska|iski|iske|uska|uski|wahi|yahi|same)$/;
const measure = /^(?:plates?|portions?|pieces?|servings?)$/;
const quantityWord = /^(?:quantity|qty|matra)$/;
const filler = new Set(['please', 'pls', 'plz', 'ji', 'bhai', 'bhaiya', 'yaar', 'the', 'a', 'an', 'ok', 'okay', 'theek', 'thik', 'to', 'toh', 'ab', 'abhi', 'now', 'mujhe', 'mere',
  'me', 'my', 'mera', 'meri', 'for', 'in', 'from', 'mein', 'ko', 'se', 'ka', 'ke', 'ki', 'cart', 'basket', 'of', 'i', 'id', 'ill', 'will', 'would', 'like', 'lets',
  'let', 'us', 'with', 'go', 'then', 'phir', 'fir', 'one', 'wala', 'wali', 'wale', 'something', 'anything', 'kuch', 'koi', 'thoda', 'thodi', 'and', 'aur', 'also', 'bhi',
  'just', 'only', 'sirf', 'number', 'option', 'some', 'dish', 'do', 'de', 'yes', 'haan', 'han', 'yeah', 'bahut', 'zara', 'lekin', 'but', 'par', 'magar', 'dijiye', 'dena', 'hai', 'hi', 'can', 'you', 'could', 'actually', 'instead', 'them', 'inme', 'inmein', 'unme', 'unmein']);
// Words that ask for food without saying anything about it.
const vague = new Set(['nice', 'good', 'tasty', 'yummy', 'delicious', 'accha', 'acha', 'achha', 'achcha', 'mann', 'man', 'raha', 'badhiya', 'badiya', 'mast', 'food', 'khana', 'hungry', 'bhook',
  'bhookh', 'lagi', 'lag', 'rahi', 'eat', 'khane', 'khaana', 'suggest', 'recommend', 'suggestion', 'am', 'im', 'want', 'need', 'find', 'best', 'surprise', 'choose', 'decide',
  'whatever', 'dinner', 'lunch', 'breakfast', 'snack', 'meal', 'today', 'aaj', 'raat', 'what', 'should', 'kya', 'khau', 'khaun', 'whats', 'there', 'tum', 'aap', 'jo', 'really']);

export type Pick = number | 'cheapest' | 'mildest' | 'spiciest' | 'fastest';
/** another turns the page of the same search. different wants another kind of food, similar the same kind again. */
export type Change = 'milder' | 'spicier' | 'cheaper' | 'faster' | 'another' | 'different' | 'similar' | 'skip';
export type Reading = {
  /** Every word was understood, so code may act without the model. */
  whole: boolean,
  verb?: string, pick?: Pick, pronoun: boolean, quantity?: number, more: boolean, quantityWord: boolean, measured: boolean,
  change?: Change, previous: boolean, clear: boolean, view: boolean, done: boolean, checkout: boolean, vague: boolean
};

/** "#2" and "no. 2" are how a list is numbered. */
const counted = (text: string) => text.replace(/#\s*(?=\d{1,2}\b)|\bno\.\s*(?=\d{1,2}\b)/g, ' number ');
export const clean = (message: string) => respell(counted(message.normalize('NFKC').toLowerCase()).replace(/['’]/g, '')).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ');
// "do" is "two" and also the helper in "kar do" (please do it).
const helper = / (kar|karke|de|daal|dal|hata|bana|dikha|badal|nikal|laga|rakh|la|bhej|mangwa|manga|badha|ghata|le|clear|empty|khali|add|remove|delete|change|order|bhej|rehne|jaane|hone|aane|khila|suna|bata|likh|chhod|dila) do(?= )/g;

const adds = / (?:add|daal\w*|dal|dalo|put|le ?lo|lelo|pick|choose|include|take) /, someOther = / (?:something|anything|another|koi|kuch|aur|more|find|show|dikha\w*) /;
const cheapOne = '(?:cheaper|less expensive|lower priced|sast[aei]|kam (?:daam|price|paise) wal[aei])';
/** Ways of pointing at a dish of the list, at the cart or at a number, in the words the rules below know. Only the pointing changes, never what is wanted. */
function settled(message: string) {
  let text = ' ' + clean(message) + ' ';
  const put = (pattern: RegExp, to: string) => { text = text.replace(pattern, to); };
  // A thank-you in front of a request is no part of it.
  put(/^ (?:(?:thanks|thank you|thankyou|shukriya|dhanyava?a?d|great|perfect|nice|badhiya)(?: (?:genie|bhai|yaar|ji|so much|a lot))* )+(?=\S+ \S)/, ' ');
  // "What is still in the cart?", and "total?" by itself.
  if (/ whats (?:\w+ )?(?:in|inside) (?:my |the )?(?:cart|basket) | what is (?:\w+ )?in (?:my |the )?(?:cart|basket) |^ (?:total|bill|hisaab)(?: (?:kitna|kya|please|bata\w*))* $| (?:what|whatever|jo|kya) (?:\w+ ){0,4}(?:left|leave|kept|saved|have|pada|bacha|rakha)(?: \w+){0,3} (?:cart|basket) | (?:cart|basket) (?:dikha\w*|bata\w*|kholo)(?: \w+){0,4} $/.test(text) && !adds.test(text)) return ' show cart ';
  // The whole sum of what is in the cart.
  if (new RegExp(` (?:(?:show|tell|give|check|whats|what is|batao|dikhao) (?:me )?(?:the |my |mera |mere |cart ka )*(?:grand |cart |final |full )?(?:total|bill)(?: (?:cost|price|amount|bill|batao|dikhao|please))*|(?:mera |mere |cart ka |ab |the |my )*(?:total|bill|hisaab) (?:kitna|kitne|kya|dikha\\w*|batao|bata)(?: (?:hua|hai|ho gaya|bana|hoga|do))*|how much (?:does|do|is|will|would|are|did) (?:\\w+ ){0,5}?(?:(?:cost |come to |be |add up to )?(?:together|altogether|in total|all together)|total)|sab (?:kuch )?(?:mila ?ke|mila ?kar|milakar|ka) (?:total )?kitn[ae](?: (?:hua|hai|ho gaya|bana|hoga|paise|ka))*) $`).test(text)) return ' show cart ';
  put(/ (?:from|of) (?:that|the|this) (?:other|second|new) (?:kitchen|restaurant|place) | (?:doosr[aei]|dusr[aei]) (?:kitchen|restaurant|jagah|hotel) (?:ka|ki|ke|se|wal[aei]) /, ' ');
  put(/ (first|second|third|fourth|fifth|last|pehl[aei]|doosr[aei]|dusr[aei]|teesr[aei]) (?:suggestion|suggested|recommendation|result|entry|one (?:you|that you|u) (?:showed|suggested|said|listed)) /, ' $1 one ');
  if (adds.test(text) && !someOther.test(text)) {
    // "B wala cart mein daal do", "add option c": the letters of a short list are its places.
    text = text.replace(/ (?:option |number |choice )([a-e])(?: (?:wal[aei]|one))? | ([a-e]) (?:wal[aei]|option) /, (_, x, y) => ` ${['first', 'second', 'third', 'fourth', 'fifth'][(x ?? y).charCodeAt(0) - 97]} one `);
    put(/ (?:and |but )?(?:not|nahi) (?:the )?(?:other|costlier|dearer|expensive)(?: one)? | (?:doosr[aei]|dusr[aei]|mehn?g[aei]) (?:wal[aei] )?nahi /, ' ');
    put(/ (?:(?:in|un|inn|unn) )?dono (?:mein|me)(?: se)? | (?:of|out of|among|from) (?:these|those|them|the two|both)(?: two| options| dishes)? /, ' ');
    put(/ (?:whichever|whatever|the one that|the one which|jo)(?: \w+){0,4}? (?:arriv\w+|comes?|reach\w*|gets here|is)(?: (?:the|here))* (?:quickest|fastest|soonest|first|earliest|sooner|faster|quicker) | (?:whichever|jo(?: wal[aei]| dish)?)(?: (?:sabse|zyada))* (?:jaldi|pehle) (?:aa\w*|pahunch\w*|mil\w*)(?: (?:hai|ga|gi))?(?: (?:woh?|usko|use|usse|wahi))? /, ' fastest one ');
    put(/ (?:whichever|whatever|the one that|the one which|jo)(?: \w+){0,3}? (?:costs?|is)(?: the)? (?:less|least|cheaper|cheapest) | jo (?:sabse )?sast[aei] (?:hai|ho)(?: (?:woh?|usko|use|wahi))? /, ' cheapest one ');
    put(new RegExp(` (?:the |sabse )?${cheapOne} (?:one|wal[aei]|option|dish) | the ${cheapOne} `), ' cheapest one ');
  }
  // "Take it out of the cart entirely" removes it, and so does a number of none.
  put(/ take ((?:\w+ ){1,4}?)out(?: (?:of|from) (?:the |my )?(?:cart|basket))?(?= )/, ' remove $1');
  if (/ (?:zero|0|shunya|shoonya) /.test(text) && / (?:quantity|qty|matra|it|this|that|isko|ise|isk[aei]|plates?) /.test(text) && !/ (?:total|price|bill|amount|cost|daam|order|spice|mirch|sugar) /.test(text) && !/ [1-9]\d* /.test(text)) return ' remove it ';
  if (/ (?:remove|hata\w*|nikal\w*) /.test(text)) put(/ (?:entirely|completely|fully|totally|poor[aie]|pur[aie]|bilkul)(?= )/, ' ');
  // "Make it two first": first of all, not the first dish.
  put(new RegExp(` (?:but|lekin|par|magar) (?:pehle|first) `), ' lekin ');
  put(new RegExp(` (make|set|keep|change) ((?:it|that|this|the quantity|quantity)(?: to)?) (${number})( plates?| portions?)? first $`), ' $1 $2 $3$4 ');
  return text.replace(/  +/g, ' ');
}
export function read(message: string): Reading {
  let text = settled(message);
  const out: Reading = { whole: false, pronoun: false, more: false, quantityWord: false, measured: false, previous: false, clear: false, view: false, done: false, checkout: false, vague: false };
  const tags = new Set<string>();
  // "add do" and "remove do" are helpers too, except before a measure: "add do plate".
  text = text.replace(helper, (all, verb, at) => /^ (?:plates?|portions?|pieces?|servings?|aur|more|kar) /.test(text.slice(at + all.length)) ? all : ' ' + verb);
  // "Ek kam kar do" takes one away, "bas ek" is one, and "kuch bhi chalega" leaves it open.
  text = text.replace(new RegExp(` (${number})( plates?| portions?)? kam (?:karo|kardo|karna|kar) `), ' $1$2 remove ').replace(new RegExp(` bas(?= ${number} )`), '').replace(/ (kuch|koi) bhi chaleg[ai] /, ' $1 bhi ');
  // Superlatives go before phrases, so "sabse sasta" is not read as "cheaper". Plain ordinals go after them.
  const choose = (list: typeof ordinals) => list.every(([pattern, pick]) => {
    if (!pattern.test(text)) return true;
    text = text.replace(pattern, ' ');
    const first = out.pick === undefined;
    out.pick = pick;
    return first;
  });
  if (!choose(ordinals.filter(x => typeof x[1] === 'string'))) return out;
  for (const [tag, pattern] of phrases) {
    const match = pattern.exec(text);
    if (!match) continue;
    // "add 2 more" keeps its number.
    if (tag === 'more') out.quantity = match.groups?.n ? value(match.groups.n) : 1;
    tags.add(tag);
    text = text.replace(pattern, tag === 'more' && /add another/.test(match[0]) ? ' add ' : ' ');
  }
  if (!choose(ordinals.filter(x => typeof x[1] === 'number'))) return out;
  // "Make the number 2" sets a quantity. With any other verb a number of the list is that dish.
  if (!/ (?:make|set|keep) (?:it |the |my )*(?:number|num) /.test(text)) {
    const at = placed(text);
    if (at.hits.length > 1 || at.hits.length && out.pick !== undefined) return out;
    if (at.hits.length) { out.pick = at.hits[0]; text = at.text.replace(/  +/g, ' '); }
  }
  const found = new Set<string>();
  // "Make it one instead" is "make it one". With any other verb, "instead" exchanges a dish and the model reads it.
  const instead = / instead /.test(text);
  const all = text.trim().split(' ').filter(word => word && word !== 'instead');
  let vagueWords = 0;
  let unknown = 0;
  let last = '';
  all.forEach((word, i) => {
    const before = last;
    last = word;
    const amount = value(word);
    // "that one" is a pronoun, not a quantity.
    if (amount !== undefined && !(word === 'one' && (pronoun.test(before) && i === all.length - 1 && !/^(?:make|kar)$/.test(all[i - 2] ?? '') || tags.size && (!found.size || !tags.has('more') && !found.has('set'))))) {
      if (out.quantity !== undefined) unknown++;
      out.quantity = amount;
    } else if (pronoun.test(word)) out.pronoun = true;
    else if (measure.test(word)) out.measured = true;
    else if (quantityWord.test(word)) out.quantityWord = true;
    else {
      const verb = verbs.find(([, pattern]) => pattern.test(word));
      if (verb) found.add(verb[0]);
      if (vague.has(word)) vagueWords++;
      if (!verb && !vague.has(word) && !filler.has(word)) unknown++;
    }
  });
  // A real verb wins over the helper: "add karo" is add.
  out.verb = ['remove', 'order', 'add', 'change', 'set', 'show'].find(v => found.has(v));
  if (instead && (out.verb !== 'set' || out.quantity === undefined || out.pick !== undefined || tags.size)) unknown++;
  out.previous = tags.has('previous');
  for (const tag of ['clear', 'view', 'done', 'checkout'] as const) out[tag] = tags.has(tag);
  // "That's all, take me to checkout" and "bas ab order laga do" go on to the order.
  if (out.checkout) out.done = false;
  const changes = (['skip', 'milder', 'spicier', 'cheaper', 'faster', 'similar', 'different', 'another'] as const).filter(tag => tags.has(tag));
  out.change = changes[0];
  out.more = tags.has('more');
  // "ek aur dikhao" asks to see another dish, not to add one.
  if (out.more && found.has('show')) { out.more = false; out.quantity = undefined; out.change ??= 'another'; }
  const act = tags.size || out.pick !== undefined || out.quantity !== undefined || out.pronoun || out.quantityWord || found.has('remove') || found.has('change');
  const opened = /^ ?(?:something|anything|kuch|koi)\b/.test(' ' + clean(message)) || vagueWords > 0;
  out.vague = !unknown && !act && opened && !/\b(?:cart|basket)\b/.test(clean(message));
  // Without an act, only a vague request or a lone "order" was understood. A lone "ok" or "hi" was not.
  // "The first one?" asks about a dish, and "order for two" is about people. Neither names a change to make.
  const unsure = /\?\s*$/.test(message) && !/^(?:can|could|will|would) you /.test(clean(message)) && !changes.length && !out.view && !out.vague
    || new RegExp(` for ${number} `).test(` ${clean(message)} `);
  out.whole = !unknown && !unsure && (changes.length < 2 || changes[0] === 'skip') && (!!act && !vagueWords || out.vague || found.has('order') && !vagueWords);
  return out;
}

// Small words and small talk that no menu means: "sasta sa", "I am in a hurry", "which would you pick and why".
const small = new Set(`sa si which pick why kyun kyu kyon how who its it is are was were has had been be that so too very little bit really bahut ekdum zara cheez cheezein type
  khani khati khata mila milega milegi milta chalega chalegi ho hona hoon hain main mai hum raha rahi rahe man mann dil dono teeno jagah upar neeche garma garam thanda thandi chatpata masaledar mehnga mehenga mehnge mahanga na aa aaye jaye
  kitna kitne kitni aadhe adhe aadha adha ghante ghanta minute minutes min hour hours paise paisa rupaye rupees
  jaisa jaisi jaise hurry rush quickly soon asap turant jaldi raining rain rainy barish weather gets here above filling`.split(/\s+/));
/** Words about the conversation or about a ranking. No dish on the menus is called that, which a test checks against the dataset. */
export const talk = new Set(`option options choice choices suggestion suggestions idea ideas recommendation recommendations pick picks result results list lists compare comparing comparison difference versus vs
  range particular marked samajh tu bata har bande bandon jana per head heads liye prati vyakti total kul our their person each optimize
  jagah logo logon log different kinds kind types type sorts variety varieties alag tarah aakar size sizes same khas cuisines beech beach between vasool hatke hisaab hisab aadat habits usual usually based choice decide mind highly well rating ratings dekh dono combine combined milakar mix waiting wait worth longer
  cheapest fastest quickest highest lowest rated price prices priced available availability tonight evening any more few couple have sabse fine`.split(/\s+/));
/** The words of a dish without those. */
export const foodOnly = (dish: string) => { const all = dish.trim().split(/\s+/), left = all.filter(w => !talk.has(w.toLowerCase())); return left.length === all.length ? dish : left.some(w => !vague.has(w.toLowerCase())) ? left.join(' ') : ''; };
const contentWords = (text: string) => text.trim().split(' ').filter(word => word && value(word) === undefined && !filler.has(word) && !vague.has(word) && !small.has(word) && !pronoun.test(word) && !measure.test(word) &&
  !quantityWord.test(word) && !verbs.some(([, pattern]) => pattern.test(word)));
/** The words of a message that are no wish, helper, number, limit or talk. */
export const unread = (message: string) => contentWords(' ' + digits(clean(message)).replace(/\b(?:under|below|within|less than|upto|up to|max) (?:rs )?\d+\b|\b\d+(?: rup\w*| rs)? (?:min\w*|tak|mein|me|se|ke)\b/g, ' ').replace(/ +/g, ' ') + ' ').filter(w => !talk.has(w));
/** Whether a message holds any word or bare number beyond wishes, helpers and limits. The weather is a subject of its own. */
export function content(message: string) {
  const text = ' ' + digits(clean(message)).replace(/\b\d+(?: rup\w*| rs)? (?:min\w*|tak|mein|me|se|ke)\b/g, ' ').replace(/\bhalk[aei] phulk[aei]\b/g, '')
    // Asking Genie who it is or how it is doing is ordinary talk.
    .replace(/\b(?:tum|aap) (?:kaun|kais[aei]) (?:ho|hain|hai)\b|\bkya (?:kya )?kar sakt[ei] (?:ho|hain)\b|\bkya haal(?: chaal)? hai\b/g, '') + ' ';
  return / (?:rain\w*|barish|weather) |\d/.test(text) || contentWords(text).some(w => !['sabse', 'zyada', 'kam', 'andar', 'nahi', 'mat'].includes(w));
}
/** The words of a food request that name the food: "I want prawn curry" gives "prawn curry". Empty when unsure. */
export function foodWords(message: string) {
  const text = ' ' + digits(clean(message)).replace(/\bhalk[aei] phulk[aei]\b/g, '') + ' ';
  // Limits and exclusions need their own fields, so such messages are not reduced to words.
  if (/ (?:no|not|without|dont|nahi|nahin|mat|bina|under|below|within|less|allergic|allergy|free|than|se kam) /.test(text) || /\d/.test(text)) return '';
  const all = contentWords(text), left = all.filter(w => !talk.has(w));
  return left.length && all.length < 5 ? left.join(' ') : '';
}

/** The one food a longer message names, with its limits set aside: "egg fried rice under 300, I am allergic to egg" gives
 * "egg fried rice". Empty when no part, or more than one, reads as food. Only a search can tell whether it exists. */
export function namedFood(message: string) {
  const clauses = plain(message).replace(/(?<=\d),(?=\d)/g, '').split(/[,.;!?\n]+|\s(?:but|lekin)\s|\s(?=(?:i am|im)\s)/);
  const found = clauses.map(clause => clause.replace(/\s(?:without|bina|no|not)\s.*$/, '').split(/\s(?:with|for|within|under|below|around|about|upto|up to|less than|(?:that|which) (?=arriv|come|cost|is|are|has|have)|in|rated)\s|\s(?=(?:₹|rs\.? ?)?\d+ ?(?:rs|rupees?|min\w*|tak|se kam|ke andar)\b)/)
    .map(part => foodWords(part.replace(/^\s*(?:₹|rs\.? ?)?\d+ ?(?:rs|rup\w*|min\w*)? ?(?:tak|se (?:kam|zyada|neeche|niche|upar)|ke (?:andar|under)|mein|me)\b(?: (?:ka|ki|ke|mein|me|nahi)\b)*/, ' ').replace(/\b(\d{1,2}) (?=[a-z])/, ' ').replace(/\b(?:hey|hi|hello|looking|craving|light|healthy|vegetarian|vegan|jain|quick|cheap|tasty|fresh|spicy|mild|hot|teekh[aei]|sast[aei])\b/g, ' '))).find(Boolean)).filter(Boolean);
  // "Veg food" names a diet, which has its own field. "Veg biryani" names a dish.
  return found.length === 1 && found[0] !== 'veg' ? found[0]! : '';
}

function value(word: string) {
  const n = /^\d{1,4}$/.test(word) ? Number(word) : Object.hasOwn(counts, word) ? counts[word] : undefined;
  return n || undefined;
}

/** A change to the quantity that names no number, such as "Haan, lekin quantity badlo". */
export function missesQuantity(message: string) {
  const text = clean(message);
  // Nobody can have minus two plates. "200-350" is a range.
  if (/(?:^|\s)(?:[-−–]\s?|minus )\d{1,2}\b(?!\s*(?:min|rs|rup))/i.test(message) && / (?:quantity|qty|plates?|set|make|add|kar\w*) /.test(` ${text} `) && !/ (?:price|daam|rate|total|bill) /.test(` ${text} `)) return true;
  // "Make it to" may be "two". It is asked and not taken for it.
  if (/^(?:please )?(?:make|do|set|keep|kar) (?:it|this|that|isko|ise) (?:to|too|tu|for|fore|won|ate)(?: (?:bhai|yaar|please|genie|ji))*$/.test(text)) return true;
  const words = text.replace(helper, ' $1').split(' ');
  return words.some(w => quantityWord.test(w)) && words.some(w => /^(?:change|update|modify|edit|adjust|badal\w*|badl\w*|increase|decrease|reduce|badha\w*|ghata\w*|kam|zyada|jyada|less|more|different|alag)$/.test(w))
    && !namesNumber(message);
}

const most: [Order, string][] = [['lowest_price', '(?:cheapest|least expensive|lowest priced?|sabse (?:sast[aei]\\w*|kam (?:daam|price|paise)\\w*))'],
  ['fastest', '(?:fastest|quickest|soonest|sabse (?:jaldi|tez|fast))'], ['highest_rated', '(?:(?:highest|best|top) rat(?:ed|ings?)|sabse acch?[aei] rating\\w*|(?:highly|well) rated|acch?[aei] ratings? (?:ko|pehle|zaroori|matters?)|(?:by|on|based on|ke) (?:\\w+ )?ratings?|rating (?:se|ke hisaab se|ke hisab se|dekh ?kar|wise)|worth (?:the wait|waiting)(?: \\w+){0,3})'], ['best_value', `(?:price (?:ke|k) hisaa?b se|(?:cheap|affordable|sast[aei]) (?:bhi )?(?:ho )?(?:but|and|aur|lekin|par) (?:still )?(?:good|nice|tasty|acch?[aei]|badhiya|mast)(?: (?:bhi|ho|quality|one))*|(?:good|great|decent) (?:food )?(?:for|at) (?:the|a|its) (?:low |good |fair )?price|(?:best |good |great |proper |full |max(?:imum)? |real )*(?:value(?: for (?:the |my )?(?:money|price|paise|rupee))?(?= )(?! (?:your|the|my))|bang for (?:the |my )?buck)|(?:full |poora )?paisa (?:wasool|vasool|vasul|wasul)|worth (?:the |my |every )?(?:money|price|rupee|paisa)|paise? (?:ki|ke) (?:poori |sahi )?(?:keemat|vasooli))`]];
/** The one thing the person wants the very best of, and how many: "the two cheapest", "top 3 fastest", "sabse sasti do". */
export function ranking(message: string): { order: Order, count?: number } | undefined {
  const text = (' ' + digits(clean(message)) + ' ').replace(helper, ' $1')
    // "Don't optimise for the cheapest" turns that order down.
    .replace(/ (?:dont|do not|not|isnt|rather than|instead of|forget) (?:\w+ ){0,4}(?:cheapest|lowest priced?|fastest|quickest)(?= )/g, ' ');
  let said = most.filter(([, words]) => new RegExp(` ${words} `).test(text));
  // "Good value rather than just the cheapest" names the cheapest to turn it down.
  if (said.length > 1 && said.some(([order]) => order === 'best_value')) said = said.filter(([order]) => order === 'best_value');
  if (said.length !== 1) return;
  const [order, words] = said[0]!;
  const m = new RegExp(` (${number}) (?:of )?(?:the |my )?${words} | ${words} (?:wal[aei] )?(${number})(?! ${unit} | ?\\d) `).exec(text);
  const count = m ? value((m[1] ?? m[2])!) : undefined;
  return { order, ...(count && count > 1 && count <= 5 ? { count } : {}) };
}
/** The person wants to see how dishes differ. */
export const comparing = (message: string) => / (?:compare|comparing|comparison|difference|differ|versus|vs|fark|tulna) /.test(' ' + clean(message) + ' ');

/** A number that can be a quantity. Prices and minutes do not count. */
export function namesNumber(message: string) {
  const text = placed(' ' + digits(clean(message)) + ' ').text.replace(helper, ' $1')
    // "For two" says how many people eat, not how many plates.
    .replace(new RegExp(` for ${number}(?: (?:people|persons?|of us))? | ${number} (?:people|persons?|log|logo|logon)(?: (?:ke|k) liye)? `, 'g'), ' ')
    .replace(/ (?:under|below|within|upto|up to|max|budget|rs|inr) \d+ /g, ' ').replace(/ \d+ (?:min\w*|km|rs|rup\w*|tak|se (?:kam|zyada|upar|neeche|niche)|ke (?:andar|neeche|under)) | \d{3,} (?:mein|me) /g, ' ');
  return / (?:double|dugna|both|dono|half|pair) /.test(text) || text.split(' ').some(w => value(w) !== undefined);
}

/** Whether the person said this many. A model may not pick a number of plates: not from "minus 100", and not out of nothing. have: what the cart holds of it. */
export function saysQuantity(message: string, quantity: number, have = 0) {
  if (!namesNumber(message)) return false;
  const text = ` ${digits(clean(message))} `.replace(helper, ' $1'), said = text.split(' ').map(w => value(w)).filter((n): n is number => n !== undefined);
  if (/ (?:both|dono|double|dugna|pair|couple|twice) /.test(text)) said.push(2);
  if (/ (?:dozen|darjan) /.test(text)) said.push(12);
  if (/ (?:half|aadh[aei]) /.test(text) && have > 1) said.push(have / 2);
  return said.some(n => n === quantity || have > 0 && (have + n === quantity || have - n === quantity || have * n === quantity));
}
/** Words that make a sentence and not the name of a dish: "kya khaun tu bata", "a kitchen rated at least 4". "Fish and chips" is a name. */
export const sentence = (dish: string) => { const all = clean(dish).split(' '), plain = all.filter(w => !['and', 'with', 'aur', 'ka', 'ki', 'ke'].includes(w) && (w.length < 2 || !unread(w).length)); return plain.length > 1 || plain.length > 0 && all.length > 3; };

const unit = '(?:plates?|portions?|pieces?|servings?|dish\\w*|items?|min\\w*|hours?|days?|km|rs|rupees?|each|or|to)';
/** How many people the food is for: "for two", "4 logo ke liye". Undefined when it does not say, or says one. */
export function people(message: string) {
  const text = ' ' + clean(message) + ' ';
  const said = new RegExp(` (?:for|feed(?:ing)?|serves?|(?:family|party|group|table) (?:of|for)|hum|we are|(?:split |shared? )?between) (${number})(?! ${unit} ) | (${number}) (?:people|persons?|pax|log|logo|logon|bande|bando|jan[aeo]|bandon|vyakti|vyaktiyon|friends|guests|adults|of us) `).exec(text);
  // "Me and two friends" are three.
  const beside = new RegExp(` (?:me|i|myself|main|mai) (?:and|aur|with|plus) (?:my |mere )?(${number}) `).exec(text);
  const pair = / (?:me|i|main|mai) (?:and|aur|plus) (?:my |meri |mera |mere )?(parents|\w+) /.exec(text)?.[1] ?? / (?:my|meri|mera|mere) (\w+) (?:and|aur|plus) (?:me|i|main|mai) /.exec(text)?.[1];
  const together = pair && (/^(?:parents|mummy papa)$/.test(pair) ? 3 : /^(?:wife|husband|partner|friend|girlfriend|boyfriend|fiancee?|brother|sister|bro|sis|mom|mum|dad|mother|father|roommate|flatmate|colleague|son|daughter|biwi|pati|patni|dost|bhai|behen|didi|maa|mummy|papa|beta|beti|date)$/.test(pair) ? 2 : undefined);
  const n = beside ? value(beside[1]!)! + 1 : said ? value(said[1] ?? said[2]!) : together ?? (/ (?:hum dono|both of us|us two|the two of us) /.test(text) ? 2 : undefined);
  return n && n > 1 && n <= 20 ? n : undefined;
}

const ordering = / (?:order|buy|book|check ?out|preview|proceed|purchase|mangwa\w*|manga(?:o|na|ni|do)|bill|payment) /;
const unwanted = / (?:dont|do not|not|mat|nahi|nahin|without|never) (?:\w+ )?(?:order|buy|book|check ?out)| (?:order|buy|book|check ?out|mangwa\w*) (?:\w+ )?(?:mat|nahi|nahin|na) | order (?:\w+ )?(?:baad (?:mein|me)|rehne|jaane) | baad (?:mein|me) order | order (?:place )?(?:ho (?:gaya|gya|chuka)|hua|kaha|kahan|kidhar|kab) /;
/** "Make it one, but don't order yet." */
export const holdsBack = (message: string) => unwanted.test(' ' + clean(message) + ' ') || / (?:wait|ruko|ruk ja\w*|later|baad (?:mein|me)|not yet|abhi (?:nahi|mat)) /.test(' ' + clean(message) + ' ');
/** The user wants to check out, not only to change the cart. */
export function wantsOrder(message: string) {
  const text = ' ' + clean(message) + ' ';
  if (unwanted.test(text)) return false;
  // "Where is my order" is about an order, not a request for one.
  return ordering.test(text.replace(/ (?:my|mera|mere|the|last|previous|pichl[aei]) order(?: (?:ka|ki|ke|kahan|status|where|is|was))? /g, ' ')) || / (?:my|the|this|mera) order (?:now|kar\w*|please) $| place (?:my|the|this) order /.test(text);
}

const joined = / (?:and|aur|then|phir|fir|plus|also|instead|saath|or|ya|but|lekin|replace|swap|except|hata ke|remove|swap) /;
/** One request only, so nothing is lost when code answers after the first tool result. */
export const single = (message: string) => !joined.test((' ' + clean(message) + ' ').replace(/ (?:and|aur|then|phir) (?:then )?(?:place |please )?(?:order|check ?out|preview|buy)(?: (?:it|karo|kar ?do|this|that|now|please))* $/, ' '))
  && !/[,;&+]\s*\S+.*\b(?:add|remove|order|show|make)\b/i.test(message);

/** A question that needs an answer in words, not only a list. */
export const wantsAnswer = (message: string) => / (?:why|how|which|compare|comparison|difference|better|best|healthy|healthier|healthiest|explain|tell|versus|vs|kyun|kyu|kaise|kaunsa|kaunsi|konsa|konsi|behtar|enough|is it|does it|recommend\w*) /.test(' ' + clean(message) + ' ');

const which = '(?:which|kaun\\w*|kons[aei])';
/** The person leaves the choice to Genie: "which would you pick and why". A list alone does not answer that. */
export const asksChoice = (message: string) => new RegExp([
  `${which} (?:\\w+ ){0,6}?(?:(?:would|do|should|shall) (?:you|i|we)|(?:you|i|we) (?:would|should)) (?:\\w+ )?(?:pick|choose|get|order|have|eat|recommend|suggest|go|take|buy|try|prefer)`,
  `${which} (?:\\w+ ){0,4}?(?:is|would be) (?:the |your )?best(?: \\w+){0,4}? (?:why|kyun?)`, 'what (?:do|would) you (?:\\w+ )?(?:recommend|suggest|pick|choose)', '(?:pick|choose|select|decide) (?:one|something|an? \\w+(?: \\w+)?) for (?:me|us)', '(?:pick|choose|select) (?:one|an?) (?:\\w+ ){1,8}?(?:why|kyun?)',
  `${which} (?:\\w+ ){0,3}?(?:loon|lun|lu|lena|khaun|khau|mangaun|mangau|chunu|chunun|loge|chunoge)`].map(p => ` ${p} `).join('|')).test(` ${clean(message)} `);

const words = / (?:hai|hain|hoon|karo|kardo|kar|karna|dikha\w*|mujhe|nahi|nahin|haan|chahiye|chaiye|wal[aei]|pehl[aei]\w*|dusr[aei]|doosr[aei]|teekh\w*|tikh\w*|kuch|koi|aur|mein|isko|usko|kya|kaun\w*|kahan|kitn\w*|lekin|mat|bhi|sast[aei]|jaldi|hata\w*|daal\w*|dalo|badl\w*|badal\w*|acch?a|bhook\w*|khana|mera|meri|thod[aei]|zyada|sirf|abhi|bas|teen|chaar|paanch|yeh?|woh?|se kam|ke andar|manga\w*|mangwa\w*|moongfali|batao|theek|ji|ek|ruko|chhod\w*|de|laga|lagi|bhej\w*|kab|tak|a+yeg\w*|badha\w*|ghata\w*|gaya|raha|rahi|rahe|hua|kyun|kyu|hum|tum\w*|wapas|rehne|is(?:me|se|ka|ki|ke)|us(?:me|se|ka|ki|ke)|ise|mileg\w*|chaleg\w*|bina|sabse|itna|paise|rupaye|yaar|zara|jagah|se|ke) /g;
const english = / (?:the|is|are|my|please|show|find|add|make|what|where|want|give|remove|order|cancel|something|with|without|under|for|cheaper|another|how|can|less|more|first|second|it|and|quantity|surprise) /g;
/** Undefined when the message fits either language, such as "2" or "ok". The conversation then keeps its language. */
export function language(message: string): 'en' | 'hi' | undefined {
  if (/\p{Script=Devanagari}/u.test(message)) return 'hi';
  // Doubled spaces let neighbouring words both match.
  const text = ' ' + clean(message).replaceAll(' ', '  ') + ' ';
  const hi = text.match(words)?.length ?? 0;
  const en = text.match(english)?.length ?? 0;
  return hi && hi * 2 >= en ? 'hi' : en ? 'en' : undefined;
}

export type OrderRequest = 'cancel' | 'cancel_question' | 'track' | undefined;
const cancels = / (?:cancel\w*|cancle\w*|radd) /;
/** What the user wants done with an order that already exists. */
export function aboutOrder(message: string): OrderRequest {
  // Several orders are asked about like one: "where are my orders", "mere orders kahan hain".
  const text = (' ' + clean(message) + ' ').replace(/ (?:active |running |open |current |live )?orders (?:are |hain |hai )?/g, ' order ').replace(/ where are /g, ' where is ').replace(/ mere order /g, ' mera order ');
  if (cancels.test(text)) {
    if (/ (?:dont|do not|not|mat|nahi|nahin|never|without) (?:\w+ )?cancel\w* | cancel\w* (?:mat|nahi|nahin|na) /.test(text)) return undefined;
    if (/ (?:can i|could i|how (?:do|can|to)|is it possible|kya (?:main|mai|mein)|if i|when (?:am|can|may|do|is)|kab tak|kab|until when|allowed|policy|sakt[aei]|charges?|fees?) /.test(text)) return 'cancel_question';
    return 'cancel';
  }
  // In the plural it is never the order that is being put together. "Show my order" may be that one.
  if (/ (?:(?:show|list|see|check)(?: me)?(?: all)? (?:of )?my|my|mere|meri|sab|sare|saare|what|which) (?:active |running |open |current |live |all )?orders(?! (?:again|from|with|under))| orders (?:dikha\w*|batao|do i have|have i) /.test(' ' + clean(message) + ' ')) return 'track';
  if (/ (?:order (?:\w+ )?ka (?:status|update)|(?:is|are) (?:it|my food|the food|my order|the order) (?:cooking|ready|cooked|being \w+|on (?:its|the) way|out for delivery)(?: \w+)?|(?:order|khana|woh?|food) (?:order |khana )?(?:abhi )?(?:pak|ban) (?:raha|rahi|gaya|gayi)|(?:order|khana) (?:ready|taiyar|tayyar)|track\w*|how (?:far|long|much longer|soon)(?: \w+){0,3} (?:my|the|our) (?:order|food|delivery|meal)|(?:my|the|our) (?:order|food|delivery) (?:is |ka |kab )?(?:late|delayed|coming|reached|arrived|pahunch\w*)|(?:order|khana|food|delivery) (?:ab )?(?:kahan|kidhar|kaha|kab)(?: tak)?(?: \w+)? (?:pahunch\w*|aay\w*|ayeg\w*)|(?:any )?update on (?:my|the) (?:order|food|delivery)|kitni der (?:mein|me|aur|lagegi)(?: \w+){0,3} (?:order|khana|food)|order (?:ka )?status|status of|(?:wheres?|kahan|kidhar|kaha)(?: is| hai| tak)?(?: my| the| mera| mere)? (?:order|food|khana)|(?:my|mera|the) (?:order|food|khana) (?:where|kahan|kidhar|kaha|kab)|when will (?:my|the|it) (?:order |food )?(?:arrive|reach|come|be here)|(?:order|khana) kab (?:aayega|aaega|ayega|milega|tak)|(?:order|khana) (?:kaha|kahan|kidhar)(?! se )|order (?:place )?(?:ho (?:gaya|gya|chuka)|hua)) /.test(text)) return 'track';
  return undefined;
}

/** Asks for the order itself: "order kar do", "place the order", "order it now". The words "the order" alone are an answer about a limit. */
export const commandsOrder = (message: string) => wantsOrder(message) && / (?:(?:order|buy|book|place) (?:it|this|that|these|now|please|abhi|kar\w*|place|de|do|laga\w*|bhej\w*)|(?:isko|ise|yeh?|abhi|ab|now|just|please|lets|to) (?:order|buy|book)|place (?:the |my |this |an )?order|check ?out|proceed|mangwa\w*|manga(?:o|na|ni|do)|(?:show|dikha\w*) (?:me )?(?:the )?preview|preview dikha\w*) /.test(` ${clean(message)} `);

const share = / (?:each|per (?:dish|plate|item|person|piece|portion)|apiece|har (?:ek|dish|plate|item)|ek (?:dish|plate|item) (?:ka|ke|ki)|(?:one|single) (?:dish|plate|item)|per head|dish) /;
/** Straight after an amount, these words say it is for one dish: "300 a plate", "300 for each item". */
const portion = '(?:plate|dish|item|piece|portion|serving)';
export const perDish = `(?:/ ?(?:${portion}|person|head)|(?:for )?(?:an?|one|a single|one single|each|every|per) ${portion}|per (?:person|head)|(?:for )?each|apiece|har (?:ek|${portion})|(?:ki |ka )?(?:ek|prati) ${portion})s?\\b`;
/** An answer that says nothing but "one", "per plate", "har dish ki". */
const alone = new RegExp(`^(?: (?:its|it|is|just|only|sirf|bas|for|the|an?|limit|price|ki|ke|ka|k|liye|hai|one|ek|single|each|every|per|har|individual\\w*|alag|yes|haan|ji|please|${portion}s?))+ $`);
const amountEach = new RegExp(` \\d+(?: \\d{1,2})?(?: (?:rs|rupees?|rupaye|inr))? ${perDish}`);
const whole = / (?:total|altogether|in all|overall|whole|entire|full order|for the order|pura|poora|pure|poore|sab (?:mila\w*|ka)|kul|everything|sabka) /;
/** "… and put two of it in", "… aur do plate daal do": how many of the dish that is still to be found. */
export function manyOfIt(message: string): number | undefined {
  const said = / (?:and|aur|phir|then) (?:\w+ ){0,3}?([2-9]|1\d|two|three|four|five|six|do|teen|char|chaar|paanch|panch) (?:(?:of )(?:it|them|those|that|these)|plates?|portions?|pieces?) /.exec(` ${clean(message)} `)?.[1];
  return said === undefined ? undefined : value(said);
}
/** One dish is described with its price, and then several of that same dish are asked for. */
export const oneOfMany = (message: string) => / (?:an?|ek|one) (?!(?:meal|dinner|lunch|breakfast|order|cart|plate|total|budget|limit)\b)(?:[a-z]+ ){1,5}?(?:(?:under|below|within|upto|up to|less than|for|max) \d{2,6}|\d{2,6} (?:tak|ke andar|se kam|ka|wal[aei])) (?:\w+ ){0,3}?(?:and|aur|phir|then) (?:\w+ ){0,3}?(?:[2-9]|1\d|two|three|four|five|six|do|teen|char|chaar|paanch|panch) (?:(?:of )?(?:it|them|those|that|these)|plates?|portions?|pieces?) /.test(` ${clean(message)} `);

/** Whether a spending limit covers one dish or the whole order. Undefined when the user did not say.
 * "Order something under 300" does not say. As an answer to our question, "the order" does. */
export function limitScope(message: string, answer = false): 'dish' | 'order' | undefined {
  const text = ' ' + clean(message) + ' ';
  if (answer && commandsOrder(message)) return;
  return whole.test(text) || answer && / (?:order|full|cart|basket|combined|together|sab|saara|sara) /.test(text) ? 'order'
    : share.test(text) || amountEach.test(text) || answer && alone.test(text) && / (?:an?|each|every|per|single|one|ek|har|dish|plate|item|individual\w*|alag) /.test(text) ? 'dish' : undefined;
}
