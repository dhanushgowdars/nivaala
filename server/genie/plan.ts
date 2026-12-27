import { foodOf, isMainFood, isOf, kindOf, rolesOf, suitsAll, type Suit } from '../commerce/taxonomy.js';
import { includesWords, words } from '../commerce/text.js';
import { combine, cuisinesSaid, inCourses, isMain, foodsSaid, mealAsked, points, sweetSaid, totals, type Bounds, type Meal, type MealAsk, type MealItem } from './meals.js';
import type { Dish } from './types.js';
import { clean, people } from './understand.js';

// A meal from one kitchen compared with the same meal from several (8G). Planning only: there is one cart for one kitchen, so a plan
// of several kitchens is several orders, each with its own cart, check and yes. Code reads the request and does every sum. No model.

export type PlanAsk = MealAsk & { /** Different kitchens were asked for in words. */ apart?: boolean, /** Each of these is wanted. */ cuisines?: string[],
  /** Any of these will do for the main dishes. */ either?: string[], /** It is a whole meal, so it needs a main dish for everybody, also when only a snack was named. */ whole?: boolean };
/** One thing the meal has to have: a whole main course, a dessert, or a food or cuisine that was named. */
export type Need = { kind: 'main' | 'sweet' | 'food' | 'cuisine' | 'side', name: string, /** Portions. */ quantity: number };
export type Plan = {
  /** recommended, cheaper, faster and other have all of it, and so may one. partial has less, and alternative has something else for what cannot be had. */
  kind: 'recommended' | 'one' | 'cheaper' | 'faster' | 'other' | 'partial' | 'alternative', parts: Meal[], total: number,
  /** The later of the separate arrivals. */ minutes: number,
  covers: string[], missing: string[], /** What an alternative has in place of the missing things. */ instead?: string[]
};
/** Why one thing could not be had anywhere in the city. together: each can be had, but not all within the limit. */
export type Finding = { need: string, kind?: Need['kind'], /** not_meal: it is sold, and none of it is a main dish for this meal. spice: only of another heat. */ why: 'not_sold' | 'not_meal' | 'spice' | 'closed' | 'diet' | 'allergen' | 'excluded' | 'late' | 'price' | 'together', /** The least it would cost, in rupees. */ least?: number, /** The soonest it could come, in minutes. */ soonest?: number };
/** One dish of the city with everything that keeps this person from having it now. */
export type CityDish = { dish: Dish, by: ('closed' | 'diet' | 'allergen' | 'excluded' | 'late' | 'price')[] };

const spaced = (message: string) => ` ${clean(message)} `;
// "A different restaurant" asks for another one, so several have to be said: a plural, or "alag alag".
const several = '(?:alag (?:kitchens?|restaurants?)(?= (?:se|ka|ke) (?:\\w+ ){0,4}(?:mila|plan|combine|mix|bana))|(?:do|teen) alag (?:kitchens?|restaurants?|jagah|dukaan\\w*)|(?:different|separate|multiple|two|three|2|3|several) (?:kitchens|restaurants|places|shops)|more than one (?:kitchen|restaurant|place)|(?:alag alag|do|teen) (?:kitchens?|restaurants?|jagah|dukaan\\w*)|kitchens? alag alag)';
const apartSaid = new RegExp(` ${several} `);
const place = new RegExp(`\\b(?:(?:from|in|at|se|mein) )?${several}(?: se)?\\b`, 'gi');
/** A request whose answer may need more than one kitchen: it says so, or it asks for a whole meal with a dessert, two foods or two cuisines. */
export function planAsked(message: string): PlanAsk | undefined {
  message = inCourses(message);
  const text = spaced(message);
  if (/ (?:one|single|same|ek) (?:hi )?(?:kitchen|restaurant|place|jagah) /.test(text) || / (?:no|not|dont|mat|nahi) (?:\w+ ){0,2}(?:different|separate|multiple|alag) /.test(text)) return;
  if (/^ (?:is|are|was|does|did|has|can (?:i|we) (?!combine|mix|have|get|order)|why|how) /.test(text)) return;
  const joins = / (?:combin\w+|mix\w*|mila|milakar|milake|mila ?kar|together|both|dono) /.test(text);
  const apart = apartSaid.test(text), meal = mealAsked(apart ? message.replace(place, ' ') : message);
  const cuisines = cuisinesSaid(message), sweet = sweetSaid(message), or = / (?:or|ya) /.test(text) && cuisines.length > 1;
  if (meal) return apart || meal.sweet === 'yes' || (meal.foods?.length ?? 0) > 1 || cuisines.length > 1 ? { ...meal, ...(apart ? { apart } : {}), ...(cuisines.length > 1 ? or ? { either: cuisines, cuisine: undefined } : { cuisines, cuisine: undefined } : {}) } : undefined;
  // "Dinner with dessert" for one person is a whole meal too.
  const course = / (meals?|lunch|dinner|breakfast|khan[ae]) (?:\w+ ){0,3}?(?:with|and|plus|aur|ke saath) (?:a |some |kuch )?(?:desserts?|sweets?|sweet dish|meeth[aei]|mithai) /.exec(text)?.[1];
  if (!apart && course && sweet === 'yes') return { people: people(message) ?? 1, suits: [course === 'lunch' || course === 'dinner' || course === 'breakfast' ? course : 'meal'], sweet };
  // "A mix of Chinese and North Indian" is one meal with something of each.
  if (!apart && cuisines.length > 1 && !or && (joins || (people(message) ?? 1) > 1)) return { people: people(message) ?? 2, suits: ['meal'], whole: true, cuisines, ...(sweet ? { sweet } : {}) };
  if (!apart) return;
  const foods = foodsSaid(message.replace(place, ' '));
  // Two kitchens and nothing else: one portion from each, or as many as there are people. The reply names the number.
  if (!foods.length && sweet !== 'yes' && cuisines.length < 2) return joins || / plan /.test(text) ? { people: Math.max(2, people(message) ?? 2), suits: ['meal'], apart, whole: true } : undefined;
  return { people: people(message) ?? 1, suits: ['meal'], apart, ...(foods.length ? { foods } : {}), ...(sweet ? { sweet } : {}), ...(cuisines.length > 1 ? or ? { either: cuisines } : { cuisines } : {}) };
}

/** At most five things, so the combinations stay bounded. The main dishes always add up to the number of people: a snack, a side or a
    dessert that was named comes beside them and never counts as one. */
export function needs(ask: PlanAsk): Need[] {
  const n = ask.people, foods = (ask.foods ?? []).slice(0, 3), cuisines = foods.length ? [] : (ask.cuisines ?? (ask.cuisine ? [ask.cuisine] : [])).slice(0, 2), half = Math.max(1, Math.ceil(n / 2));
  const share = (of: number, at: number) => Math.max(1, Math.floor(n / of) + (at < n % of ? 1 : 0)), mains = foods.filter(isMainFood);
  const named = foods.map((name): Need => ({ kind: 'food', name, quantity: mains.includes(name) ? share(mains.length, mains.indexOf(name)) : rolesOf(name)[0] === 'side' && ask.whole ? half : n }));
  const plain: Need = { kind: 'main', name: 'main course', quantity: n }, extra = ask.sweet === 'yes' || ask.side === 'yes';
  const main: Need[] = foods.length ? [...(ask.whole && !mains.length ? [plain] : []), ...named]
    : cuisines.length ? cuisines.map((name, i) => ({ kind: 'cuisine', name, quantity: share(cuisines.length, i) }))
    // Two people and two kitchens, and nothing else was asked for: each kitchen cooks for one of them.
    : ask.apart && ask.whole && n > 1 && !extra ? [{ ...plain, quantity: half }, { ...plain, name: 'second main course', quantity: n - half }] : [plain];
  return [...main, ...(ask.sweet === 'yes' && !foods.some(f => rolesOf(f).includes('sweet')) ? [{ kind: 'sweet' as const, name: 'dessert', quantity: n }] : []),
    // Asked for by itself on the planner's page. In a sentence a side belongs to the main course of its kitchen.
    ...(ask.side === 'yes' && (ask.apart || ask.whole) && !foods.some(f => rolesOf(f)[0] === 'side') ? [{ kind: 'side' as const, name: 'side dish', quantity: half }] : [])];
}

const heated = (d: Dish, ask: PlanAsk) => ask.heat === undefined || (ask.heat === 'hot' ? d.spice >= 3 : d.spice <= 2);
/** Whether a dish is what this need is about. A main course is put together by combine, so here only its main dish counts. */
export function serves(d: Dish, need: Need, ask: PlanAsk) {
  const roles = rolesOf(d.name, d.cuisine);
  if (need.kind === 'sweet' || need.kind === 'side') return (need.kind === 'sweet' ? roles.includes('sweet') : roles[0] === 'side') && (need.kind === 'sweet' || ask.heat !== 'mild' || d.spice <= 2);
  // How hot a dessert is does not matter.
  if (!heated(d, ask) && !roles.includes('sweet')) return false;
  if (need.kind === 'food') return includesWords(d.name, words(need.name));
  return (roles.includes('whole') || roles.includes('curry')) && suitsAll(kindOf(d.name, d.cuisine), ask.suits) && (need.kind === 'cuisine' ? isOf(d.name, d.cuisine, need.name) : !ask.either || ask.either.some(c => isOf(d.name, d.cuisine, c)));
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
  const { foods: _, sweet: __, cuisine: ___, ...plain } = ask, kinds = need.kind === 'cuisine' ? [need.name] : ask.either;
  return few(combine(menu, { ...plain, ...(kinds ? { kinds } : {}), people: need.quantity, suits: ask.suits as Suit[], sweet: 'no',
    // A side that was asked for is a need of its own there.
    ...(ask.side === 'yes' && (ask.apart || ask.whole) || ask.whole && !ask.side ? { side: 'no' as const } : {}) }, bounds).map(meal => ({ meal, score: points(meal, ask, bounds) })));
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
export function compare(menus: Dish[][], ask: PlanAsk, bounds: Bounds, list = needs(ask), most = 3): Plan[] {
  const options = narrowed(list.map(need => menus.flatMap(menu => menu.length ? ways(menu, need, ask, bounds) : [])), list.length > 4 ? 2 : list.length > 3 ? 4 : 8);
  type Found = { parts: Meal[], total: number, minutes: number, covered: number[], score: number };
  const found: Found[] = [], split = list.some(n => n.name === 'second main course');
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
      // Two kitchens for the same food are no choice at the table.
      if (split) { const foods = taken.flatMap(t => t.option.meal.items.map(i => foodOf(i.name))); if (new Set(foods).size < foods.length) return; }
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
  return out.slice(0, most);
}

/** How complete plans differ from each other and from the first of them. Nothing is said about one that lacks something: it is no cheaper or faster
    way to the same meal. Times are estimates, so a few minutes are no difference. */
export function standing(p: Plan, list: Plan[]) {
  const whole = list.filter(o => !o.missing.length), first = whole[0], eaten = p.parts.flatMap(m => m.items), known = eaten.filter(i => i.rating !== undefined), portions = known.reduce((n, i) => n + i.quantity, 0);
  const rated = portions ? { /** The mean rating of its portions. */ rated: +(known.reduce((n, i) => n + i.rating! * i.quantity, 0) / portions).toFixed(1) } : {};
  if (p.missing.length || !first || whole.length < 2) return { complete: !p.missing.length, ...rated };
  const others = whole.filter(o => o !== p);
  return { complete: true, ...rated, cheapest: others.every(o => o.total > p.total), soonest: others.every(o => o.minutes - p.minutes >= 5), ...(p === first ? {} : { versus: { rupees: +(p.total - first.total).toFixed(2), minutes: p.minutes - first.minutes } }) };
}
/** What is left of a request without the things that cannot be had. Undefined when no main dish is left: a dessert alone is no meal. */
export function without(ask: PlanAsk, missing: string[]): PlanAsk | undefined {
  const all = needs(ask), main = (n: Need) => n.kind === 'main' || n.kind === 'cuisine' || n.kind === 'food' && isMainFood(n.name), kept = all.filter(n => !missing.includes(n.name));
  if (all.some(main) && !kept.some(main)) return;
  const names = kept.map(n => n.name), { foods: _, cuisines: __, cuisine: ___, sweet: ____, side: _____, ...rest } = ask, foods = ask.foods?.filter(f => names.includes(f)), cuisines = kept.filter(n => n.kind === 'cuisine').map(n => n.name);
  return { ...rest, ...(foods?.length ? { foods } : {}), ...(cuisines.length ? { cuisines } : {}), ...(names.includes('dessert') ? { sweet: 'yes' as const } : ask.sweet === 'no' ? { sweet: 'no' as const } : {}), ...(ask.side && (ask.side === 'no' || !missing.includes('side dish')) ? { side: ask.side } : {}) };
}
/** Everything a page needs to answer a request: the plans that have all of it, and only when there are none, what comes closest with a main dish
    for everybody, and the reason for each thing it lacks. Nothing is ever put in the place of a missing thing. */
export function arrange(city: CityDish[], ask: PlanAsk, bounds: Bounds): { complete: Plan[], partial: Plan[], lacking: Finding[] } {
  const menus = menusOf(city), found = compare(menus, ask, bounds, needs(ask), 5), complete = found.filter(p => !p.missing.length);
  if (complete.length) return { complete, partial: found.filter(p => p.missing.length > 0), lacking: [] };
  const missing = found[0]?.missing ?? needs(ask).map(n => n.name), less = without(ask, missing);
  return { complete, lacking: findings(city, ask, bounds, missing), partial: less ? compare(menus, less, bounds, needs(less), 5).filter(p => !p.missing.length).map(p => ({ ...p, kind: 'partial', missing })) : [] };
}

/** The same plan with something else in place of what cannot be had: a side for a dessert, another main course for a main one. It is never called complete. */
export function instead(menus: Dish[][], ask: PlanAsk, bounds: Bounds, missing: string[]): Plan | undefined {
  const all = needs(ask), kept = all.filter(n => !missing.includes(n.name)), gone = all.filter(n => missing.includes(n.name));
  // A side is never put in the place of a main dish or a cuisine. The rest of the plan then has to feed everybody by itself.
  if (!gone.length || gone.some(n => n.kind !== 'sweet') && kept.some(k => k.kind !== 'sweet')) return;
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
    const of = { need: need.name, kind: need.kind };
    if (!left.length) {
      // Sold, but not as this: only of another heat, or no main dish for this meal.
      const { heat: _, ...any } = ask, cooler = ask.heat !== undefined && city.some(c => serves(c.dish, need, any));
      return { ...of, why: cooler ? 'spice' : (need.kind === 'cuisine' ? [need.name] : need.kind === 'main' ? ask.either ?? [] : []).some(k => city.some(c => isOf(c.dish.name, c.dish.cuisine, k))) ? 'not_meal' : 'not_sold' };
    }
    for (const why of ['closed', 'diet', 'allergen', 'excluded', 'late', 'price'] as const) {
      const next = left.filter(c => !c.by.includes(why));
      if (!next.length) return { ...of, why, ...(why === 'price' ? { least: +Math.min(...left.map(c => c.dish.price * need.quantity)).toFixed(2) } : {}), ...(why === 'late' ? { soonest: Math.min(...left.map(c => c.dish.minutes ?? 0)) } : {}) };
      left = next;
    }
    const ways_ = menus.flatMap(menu => ways(menu, need, ask, free));
    if (!ways_.length) return { ...of, why: 'not_meal' };
    const least = Math.min(...ways_.map(o => o.meal.total));
    return least > bounds.limit ? { ...of, why: 'price', least } : undefined;
  });
  const why = alone.filter((f): f is Finding => !!f);
  if (why.length || !missing.length) return why;
  const least = cheapest(menus, ask, free);
  return missing.map(need => ({ need, kind: needs(ask).find(n => n.name === need)?.kind, why: 'together' as const, ...(least === undefined ? {} : { least }) }));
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
