import { fair } from './claims.js';
import type { Dish } from './types.js';

// Checks text the model wrote. Facts must match what the tools returned in this conversation.
export type Facts = {
  dishes: Dish[],
  /** The dishes this reply can be about, for what it says about allergens. */
  about?: Dish[],
  /** Amounts that are true without naming a dish: totals, limits and numbers the user said. */
  amounts: number[], minutes: number[],
  edited: boolean, placed: boolean, cancelled: boolean
};

export const baseName = (name: string) => name.replace(/ \(.*/, '').toLowerCase();
const amount = /(?:₹|\brs\.?|\binr)\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:\/-|rs\b|rupees?\b|rupaye\b|inr\b)/gi;
const duration = /(\d+)\s*(?:-|–|to|se)?\s*(\d+)?\s*(?:min|mins|minutes?|minat)\b/gi;
const denial = /\b(no|nothing|none|not|never|cannot|don't|doesn't|isn't|haven't|nahi|nahin|mat|without)\b|n['’]t\b/i;
// Things Twiggy has no data for. Saying they are unknown is fine. Stating them is not.
const unknown = /\b(minimum order|min order|delivery (?:fee|charges?)|free delivery|discounts?|coupons?|promo\w*|cashback|refund\w*|cash on delivery|\bcod\b|\bupi\b|loyalty|gst|taxes|calories|\bkcal\b)\b/i;
const edit = /\b(added|removed|updated|swapped|replaced|changed (?:it|the|your)|cart mein (?:daal|add)|(?:add|daal|hata|update) (?:kar )?(?:diya|di|diye|gaya))\b/i;
const placement = /\border\b[^.!?]{0,30}\b(?:is|has been|was|ho gaya|successfully|kar diya)\b[^.!?]{0,20}\b(?:placed|confirmed|place)\b|\border (?:place|confirm) (?:ho gaya|kar diya|ho chuka)/i;
const cancellation = /\b(?:order|it)\b[^.!?]{0,30}\b(?:is|has been|was)\b[^.!?]{0,12}\bcancell?ed\b|\bcancel (?:ho gaya|kar diya)/i;

/** Models copy earlier previews from the conversation. Only preview_order can really ask for approval. */
export const imitatesPreview = (text: string) =>
  /^\W*order preview\W*$|\b(?:reply|say|type|likho) "?(?:yes|haan)\b|"?haan"? (?:ya "?yes"? )?likho|nothing is ordered yet|abhi kuch order nahi hua hai|\bapprove\b[^.?!]*\border\b/im.test(text);

/** False when a sentence claims an action that did not happen. */
export function honest(text: string, facts: Facts) {
  return text.split(/(?<=[.!?])\s+|\n/).every(s => denial.test(s) || s.trim().endsWith('?') ||
    ((facts.placed || !placement.test(s)) && (facts.cancelled || !cancellation.test(s)) && (facts.edited || facts.placed || !edit.test(s))));
}

/** The text without the sentences whose facts cannot be matched, and whether any were dropped. Allergen claims are reworded
 * to what the menu lists. promised: a promise of safety was among the dropped ones. */
export function grounded(text: string, facts: Facts) {
  const lower = text.toLowerCase();
  const named = facts.dishes.filter(d => lower.includes(baseName(d.name)));
  const price = (n: number) => facts.amounts.includes(n) || named.some(d => {
    const times = n / d.price;
    return times <= 99 && Math.abs(times - Math.round(times)) < 1e-9 && times >= 1;
  });
  const time = (n: number) => facts.minutes.includes(n) || named.some(d => d.minutes === n);
  let dropped = false;
  let promised = false;
  const about = facts.about ?? facts.dishes;
  const chosen = mentioned(text, about);
  // A dish name is not a claim, whatever words are in it.
  const titles = [...new Set(facts.dishes.flatMap(d => [d.name, d.name.replace(/ \(.*/, '')]))].filter(Boolean).sort((a, b) => b.length - a.length);
  const hidden = titles.length ? new RegExp(titles.map(escaped).join('|'), 'gi') : undefined;
  const claim = (s: string) => {
    const kept: string[] = [];
    const masked = hidden ? s.replace(hidden, name => `\uE000${kept.push(name) - 1}\uE001`) : s;
    const own = mentioned(s, about);
    const result = fair(masked, own.length ? own : chosen.length ? chosen : about);
    if (result.promised) promised = true;
    if (result.text === undefined) { dropped = true; return ''; }
    return result.text.replace(/\uE000(\d+)\uE001/g, (_, i) => kept[+i]!);
  };
  const good = (s: string) => {
    const amounts = [...s.matchAll(amount)].map(m => Number((m[1] ?? m[2])!.replaceAll(',', '')));
    const minutes = [...s.matchAll(duration)].flatMap(m => [m[1], m[2]].filter(Boolean).map(Number));
    // A line that starts like a menu entry must name a dish the tools returned.
    const entry = /^\s*(?:[-*•]|\d+[.)])\s/.test(s) && amounts.length > 0;
    const fine = amounts.every(price) && minutes.every(time) && !(unknown.test(s) && !denial.test(s)) &&
      (!entry || named.some(d => s.toLowerCase().includes(baseName(d.name))) || /total|limit|budget/i.test(s));
    if (!fine) dropped = true;
    return fine;
  };
  const kept = text.split('\n').map(line => line.split(/(?<=[.!?])\s+(?=\S)/).reduce<string[]>((parts, part) => {
    // "1." is a list marker, not a sentence.
    if (parts.length && /^\W*\d+\.$/.test(parts.at(-1)!)) parts[parts.length - 1] += ' ' + part; else parts.push(part);
    return parts;
  }, []).filter(part => !part.trim() || good(part)).map(part => part.trim() ? claim(part) : part).filter((part, i, all) => part || all.length === 1).join(' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text: kept, dropped, ...(promised ? { promised } : {}) };
}

export const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** One spelling for comparing names: no markdown, one kind of space and hyphen. */
const flat = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[*_`]/g, '').replace(/[‐‑‒–—]/g, '-').replace(/[^\S\n]+/g, ' ');
const variant = (name: string) => / (\([^)]*\))/.exec(flat(name))?.[1] ?? '';

/** Dishes in the order the reply names them, so "the first one" means what the user saw. A name shared by several dishes is
 * settled by its size, its restaurant or its price in the same line. If none of these settles it, no dish is guessed. */
export function mentioned(reply: string, dishes: Dish[]) {
  const text = flat(reply);
  type Label = { at: number, end: number, base?: string, place?: string };
  const names = [...new Map([...dishes.map(d => [flat(baseName(d.name)), 'base'] as const), ...dishes.map(d => [flat(d.restaurant), 'place'] as const)]
    .map(([name, kind]) => [kind + name, { name, kind }])).values()].filter(x => x.name.trim()).sort((a, b) => b.name.length - a.name.length);
  const labels: Label[] = [];
  // Longer names first, so "Dosa Hut 2" is not read as "Dosa Hut", nor "Dosa Hut" as a dosa.
  for (const { name, kind } of names) for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}${kind === 'base' ? '(?:e?s)?' : ''}(?![\\p{L}\\p{N}])`, 'gu'))) {
    const end = m.index + m[0].length;
    if (!labels.some(l => m.index < l.end && l.at < end)) labels.push({ at: m.index, end, [kind]: name });
  }
  labels.sort((a, b) => a.at - b.at);
  const found = new Set<Dish>();
  labels.forEach((label, i) => {
    if (label.base === undefined) return;
    const next = labels.slice(i + 1).find(l => l.base !== undefined)?.at ?? text.length;
    const line = text.slice(label.end, next).split('\n')[0]!;
    const size = /^ ?(\([^)\n]*\))/.exec(line)?.[1];
    const own = dishes.filter(d => flat(baseName(d.name)) === label.base);
    let left = own;
    if (size && own.some(d => variant(d.name))) left = own.filter(d => variant(d.name) === size);
    // The restaurant follows the dish, or stands before the first dish of its line.
    const start = text.lastIndexOf('\n', label.at) + 1;
    const after = labels.find(l => l.place !== undefined && l.at >= label.end && l.at < label.end + line.length);
    const before = labels.slice(0, i).filter(l => l.at >= start);
    const place = after ?? (before.some(l => l.base !== undefined) ? undefined : before.at(-1));
    if (place) left = left.filter(d => flat(d.restaurant) === place.place);
    if (left.length > 1) {
      const prices = [...line.matchAll(amount)].map(m => Number((m[1] ?? m[2])!.replaceAll(',', '')));
      const priced = left.filter(d => prices.includes(d.price));
      if (priced.length) left = priced;
    }
    if (left.length > 1 && !size) {
      const plain = left.filter(d => !variant(d.name));
      if (plain.length) left = plain;
    }
    if (left.length === 1) found.add(left[0]!);
  });
  return [...found];
}
