import { overstated, type Record_ } from './choice.js';
import { fair } from './claims.js';
import { amounts, duration, fits, type Mention, type Money, type Said } from './figures.js';
import type { Dish } from './types.js';

// Checks text the model wrote. Facts must match what the tools returned in this conversation.
export type Facts = {
  dishes: Dish[],
  /** The dishes this reply can be about, for what it says about allergens. */
  about?: Dish[],
  /** Limits and numbers the person said. They are true as a limit and never as the price of a dish. */
  amounts: number[],
  totals?: Money['totals'], left?: Money['left'], lines?: Money['lines'],
  /** The time of an order and minutes the person said. */
  minutes: number[],
  /** True when a dish keeps every limit the person gave. */
  meets?: (d: Dish) => boolean,
  /** The best price, time or rating of the whole search, looked up when the text claims one. */
  record?: Record_,
  edited: boolean, placed: boolean, cancelled: boolean
};

export const baseName = (name: string) => name.replace(/ \(.*/, '').toLowerCase();
const questioning = /\?\W*$/;
const denial = /\b(no|nothing|none|not|never|cannot|don't|doesn't|isn't|haven't|nahi|nahin|mat|without)\b|n['’]t\b/i;
// Things Twiggy has no data for. Saying they are unknown is fine. Stating them is not.
const unknown = /\b(minimum order|min order|delivery (?:fee|charges?)|free delivery|discounts?|coupons?|promo\w*|cashback|refund\w*|cash on delivery|\bcod\b|\bupi\b|loyalty|gst|taxes|calories|\bkcal\b)\b/i;
const edit = /\b(added|removed|updated|swapped|replaced|changed (?:it|the|your)|cart mein (?:daal|add)|(?:add|daal|hata|update) (?:kar )?(?:diya|di|diye|gaya))\b/i;
const placement = /\border\b[^.!?]{0,30}\b(?:is|has been|was|ho gaya|successfully|kar diya)\b[^.!?]{0,20}\b(?:placed|confirmed|place)\b|\border (?:place|confirm) (?:ho gaya|kar diya|ho chuka)|\border (?:successfully )?(?:placed|confirmed)\b|\b(?:i|we)(?:['’]ve| have)?(?: just| already| now)? (?:placed|ordered|booked)\b/i;
const cancellation = /\b(?:order|it)\b[^.!?]{0,30}\b(?:is|has been|was)\b[^.!?]{0,12}\bcancell?ed\b|\bcancel (?:ho gaya|kar diya)|\border cancell?ed\b/i;

/** "Fits all your limits", "within your time limit". */
const keeping = /\b(?:fits?|meets?|match(?:es)?|respects?|satisf(?:y|ies)|keeps?|within|under)\b[^.!?]*\b(?:your|the|all|aapk[aei])\b[^.!?]*\b(?:limits?|constraints?|criteria|requirements?|conditions?|requests?|deadline|time)\b/i;

/** Models copy earlier previews from the conversation. Only preview_order can really ask for approval. */
export const imitatesPreview = (text: string) =>
  /^\W*order preview\W*$|\b(?:reply|say|type|likho) "?(?:yes|haan)\b|"?haan"? (?:ya "?yes"? )?likho|nothing is ordered yet|abhi kuch order nahi hua hai|\bapprove\b[^.?!]*\border\b/im.test(text);

/** False when a sentence claims an action that did not happen. */
export function honest(text: string, facts: Facts) {
  return text.split(/(?<=[.!?])\s+|\n/).every(s => denial.test(s) || s.trim().endsWith('?') ||
    ((facts.placed || !placement.test(s)) && (facts.cancelled || !cancellation.test(s)) && (facts.edited || facts.placed || !edit.test(s))));
}

/** The text without the sentences whose facts cannot be matched, and whether any were dropped. Allergen claims are reworded
 * to what the menu lists. promised: a promise of safety was among the dropped ones. mixed: a price or a time was said of the
 * wrong dish. before: what the person already sees of this answer, so "it" is still known. */
export function grounded(text: string, facts: Facts, before = '') {
  const money = { limits: facts.amounts, totals: facts.totals ?? [], left: facts.left ?? [], lines: facts.lines ?? [] };
  const read = (s: string): Said => ({ text: flat(s), mentions: mentions(s, facts.dishes, true) });
  const all = [...new Set(read(`${before}\n${text}`).mentions.flatMap(m => m.options))];
  /** The last sentence that named a dish, and the last one of them that was kept. */
  let earlier: Said | undefined;
  let standing: Said | undefined;
  for (const s of before.split(/(?<=[.!?])\s+|\n/)) { const said = read(s); if (said.mentions.length) earlier = standing = said; }
  let mixed = false;
  let dropped = false;
  let promised = false;
  const about = facts.about ?? facts.dishes;
  const chosen = mentioned(text, about);
  // A name is not a claim, whatever words are in it.
  const food = new Set(facts.dishes.flatMap(d => [d.name, d.name.replace(/ \(.*/, '')]).map(n => n.toLowerCase()));
  const titles = [...new Set(facts.dishes.flatMap(d => [d.name, d.name.replace(/ \(.*/, ''), d.restaurant]))].filter(Boolean).sort((a, b) => b.length - a.length);
  const hidden = titles.length ? new RegExp(titles.map(escaped).join('|'), 'gi') : undefined;
  const claim = (s: string) => {
    const kept: string[] = [];
    const masked = hidden ? s.replace(hidden, name => `${food.has(name.toLowerCase()) ? '\uE000' : '\uE002'}${kept.push(name) - 1}\uE001`) : s;
    const own = mentioned(s, about);
    const meant = own.length ? own : chosen.length === 1 ? chosen : [];
    if (overstated(masked, meant, about, facts.record) || facts.meets && !denial.test(masked) && !questioning.test(masked) && keeping.test(masked) && !(meant.length ? meant : about).every(facts.meets)) { dropped = true; return ''; }
    const result = fair(masked, own.length ? own : chosen.length ? chosen : about);
    if (result.promised) promised = true;
    if (result.text === undefined) { dropped = true; return ''; }
    return result.text.replace(/[\uE000\uE002](\d+)\uE001/g, (_, i) => kept[+i]!);
  };
  const good = (s: string) => {
    const said = read(s);
    // A line that starts like a menu entry must name a dish the tools returned.
    const entry = /^\s*(?:[-*•]|\d+[.)])\s/.test(s) && amounts(s).length > 0;
    // "It" may only mean a dish whose sentence is still there, or it would now be read as another one.
    const orphan = !said.mentions.length && !!standing && standing !== earlier;
    const right = fits(said, { ...(orphan || !earlier ? {} : { earlier }), all, money, minutes: facts.minutes, strange: orphan || !said.mentions.length && stranger(s, facts.dishes) });
    if (!right && (said.mentions.length || earlier)) mixed = true;
    const fine = right && !(unknown.test(s) && !denial.test(s)) && (!entry || said.mentions.length > 0 || !!earlier && !stranger(s, facts.dishes) || /total|limit|budget/i.test(s));
    if (said.mentions.length) { earlier = said; if (fine) standing = said; }
    if (!fine) dropped = true;
    return fine;
  };
  // A line that lost all it said goes, and does not leave a gap.
  const kept = text.split('\n').flatMap(line => { const left = line.split(/(?<=[.!?])\s+(?=\S)/).reduce<string[]>((parts, part) => {
    // "1." is a list marker and "Rs." stands before its number. Neither ends a sentence.
    if (parts.length && /^\W*\d+\.$|\b(?:rs|inr)\.$/i.test(parts.at(-1)!)) parts[parts.length - 1] += ' ' + part; else parts.push(part);
    return parts;
  }, []).filter(part => !part.trim() || good(part)).map(part => part.trim() ? claim(part) : part).filter((part, i, all) => part || all.length === 1).join(' '); return left.trim() || !line.trim() ? [left] : []; }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text: kept, dropped, ...(promised ? { promised } : {}), ...(mixed ? { mixed } : {}) };
}

export const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** One spelling for comparing names: no markdown, one kind of space and hyphen. */
const flat = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[*_`]/g, '').replace(/[‐‑‒–—]/g, '-').replace(/[^\S\n]+/g, ' ');
const variant = (name: string) => / (\([^)]*\))/.exec(flat(name))?.[1] ?? '';

/** A capitalised name in a sentence that is no dish or restaurant the tools returned, so its price is not that of the dish before. */
function stranger(s: string, dishes: Dish[]) {
  const names = [...new Set(dishes.flatMap(d => [d.name, d.name.replace(/ \(.*/, ''), d.restaurant]))].filter(Boolean).sort((a, b) => b.length - a.length);
  const rest = names.length ? s.replace(new RegExp(names.map(escaped).join('|'), 'gi'), ' ') : s;
  return /(?<=[\p{L}\p{N}] )(?!(?:I|Rs|INR|ETA|Genie|Nivaala|Price|Cost|Spice|Time|Delivery|Rating|Restaurant|Kitchen|From|Veg)\b)\p{Lu}\p{L}+/u.test(rest);
}

/** Every dish name in the text with the dishes it can mean. strict: the price is not used to choose, because it is what gets checked. */
export function mentions(reply: string, dishes: Dish[], strict = false): Mention[] {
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
  const found: Mention[] = [];
  labels.forEach((label, i) => {
    if (label.base === undefined) return;
    const next = labels.slice(i + 1).find(l => l.base !== undefined)?.at ?? text.length;
    const line = text.slice(label.end, next).split('\n')[0]!;
    // "(₹231, 42 min)" is a price and a time, and no size.
    const size = /^ ?(\((?![^)\n]*(?:₹|\brs\b|\binr\b|\d ?min))[^)\n]*\))/.exec(line)?.[1];
    const own = dishes.filter(d => flat(baseName(d.name)) === label.base);
    let left = own;
    if (size && own.some(d => variant(d.name))) left = own.filter(d => variant(d.name) === size);
    // The restaurant follows the dish, or stands before the first dish of its line.
    const start = text.lastIndexOf('\n', label.at) + 1;
    const after = labels.find(l => l.place !== undefined && l.at >= label.end && l.at < label.end + line.length);
    const before = labels.slice(0, i).filter(l => l.at >= start);
    const place = after ?? (before.some(l => l.base !== undefined) ? undefined : before.at(-1));
    if (place) left = left.filter(d => flat(d.restaurant) === place.place);
    if (left.length > 1 && !strict) {
      const prices = amounts(line);
      const priced = left.filter(d => prices.includes(d.price));
      if (priced.length) left = priced;
    }
    // "Veg Thali (Coastal) (Large)" has two parts in brackets, and a model may write the last one as "(Coastal) – Large".
    if (left.length > 1) {
      const next = line.split(/[₹\d]/)[0]!, sized = left.filter(d => { const last = / \(([^)]*)\)$/.exec(flat(d.name))?.[1]; return last && new RegExp(`^[^\\p{L}]*(?:\\([^)]*\\)[^\\p{L}]*)?${escaped(last)}(?![\\p{L}])`, 'u').test(next); });
      if (sized.length) left = sized;
    }
    if (left.length > 1 && !size) {
      const plain = left.filter(d => !variant(d.name));
      if (plain.length) left = plain;
    }
    found.push({ at: label.at, end: label.end + (size?.length ?? 0) + (size && line.startsWith(' ') ? 1 : 0), options: left });
  });
  return found;
}

/** Dishes in the order the reply names them, so "the first one" means what the user saw. A name shared by several dishes is
 * settled by its size, its restaurant or its price in the same line. If none of these settles it, no dish is guessed. */
export function mentioned(reply: string, dishes: Dish[]) {
  return [...new Set(mentions(reply, dishes).filter(m => m.options.length === 1).map(m => m.options[0]!))];
}
