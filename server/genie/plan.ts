import { rolesOf, type Suit } from '../commerce/taxonomy.js';
import { includesWords, words } from '../commerce/text.js';
import { combine, cuisinesSaid, foodsSaid, mealAsked, points, sweetSaid, totals, type Bounds, type Meal, type MealAsk, type MealItem } from './meals.js';
import type { Dish } from './types.js';
import { clean, people } from './understand.js';

// A meal from one kitchen compared with the same meal from several (8G). Planning only: there is one cart for one kitchen, so a plan
// of several kitchens is several orders, each with its own cart, check and yes. Code reads the request and does every sum. No model.

export type PlanAsk = MealAsk & { /** Different kitchens were asked for in words. */ apart?: boolean, cuisines?: string[] };
/** One thing the meal has to have: a whole main course, a dessert, or a food or cuisine that was named. */
export type Need = { kind: 'main' | 'sweet' | 'food' | 'cuisine', name: string, /** Portions. */ quantity: number };
export type Plan = {
  kind: 'recommended' | 'one' | 'cheaper' | 'faster', parts: Meal[], total: number,
  /** The later of the separate arrivals. */ minutes: number,
  covers: string[], missing: string[]
};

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
  return [...main, ...(ask.sweet === 'yes' ? [{ kind: 'sweet' as const, name: 'dessert', quantity: n }] : [])];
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
  if (need.kind === 'sweet') return few(dishes(menu.filter(d => rolesOf(d.name, d.cuisine).includes('sweet')), 'sweet'));
  if (need.kind === 'food') return few(dishes(menu.filter(d => includesWords(d.name, words(need.name)) && (ask.heat === undefined || (ask.heat === 'hot' ? d.spice >= 3 : d.spice <= 2))), undefined));
  const of = need.kind === 'cuisine' ? menu.filter(d => d.cuisine?.toLowerCase() === need.name) : menu;
  const { foods: _, sweet: __, cuisine: ___, ...plain } = ask;
  return few(combine(of, { ...plain, people: need.quantity, suits: ask.suits as Suit[], sweet: 'no' }, bounds).map(meal => ({ meal, score: points(meal, ask, bounds) })));
}

/** How much cheaper or sooner another plan has to be to be worth showing. */
const worthRupees = (total: number) => Math.max(30, total * 0.1), worthMinutes = 10;

/** menus: what each kitchen may offer this person. limit: the most all parts may cost together. The first plan is the recommended one. */
export function compare(menus: Dish[][], ask: PlanAsk, bounds: Bounds): Plan[] {
  const list = needs(ask), options = list.map(need => menus.flatMap(menu => menu.length ? ways(menu, need, ask, bounds) : []));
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
  // More of what was asked for first, then fewer kitchens, then the better food. A main course counts before a dessert.
  const weight = (p: Found) => p.covered.reduce((all, i) => all + (list[i]!.kind === 'sweet' ? 1 : 2), 0);
  const better = (a: Found, b: Found) => weight(b) - weight(a) || a.parts.length - b.parts.length || b.score - a.score || a.total - b.total || a.minutes - b.minutes;
  found.sort(better);
  const best = found[0];
  if (!best) return [];
  const named = (p: Found, kind: Plan['kind']): Plan => ({ kind, parts: p.parts, total: p.total, minutes: p.minutes, covers: p.covered.map(i => list[i]!.name), missing: list.flatMap((need, i) => p.covered.includes(i) ? [] : [need.name]) });
  const out = [named(best, 'recommended')], shown = new Set([best]);
  const offer = (p: Found | undefined, kind: Plan['kind']) => { if (p && !shown.has(p)) { shown.add(p); out.push(named(p, kind)); } };
  // What one kitchen alone can do is always said beside a plan of several.
  if (best.parts.length > 1) offer(found.find(p => p.parts.length === 1), 'one');
  const as = found.filter(p => weight(p) === weight(best));
  offer(as.filter(p => best.total - p.total >= worthRupees(best.total)).sort((a, b) => a.total - b.total || better(a, b))[0], 'cheaper');
  offer(as.filter(p => best.minutes - p.minutes >= worthMinutes).sort((a, b) => a.minutes - b.minutes || better(a, b))[0], 'faster');
  return out.slice(0, 3);
}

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
