import { compatible } from '../commerce/search.js';
import type { Diet, Restrictions } from './types.js';

// Reads limits straight from the user's words, so they hold even when the model omits them.
// It only recognizes clear statements, and only ever tightens. Unrecognized wording is left to the model.
const vocabulary: Record<string, string[]> = {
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
const after = new Set(['nahi', 'nahin', 'mat', 'na', 'free', 'allergy', 'allergic', 'intolerant', 'intolerance', 'bina']);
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
          : /^allerg/.test(other) && negative.has(words[at + 1] ?? ''));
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

const strictness: Diet[] = ['nonveg', 'eggetarian', 'veg', 'jain'];
export const stricter = (...diets: (Diet | undefined)[]) => diets.reduce<Diet | undefined>((a, b) =>
  !b ? a : !a || strictness.indexOf(b) > strictness.indexOf(a) ? b : a, undefined);

function statedDiet(text: string): Diet | undefined {
  const words = text.replace(/\b(non[ -]?veg(etarian)?|not (a )?(pure )?(veg|vegetarian|jain))\b/g, ' ');
  const meatless = /\b(no (meat|chicken|non[ -]?veg)|without meat|(non[ -]?veg|meat) (nahi|mat))\b/.test(text);
  return stricter(/\bjain\b/.test(words) ? 'jain' : undefined,
    // "veg biryani" names a dish. It is a filter for that search, not a lasting diet.
    meatless || /\b(vegetarian|vegan|shakahari|(pure|only|sirf|am|main|hoon) veg|veg (hoon|hu|hun|only|khata|khati))\b/.test(words) ? 'veg' : undefined,
    /\beggetarian\b/.test(words) ? 'eggetarian' : undefined);
}

function statedCap(text: string) {
  const money = text.replace(/\b\d+\s*(min|mins|minutes?|minat|km|kms|star|stars|people|log|persons?)\b/g, ' ');
  // "300 each" limits a dish, not the basket.
  if (/\b(each|per|har ek|apiece)\b/.test(money)) return;
  const amount = '(?:₹|rs\\.?|inr)?\\s*((?:\\d{1,3}(?:,\\d{2,3})+|\\d{2,7})(?:\\.\\d{1,2})?)(?:\\s*(?:/-|rs\\.?|rupees?|rupaye|rupay|inr))?';
  const limits: number[] = [];
  const read = (pattern: string, below: boolean) => {
    for (const match of money.matchAll(new RegExp(pattern, 'g'))) {
      limits.push(Math.round(Number(match[1]!.replaceAll(',', '')) * 100) - (below ? 1 : 0));
    }
  };
  read('\\b(?:under|below|less than|cheaper than)\\s+' + amount, true);
  read(amount + '\\s*(?:se|ke)\\s*(?:kam|neeche|niche)\\b', true);
  read('\\b(?:up ?to|within|max(?:imum)?|at most|not more than|no more than|budget(?: is| of| hai)?)\\s+' + amount, false);
  read(amount + '\\s*(?:tak|ke andar|max|budget)\\b', false);
  return limits.filter(n => n > 0).sort((a, b) => a - b)[0];
}

export const none = (): Restrictions => ({ allergens: [], untracked: [] });

export function tighten(old: Restrictions, more: Partial<Restrictions>): Restrictions {
  const diet = stricter(old.diet, more.diet);
  const cap = Math.min(old.cap ?? Infinity, more.cap ?? Infinity);
  return { allergens: [...new Set([...old.allergens, ...more.allergens ?? []])],
    untracked: [...new Set([...old.untracked, ...more.untracked ?? []])],
    ...(diet ? { diet } : {}), ...(Number.isFinite(cap) ? { cap } : {}) };
}

export function stated(message: string): Partial<Restrictions> {
  const text = message.normalize('NFKC').toLowerCase().replace(/['’]/g, '')
    // "No, egg fried rice" answers a question. It does not exclude egg.
    .replace(/^\s*(no|nahi|nahin)\s*[,.!]/, ' ');
  return { allergens: statedAllergens(text), diet: statedDiet(text), cap: statedCap(text), untracked: untrackedAllergens(text) };
}

/** Whether the user's own words back a restriction the model proposed but the reader above missed. */
export const mentionsAvoidance = (message: string) =>
  /\b(no|not|without|avoid|allerg\w*|intoleran\w*|free|nahi|nahin|mat|bina|problem|cant|can't|dont|don't|except)\b/i.test(message);
export const mentionsPrice = (message: string) =>
  /\b(under|below|less|max\w*|budget|kam|tak|andar|within|upto|up to|limit|hundred|sau|rs|rupees?|rupaye)\b|₹/i.test(message) &&
  !/\b(each|per|apiece)\b/i.test(message);

type Line = { name: string, veg_type: string, jain_friendly: boolean, allergens: string[] };
/** Checks a basket with the shared commerce rule. Returns plain reasons, or nothing when it fits. */
export function violations(items: Line[], total: number, limits: Restrictions) {
  const reasons = items.flatMap(item => {
    const held = limits.allergens.filter(a => item.allergens.includes(a) || (a === 'egg' && item.veg_type === 'egg'));
    const line = item as Parameters<typeof compatible>[0];
    if (held.length) return [`${item.name} lists ${held.join(', ').replaceAll('_', ' ')}, which you asked to avoid`];
    return compatible(line, limits.diet ?? 'nonveg', limits.allergens) ? [] : [`${item.name} is not ${limits.diet}`];
  });
  if (limits.cap !== undefined && Math.round(total * 100) > limits.cap)
    reasons.push(`the total ₹${total} is over your ₹${limits.cap / 100} limit`);
  return reasons;
}
