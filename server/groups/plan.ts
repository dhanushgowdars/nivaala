import { compatible } from '../commerce/search.js';
import { foodOf, rolesOf, type Suit } from '../commerce/taxonomy.js';
import { combine, isMain, points, reasons, type Bounds, type Meal, type MealAsk, type Reason } from '../genie/meals.js';
import { matching, points as habit, type Signals, type Why } from '../genie/memory.js';
import type { Dish } from '../genie/types.js';
import { shares, type Person } from './party.js';

// A plan for a whole group (8E.4B): which kitchen can feed everybody, one meal for each person, and what they could share. It uses the meal
// builder (8E.2) for each person and then puts the people together, so that the sum keeps the group's limit. Everything is worked out from the
// menus by these rules. No model takes part, and nothing here chooses, orders or stores anything. Money of people and plans is in paise.

export type Eater = Pick<Person, 'id' | 'diet' | 'allergens' | 'budget' | 'each' | 'taste'> & {
  /** What their own delivered orders show, when their memory is on. It counts for their own meal only. */ liked?: Signals,
  /** Their food in the present kitchen, which a plan never touches. An empty list: they said that they want nothing. */ kept?: { dish: string, quantity: number }[]
};
export type Kitchen = { id: string, name: string, cuisine: string, rating: number, /** Its whole menu, open and in the city. */ dishes: Dish[] };
export type Request = { eaters: Eater[], kitchens: Kitchen[], /** The present kitchen. */ home: string, /** Most for the whole order. */ limit: number,
  /** Food for everyone that the host added already. */ shared: { dish: string, quantity: number }[], /** The meal it is time for. */ now?: Suit };
type Wish = 'heat' | 'appetite';
export type Serving = { person: string, meal: Meal, reasons: Reason[], habit: Why, /** Wishes that nothing within their limits could meet here. */ unmet: Wish[] };
export type Plan = {
  kind: 'best' | 'cheaper' | 'faster' | 'stay' | 'other' | 'closest', kitchen: Omit<Kitchen, 'dishes'>, picks: Serving[],
  /** People for whom this kitchen has no meal within their limits. Only in a plan that is the closest there is. */ missing: string[],
  /** People who keep what they chose, and whose food would be given up by changing the kitchen. */ kept: number, given_up: number,
  shared?: { dish: Dish, quantity: number }, /** Without the food for everyone that is only offered. */ total: number, minutes: number, wishes: { asked: number, met: number }
};
export type Planned = { plans: Plan[], /** Open kitchens in the city, and those that have a meal for every person. */ checked: number, fitting: number,
  /** Why no plan is complete. least is the lowest sum any kitchen needs, and only told when the group's own limit is what stops it. */
  problem?: { why: 'group_budget', least: number } | { why: 'limits', fed: number, people: number } };

/** The bounds of the work, whatever the menus and the group: kitchens worked out in full, meals compared for one person, and sums kept while people are put together. */
export const bounds = { kitchens: 8, options: 12, sums: 400 };
const paise = (rupees: number) => Math.round(rupees * 100);
const spareMinutes = 5;

type Option = { meal: Meal, cost: number, score: number, unmet: Wish[] };
/** Dishes one person may have, by the same rule that search and checkout use. */
const may = (e: Eater, d: Dish) => compatible({ ...d, jain_friendly: !!d.jain_friendly } as Parameters<typeof compatible>[0], e.diet, e.allergens) && !(e.each !== undefined && paise(d.price) > e.each);

/** What the meal builder is asked for. With others at the table a side is something to share, and not one plate for each. */
const asking = ({ taste: { heat, appetite } }: Eater, unmet: Wish[], together: boolean): MealAsk => ({ people: 1, suits: appetite && !unmet.includes('appetite') ? [appetite] : ['meal'], ...(heat && !unmet.includes('heat') ? { heat } : {}), ...(together ? { side: 'no' as const } : {}) });
/** Meals of one kitchen for one person, with every wish if any meal can meet it, and otherwise without the wish that nothing here meets. */
function optionsFor(e: Eater, menu: Dish[], most: number, usual: number, together: boolean, now?: Suit): Option[] {
  const { heat, appetite } = e.taste, dishes = menu.filter(d => may(e, d));
  if (most <= 0 || !dishes.length) return [];
  const tries: Wish[][] = [[], ...(appetite ? [['appetite'] as Wish[]] : []), ...(heat ? [['heat'] as Wish[]] : []), ...(heat && appetite ? [['heat', 'appetite'] as Wish[]] : [])];
  for (const unmet of tries) {
    const ask = asking(e, unmet, together);
    const meals = combine(dishes, ask, { limit: most / 100 });
    if (!meals.length) continue;
    // What somebody says now replaces what they usually do.
    const use = e.liked && { ...e.liked, ...(heat ? { spice: undefined } : {}) };
    const weigh: Bounds = { limit: usual / 100, ...(now ? { now } : {}), ...(use ? { liked: (d: Dish) => habit(matching(d, use as Signals)) } : {}) };
    return meals.map(meal => ({ meal, cost: paise(meal.total), score: points(meal, ask, weigh) - 10 * unmet.length, unmet }));
  }
  return [];
}
/** Only meals that are better than every cheaper one, and of those at most `bounds.options`: the cheapest, the best and an even choice between them. */
function frontier(all: Option[]) {
  const out: Option[] = [];
  for (const o of [...all].sort((a, b) => a.cost - b.cost || b.score - a.score || key(a).localeCompare(key(b)))) if (!out.length || o.score > out.at(-1)!.score) out.push(o);
  if (out.length <= bounds.options) return out;
  return Array.from({ length: bounds.options }, (_, i) => out[Math.round(i * (out.length - 1) / (bounds.options - 1))]!);
}
const key = (o: Option) => o.meal.items.map(i => i.id).join('+');

/** One meal for each person with the most points together, among those whose sum fits into `room`. Sums that are both dearer and worse than another
    are dropped after each person, so this looks at every useful combination without counting them all. */
export function assign(lists: Option[][], room: number): Option[] | undefined {
  type Sum = { cost: number, score: number, last?: Option, before?: Sum };
  // What the people after this one need at least, so that nobody is left with nothing.
  const rest = lists.map((_, i) => lists.slice(i + 1).reduce((n, l) => n + (l[0]?.cost ?? Infinity), 0));
  let sums: Sum[] = [{ cost: 0, score: 0 }];
  for (const [i, list] of lists.entries()) {
    const next = sums.flatMap(before => list.map((last): Sum => ({ cost: before.cost + last.cost, score: before.score + last.score, last, before }))).filter(s => s.cost + rest[i]! <= room)
      .sort((a, b) => a.cost - b.cost || b.score - a.score);
    const good: Sum[] = [];
    for (const s of next) if (!good.length || s.score > good.at(-1)!.score) good.push(s);
    sums = good.length <= bounds.sums ? good : Array.from({ length: bounds.sums }, (_, n) => good[Math.round(n * (good.length - 1) / (bounds.sums - 1))]!);
  }
  if (!sums.length) return;
  const out: Option[] = [];
  for (let s = sums.at(-1)!; s.last; s = s.before!) out.unshift(s.last);
  return out;
}

const mainOf = (o: Option) => o.meal.items.filter(isMain).map(i => foodOf(i.name)).sort().join('+');
/** The same dish for everybody is a poor table. Whoever would get what others before them have is given a main that fewer of them have, when one is nearly as good for this person and the sum still fits. */
function varied(chosen: Option[], lists: Option[][], room: number) {
  let free = room - chosen.reduce((sum, o) => sum + o.cost, 0);
  const seen = new Map<string, number>(), times = (x: Option) => seen.get(mainOf(x)) ?? 0;
  return chosen.map((o, i) => {
    const now = !times(o) ? o : lists[i]!.filter(x => x === o || times(x) < times(o) && x.score >= o.score - 6 && x.cost <= o.cost + free)
      .sort((a, b) => times(a) - times(b) || b.score - a.score || a.cost - b.cost || key(a).localeCompare(key(b)))[0]!;
    free -= now.cost - o.cost;
    seen.set(mainOf(now), times(now) + 1);
    return now;
  });
}

export function planGroup({ eaters, kitchens, home, limit, shared, now }: Request): Planned {
  const n = eaters.length;
  const built = kitchens.map(kitchen => {
    const here = kitchen.id === home, prices = new Map(kitchen.dishes.map(d => [d.id, paise(d.price)] as const));
    const cost = (all: { dish: string, quantity: number }[]) => all.reduce((sum, i) => sum + (prices.get(i.dish) ?? 0) * i.quantity, 0);
    // Changing the kitchen leaves everything behind that was chosen in the old one.
    const table = here ? cost(shared) : 0, staying = eaters.filter(e => here ? e.kept : e.kept?.length === 0), hungry = eaters.filter(e => !staying.includes(e));
    const part = parts(eaters, table), keeps = staying.reduce((sum, e) => sum + cost(e.kept!), 0), room = limit - keeps - table;
    const usual = Math.max(1, Math.floor(room / Math.max(1, hungry.length)));
    // People with the same limits and tastes have the same options.
    const known = new Map<string, Option[]>();
    const options = hungry.map(e => {
      const most = Math.min(e.budget - part.get(e.id)!, room), same = JSON.stringify([e.diet, e.allergens, most, e.each, e.taste, e.liked]);
      if (!known.has(same)) known.set(same, optionsFor(e, kitchen.dishes, most, Math.min(most, usual), n > 1, now));
      return known.get(same)!;
    });
    const cooking = here ? [...shared, ...staying.flatMap(e => e.kept!)].map(i => kitchen.dishes.find(d => d.id === i.dish)?.minutes ?? 0) : [];
    const least = options.reduce((sum, list) => sum + Math.min(...list.map(o => o.cost)), 0), quickest = Math.max(0, ...cooking, ...options.map(list => Math.min(...list.map(o => o.meal.minutes))));
    const mean = options.reduce((sum, list) => sum + Math.max(...list.map(o => o.score)), 0) / Math.max(1, hungry.length);
    return { kitchen, here, table, part, keeps, room, hungry, options, cooking, least, quickest, mean, fed: n - options.filter(list => !list.length).length };
  });
  type Built = typeof built[number];
  const able = built.filter(b => b.fed === n && (b.hungry.length > 0 || b.keeps > 0)), fitting = able.filter(b => b.least <= b.room);

  function make(b: Built, kind: Plan['kind'], lists = b.options, fed = b.hungry): Plan | undefined {
    const found = assign(lists.map(frontier), b.room);
    if (!found) return;
    const chosen = varied(found, lists, kind === 'cheaper' ? found.reduce((sum, o) => sum + o.cost, 0) : b.room);
    const picks = chosen.map((o, i): Serving => {
      const e = fed[i]!, ask = asking(e, o.unmet, n > 1);
      const main = o.meal.items.find(isMain), use = e.liked && { ...e.liked, ...(e.taste.heat ? { spice: undefined } : {}) };
      return { person: e.id, meal: o.meal, unmet: o.unmet, reasons: reasons(o.meal, [o.meal], ask), habit: main && use ? matching(main, use as Signals) : {} };
    });
    const { dishes: _, ...kitchen } = b.kitchen, wishes = fed.reduce((sum, e) => sum + Object.keys(e.taste).length, 0);
    const total = b.keeps + b.table + chosen.reduce((sum, o) => sum + o.cost, 0);
    const plan: Plan = { kind, kitchen, picks, missing: b.hungry.filter(e => !fed.includes(e)).map(e => e.id), kept: n - b.hungry.length, given_up: b.here ? 0 : eaters.filter(e => e.kept?.length).length,
      total, minutes: Math.max(0, ...b.cooking, ...chosen.map(o => o.meal.minutes)), wishes: { asked: wishes, met: wishes - picks.reduce((sum, p) => sum + p.unmet.length, 0) } };
    // Whoever is not fed here still pays a part of shared food, so nothing is offered then.
    const extra = b.table || plan.missing.length || n < 2 || kind === 'cheaper' || kind === 'faster' ? undefined : forTable(b, plan);
    return { ...plan, ...(extra ? { shared: extra } : {}) };
  }
  /** One dish beside the meals that everybody may eat and pay their part of, when what the plan leaves over allows it. Its number is one for every two
      people, as the meal builder counts sides, or one for every four when that is too much. No menu says how many people a dish serves. */
  function forTable({ kitchen, here }: Built, { picks, total, minutes }: Plan): Plan['shared'] {
    const prices = new Map(kitchen.dishes.map(d => [d.id, paise(d.price)] as const)), names = new Map(kitchen.dishes.map(d => [d.id, d.name] as const)), kept = here ? eaters.flatMap(e => e.kept ?? []) : [];
    const eaten = new Set([...picks.flatMap(p => p.meal.items.map(i => foodOf(i.name))), ...kept.map(k => foodOf(names.get(k.dish) ?? ''))]);
    const spent = eaters.map(e => { const own = picks.find(p => p.person === e.id); return own ? paise(own.meal.total) : (here ? e.kept ?? [] : []).reduce((sum, k) => sum + (prices.get(k.dish) ?? 0) * k.quantity, 0); });
    const mild = eaters.some(e => e.taste.heat === 'mild');
    // Never what makes everybody wait.
    const fits = kitchen.dishes.filter(d => !eaten.has(foodOf(d.name)) && !(mild && d.spice > 2) && (d.minutes ?? 0) <= minutes + spareMinutes && eaters.every(e => may(e, d)));
    for (const quantity of new Set([Math.ceil(n / 2), Math.ceil(n / 4)])) for (const role of ['side', 'sweet', 'base'] as const) {
      const [dish] = fits.filter(d => {
        const cost = paise(d.price) * quantity, part = parts(eaters, cost);
        // Something small beside the meals: never more than half of what they cost.
        return rolesOf(d.name, d.cuisine).includes(role) && total + cost <= limit && cost * 2 <= total && eaters.every((e, i) => spent[i]! + part.get(e.id)! <= e.budget);
      }).sort((a, b) => (b.rating ?? 0) * 10 - b.price / 20 - (a.rating ?? 0) * 10 + a.price / 20 || a.price - b.price || a.id.localeCompare(b.id));
      if (dish) return { dish, quantity };
    }
  }

  const checked = kitchens.length, done = (plans: Plan[], problem?: Planned['problem']): Planned => ({ plans, checked, fitting: fitting.length, ...(problem ? { problem } : {}) });
  if (eaters.every(e => e.kept?.length === 0)) return done([]);
  if (!fitting.length) {
    // Everybody finds something in some kitchen, and only the sum is too high. That limit is the group's own, so its amount may be said.
    if (able.length) return done([], { why: 'group_budget', least: Math.min(...able.map(b => b.least + b.keeps + b.table)) });
    const [closest] = built.filter(b => b.hungry.length).sort((a, b) => b.fed - a.fed || Number(b.here) - Number(a.here) || b.kitchen.rating - a.kitchen.rating || a.kitchen.id.localeCompare(b.kitchen.id));
    const some = closest?.hungry.flatMap((e, i) => closest.options[i]!.length ? [{ e, list: closest.options[i]! }] : []) ?? [];
    const plan = closest && some.length ? make(closest, 'closest', some.map(s => s.list), some.map(s => s.e)) : undefined;
    return done(plan ? [plan] : [], { why: 'limits', fed: closest?.fed ?? 0, people: n });
  }

  // Worked out in full: the most promising kitchens, the present one, and those that could turn out cheapest and quickest.
  const by = (score: (b: Built) => number) => [...fitting].sort((a, b) => score(b) - score(a) || a.kitchen.id.localeCompare(b.kitchen.id));
  // Food that people chose already is a reason to stay, and so is the kitchen the host picked, a little.
  const chosen = eaters.filter(e => e.kept?.length).length, settled = (b: { here: boolean }) => b.here ? 4 + 24 * chosen / n : 0;
  const least = (b: Built) => -(b.least + b.keeps + b.table);
  const short = [...new Set([...fitting.filter(b => b.here), ...by(least).slice(0, 2), ...by(b => -b.quickest).slice(0, 2), ...by(b => b.mean + settled(b))])].slice(0, bounds.kitchens);
  // One kitchen cooks for everybody here, so its own rating counts more than in a meal for one. With nobody left to propose for, the food that everybody chose is the plan.
  const worth = (b: Built, p: Plan) => !p.picks.length ? 1000 : p.picks.reduce((sum, x) => sum + points(x.meal, { people: 1, suits: ['meal'] }, { limit: Math.max(1, limit / n / 100), ...(now ? { now } : {}) }) + habit(x.habit) - 10 * x.unmet.length, 0) / Math.max(1, p.picks.length) + settled(b) + 4 * b.kitchen.rating;
  const full = short.flatMap(b => { const plan = make(b, 'other'); return plan ? [{ b, plan, worth: worth(b, plan) }] : []; }).sort((a, b) => b.worth - a.worth || a.plan.total - b.plan.total || a.b.kitchen.id.localeCompare(b.b.kitchen.id));
  if (!full.length) return done([]);
  const [first] = full, plans: Plan[] = [{ ...first!.plan, kind: 'best' }];
  const same = (a: Plan, b: Plan) => a.kitchen.id === b.kitchen.id && String(a.picks.map(p => p.meal.items.map(i => i.id))) === String(b.picks.map(p => p.meal.items.map(i => i.id)));
  const add = (plan?: Plan) => { if (plan && !plans.some(p => same(p, plan))) plans.push(plan); };
  // An alternative is only worth a card when it really saves something: a tenth of the money, or five minutes.
  const cheap = short.flatMap(b => make(b, 'cheaper', b.options.map(list => list.filter(o => o.cost === Math.min(...list.map(x => x.cost))))) ?? []).sort((a, b) => a.total - b.total || a.minutes - b.minutes)[0];
  if (cheap && cheap.total * 10 <= plans[0]!.total * 9) add(cheap);
  const quick = short.flatMap(b => make(b, 'faster', b.options.map(list => list.filter(o => o.meal.minutes <= b.quickest))) ?? []).sort((a, b) => a.minutes - b.minutes || a.total - b.total)[0];
  if (quick && quick.minutes + spareMinutes <= plans[0]!.minutes) add(quick);
  if (!plans.some(p => p.kitchen.id === home)) { const stay = full.find(f => f.b.here); add(stay && { ...stay.plan, kind: 'stay' }); }
  const rest = full.filter(f => !plans.some(p => p.kitchen.id === f.b.kitchen.id));
  add((rest.find(f => f.b.kitchen.cuisine !== first!.b.kitchen.cuisine) ?? rest[0])?.plan);
  return done(plans);
}
/** Each person's part of something everybody pays for, in the way every other sum of a group is split. */
const parts = (people: { id: string }[], cost: number) => new Map([...shares({ people: people as Person[], chosen: [{ person: '', dish: '', shared: true, quantity: 1 }] }, () => cost)].map(([id, p]) => [id, p.shared]));
