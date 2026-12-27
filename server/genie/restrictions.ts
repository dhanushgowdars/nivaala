import { avoided, carries, latin, type Avoided } from './allergies.js';
import { stricter } from '../commerce/limits.js';
import { compatible } from '../commerce/search.js';
import { replies, type Replies } from './replies.js';
import { revised } from './interpret.js';
import { limitScope, oneOfMany, perDish, people } from './understand.js';
import { plain, respell } from './spelling.js';
import type { Diet, Restrictions } from './types.js';

// Reads limits straight from the user's words, so they hold even when the model omits them.
// It only recognizes clear statements, and only ever tightens. Unrecognized wording is left to the model. Allergies are in allergies.ts.
export { mentionsAvoidance, vocabulary } from './allergies.js';
export { stricter };

function statedDiet(text: string): Diet | undefined {
  const words = text.replace(/\b(non[ -]?veg(etarian)?|not (a )?(pure )?(veg|vegetarian|jain))\b/g, ' ');
  const flesh = '(?:non[ -]?veg(?:etarian)?|meat|gosht)', and = '(?: (?:aur|ya|or|and) (?:fish|machh?li|chicken|egg|eggs|anda|ande))?';
  const meatless = new RegExp(`\\b(?:no (?:${flesh}|chicken)|without (?:any )?${flesh}|(?:avoid|skip|nothing|not) (?:any |the |all )?${flesh}|(?:dont|do not|cant|cannot|never|wont) (?:\\w+ ){0,2}?(?:want|eat|like|have|need|take|touch)(?: (?:to|any|eat|have|the|a|order))* ${flesh}|${flesh}${and} (?:(?:bilkul|to|bhi|khana|khata|khati) )*(?:nahi|mat))\\b`).test(text) && !/\b(?:dont|do not) (?:mind|avoid|skip)\b/.test(text);
  // "Anda chalega, lekin meat nahi" draws the line at eggs.
  const eggs = /\b(?:anda|ande|eggs?) (?:(?:is|are|to|toh|bhi|sab|hai) )*(?:chaleg[ai]|chalte|chalta|ok|okay|fine|allowed|theek|khat[aie]|kha (?:leta|leti|sakt[ai]))\b|\b(?:i |only |but |can |do )*(?:eat|have|take) eggs?\b(?<!(?:dont|not|never|cant|cannot) (?:eat|have|take) eggs?)/.test(text) && !/\b(?:anda|ande|eggs?) (?:(?:bhi|to|bilkul) )*(?:nahi|mat)\b/.test(text);
  return stricter(/\bjain\b/.test(words) ? 'jain' : undefined,
    // "veg biryani" names a dish. It is a filter for that search, not a lasting diet.
    meatless && !eggs || /\b(vegetarian|vegan|shakahari|(pure|only|sirf|am|main|hoon) veg|veg (hoon|hi|only|khata|khati))\b/.test(words) ? 'veg' : undefined,
    meatless && eggs || /\beggetarian\b/.test(words) ? 'eggetarian' : undefined);
}

/** Every amount the text gives as a limit, and what it covers. Words straight after an amount decide for that amount alone. */
function statedAmounts(text: string) {
  // Two hundred beside so many minutes is an amount: "do sau aur 25 minute ki limit".
  const money = text.replace(/(?<![\d.,])([1-9]\d{2,3})\s+(?=(?:aur|and)\s+\d{1,2}\s*min)/g, '$1 tak ').replace(/\b\d+\s*(ghant[aei]|hours?|min|mins|minutes?|minat|km|kms|star|stars|people|log|persons?)\b/g, ' ');
  const currency = 'bucks?|rup(?:ees?|aye|ay|aiye|ey?|iy[ae]|y[ae])';
  const amount = `(?:₹|rs\\.?|inr)?\\s*((?:\\d{1,3}(?:,\\d{2,3})+|\\d{2,7})(?:\\.\\d{1,2})?)(?:\\s*(?:/-|rs\\.?|${currency}|inr))?`;
  const limits = new Map<number, { paise: number, scope?: 'dish' | 'order' }>();
  let rest = money;
  const read = (pattern: string, below: boolean, bare = false) => {
    for (const match of money.matchAll(new RegExp(pattern, 'dg'))) {
      const at = match.indices![1]![0];
      if (bare && limits.has(at)) continue;
      const end = match.index + match[0].length;
      const after = money.slice(end);
      const own = new RegExp('^\\s*' + perDish).exec(after)?.[0];
      const all = /^\s*(?:in total|in all|total|altogether|overall|for (?:the )?(?:whole|entire|full|everything)\b(?: order)?)/.exec(after)?.[0];
      if (own || all) rest = rest.replace(money.slice(match.index, end) + (own ?? all), ' ');
      const paise = Math.round(Number(match[1]!.replaceAll(',', '')) * 100) - (below ? 1 : 0);
      if (paise > 0 && paise <= (limits.get(at)?.paise ?? Infinity)) limits.set(at, { paise, scope: own ? 'dish' : all ? 'order' : undefined });
    }
  };
  read('\\b(?:under|below|less than|cheaper than)\\s+' + amount, true);
  // "300 se kam nahi" is a lower bound, "300 se zyada nahi" is a limit.
  read(amount + '\\s*(?:se|ke)\\s*(?:kam|neeche|niche)\\b(?!\\s+(?:nahi|na|mat)\\b(?!\\s+(?:hai|mil\\w*)\\b))', true);
  read(amount + '\\s*se\\s+(?:zyada|upar|adhik)\\s+(?:(?:ka|ki|ke|mein|me)\\s+)?(?:nahi|na|mat)\\b', false);
  read('\\b(?:zyada se zyada|mere paas(?: (?:sirf|bas|only))?)\\s+' + amount, false);
  // "Bas 450 hai, hum dono ka pet bhar do", "we are hungry, only 450 left". "Dosa sirf 450 hai?" asks about a price.
  read('(?:^|[,.;!]|\\b(?:but|lekin|par|magar|and|aur)\\b)\\s*(?:bas|sirf|only|just)\\s+(?=(?:₹|rs\\.?|inr)?\\s*\\d{3}|(?:₹|rs)|\\d+\\s*(?:rs|rup))' + amount + '\\s*(?:(?:hi )?(?:hain?|bacha hai|bache hain?)|left)\\b(?!\\s*(?:kya|\\?))', false);
  // "250 me kya milega". Two digits before "me" may as well be minutes.
  read('(?<![\\d.,])(?=(?:₹|rs\\.?|inr)?\\s*\\d{3}|(?:₹|rs)|\\d+\\s*(?:rs|rup))' + amount + '\\s*(?:mein|me)\\b(?!\\s+nahi)', false);
  read('\\b(?:up ?to|within|max(?:imum)?|at most|not more than|no more than|not over|not above|spend(?:ing)?(?: only| just)?|afford(?: only| just)?|stay (?:under|below|within)|budget(?: is| of| hai)?)\\s+' + amount, false);
  read(amount + '\\s*(?:tak|ke (?:andar|under|bhitar)|max(?:imum)?|tops|at (?:the )?most|or (?:less|under|below)|and (?:under|below)|between (?:us|the)|(?:ka )?budget)\\b', false);
  read('(?:<|≤)\\s*=?\\s*' + amount, false);
  // "150 is all I have", "150 hi hai mere paas".
  read(amount + '\\s*(?:is|are|hi) (?:all (?:that )?(?:i|we)(?: have|ve got| can spend)|hain? (?:mere|hamare) paas)', false);
  // "Between 200 and 300", "200 to 300 rupees", "400 limit". The lower amount is no limit here, and only the upper one can be kept.
  read('\\b(?:between|from)\\s+(?:₹|rs\\.?|inr)?\\s*\\d{2,7}\\s*(?:and|to|se|-|–|aur)\\s*' + amount, false);
  read('(?<![\\d.,])\\d{2,7}\\s*(?:to|-|–|se)\\s*(?=(?:₹|rs\\.?|inr)?\\s*\\d{3})' + amount + '(?!\\s*(?:min|se|ghant))', false);
  read(amount + '\\s*(?:(?:is |as |ka |ki |hai |aur |and |rupees? )*(?:the |my |meri )?(?:limit|cap|ceiling)|ke beech)\\b', false);
  // Three digits or a currency make a number an amount here. "I have 450", "dosa for 150", and an amount that is a clause of its own.
  const money_ = '(?=(?:₹|rs\\.?|inr)?\\s*\\d{3}|(?:₹|rs)|\\d+\\s*(?:rs|rup|bucks))';
  read('\\b(?:i|we|ive|weve|ill)(?: only| just)?(?: have| got|)(?: got)?(?: only| just)?\\s+(?<=(?:have|got|ive|weve)(?: only| just)?\\s+)' + money_ + amount, false);
  read('(?<!\\b(?:paid|costs?|was|is|priced|charged?|sold)\\b[^,.;!?]*)\\bfor\\s+' + money_ + amount + '(?!\\s*(?:people|persons?|log|of|min))', false);
  if (/[a-z]{3}/.test(money.replace(new RegExp(amount, 'g'), ' '))) read('(?:^|(?<!\\d),|,(?=\\s)|[;!?]|\\.(?=\\s))\\s*' + money_ + amount + '\\s*(?=$|[,;!?]|\\.(?!\\d))', false);
  // "Dosa, 300 a plate" is a limit too. "It costs 300 a plate" and "above 300 a plate" are not.
  if (!/^\s*(?:is|are|was|does|do|why|how|kya)\b/.test(money))
    read('(?<!\\b(?:above|over|than|least|min|minimum|costs?|is|was|are|at|from|starting|exceeds?|its|priced|paid|pay)\\s*(?:₹|rs\\.?|inr)?\\s*)(?<![\\d.,])' + amount + '(?=\\s*' + perDish + '(?!\\s*(?:se (?:zyada|jyada|upar)|or more|and (?:above|up)|plus)))', false, true);
  if (!/^\s*(?:is|are|was|does|do|why|how|what|kya)\b/.test(money))
    read('(?<!\\b(?:above|over|than|least|min|minimum|costs?|is|was|are|at|exceeds?|its|paid|pay)\\s*(?:₹|rs\\.?|inr)?\\s*)(?<![\\d.,])' + amount + '(?=\\s*(?:in )?(?:total|all|altogether|overall)\\b)', false, true);
  // "Dinner for three at 200 each" and "teen log, 200 per head": the share of everybody who eats.
  read('(?<!\\b(?:above|over|than|least|min|minimum|costs?|paid|pay)\\s*(?:₹|rs\\.?|inr)?\\s*)(?<![\\d.,])(?=(?:₹|rs\\.?|inr)?\\s*\\d{3})' + amount + '(?=\\s*(?:per (?:person|head|banda)|a head|each person' + (people(text) ? '|each\\b' : '') + '|(?:har|prati|ek) (?:bande|aadmi|insaan|person|vyakti)))', false, true);
  // "Find a biryani under 300 and put two of it in": the amount is what one of them may cost, because one was described and more than one is wanted.
  const scope = limitScope(rest) ?? (oneOfMany(rest) ? 'dish' : undefined);
  const lowest = (kind: 'dish' | 'order') => [...limits.values()].filter(l => (l.scope ?? scope ?? 'order') === kind).map(l => l.paise).sort((a, b) => a - b)[0];
  return { cap: lowest('order'), each: lowest('dish'), unclear: ![...limits.values()].some(l => l.scope === 'order') && scope !== 'order' || undefined };
}

export const none = (): Restrictions => ({ allergens: [], untracked: [] });

export function tighten(old: Restrictions, more: Partial<Restrictions>): Restrictions {
  const diet = stricter(old.diet, more.diet);
  const cap = Math.min(old.cap ?? Infinity, more.cap ?? Infinity);
  const each = Math.min(old.each ?? Infinity, more.each ?? Infinity);
  // The newest statement about the active limit decides whether its scope is still open.
  const unclear = more.cap !== undefined && (more.cap <= (old.cap ?? Infinity) || !more.unclear) ? more.unclear : old.unclear;
  return { allergens: [...new Set([...old.allergens, ...more.allergens ?? []])],
    untracked: [...new Set([...old.untracked, ...more.untracked ?? []])],
    ...(diet ? { diet } : {}), ...(Number.isFinite(cap) ? { cap } : {}), ...(Number.isFinite(each) ? { each } : {}),
    ...(unclear && Number.isFinite(cap) ? { unclear } : {}) };
}

/** The words make an amount a limit of the order itself: a budget, a total, the whole order. "Dosa under 200" only says what to look for. */
export const lasting = (message: string) => limitScope(message) === 'order' || /\b(?:budget|limit|mere paas|i (?:only |just )?have (?:only |just )?(?=\W*(?:rs|inr)?\W*\d))/i.test(respell(message));

/** held: names of the dishes in the cart, see allergies.ts. */
export function stated(message: string, held: string[] = []): Partial<Restrictions> & Pick<Avoided, 'broad' | 'leave'> {
  // "No, egg fried rice" answers a question. It is no limit.
  const text = plain(latin(message)).replace(/^\s*(no|nahi|nahin)\s*[,.!]/, ' ');
  // "Under 200, sorry, I mean under 300" says 300.
  const last = statedAmounts(revised(text).now), { cap, each, unclear } = last.cap !== undefined || last.each !== undefined ? last : statedAmounts(text);
  // "300 each" limits a dish. Without such words the amount limits the basket until the user says otherwise.
  return { ...avoided(message, held), diet: statedDiet(text),
    cap, ...(each !== undefined ? { each } : {}), ...(cap !== undefined && unclear ? { unclear } : {}) };
}

/** A limit the user explicitly raised, such as "increase my limit to 600". Repeating a higher number is not enough. */
export function raised(message: string): number | undefined {
  const text = plain(message);
  // "Don't raise my limit to 600" and "budget mat badhao".
  if (/\b(?:dont|do not|not|never|mat|nahi|na)\b/.test(text)) return;
  const set = /\b(?:budget|limit)(?: ko| ki| ka)? (?:₹|rs\.? ?)?(\d{2,7})(?: rup\w*| rs)?(?: tak)? (?:kar|karo|kardo|karna|rakh\w*)\b/.exec(text.replaceAll(',', ''));
  if (set) return Number(set[1]) * 100;
  if (!/\b(raise|increase|change|update|extend|badha\w*|badla\w*|badal\w*)\b/.test(text) || !/\b(budget|limit)\b/.test(text)) return;
  const amounts = [...text.replaceAll(',', '').matchAll(/\d{2,7}(?:\.\d{1,2})?/g)].map(m => Number(m[0]));
  return amounts.length ? Math.round(amounts.at(-1)! * 100) : undefined;
}

export const mentionsPrice = (message: string) =>
  /\b(under|below|less|max\w*|budget|kam|tak|andar|within|upto|up to|limit|hundred|sau|rs|rupees?|rupaye|upar|zyada)\b|₹/i.test(respell(message)) &&
  limitScope(message) !== 'dish';

type Line = { name: string, veg_type: string, jain_friendly: boolean, allergens: string[], unit_price?: number };
/** Checks a basket with the shared commerce rule. Returns plain reasons, or nothing when it fits. */
export function violations(items: Line[], total: number, limits: Restrictions, say: Replies['violation'] = replies('en').violation) {
  const reasons = items.flatMap(item => {
    const held = limits.allergens.filter(a => item.allergens.includes(a) || (a === 'egg' && item.veg_type === 'egg'));
    const line = item as Parameters<typeof compatible>[0];
    if (held.length) return [say.avoid(item.name, held)];
    if (!compatible(line, limits.diet ?? 'nonveg', limits.allergens)) return [say.diet(item.name, limits.diet ?? 'veg')];
    // The menu does not record this allergy, but a name that says it is enough.
    const named = limits.untracked.filter(food => carries(item.name, food));
    if (named.length) return [say.named(item.name, named)];
    return limits.each !== undefined && Math.round((item.unit_price ?? 0) * 100) > limits.each ? [say.each(item.name, item.unit_price!, limits.each / 100)] : [];
  });
  if (limits.cap !== undefined && Math.round(total * 100) > limits.cap)
    reasons.push(say.cap(total, limits.cap / 100));
  return reasons;
}
