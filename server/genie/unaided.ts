import { categories, classified } from '../commerce/taxonomy.js';
import { words } from '../commerce/text.js';
import { avoided, carries } from './allergies.js';
import { someHeat, wants, wantsHeat } from './craving.js';
import { mealSaid } from './daytime.js';
import { mildly } from './meals.js';
import { weatherSaid } from './sky.js';
import { preference } from './support.js';
import { clean, namedFood, ranking, unread } from './understand.js';

// What a message asks for when no model can be asked (8E.3A). Rules read it: the foods the table knows, the kinds of food, the meal of the
// day, spice, price, time, rating and diet. The tools then search with every limit as always, and the reply says that no assistant took part.
// What these rules do not read is never guessed at. The person is told so, and what they can ask for instead.

export type Wish = {
  /** Foods the menus know, in the person's words. Several when they compare or combine. */ foods: string[],
  /** A food no menu may know. It is only named in a refusal. */ unknown?: string,
  /** What a search is given beside a food. */ args: Record<string, any>,
  /** Only a limit or a taste, such as "under 200" or "less spicy". It narrows the last list. */ refines: boolean,
  /** Said openly, "something nice" or "what is good here". */ open: boolean
};

const brackets = /[^a-z ]/g;
/** Words that name a food on the menus. "Veg" alone is a diet, and so is "egg" in "no egg". */
const known = new Set(classified.flatMap(name => name.replace(brackets, ' ').split(' ')).filter(w => w.length > 2 && !['veg', 'dum', 'fruit', 'bowl', 'light'].includes(w)));
const part = (word: string) => [word, word.replace(/s$/, ''), word.replace(/es$/, '')].find(w => known.has(w));
const helpers = new Set(['veg', 'dum', 'fruit']);
const joins = new Set(['and', 'or', 'aur', 'ya', 'vs', 'versus', 'with', 'ke', 'se', 'to', 'ka', 'ki']);

/** The foods a message names, each as its words stand together: "compare masala dosa and idli" names two. */
function foodsOf(message: string) {
  const no = avoided(message), out: string[] = [];
  let now: string[] = [];
  const end = () => { if (now.some(w => part(w))) out.push(now.join(' ')); now = []; };
  for (const word of clean(message).split(' ')) {
    if (part(word) || helpers.has(word)) now.push(part(word) ?? word); else if (joins.has(word) || now.length) end();
  }
  end();
  // What must not be in it is no wish for it.
  return [...new Set(out)].filter(food => !(words(food).length === 1 && (avoided(`no ${food}`).allergens.some(a => no.allergens.includes(a)) || no.leave.some(l => carries(food, l)) || no.broad.some(b => carries(food, b.said)))));
}

const vague = /(?:something|anything|some|kuch|koi|suggest\w*|recommend\w*|what|whats|kya|options?)/;
/** Words of a request that name no food, although no rule elsewhere says so. */
const about = /^(?:everything|nothing|all|anyone|top|rated|things?|stuff|menu|menus|kitchens?|restaurants?|arrives?|arriving|cool|place|places|near|nearby|there|here|help|robot|question|day|time|life|half|hours?|minutes?|hurry|hunger|taste|flavou?r|delivery|deliver|service|app|site|genie|nivaala|guarantee\w*|promise\w*|safe|safety|contaminat\w*|traces?|absolutely|share|sharing|percent)$/;
const asked = /(?:something|anything|some|kuch|koi|suggest\w*|recommend\w*|hungry|bhook\w*|food|khan[ae]|eat|menu|craving|mood|dish\w*|menu|options?|kha(?:u|un|aye|ye|na))/;
const wanting = /(?:want|show|find|get|give|have|need|like|looking|craving|chahiye|dikha\w*|milega|mil jayega|khana hai|suggest\w*|recommend\w*|search|mangta|eat|serve)/;
const good = /(?:good|nice|tasty|best|accha|acch[aei]|badhiya|mast|maze\w*|mazaa?dar\w*|lajawab|swadisht|zabardast|dhamake\w*|famous|special|yummy|delicious)/;
const talked = /(?:why|how|when|who|name|naam|work|kaam|kyun?|kaise|kab|joke|story|thanks|thank|hello|hi|hey|bye|where|my|mera|mere|who|tum|aap|kaun|idea|sure|mean|matlab)/;
const has = (text: string, words: RegExp) => new RegExp(` ${words.source} `).test(text);

/** Undefined when nothing in the message says what food is wanted. */
export function plainWish(message: string, limited: boolean): Wish | undefined {
  const text = ` ${clean(message)} `, foods = foodsOf(message);
  const category = categories.find(c => new RegExp(` ${c.toLowerCase().replace(/s$/, '')}s? `).test(text) && !foods.some(f => f.includes(c.toLowerCase())));
  const mode = ranking(message)?.order ?? preference(message);
  const args: Record<string, any> = { ...(category && !foods.length ? { cuisine: category.toLowerCase() } : {}),
    ...(someHeat(message) ? { min_spice: 2, max_spice: 3 } : mildly(message) ? { max_spice: 2 } : wantsHeat(message) ? { min_spice: 3 } : {}), ...(mode ? { mode } : {}) };
  const kind = !!category || !!wants(message)?.length || !!mealSaid(message) && mealSaid(message) !== 'none' || !!weatherSaid(message);
  const taste = args.max_spice !== undefined || args.min_spice !== undefined || !!mode || limited;
  // "You decide" and "what should I eat" leave it to Genie.
  const trusts = / (?:(?:tu|tum|aap|you|genie) (?:hi |just |please |khud )*(?:decide|pick|choose|suggest\w*|bata\w*|chun\w*|dekh)|(?:decide|pick|choose) (?:for me|from|kar\w*|something|anything)|kya (?:kha(?:un|u|ye|aye|oon)|mang\w+|order karu\w*)|(?:cant|cannot|not able to) decide|samajh nahi|anything works|dont mind|koi bhi (?:chaleg\w*|cuisine|dish)|(?:khane|khana) (?:ka|ke) suggest\w*) /.test(text);
  const open = trusts && !/ (?:order|cart|naam|name) /.test(text) || has(text, asked) && !has(text, talked) || has(text, good) && (/ (?:what|whats|kya|kuch) /.test(text) || taste);
  const unknown = foods.length || kind || has(text, vague) ? '' : words(namedFood(message)).filter(w => !about.test(w)).join(' ');
  // A name no menu knows is only taken for a food when the message asks for it, or is hardly more than the name.
  const asks = unknown && words(unknown).length <= 3 && !has(text, talked) && has(text, wanting);
  if (!foods.length && !kind && !taste && !open && !asks) return;
  // "Quickly" among words nobody here knows is no wish. A price or a taste by itself is one.
  if (mode === 'fastest' && !foods.length && !kind && !limited && !open && !asks && args.max_spice === undefined && args.min_spice === undefined && unread(message).length > 1) return;
  return { foods: foods.slice(0, 3), args, open, refines: taste && !foods.length && !kind && !open && !asks, ...(asks ? { unknown } : {}) };
}
