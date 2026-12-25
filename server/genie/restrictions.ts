import { stricter } from '../commerce/limits.js';
import { compatible } from '../commerce/search.js';
import { replies, type Replies } from './replies.js';
import { limitScope, perDish } from './understand.js';
import { plain, respell } from './spelling.js';
import type { Diet, Restrictions } from './types.js';

// Reads limits straight from the user's words, so they hold even when the model omits them.
// It only recognizes clear statements, and only ever tightens. Unrecognized wording is left to the model.
export const vocabulary: Record<string, string[]> = {
  peanut: ['peanut', 'moongfali', 'mungfali', 'moongphali', 'mungphali', 'groundnut', 'singdana'], nut: ['peanut', 'tree_nut'],
  tree_nut: ['tree_nut'], cashew: ['tree_nut'], kaju: ['tree_nut'], almond: ['tree_nut'], badam: ['tree_nut'],
  walnut: ['tree_nut'], akhrot: ['tree_nut'], pista: ['tree_nut'], pistachio: ['tree_nut'],
  dairy: ['dairy'], milk: ['dairy'], doodh: ['dairy'], lactose: ['dairy'],
  gluten: ['gluten'], wheat: ['gluten'], maida: ['gluten'], soy: ['soy'], soya: ['soy'],
  egg: ['egg'], anda: ['egg'], ande: ['egg'],
  shellfish: ['shellfish'], prawn: ['shellfish'], shrimp: ['shellfish'], crab: ['shellfish'], jhinga: ['shellfish']
};
for (const word of vocabulary.peanut!.slice(1)) vocabulary[word] = ['peanut'];
vocabulary.peanut = ['peanut'];

const before = new Set(['no', 'without', 'avoid', 'exclude', 'skip', 'bina', 'allergic']);
const after = new Set(['nahi', 'nahin', 'mat', 'na', 'free', 'allergy', 'allergic', 'intolerant', 'intolerance', 'bina', 'dikkat', 'problem', 'parhez', 'pareshani']);
const connectors = new Set(['and', 'or', 'aur', 'ya', 'to', 'any', 'at', 'all', 'bilkul', 'koi', 'bhi', 'se', 'ke', 'ki', 'ka',
  'hai', 'wala', 'also', 'mujhe', 'an', 'a', 'the', 'have', 'i', 'nor']);
const negative = new Set(['not', 'nahi', 'nahin']);
const listed = (word: string) => Object.hasOwn(vocabulary, word) ? vocabulary[word]
  : word.endsWith('s') && Object.hasOwn(vocabulary, word.slice(0, -1)) ? vocabulary[word.slice(0, -1)] : undefined;

function statedAllergens(text: string) {
  const found = new Set<string>();
  const words = text.replace(/tree[ -]?nuts?/g, 'tree_nut').split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
  words.forEach((word, i) => {
    const allergens = listed(word);
    if (!allergens) return;
    const cue = (step: 1 | -1, cues: Set<string>) => {
      for (let at = i + step; at >= 0 && at < words.length; at += step) {
        const other = words[at]!;
        // "not allergic to soy" and "soy allergy nahi hai" are not restrictions.
        if (cues.has(other)) return !(step < 0 ? other === 'allergic' && negative.has(words[at - 1] ?? '')
          : /^(?:allerg|dikkat|problem|parhez|pareshani)/.test(other) && negative.has(words[at + 1] ?? ''));
        if (!connectors.has(other) && !listed(other)) return false;
      }
      return false;
    };
    // "no egg fried rice" still excludes egg. That is the safe reading.
    if (cue(-1, before) || cue(1, after)) allergens.forEach(a => found.add(a));
  });
  if (/\beggless\b/.test(text)) found.add('egg');
  if (/\bvegan\b/.test(text)) { found.add('dairy'); found.add('egg'); }
  return [...found];
}

function untrackedAllergens(text: string) {
  const list = /(?<!not )\ballergic to ([^.;!?]+)/.exec(text)?.[1] ?? /([a-z]+)(?: se)? allergy(?! nahi)/.exec(text)?.[1] ?? '';
  const ignored = /^(food|foods|my|an|a|the|any|no|have|some|please|items?|things?|stuff|products?|nuts?|tree|me|give|order|show|want|under|in|for|with|is|am|hai|mujhe|se|has|severe|bad|meri|mera|koi|this|that|it|so|i|but|get|find)$/;
  return list.split(/,|\band\b|\bor\b|\baur\b/).map(part => part.trim().split(/\s+/)[0] ?? '')
    .filter(word => /^[a-z]{3,}$/.test(word) && !listed(word) && !ignored.test(word)).slice(0, 3);
}

export { stricter };

function statedDiet(text: string): Diet | undefined {
  const words = text.replace(/\b(non[ -]?veg(etarian)?|not (a )?(pure )?(veg|vegetarian|jain))\b/g, ' ');
  const meatless = /\b(no (meat|chicken|non[ -]?veg)|without meat|(non[ -]?veg|meat|gosht) (?:(?:bilkul|to|bhi|khana) )?(nahi|mat))\b/.test(text);
  return stricter(/\bjain\b/.test(words) ? 'jain' : undefined,
    // "veg biryani" names a dish. It is a filter for that search, not a lasting diet.
    meatless || /\b(vegetarian|vegan|shakahari|(pure|only|sirf|am|main|hoon) veg|veg (hoon|hi|only|khata|khati))\b/.test(words) ? 'veg' : undefined,
    /\beggetarian\b/.test(words) ? 'eggetarian' : undefined);
}

/** Every amount the text gives as a limit, and what it covers. Words straight after an amount decide for that amount alone. */
function statedAmounts(text: string) {
  const money = text.replace(/\b\d+\s*(ghant[aei]|hours?|min|mins|minutes?|minat|km|kms|star|stars|people|log|persons?)\b/g, ' ');
  const currency = 'rup(?:ees?|aye|ay|aiye|ey?|iy[ae]|y[ae])';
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
  // "250 me kya milega". Two digits before "me" may as well be minutes.
  read('(?<![\\d.,])(?=(?:₹|rs\\.?|inr)?\\s*\\d{3}|(?:₹|rs)|\\d+\\s*(?:rs|rup))' + amount + '\\s*(?:mein|me)\\b(?!\\s+nahi)', false);
  read('\\b(?:up ?to|within|max(?:imum)?|at most|not more than|no more than|budget(?: is| of| hai)?)\\s+' + amount, false);
  read(amount + '\\s*(?:tak|ke (?:andar|under|bhitar)|max|(?:ka )?budget)\\b', false);
  // "Dosa, 300 a plate" is a limit too. "It costs 300 a plate" and "above 300 a plate" are not.
  if (!/^\s*(?:is|are|was|does|do|why|how|kya)\b/.test(money))
    read('(?<!\\b(?:above|over|than|least|min|minimum|costs?|is|was|are|at|from|starting|exceeds?|its|priced|paid|pay)\\s*(?:₹|rs\\.?|inr)?\\s*)(?<![\\d.,])' + amount + '(?=\\s*' + perDish + '(?!\\s*(?:se (?:zyada|jyada|upar)|or more|and (?:above|up)|plus)))', false, true);
  if (!/^\s*(?:is|are|was|does|do|why|how|what|kya)\b/.test(money))
    read('(?<!\\b(?:above|over|than|least|min|minimum|costs?|is|was|are|at|exceeds?|its|paid|pay)\\s*(?:₹|rs\\.?|inr)?\\s*)(?<![\\d.,])' + amount + '(?=\\s*(?:in )?(?:total|all|altogether|overall)\\b)', false, true);
  const scope = limitScope(rest);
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

export function stated(message: string): Partial<Restrictions> {
  const text = plain(message)
    // "No, egg fried rice" answers a question. It does not exclude egg.
    .replace(/^\s*(no|nahi|nahin)\s*[,.!]/, ' ');
  const { cap, each, unclear } = statedAmounts(text);
  // "300 each" limits a dish. Without such words the amount limits the basket until the user says otherwise.
  return { allergens: statedAllergens(text), diet: statedDiet(text), untracked: untrackedAllergens(text),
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

/** Whether the user's own words back a restriction the model proposed but the reader above missed. */
export const mentionsAvoidance = (message: string) =>
  /\b(no|not|without|avoid|allerg\w*|intoleran\w*|free|nahi|nahin|mat|bina|problem|dikkat|parhez|cant|can't|dont|don't|except)\b/i.test(respell(message));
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
    return limits.each !== undefined && Math.round((item.unit_price ?? 0) * 100) > limits.each ? [say.each(item.name, item.unit_price!, limits.each / 100)] : [];
  });
  if (limits.cap !== undefined && Math.round(total * 100) > limits.cap)
    reasons.push(say.cap(total, limits.cap / 100));
  return reasons;
}
