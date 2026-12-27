import { foodName } from '../commerce/search.js';
import { kindOf, suitsAll, type Suit } from '../commerce/taxonomy.js';
import type { Past } from '../orders/repeat.js';
import { plain } from './spelling.js';
import type { Dish } from './types.js';

// "Surprise me" (8F.3): food that is new to this person among the food their limits already allow. The searches carry every
// limit, so nothing here can loosen one, and nothing is added or ordered. Novelty is counted against delivered orders and
// against what this conversation showed. No model.

const text = (message: string) => ` ${plain(message).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const asks = / (?:not|other than|outside|beyond|different from|apart from) (?:\w+ ){0,2}(?:my |the )?(?:usual|normal|regular|everyday|typical)(?: \w+)? | (?:usual|roz|roj|rozana|aam taur|hamesha|regular)(?: \w+){0,5} (?:nahi (?:chahiye|khana)|alag|hatke|different) | surprise (?!party|cake|gift)| (?:surpr[iy]se|suprise) (?:me|karo|kar do|kardo) | (?:something|anything|some food|a dish|dishes|food) (?:new|i (?:have not|havent|never) (?:tried|had|eaten|ordered)(?: before)?) | (?:try|trying) (?:something|anything) (?:new|different) | never (?:tried|had|eaten|ordered) | new (?:food|dish\w*|thing) | (?:kuch|koi) (?:naya|nayi|alag) (?:\w+ )?(?:try|khana|khilao|khaana) | (?:kuch|koi) (?:naya|nayi) | naya (?:kuch|try) | (?:kuch |thod[aei] |zara )*(?:hatke|hat ke) | pehle (?:kabhi )?(?:nahi|na) (?:khaya|try kiya|mangaya) /;
/** "Something different" turns a list on screen to other food, which craving.ts does. Without a list it is a wish for a surprise. */
const elsewhere = / (?:something|anything) (?:different|else) | (?:kuch|koi) (?:alag|dusr[aei]) /;
export function surpriseAsked(message: string, listed: boolean) {
  const t = text(message);
  if (/ (?:no|not|dont want|nothing) (?:\w+ )?(?:surprises?|new|different) | (?:naya|alag|surprise) (?:nahi|mat) /.test(t)) return false;
  return asks.test(t) || !listed && elsewhere.test(t);
}
/** Another one of the same kind of answer, while a surprise is on screen. */
export function surpriseAgain(message: string): 'another' | 'cheaper' | 'faster' | undefined {
  const t = text(message);
  if (/ (?:cheaper|less expensive|sasta|sasti|kam (?:daam|price|mehnga)) /.test(t)) return 'cheaper';
  if (/ (?:faster|quicker|sooner|jaldi|fast) /.test(t)) return 'faster';
  if (/ (?:another|again|more|different|else|other|aur|naya|alag|dusr[aei]) /.test(t)) return 'another';
}

export type Evidence = { why: 'new_food' | 'new_kind' | 'cuisine' | 'time' | 'weather' | 'rated', value?: string };
export type Taste = {
  /** Delivered orders novelty is counted against. Undefined when the person switched memory off, so none were read. */
  past?: Past[], cuisines: string[], /** Kinds of food shown in this conversation. */ shown: string[], meal?: Suit, fits?: (d: Dish) => boolean, sky?: string
};
const key = (name: string) => foodName(name).toLowerCase();
export function known(taste: Taste) {
  const foods = new Set((taste.past ?? []).flatMap(o => o.items.map(i => key(i.name))));
  return { foods, kinds: new Set([...foods].map(f => kindOf(f).family)) };
}
/** How new and how suitable a dish is, and what that rests on. Points, not limits: nothing is left out here. */
export function weigh(d: Dish, taste: Taste) {
  const { foods, kinds } = known(taste), kind = kindOf(d.name, d.cuisine), why: Evidence[] = [];
  let points = Math.round(5 * ((d.rating ?? 0) + (d.restaurant_rating ?? 0)));
  const add = (n: number, e?: Evidence) => { points += n; if (e) why.push(e); };
  const fresh = !foods.has(key(d.name));
  if (fresh && taste.past?.length) add(40, { why: 'new_food' });
  if (!kinds.has(kind.family) && taste.past?.length) add(25, { why: 'new_kind', value: kind.family });
  if (!taste.shown.includes(kind.family)) add(15);
  if (d.cuisine && taste.cuisines.includes(d.cuisine)) add(6, { why: 'cuisine', value: d.cuisine });
  if (taste.meal && suitsAll(kind, [taste.meal])) add(12, { why: 'time', value: taste.meal });
  if (taste.fits?.(d)) add(8, { why: 'weather', value: taste.sky });
  if (!why.some(e => e.why === 'new_food' || e.why === 'new_kind') && d.rating !== undefined) why.push({ why: 'rated', value: String(d.rating) });
  return { points, why, fresh };
}
/** The kinds of food most of the earlier orders held, at most two. One order says nothing of what is usual. */
export function mostly(past: Past[] = []) {
  if (past.length < 2) return [];
  const orders = past.map(o => new Set(o.items.map(i => kindOf(i.name).family))), times = (f: string) => orders.filter(o => o.has(f)).length;
  const top = [...new Set(orders.flatMap(o => [...o]))].filter(f => times(f) > 1).sort((a, b) => times(b) - times(a) || a.localeCompare(b)).slice(0, 2);
  return orders.filter(o => top.some(f => o.has(f))).length * 2 > orders.length ? top : [];
}
/** The best `most`, each of another kind of food. Food they ordered before only fills in when nothing new is left. */
export function pick(pool: Dish[], taste: Taste, most = 3) {
  const weighed = pool.map(d => ({ d, ...weigh(d, taste) })).sort((a, b) => b.points - a.points || a.d.price - b.d.price || a.d.id.localeCompare(b.d.id));
  const fresh = weighed.filter(x => x.fresh), from = fresh.length ? fresh : weighed;
  const families = new Set<string>(), kitchens = new Set<string>(), foods = new Set<string>(), out: typeof weighed = [];
  for (const strict of [true, false]) for (const x of from) {
    const family = kindOf(x.d.name, x.d.cuisine).family;
    if (out.length < most && !foods.has(key(x.d.name)) && !families.has(family) && (!strict || !kitchens.has(x.d.restaurant_id))) {
      out.push(x); families.add(family); kitchens.add(x.d.restaurant_id); foods.add(key(x.d.name));
    }
  }
  return { dishes: out, known: !fresh.length && !!taste.past?.length };
}
