import { foodOf, kindOf, rolesOf, suitsAll, type Suit } from '../commerce/taxonomy.js';
import { includesWords, words } from '../commerce/text.js';
import { combine, cuisinesSaid, isMain, foodsSaid, mealAsked, points, sweetSaid, totals, type Bounds, type Meal, type MealAsk, type MealItem } from './meals.js';
import type { Dish } from './types.js';
import { clean, people } from './understand.js';

// A meal from one kitchen compared with the same meal from several (8G). Planning only: there is one cart for one kitchen, so a plan
// of several kitchens is several orders, each with its own cart, check and yes. Code reads the request and does every sum. No model.

export type PlanAsk = MealAsk & { /** Different kitchens were asked for in words. */ apart?: boolean, cuisines?: string[] };
/** One thing the meal has to have: a whole main course, a dessert, or a food or cuisine that was named. */
export type Need = { kind: 'main' | 'sweet' | 'food' | 'cuisine' | 'side', name: string, /** Portions. */ quantity: number };
export type Plan = {
  /** recommended, cheaper, faster and other have all of it, and so may one. partial has less, and alternative has something else for what cannot be had. */
  kind: 'recommended' | 'one' | 'cheaper' | 'faster' | 'other' | 'partial' | 'alternative', parts: Meal[], total: number,
  /** The later of the separate arrivals. */ minutes: number,
  covers: string[], missing: string[], /** What an alternative has in place of the missing things. */ instead?: string[]
};
/** Why one thing could not be had anywhere in the city. together: each can be had, but not all within the limit. */
export type Finding = { need: string, why: 'not_sold' | 'closed' | 'diet' | 'allergen' | 'excluded' | 'late' | 'price' | 'together', /** The least it would cost, in rupees. */ least?: number, /** The soonest it could come, in minutes. */ soonest?: number };
/** One dish of the city with everything that keeps this person from having it now. */
export type CityDish = { dish: Dish, by: ('closed' | 'diet' | 'allergen' | 'excluded' | 'late' | 'price')[] };

const spaced = (message: string) => ` ${clean(message)} `;
// "A different restaurant" asks for another one, so several have to be said: a plural, or "alag alag".
const several = '(?:(?:do|teen) alag (?:kitchens?|restaurants?|jagah|dukaan\\w*)|(?:different|separate|multiple|two|three|2|3|several) (?:kitchens|restaurants|places|shops)|more than one (?:kitchen|restaurant|place)|(?:alag alag|do|teen) (?:kitchens?|restaurants?|jagah|dukaan\\w*)|kitchens? alag alag)';
const apartSaid = new RegExp(` ${several} `);
const place = new RegExp(`\\b(?:(?:from|in|at|se|mein) )?${several}(?: se)?\\b`, 'gi');
/** A request whose answer may need more than one kitchen: it says so, or it asks for a whole meal with a dessert, two foods or two cuisines. */
export function planAsked(message: string): PlanAsk | undefined {
  const text = spaced(message);
  if (/ (?:one|single|same|ek) (?:hi )?(?:kitchen|restaurant|place|jagah) /.test(text) || / (?:no|not|dont|mat|nahi) (?:\w+ ){0,2}(?:different|separate|multiple|alag) /.test(text)) return;
  if (/^ (?:is|are|was|does|did|has|can i|why|how) /.test(text)) return;
  const apart = apartSaid.test(text), meal = mealAsked(apart ? message.replace(place, ' ') : message);
  const cuisines = cuisinesSaid(message), sweet = sweetSaid(message);
  if (meal) return apart || meal.sweet === 'yes' || (meal.foods?.length ?? 0) > 1 || cuisines.length > 1 ? { ...meal, ...(apart ? { apart } : {}), ...(cuisines.length > 1 ? { cuisines, cuisine: undefined } : {}) } : undefined;
  // "Dinner with dessert" for one person is a whole meal too.
  const course = / (meals?|lunch|dinner|breakfast|khan[ae]) (?:\w+ ){0,3}?(?:with|and|plus|aur|ke saath) (?:a |some |kuch )?(?:desserts?|sweets?|sweet dish|meeth[aei]|mithai) /.exec(text)?.[1];
  if (!apart && course && sweet === 'yes') return { people: people(message) ?? 1, suits: [course === 'lunch' || course === 'dinner' || course === 'breakfast' ? course : 'meal'], sweet };
  if (!apart) return;
  const foods = foodsSaid(message.replace(place, ' '));
  if (!foods.length && sweet !== 'yes' && cuisines.length < 2) return;
  return { people: people(message) ?? 1, suits: ['meal'], apart, ...(foods.length ? { foods } : {}), ...(sweet ? { sweet } : {}), ...(cuisines.length > 1 ? { cuisines } : {}) };
}

/** At most four things, so the combinations stay bounded. */
export function needs(ask: PlanAsk): Need[] {
  const n = ask.people, foods = (ask.foods ?? []).slice(0, 3), cuisines = foods.length ? [] : (ask.cuisines ?? []).slice(0, 2);
  const each = (of: unknown[]) => Math.max(1, Math.ceil(n / of.length));
  const main: Need[] = foods.length ? foods.map(name => ({ kind: 'food', name, quantity: each(foods) }))
    : cuisines.length ? cuisines.map(name => ({ kind: 'cuisine', name, quantity: each(cuisines) })) : [{ kind: 'main', name: 'main course', quantity: n }];
  return [...main, ...(ask.sweet === 'yes' ? [{ kind: 'sweet' as const, name: 'dessert', quantity: n }] : []),
    // Asked for by itself on the planner's page. In a sentence a side belongs to the main course of its kitchen.
    ...(ask.side === 'yes' && ask.apart && main.length < 3 ? [{ kind: 'side' as const, name: 'side dish', quantity: Math.max(1, Math.ceil(n / 2)) }] : [])];
}

/** Whether a dish is what this need is about. A main course is put together by combine, so here only its main dish counts. */
export function serves(d: Dish, need: Need, ask: PlanAsk) {
  const roles = rolesOf(d.name, d.cuisine);
  if (need.kind === 'sweet' || need.kind === 'side') return (need.kind === 'sweet' ? roles.includes('sweet') : roles[0] === 'side') && (need.kind === 'sweet' || ask.heat !== 'mild' || d.spice <= 2);
  if (ask.heat !== undefined && (ask.heat === 'hot' ? d.spice < 3 : d.spice > 2)) return false;
  if (need.kind === 'food') return includesWords(d.name, words(need.name));
  return (roles.includes('whole') || roles.includes('curry')) && suitsAll(kindOf(d.name, d.cuisine), ask.suits) && (need.kind !== 'cuisine' || d.cuisine?.toLowerCase() === need.name);
}

type Option = { meal: Meal, score: number };
const asMeal = (items: MealItem[]): Meal => {
  const d = items[0]!;
  return { restaurant_id: d.restaurant_id, restaurant: d.restaurant, cuisine: d.cuisine ?? '', ...(d.restaurant_rating === undefined ? {} : { rating: d.restaurant_rating }), items, ...totals(items) };
};
/** The best, the cheapest and the fastest of a kitchen, which is all a comparison needs. */
const few = (all: Option[]) => [...new Set([[...all].sort((a, b) => b.score - a.score || a.meal.total - b.meal.total)[0], [...all].sort((a, b) => a.meal.total - b.meal.total)[0],
  [...all].sort((a, b) => a.meal.minutes - b.meal.minutes || b.score - a.score)[0]].filter((o): o is Option => !!o))];
/** What one kitchen's menu can give for one need. */
function ways(menu: Dish[], need: Need, ask: PlanAsk, bounds: Bounds): Option[] {
  const dishes = (of: Dish[], role: MealItem['role'] | undefined) => of.map(d => asMeal([{ ...d, role: role ?? rolesOf(d.name, d.cuisine)[0]!, quantity: need.quantity }]))
    .filter(m => m.total <= bounds.limit && m.minutes <= (bounds.minutes ?? Infinity)).map(meal => ({ meal, score: points(meal, ask, bounds) }));
  // A side that costs as much as the main course is a poor stand-in.
  if (need.kind === 'side') return few(dishes(menu.filter(d => serves(d, need, ask)), 'side').map(o => ({ ...o, score: o.score - o.meal.total / 10 })));
  if (need.kind === 'sweet') return few(dishes(menu.filter(d => serves(d, need, ask)), 'sweet'));
  if (need.kind === 'food') return few(dishes(menu.filter(d => serves(d, need, ask)), undefined));
  const of = need.kind === 'cuisine' ? menu.filter(d => d.cuisine?.toLowerCase() === need.name) : menu;
  const { foods: _, sweet: __, cuisine: ___, ...plain } = ask;
  return few(combine(of, { ...plain, people: need.quantity, suits: ask.suits as Suit[], sweet: 'no' }, bounds).map(meal => ({ meal, score: points(meal, ask, bounds) })));
}

/** How much cheaper or sooner another plan has to be to be worth showing. */
const worthRupees = (total: number) => Math.max(30, total * 0.1), worthMinutes = 10;

/** The options of a whole city, few enough to combine: the best, the cheapest and the fastest of each need, and every option of the kitchens that have all of it. */
function narrowed(options: Option[][], most: number) {
  const whole = [...new Set(options.flat().map(o => o.meal.restaurant_id))].filter(id => options.every(of => of.some(o => o.meal.restaurant_id === id)))
    .map(id => ({ id, score: options.reduce((all, of) => all + Math.max(...of.filter(o => o.meal.restaurant_id === id).map(o => o.score)), 0) })).sort((a, b) => b.score - a.score).slice(0, 3).map(k => k.id);
  return options.map(of => {
    const first = (by: (a: Option, b: Option) => number, n: number) => [...of].sort((a, b) => by(a, b) || a.meal.restaurant_id.localeCompare(b.meal.restaurant_id)).slice(0, n);
    return [...new Set([...first((a, b) => b.score - a.score || a.meal.total - b.meal.total, most), ...first((a, b) => a.meal.total - b.meal.total, most / 2), ...first((a, b) => a.meal.minutes - b.meal.minutes || b.score - a.score, most / 2),
      ...of.filter(o => whole.includes(o.meal.restaurant_id))])];
  });
}

/** menus: what each kitchen may offer this person. limit: the most all parts may cost together. Everything that was asked for comes first, and
    different kitchens when those were asked for. The first plan is the recommended one, or the closest one when nothing has all of it. */
export function compare(menus: Dish[][], ask: PlanAsk, bounds: Bounds, list = needs(ask)): Plan[] {
  const options = narrowed(list.map(need => menus.flatMap(menu => menu.length ? ways(menu, need, ask, bounds) : [])), list.length > 3 ? 4 : 8);
  type Found = { parts: Meal[], total: number, minutes: number, covered: number[], score: number };
  const found: Found[] = [];
  const walk = (at: number, taken: { need: number, option: Option }[], total: number) => {
    if (at === list.length) {
      if (!taken.length) return;
      const by = new Map<string, MealItem[]>();
      for (const { option } of taken) for (const item of option.meal.items) {
        const items = by.get(item.restaurant_id) ?? [], same = items.findIndex(i => i.id === item.id);
        if (same < 0) by.set(item.restaurant_id, [...items, item]);
        else items[same] = { ...items[same]!, quantity: items[same]!.quantity + item.quantity };
      }
      // One order holds at most eight dishes and twenty of each.
      if (by.size > 3 || [...by.values()].some(items => items.length > 8 || items.some(i => i.quantity > 20))) return;
      // The larger part first, which is the order to place first.
      const parts = [...by.values()].map(asMeal).sort((a, b) => b.total - a.total || a.restaurant_id.localeCompare(b.restaurant_id));
      found.push({ parts, total, minutes: Math.max(...parts.map(p => p.minutes)), covered: taken.map(t => t.need), score: taken.reduce((all, t) => all + t.option.score, 0) / taken.length });
      return;
    }
    for (const option of options[at]!) {
      const sum = Math.round((total + option.meal.total) * 100) / 100;
      if (sum <= bounds.limit) walk(at + 1, [...taken, { need: at, option }], sum);
    }
    walk(at + 1, taken, total);
  };
  walk(0, [], 0);
  // More of what was asked for first, then several kitchens if they were asked for, then fewer of them, then the better food. A main course counts before a dessert.
  const weight = (p: Found) => p.covered.reduce((all, i) => all + (list[i]!.kind === 'sweet' ? 1 : 2), 0);
  const apart = (p: Found) => ask.apart && p.parts.length < 2 ? 1 : 0;
  const better = (a: Found, b: Found) => weight(b) - weight(a) || apart(a) - apart(b) || a.parts.length - b.parts.length || b.score - a.score || a.total - b.total || a.minutes - b.minutes;
  found.sort(better);
  const best = found[0];
  if (!best) return [];
  const named = (p: Found, kind: Plan['kind']): Plan => ({ kind, parts: p.parts, total: p.total, minutes: p.minutes, covers: p.covered.map(i => list[i]!.name), missing: list.flatMap((need, i) => p.covered.includes(i) ? [] : [need.name]) });
  const full = best.covered.length === list.length, out = [named(best, full ? 'recommended' : 'partial')], shown = new Set([best]);
  const offer = (p: Found | undefined, kind: Plan['kind']) => { if (p && !shown.has(p)) { shown.add(p); out.push(named(p, kind)); } };
  // What one kitchen alone can do is always said beside a plan of several.
  if (best.parts.length > 1) offer(found.find(p => p.parts.length === 1), 'one');
  const as = found.filter(p => weight(p) === weight(best) && apart(p) === apart(best));
  offer(as.filter(p => best.total - p.total >= worthRupees(best.total)).sort((a, b) => a.total - b.total || better(a, b))[0], 'cheaper');
  offer(as.filter(p => best.minutes - p.minutes >= worthMinutes).sort((a, b) => a.minutes - b.minutes || better(a, b))[0], 'faster');
  // Other food, not only another price for the same.
  const mains = (p: Pick<Found, 'parts'>) => p.parts.flatMap(m => m.items.filter(i => isMain(i) || i.role === 'base')).map(i => foodOf(i.name)), had = out.flatMap(mains);
  if (full) offer(as.find(p => mains(p).some(f => !had.includes(f)) && [...shown].every(o => JSON.stringify(mains(o)) !== JSON.stringify(mains(p)))), 'other');
  return out.slice(0, 3);
}

/** The same plan with something else in place of what cannot be had: a side for a dessert, another main course for a main one. It is never called complete. */
export function instead(menus: Dish[][], ask: PlanAsk, bounds: Bounds, missing: string[]): Plan | undefined {
  const all = needs(ask), kept = all.filter(n => !missing.includes(n.name)), gone = all.filter(n => missing.includes(n.name));
  if (!gone.length) return;
  const other = (need: Need): Need => need.kind === 'sweet' || kept.some(k => k.kind !== 'sweet') ? { kind: 'side', name: 'side dish', quantity: Math.max(1, Math.ceil(ask.people / 2)) } : { kind: 'main', name: 'main course', quantity: need.quantity };
  const added = [...new Map(gone.map(other).map(n => [n.name, n])).values()].filter(n => !kept.some(k => k.name === n.name));
  if (!added.length || kept.length + added.length < 2) return;
  const best = compare(menus, ask, bounds, [...kept, ...added])[0];
  return best && !best.missing.length && (!ask.apart || best.parts.length > 1) ? { ...best, kind: 'alternative', covers: kept.map(n => n.name), missing, instead: added.map(n => n.name) } : undefined;
}

/** Why the plan does not have everything, from every dish of the city. The first limit that leaves nothing over is the reason. */
export function findings(city: CityDish[], ask: PlanAsk, bounds: Bounds, missing: string[]): Finding[] {
  const menus = menusOf(city), free = { ...bounds, limit: 1e6 };
  const alone = needs(ask).filter(n => missing.includes(n.name)).map((need): Finding | undefined => {
    let left = city.filter(c => serves(c.dish, need, ask));
    if (!left.length) return { need: need.name, why: 'not_sold' };
    for (const why of ['closed', 'diet', 'allergen', 'excluded', 'late', 'price'] as const) {
      const next = left.filter(c => !c.by.includes(why));
      if (!next.length) return { need: need.name, why, ...(why === 'price' ? { least: +Math.min(...left.map(c => c.dish.price * need.quantity)).toFixed(2) } : {}), ...(why === 'late' ? { soonest: Math.min(...left.map(c => c.dish.minutes ?? 0)) } : {}) };
      left = next;
    }
    const ways_ = menus.flatMap(menu => ways(menu, need, ask, free));
    if (!ways_.length) return { need: need.name, why: 'not_sold' };
    const least = Math.min(...ways_.map(o => o.meal.total));
    return least > bounds.limit ? { need: need.name, why: 'price', least } : undefined;
  });
  const why = alone.filter((f): f is Finding => !!f);
  if (why.length || !missing.length) return why;
  const least = cheapest(menus, ask, free);
  return missing.map(need => ({ need, why: 'together' as const, ...(least === undefined ? {} : { least }) }));
}
/** The least that everything together costs. */
function cheapest(menus: Dish[][], ask: PlanAsk, free: Bounds) {
  const each = needs(ask).map(need => Math.min(...menus.flatMap(menu => ways(menu, need, ask, free)).map(o => o.meal.total)));
  const total = each.reduce((all, n) => all + n, 0);
  return Number.isFinite(total) ? +total.toFixed(2) : undefined;
}
/** What each kitchen may offer now. */
export const menusOf = (city: CityDish[]) => [...city.reduce((by, c) => c.by.length ? by : by.set(c.dish.restaurant_id, [...by.get(c.dish.restaurant_id) ?? [], c.dish]), new Map<string, Dish[]>()).values()];

export type PlanSaid = { act: 'add', part?: number, plan?: number } | { act: 'next' };
const count: Record<string, number> = { one: 1, two: 2, three: 3, first: 1, second: 2, third: 3, ek: 1, do: 2, teen: 3, '1': 1, '2': 2, '3': 3, pehl: 1, pehle: 1, pehla: 1 };
const n = Object.keys(count).join('|');
/** Words about a plan that was shown. "add meal 1" is about meals and is read elsewhere. */
export function planSaid(message: string): PlanSaid | undefined {
  const text = spaced(message);
  if (/ (?:dont|do not|not|mat|nahi|never|cancel) /.test(text)) return;
  if (/ (?:(?:next|agl[aei]|remaining|other|baaki) (?:wala )?(?:kitchen|part|order of (?:my|the) plan)|continue (?:(?:my|the) )?plan|plan continue|baaki (?:ka )?plan) /.test(text)) return { act: 'next' };
  const found = new RegExp(`^ (?:please )?(?:add |take )?(?:the )?(?:(${n}) )?(?:kitchen|part)(?: (${n}))?(?: (?:of|from) (?:the )?plan (${n}))?(?: (?:add|daal\\w*|dalo))?(?: (?:kar do|karo|please))? $`).exec(text);
  if (!found || !/ (?:add|take|daal\w*|dalo) /.test(text) || !found[1] && !found[2]) return;
  return { act: 'add', part: count[(found[2] ?? found[1])!], ...(found[3] ? { plan: count[found[3]] } : {}) };
}
