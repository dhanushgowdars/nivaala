import { includesWords, wantsSweet, words } from '../commerce/text.js';
import type { Order } from './choice.js';
import { plain, respell } from './spelling.js';
import type { ConversationState } from './types.js';
import { clean, foodOnly, ranking } from './understand.js';

// A model fills in limits nobody asked for: a price, a time, a rating. As a filter such a guess hides food without a word.
// So a number only limits a search when the person said that number, now or earlier for this order. Other guesses may
// decide what comes first, never what is left out. Diet and allergens are not judged here: extra care there is kept.

/** Time and rating limits the person gave, veg food they asked for, and an amount that is no strict limit ("around 200"). They last until the order is placed. */
export type Wishes = { minutes?: number, rating?: number, price?: number, diet?: 'veg' };
type Args = Record<string, any>;

const values: Record<string, number> = { ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90, das: 10, pandrah: 15, bees: 20, tees: 30, chalis: 40, pachas: 50 };
const count = `(\\d{1,3}|${Object.keys(values).join('|')})(?: (five))?`;
const minutes = (text: string) => text
  .replace(/ (?:half an hour|half hour|aadh[aei] ghant[aei]|adh[aei] ghant[aei]) /g, ' 30 minutes ').replace(/ paune? ghant[aei] /g, ' 45 minutes ').replace(/ (?:dedh ghant[aei]|one and a half hours?|1 5 hours?) /g, ' 90 minutes ')
  .replace(/ (?:an|one|1|ek) (?:hour|ghant[aei]) /g, ' 60 minutes ').replace(/ (?:two|2|do) (?:hours|ghant[aei]) /g, ' 120 minutes ');
const spaced = (message: string) => ' ' + clean(message) + ' ';

/** "Will it arrive in 20 minutes?" and "kitna time lagega" ask about food already named. They set no deadline. */
const asking = (text: string) => /^ (?:(?:so|and|but|ok|okay|hey|genie|acch?a|to|toh) )*(?:will|would|does|do|did|is|are|can|could) (?:it(?! be possible)|this|that|they|these|those|the|my|our) /.test(text)
  || / (?:how (?:long|soon|fast|much time|many min\w*)|when (?:will|does|can|is)|kitn[aei] (?:time|der|samay|min\w*)|kab) /.test(text)
  || / (?:yeh?|woh?|order|delivery|pehl[aei]\w*|d(?:oo|u)sr[aei]\w*) /.test(text) && / \w*(?:eg[aei]|sakt[aei]) (?:hai |kya |na )*$/.test(text);
const wanting = / (?:want|need|get|give|like|bring|send|find|show|deliver\w*|arriv\w*|order|food|chahiye|chaiye|mangwa\w*|manga\w*|bhej\w*|khana|mil\w*) /;
const elsewhere = / (?:leav\w*|meeting|class|train|flight|bus|movie|match|exam|shift|nikal\w*|ghar|jaa?na|remind\w*|ask|tell|call|wait) /;
/** "I will be home in 40 minutes" is about the person's day, "order it in 20 minutes" about a later moment, "it came in 20 minutes" about the past. */
const otherwise = (text: string, before: string, after: string) => {
  const plain = text.replace(/ (?:(?:want|need|have|got) to|get (?:home|back|out|there)) /g, ' ');
  return / (?:took|arrived|reached|came|last time|yesterday) | order (?:it|this|that|them) /.test(text) || / (?:not|never|nahi) (?:in )?$/.test(before)
    || !wanting.test(plain) && (elsewhere.test(plain) || / (?:i|im|ill|ive|we|well|main|mai|hum) /.test(before) || /^ (?:i|im|ill|we|well) /.test(after));
};
/** The parts between commas of every sentence, and whether they belong to a question about the time. "20 minutes, max" is one part. */
const parts = (message: string) => message.split(/[.!?;\n]+(?=\s|$)/).flatMap(sentence => sentence.split(/,(?=\s)(?!\s*(?:max\w*|tops|at (?:the )?most|or less)\b)/)
  .map(part => ({ part, asks: asking(spaced(part)) || asking(spaced(sentence)) && !wanting.test(spaced(part)) })));

/** Every duration in the message, and whether its wording makes it a limit. */
const durations = (message: string) => parts(message).flatMap(({ part, asks }) => {
  const text = minutes(spaced(part));
  return [...text.matchAll(new RegExp(` ${count} ?(?:min|mins|minutes?|minat) `, 'g'))].map(m => {
    const before = text.slice(0, m.index + 1), after = text.slice(m.index + m[0].length - 1);
    const longer = !/^ se zyada (?:nahi|na|mat) /.test(after) && (/ (?:over|above|after|least|since|(?<!no |not )more than|been|waiting|waited)(?: \w+)? $/.test(before) || /^ (?:ago|se zyada|se jyada|or more|baad) /.test(after));
    const limit = !longer && (/ (?:within|under|below|(?<!not )(?<!no )less than|max|maximum|limit|deadline|at (?:the )?most|up ?to|by|not? (?:more|longer|later) than)(?: the next)? $| zyada se zyada $| (?:within|under|below|max|maximum|limit|up ?to) (?:rs )?\d+ (?:rs |rupees? |rupaye )?(?:and|aur) $/.test(before) || /^ (?:se zyada (?:nahi|na|mat)|tak|ke (?:andar|under|bhitar|bheetar)|se kam|se pehle|max|maximum|(?:ka |ki )?(?:limit|deadline)|tops|at (?:the )?(?:most|max)|or (?:less|under|faster)|delivery|(?:mein|me) (?:chahiye|aa\w*|pahunch\w*|mil\w*|de do|la do)) /.test(after)
      || (/ in (?:the next )?(?:\d+ (?:to )?)?$/.test(before) || /^ (?:mein|me|main|mai) (?!nahi|mat)/.test(after)) && !otherwise(text, before, after));
    // "Under 30 minutes" is less than 30, as "under ₹300" is less than 300. "Within 30" may be 30.
    const strict = / (?:under|below|less than|faster than|sooner than)(?: the next)? $/.test(before) || /^ (?:se kam|se pehle) /.test(after);
    return { value: (values[m[1]!] ?? Number(m[1])) + (m[2] ? 5 : 0) - (limit && !asks && strict ? 1 : 0), longer, asks, limit: limit && !asks };
  });
});
const stars = (message: string) => {
  const text = message.normalize('NFKC').toLowerCase();
  const said = /\b(?:rated|ratings?|stars?)(?: (?:is|of|at least|above|over|minimum|min|more than|from|kam se kam|should be|ho))* ([1-5](?:\.\d)?)(?![\d.]*\s*(?:rs|₹|min))|\b([1-5](?:\.\d)?) ?(?:\+|plus|and above|or more|or higher|or above|(?:ya|se) (?:upar|zyada|jyada|adhik))? ?(?:(?:ki |wal[aei] |kitchen |restaurant |dish )*)(?:-? ?stars?|ratings?|rated)\b/.exec(text);
  return said ? Number(said[1] ?? said[2]) : undefined;
};

/** Words for meat, fish and egg. A test compares them with the names in the dataset. */
export const meat = / (?:non ?veg\w*|chicken|murg\w*|mutton|lamb|gosht|keema|kheema|meat|beef|pork|bacon|pepperoni|fish|machh?li|prawns?|shrimps?|jhinga|crab|seafood|eggs?|anda|ande|omelet\w*|rogan josh) /;
/** Reads time and rating limits from the person's words. Only their words change or end one. */
export function heard(old: Wishes | undefined, message: string): Wishes | undefined {
  const next = { ...old };
  const text = spaced(message);
  const time = durations(message).filter(d => d.limit).map(d => d.value);
  if (time.length) next.minutes = Math.min(...time);
  else if (/ (?:no (?:rush|hurry|time limit)|not in a (?:rush|hurry)|(?:any|take your) time|whenever|(?:koi )?jaldi nahi\w*|time (?:does ?nt|does not|is not|is ?nt) (?:matter|important|an issue|a problem)|(?:does ?nt|does not) matter (?:how long|when)|ignore the time|forget the time|time (?:ki|ka|se) (?:koi )?(?:limit|dikkat|chinta|tension|fikar|parwah|farak|fark) (?:nahi|mat)|time koi bhi|aaram se|der (?:ho|hogi|lage)\w*(?: jaye)?(?: to| toh)? chaleg[ai]) /.test(text)) delete next.minutes;
  const rating = stars(message);
  if (rating !== undefined) next.rating = rating;
  else if (/ (?:any rating|no rating limit|ratings? (?:does ?nt|does not|do not|dont) matter|ignore the ratings?|rating (?:se |ki |ka )?(?:koi )?(?:farak|fark|chinta|limit|matlab) (?:nahi|mat)|rating koi bhi) /.test(text)) delete next.rating;
  // "Veg biryani" is no saved diet. It holds for this order, until the person asks for meat, fish or egg. The list says "Checked: veg".
  const either = / (?:non ?veg|not veg|no veg|veg (?:or|ya|and|aur|n) \w+|\w+ (?:or|ya) veg) /.test(text);
  if (!either && / veg (?!hai |ho |kya |$)|(?:something|anything|some|only|kuch|koi|want|chahiye) veg $/.test(text)) next.diet = 'veg';
  else if (either || meat.test(text)) delete next.diet;
  return Object.values(next).some(v => v !== undefined) ? next : undefined;
}

const amounts = (message: string) => [...plain(message).replaceAll(',', '')
  .replace(/\b\d+(?:\.\d+)?\s*(?:min\w*|hours?|hrs?|ghant\w*|km|kms|stars?|people|persons?|log|plates?|portions?)\b/g, ' ').matchAll(/\d{2,6}(?:\.\d{1,2})?/g)].map(m => Number(m[0]));
const inWords = /\b(?:hundred|sau|thousand|hazaa?r)\b/i;
const near = (a: number, b: number) => Math.abs(a - b) <= 1;

const quick = /\b(?:quick(?:ly|er|est)?|fast(?:er|est)?(?! food)|asap|urgent(?:ly)?|in a hurry|soon(?:est)?|turant|fatafat|phatafat|jhatpat|jaldi(?! nahi))\b(?<!not in a hurry)/i;
const cheap = /\b(?:cheap(?:er|est)?|affordable|inexpensive|economical|low[- ]?(?:price|cost)\w*|(?:not|less) (?:too |very |so )?(?:expensive|costly)|sast[aei]\w*|(?:kam (?:daam|price|paise)|paise kam)|(?:mehe?ng|mahang)[aei] (?:wal[aei] )?(?:nahi|na|mat))\b/i;
const loved = /\b(?:(?:best|top|highest|highly|well|good)[- ]?(?:rated|ratings?|reviewed|reviews)|popular|sabse acch?[aei])\b/i;
const taste = /\b(?:spic\w*|mild\w*|hot|heat|kick|zing|fiery|masal[ae]dar|chatpat\w*|chill?i\w*|bland|teekh\w*|tikh\w*|mirch\w*)\b/i;
const comparing = { price: /\b(?:cheaper|less expensive|sast[aei]\w*|lower)\b/i, time: /\b(?:faster|quicker|sooner|jaldi)\b/i };

/** What the person said matters most: speed, price or rating. Undefined when they named none or several. */
export function preference(text: string): Order | undefined {
  const message = respell(text);
  const said = ([['fastest', quick], ['lowest_price', cheap], ['highest_rated', loved]] as const).filter(([, word]) => word.test(message));
  return said.length === 1 ? said[0]![0] : undefined;
}

/** Splits what the model asked for into what the person's words support and what is only the model's own idea. */
export function supported(input: Args, state: ConversationState, text: string, own?: Args): { args: Args, prefer: Args, dropped: string[] } {
  const message = respell(text);
  const args = { ...input };
  const prefer: Args = {};
  const dropped: string[] = [];
  const wishes = state.wishes ?? {};
  const shown = state.dishes.filter(d => state.shown?.includes(d.id));
  const drop = (key: string) => { delete args[key]; dropped.push(key); };

  const price = args.max_price as number | undefined;
  if (price !== undefined) {
    const said = amounts(message).some(n => near(n, price)) || inWords.test(message);
    // "Cheaper than these" sets a limit without naming it. The prices on the list give it.
    const compared = comparing.price.test(message) && shown.some(d => price <= d.price);
    if (said) state.wishes = { ...wishes, price };
    else if (!compared && !(wishes.price !== undefined && near(wishes.price, price))) drop('max_price');
  }
  const time = args.max_eta_minutes as number | undefined;
  if (time !== undefined) {
    const said = durations(message).some(d => !d.longer && !d.asks && near(d.value, time));
    const compared = comparing.time.test(message) && shown.some(d => d.minutes !== undefined && time <= d.minutes);
    if (said) state.wishes = { ...state.wishes, minutes: wishes.minutes === undefined ? time : Math.min(wishes.minutes, time) };
    else if (!compared && wishes.minutes === undefined) drop('max_eta_minutes');
    // Their own number replaces a tighter or a looser one from the model.
    if (!compared && state.wishes?.minutes !== undefined) args.max_eta_minutes = state.wishes.minutes;
  }
  if (args.min_rating !== undefined && wishes.rating === undefined) drop('min_rating');

  // "Quick" or "cheap" without a number asks for an order, not for a limit.
  // It decides, whatever order the model had in mind.
  args.mode = ranking(message)?.order ?? preference(message) ?? args.mode;
  // What the model read out of wording no rule knows comes first in the list. It hides nothing.
  for (const key of ['suits', 'exclude_families', 'exclude_dish'] as const) if (own?.[key]) prefer[key] = own[key];
  if (args.mode === undefined) delete args.mode;
  // "Options" and "cheapest" are how people talk. As the name of a dish they find nothing, or the wrong thing.
  if (args.dish) { args.dish = foodOnly(args.dish); if (!args.dish) delete args.dish; }

  const before = state.query?.args ?? {};
  if (args.cuisine) {
    const said = words(message), kind = words(args.cuisine);
    const named = kind.some(w => includesWords(said.join(' '), [w])) || /dessert|sweet/i.test(args.cuisine) && (wantsSweet(message) || /\b(?:sweets?|meeth[aei]|mithai)\b/i.test(message));
    if (!named && before.cuisine !== args.cuisine) {
      if (!args.dish) prefer.cuisine = args.cuisine;
      drop('cuisine');
    }
  }
  for (const key of ['min_spice', 'max_spice'] as const) if (args[key] !== undefined && !taste.test(message) && before[key] !== args[key]) { prefer[key] = args[key]; drop(key); }
  return { args, prefer, dropped };
}
