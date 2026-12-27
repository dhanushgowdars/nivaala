import { familiesFor, kindOf, rolesOf } from '../commerce/taxonomy.js';
import type { Sky, Weather } from '../weather.js';
import { gentle } from './daytime.js';
import type { Dish } from './types.js';
import { clean, unread } from './understand.js';
import { onlyKind } from './craving.js';

// What the weather does to a list of food (8E.3). Like the hour and past orders it moves some of the allowed dishes up, and hides nothing.
// It is known from two places which are never mixed up: the provider's report for the delivery city, and what the person says.
// Which food goes with which weather is a habit written down in commerce/taxonomy.ts. It says nothing about how a dish is served.

export type Marked = Exclude<Sky, 'neutral'>;
/** What the person says of the weather. this: they mean it without saying what it is. none: it is over, or not so. */
export type Said = Marked | 'this' | 'none';

const rain = '(?:rain(?:s|y|ing)?|drizzl(?:e|ing|y)|monsoon|thunderstorms?|stormy|(?:its |it is |rain )pouring|pouring (?:outside|out|rain|here|now|today)|pelting|downpour|(?:heavy |light )?showers|wet outside|b(?:aa|a)rish(?:o|on|ein)?|bars(?:aa|a)t(?:i|on)?|boonda baandi)';
const cold = '(?:cold|chilly|freezing|cool|wintry|nippy|frosty)', warm = '(?:hot|humid|sweltering|scorching|sunny|boiling|muggy|sultry)';
const when = '(?:weather|day|days|evening|night|morning|afternoon|season|climate)', where = '(?:outside|out|today|tonight|here|out here|out there|right now)';
const very = '(?:(?:so|very|really|pretty|quite|too|super|a bit|bit|kaafi|bahut) )*';
const its = '(?:its|it is|weather is|weathers|feeling|day is)';
const phrases: [Marked, RegExp][] = [
  ['rainy', new RegExp(` (?:(?:its|it is|because of|due to|in|for|during|on|this|these|the|a|such|and|since|as) )*${very}${rain}(?: ${when}| ${where}| ho rah[ai]| ho rh[ai]| hai| ka| ke| ki| mein| me| wala| liye| mausam| lag| gir rahi| saath| sath)* `)],
  ['cool', new RegExp(` (?:(?:its|it is|for|in|on|this|these|the|a|such) )*${very}(?:${cold} (?:(?:and|rainy) )*${when}|${cold} ${where}|winters?|${its} ${very}(?:cold|chilly|freezing|nippy|frosty)|(?:i am|im|we are|feeling) ${very}(?:freezing|cold|chilly|shivering)|thithur\\w*|(?:thand|sardi|sardiyon)(?! (?:drink|coffee|pani))(?: (?:lag|ho|hai|rah[ai]|bahut|mein|me|ka|ke|ki|liye|mausam|padh|pad))*|thand[ai] (?:mausam|raat|shaam|din|mein|me)(?: (?:hai|mein|me|ke|ka|liye))*|mausam ${very}thand[ai](?: hai)?) `)],
  ['hot', new RegExp(` (?:(?:its|it is|for|in|on|this|these|the|a|such) )*${very}(?:${warm} ${when}|${warm} (?:outside|out|today|out here|out there)|${its} ${very}(?:humid|sweltering|scorching|sunny|boiling|muggy|sultry)|(?:i am|im|we are) ${very}(?:sweating|melting|roasting|overheated)|heat ?wave|summers?|weather is ${very}hot|garmi(?: (?:lag|ho|hai|rah[ai]|bahut|mein|me|ka|ke|ki|liye|mausam|padh|pad))*|garam (?:mausam|din)(?: (?:hai|mein|me|ke|ka|liye))*) `)]
];
const general = / (?:(?:for|in|with|to|suits?|suiting|fits?|matching|according to|as per|based on|given) )*(?:(?:this|the|todays|current|such|is|iss|aise|aaj ke|aaj ka) )*(?:weather|mausam)(?: (?:ke|k|ka|mein|me|hisab|hisaab|se|liye|liy|layak|today|right now|outside|here|jaisa|hai|like this|dekh ?kar|dekh ?ke|dekh|kar|anusaar))* /;
const over = new RegExp(` (?:(?:not|isnt|no|stopped|without|never|after|before) (?:the |a |any |more |so |very |too |really |that )*(?:${rain}|${cold} (?:${when}|${where})|${warm} (?:${when}|${where}))|${rain} (?:has |is )?(?:(?:nahi|nahin|ruk|band|khatam|stopped|over|gone|ke baad)\\b)|(?:thand|garmi|sardi) (?:nahi|nahin|khatam) |(?:ignore|forget|regardless of|whatever) (?:the )?(?:weather|rain|mausam)|(?:weather|mausam) (?:chhod\\w*|bhool\\w*)) ?`);
const food = / (?:something|anything|eat|food|foods|order|suggest\w*|recommend\w*|show|good|nice|best|meals?|lunch|dinner|breakfast|snacks?|dish\w*|kuch|khan[ae]|khau\w*|khaya|khila\w*|dikha\w*|chahiye|accha|acchi|mangwa\w*) /;
const spaced = (message: string) => ` ${clean(message)} `;
/** "What is the weather" is no wish for food, and another day is not now. */
const elsewhere = (text: string) => / (?:tomorrow|yesterday|kal|parso|next week|forecast) /.test(text) || !food.test(text) && / (?:what|whats|how|hows|will|is it|does|kya|kais[aei]|kitn[aei]|kab|temperature) /.test(text);
/** A cold drink, hot food and a dish that came cold are about food. */
const aboutDish = (text: string) => text.replace(/ (?:cold|hot|cool) (?:drinks?|coffee|tea|chocolate|beverages?|food|meals?|dish\w*|and spicy|n spicy|chips|dogs?)(?= )/g, ' ').replace(/ (?:rain|weather) check(?= )/g, ' ')
  .replace(/ (?:its|it is|was|came|too|is) too (?:cold|hot)(?= (?!out|today|here|weather))/g, ' ');

export function weatherSaid(message: string): Said | undefined {
  const text = aboutDish(spaced(message));
  if (elsewhere(text)) return;
  if (over.test(text)) return 'none';
  const said = phrases.find(([, words]) => words.test(text))?.[0];
  return said ?? (general.test(text) ? 'this' : undefined);
}
/** The message without its words about the weather, so none of them is taken for a dish. */
export function withoutWeather(message: string) {
  if (!weatherSaid(message)) return message;
  let text = spaced(message);
  // Amounts and commas matter to what reads the rest, so only a message without them is reduced as a whole.
  text = text.replace(/ cats and dogs /g, ' ');
  for (const words of [over, ...phrases.map(([, p]) => p), general]) text = text.replace(words, ' , ');
  return text.replace(/^[\s,]+|[\s,]+$/g, '').replace(/(?:\s*,)+\s*/g, ', ');
}
/** Words around such a request that say nothing about the food. */
const plain = new Set('hey hi hello genie get khila khilao pila yaar bhai today tonight aaj abhi now outside here so and aur warm cozy cosy comforting tasty badhiya mast perfect enjoy feel feeling like'.split(' '));
/** Whether the message asks for food by the weather and by nothing that a search or the model would have to read. */
export function onlyWeather(message: string) {
  const said = weatherSaid(message);
  if (!said || said === 'none') return false;
  const rest = withoutWeather(message);
  // "Order aa raha hai? Baarish hai" is about the order on its way.
  if (/ order /.test(spaced(rest)) && !/ (?:something|anything|food|kuch|khana|can you|please|karo|kar do) /.test(spaced(rest))) return false;
  return unread(rest).every(word => onlyKind(word) || plain.has(word));
}

/** The weather that may count, and who says so. */
export type Season = { sky: Marked, by: 'person' | 'provider', /** They asked for food by the weather in this message. */ asked: boolean, report?: Weather };
/** A named food or kitchen, an order by price, speed or rating and special wishes come before the weather, as they come before the clock. */
export const weatherCounts = (query: Record<string, any>, message: string) =>
  !(query.dish || query.query || query.restaurant || query.restaurant_id || query.mode && query.mode !== 'best_match' || weatherSaid(message) === undefined && gentle.test(spaced(message)));
/** Plain rice only goes with something else, so no weather brings it forward. */
export const suitsSky = (d: Pick<Dish, 'name' | 'cuisine'>, sky: Marked) => familiesFor(sky).includes(kindOf(d.name, d.cuisine).family) && rolesOf(d.name, d.cuisine).join() !== 'base';
/** In the points of best_match, where ten are one star. Unasked it weighs as little as the clock and less than a habit. Asked for, it comes
    before the rating and before habits, and after a meal that was named. */
export const skyPoints = ({ asked }: Pick<Season, 'asked'>) => asked ? 50 : 4;
/** What a person says of the weather holds for an hour. */
export const saidFor = 60 * 60_000;
