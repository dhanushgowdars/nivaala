import { foodName } from '../commerce/search.js';
import { plain } from './spelling.js';
import type { Meal } from './meals.js';

// Which meal or plan that was shown a message means (9B): "order Chaat Darbar 92 combination of 456", "the ₹456 one", "Masala Cafe wala
// combo le lo". A number may be part of a kitchen's name, a price, a place in the list or a count, so it is only read as one of those that
// an offer really has. Every word must be accounted for. A word that is not means the message says something else, and it is read as such.
// No model, and nothing is added by this.

export type Shown = { /** Which offer it was in, the newest first from 0. */ offer: number, /** Its number in that offer, from 1. */ n: number, kind: 'meal' | 'plan', parts: Pick<Meal, 'restaurant' | 'items' | 'total'>[], total: number };
export type Reference = { /** The shown ones that fit the words, newest first. Several when the words do not tell them apart. */ hits: Shown[], /** The words ask to have it, and not only to see it. */ take: boolean };

const ordinals: Record<string, number> = { first: 1, '1st': 1, pehla: 1, pehli: 1, pehle: 1, pahla: 1, second: 2, '2nd': 2, doosra: 2, doosri: 2, dusra: 2, dusri: 2, third: 3, '3rd': 3, teesra: 3, teesri: 3, tisra: 3 };
const counts: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, ek: 1, do: 2, teen: 3, char: 4 };
const placed = new Set(['option', 'number', 'no', 'meal', 'combo', 'combination', 'plan']);
const naming = new Set(['combo', 'combos', 'combination', 'combinations', 'meal', 'meals', 'plan', 'plans', 'option', 'choice', 'one', 'wala', 'wali', 'wale', 'waala', 'waali']);
const choosing = new Set('order add take get buy choose select pick want chahiye lelo le lo lena lunga lungi mangwao mangwa mangwado manga mangao mangado daal dal dalo daalo daaldo book have confirm go checkout'.split(' '));
const filler = new Set(`the a an this that it of for from at in with worth costing price priced rs rupees rupee rupaye rupay rupaiye inr please pls ji bhai yaar ok okay yes haan ha ill i will would like lets let us me mujhe
  kar karo kardo karna do de dena dijiye to my mera mere hi ko ka ki ke se mein and aur plus now abhi just only sirf restaurant kitchen place you showed shown suggested dikhaya dikhaye jo which is was khana food dish dishes set us is wo woh vo ye yeh hai total together`.split(/\s+/));

/** One spelling for the ways a kitchen's name is written: "darbaar" and "darbar", "chat" and "chaat". */
const sound = (word: string) => word.replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/([a-z])\1/g, '$1').replace(/ph/g, 'f').replace(/w/g, 'v').replace(/(?<=[bcdgkt])h/g, '');
function apart(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) for (let j = 1, before = row[0]!, now = row[0] = i; j <= b.length; j++) { now = Math.min(row[j]! + 1, row[j - 1]! + 1, before + (a[i - 1] === b[j - 1] ? 0 : 1)); before = row[j]!; row[j] = now; }
  return row[b.length]!;
}
const alike = (said: string, name: string) => { const a = sound(said), b = sound(name); return a === b || Math.min(a.length, b.length) > 4 && apart(a, b) <= (Math.min(a.length, b.length) > 7 ? 2 : 1); };
const split = (text: string) => text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

/** The words of the message, with an amount as one whole number. */
const tokens = (message: string) => split(plain(message).replace(/(\d),(?=\d{2,3}\b)/g, '$1').replace(/(\d+)\.(\d{1,2})\b/g, (_, whole, part) => String(Math.round(Number(`${whole}.${part}`)))));

/** What of the message this one accounts for. Undefined when a word is left that it cannot explain. */
function explained(said: string[], one: Shown) {
  const used = new Set<number>(), free = (i: number) => i < said.length && !used.has(i);
  let kitchens = 0, price = false, place = false, dishes = 0;
  for (const { restaurant } of one.parts) {
    const name = split(restaurant), letters = name.filter(w => !/^\d+$/.test(w)), number = name.find(w => /^\d+$/.test(w));
    const at = said.findIndex((_, i) => letters.every((w, x) => free(i + x) && alike(said[i + x]!, w)));
    if (at < 0) continue;
    letters.forEach((_, x) => used.add(at + x));
    if (number && free(at + letters.length) && said[at + letters.length] === number) used.add(at + letters.length);
    kitchens++;
  }
  for (let i = 0; i < said.length; i++) if (free(i)) {
    const n = Number(said[i]);
    if (/^\d{2,}$/.test(said[i]!) && Math.abs(one.total - n) < 1) { used.add(i); price = true; continue; }
    const at = ordinals[said[i]!] ?? (i > 0 && placed.has(said[i - 1]!) ? counts[said[i]!] ?? (/^\d$/.test(said[i]!) ? n : undefined) : undefined);
    if (at !== undefined && at === one.n) { used.add(i); place = true; }
  }
  for (const item of one.parts.flatMap(p => p.items)) {
    const name = split(foodName(item.name)), hits = said.flatMap((w, i) => free(i) && !filler.has(w) && w.length > 2 && name.some(x => alike(w, x) || alike(w.replace(/s$/, ''), x)) ? [i] : []);
    if (!hits.length) continue;
    dishes++;
    const before = hits[0]! - 1;
    hits.forEach(i => used.add(i));
    // "2 veg hakka noodles" is how many that meal has.
    if (before >= 0 && free(before) && (counts[said[before]!] ?? Number(said[before])) === item.quantity) used.add(before);
  }
  if (said.some((w, i) => !used.has(i) && !filler.has(w) && !naming.has(w) && !choosing.has(w))) return;
  return { kitchens, price, place, dishes, score: kitchens * 3 + (price ? 3 : 0) + (place ? 2 : 0) + dishes };
}

/** The meal or plan a message points at. Empty hits: it clearly means one, and none fits. Undefined: it is about something else.
    A place in the list alone, such as "add meal 2", is only read here for a plan, because meals have their own words. */
export function refer(message: string, shown: Shown[]): Reference | undefined {
  if (!shown.length || /\?\s*$/.test(message)) return;
  const said = tokens(message), text = ` ${said.join(' ')} `;
  if (/ (?:not|dont|no|nahi|nahin|mat|cancel|remove|replace|instead|without|bina|under|below|within|tak|budget|limit|less|kam|per|person|people|log|logon) /.test(text)) return;
  const take = said.some(w => choosing.has(w)) || / (?:de do|dedo|de dena|de dijiye|dijiye|kar do|kardo|please|pls) /.test(text), named = said.some(w => naming.has(w)), plan = / plans? /.test(text);
  const fits = shown.flatMap(one => {
    if (plan && one.kind !== 'plan') return [];
    const e = explained(said, one);
    if (!e || !(e.kitchens || e.price || e.dishes && named || e.place && one.kind === 'plan')) return [];
    // A place counts in the newest offer. In an older one it needs the kitchen or the price beside it.
    if (e.place && !e.kitchens && !e.price && one.offer > 0) return [];
    return [{ one, score: e.score }];
  });
  if (!fits.length) return named && take && / (?:combos?|combinations?|meals?|plans?|options?) (?:(?:of|for|at|worth|rs|wala|wali) )*\d{2,} | \d{2,} (?:(?:rs|rupees|rupaye|ka|ki|wala|wali) )*(?:combos?|combinations?|meals?|plans?) /.test(text) ? { hits: [], take } : undefined;
  const best = Math.max(...fits.map(f => f.score)), same = (x: Shown) => JSON.stringify([x.kind, x.total, x.parts.map(p => [p.restaurant, p.items.map(i => [i.id, i.quantity])])]);
  const hits = [...new Map(fits.filter(f => f.score === best).map(f => f.one).sort((a, b) => b.offer - a.offer).map(o => [same(o), o])).values()].sort((a, b) => a.offer - b.offer || a.n - b.n);
  return { hits, take };
}
