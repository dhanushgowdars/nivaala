import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import { evaluation } from '../auth/input.js';
import { accounts } from '../auth/service.js';
import { readLimits } from '../commerce/limits.js';
import { isOf } from '../commerce/taxonomy.js';
import { report } from '../log.js';
import { readCity } from './city.js';
import { choose, isMain, type Bounds } from './meals.js';
import { matching, memoryService, points as habit, signals } from './memory.js';
import { arrange, compare, findings, menusOf, needs, standing, without, type CityDish, type Finding, type Plan, type PlanAsk } from './plan.js';
import { needSaid, replies, rupees } from './replies.js';
import type { Dish } from './types.js';
import { skyPoints, suitsSky, type Marked } from './sky.js';
import type { WeatherService } from '../weather.js';

// The Meal Planner page (9B). A form in place of a sentence: it fills in what Genie would have read from words and hands it to the same
// meal builder and the same comparison of kitchens. Nothing is worked out twice, no model is asked, and nothing is added or ordered.
// A plan is complete or it is not (9B.2): only complete ones are compared with each other, and what one lacks is never filled with something else.
const food = z.string().trim().min(2).max(40).regex(/^[\p{L}\p{M}][\p{L}\p{M}\p{N} '&-]*$/u);
export const planQuery = z.strictObject({
  /** both: one kitchen and several, compared with each other. */
  mode: z.enum(['one', 'several', 'both']), meal: z.enum(['breakfast', 'lunch', 'dinner', 'light', 'filling', 'meal']), people: z.int().min(1).max(20), budget: evaluation.shape.budget,
  /** Main dishes or foods that were named. */ foods: z.array(food).max(2).default([]), cuisines: z.array(z.enum(['South Indian', 'North Indian', 'Chinese', 'Healthy', 'Seafood', 'Biryani', 'Street Food'])).max(2).default([]),
  /** With two cuisines: whether either will do, or a main dish of each is wanted. */ match: z.enum(['either', 'both']).default('either'),
  dessert: z.boolean().default(false), side: z.boolean().default(false), heat: z.enum(['hot', 'mild']).optional(), minutes: z.int().min(10).max(120).optional()
});
export type PlanQuery = z.output<typeof planQuery>;
type Solved = { complete: Plan[], partial: Plan[], lacking: Finding[], /** What no single kitchen has together, though each can be had. */ split?: string[] };

function asked(q: PlanQuery): PlanAsk {
  const cuisines = q.cuisines.map(c => c.toLowerCase());
  return { people: q.people, suits: [q.meal], whole: true, ...(q.foods.length ? { foods: q.foods } : {}), ...(q.dessert ? { sweet: 'yes' } : {}), ...(q.side ? { side: 'yes' } : {}), ...(q.heat ? { heat: q.heat } : {}),
    ...(cuisines.length ? cuisines.length > 1 && q.match === 'either' ? { either: cuisines } : { cuisines } : {}) };
}
/** The same request, from one kitchen each. */
function alone(city: CityDish[], ask: PlanAsk, bounds: Bounds): Solved {
  const menus = menusOf(city), all = needs(ask);
  const of = (want: PlanAsk) => {
    const pool = menus.flatMap(menu => compare([menu], want, bounds, needs(want), 5)).filter(p => !p.missing.length), meals = pool.map(p => p.parts[0]!), list = choose(meals, want, bounds, { most: 3 }), best = list[0];
    if (best) for (const [first, enough] of [[[...meals].sort((a, b) => a.total - b.total || a.minutes - b.minutes)[0]!, Math.min(...list.map(m => m.total)) - Math.max(30, best.total * 0.1)], [[...meals].sort((a, b) => a.minutes - b.minutes || a.total - b.total)[0]!, undefined]] as const)
      if (!list.includes(first) && (enough === undefined ? Math.min(...list.map(m => m.minutes)) - first.minutes >= 10 : first.total <= enough)) list.push(first);
    return list.map(m => pool.find(p => p.parts[0] === m)!);
  };
  const complete = of(ask);
  if (complete.length) return { complete, partial: [], lacking: [] };
  // The kitchen that lacks least says what has to be left out.
  const weight = (p: Plan) => p.missing.reduce((n, name) => n + (['sweet', 'side'].includes(all.find(x => x.name === name)!.kind) ? 1 : 2), 0);
  const missing = menus.flatMap(menu => compare([menu], ask, bounds, all, 1)).sort((a, b) => weight(a) - weight(b))[0]?.missing ?? all.map(n => n.name);
  const less = without(ask, missing), lacking = findings(city, ask, bounds, missing), apart = lacking.every(f => f.why === 'together');
  return { complete, lacking: apart ? [] : lacking, ...(apart ? { split: all.map(n => needSaid(n.name, n.kind)) } : {}), partial: less ? of(less).map(p => ({ ...p, kind: 'partial', missing })) : [] };
}
const same = (p: Plan) => p.parts.map(m => m.items.map(i => `${i.id}*${i.quantity}`).sort().join()).sort().join('|');
function solve(city: CityDish[], q: PlanQuery, bounds: Bounds): Solved {
  const ask = asked(q), several = () => arrange(city, { ...ask, apart: true }, bounds);
  if (q.mode !== 'both') return q.mode === 'one' ? alone(city, ask, bounds) : several();
  const one = alone(city, ask, bounds), more = several();
  // One kitchen that has all of it comes first: it is one order and one delivery. What several kitchens can do is beside it.
  const mixed = more.complete.filter(p => p.parts.length > 1), seen = new Set<string>(), list = [...one.complete.slice(0, 1), ...mixed.slice(0, 2), ...one.complete.slice(1), ...mixed.slice(2), ...more.complete].filter(p => !seen.has(same(p)) && seen.add(same(p)));
  if (list.length) return { complete: list.slice(0, 4).map((p, i) => i && p.kind === 'recommended' ? { ...p, kind: 'other' } : p), partial: [], lacking: [], ...(one.complete.length ? {} : { split: one.split ?? needs(ask).map(n => needSaid(n.name, n.kind)) }) };
  // The one that lacks less is the closest.
  const lack = (s: Solved) => s.partial[0]?.missing.length ?? Infinity, near = lack(more) < lack(one) || !one.partial.length ? more : one;
  return { complete: [], lacking: more.lacking.length ? more.lacking : one.lacking, partial: near.partial.slice(0, 2) };
}

/** Requirements a person can change themselves. None is ever changed for them, and diet and allergens are not among them. */
type Change = { say: string, set: Partial<Pick<PlanQuery, 'match' | 'cuisines' | 'dessert' | 'side' | 'mode' | 'budget' | 'foods'>> & { minutes?: number | null, heat?: null }, /** The least a complete plan then costs. */ from: number, kitchens: number };
function changes(city: CityDish[], q: PlanQuery, bounds: Bounds, most: number): Change[] {
  const list: Omit<Change, 'from' | 'kitchens'>[] = [
    ...(q.cuisines.length > 1 && q.match === 'both' ? [{ say: `Accept either ${q.cuisines.join(' or ')}`, set: { match: 'either' as const } }] : []),
    ...(q.mode === 'one' ? [{ say: 'Compare several kitchens too', set: { mode: 'both' as const } }] : []),
    ...(q.dessert ? [{ say: 'Leave out the dessert', set: { dessert: false } }, ...(q.side ? [] : [{ say: 'Have a side dish and no dessert', set: { dessert: false, side: true } }])] : []),
    ...(q.side ? [{ say: 'Leave out the side dish', set: { side: false } }] : []),
    ...(q.minutes ? [{ say: 'Allow any delivery time', set: { minutes: null } }] : []),
    ...(q.heat ? [{ say: 'Allow any spice level', set: { heat: null } }] : []),
    ...(q.foods.length > 1 ? q.foods.map(f => ({ say: `Leave out ${f}`, set: { foods: q.foods.filter(x => x !== f) } })) : []),
    ...(q.cuisines.length ? [{ say: 'Allow any cuisine', set: { cuisines: [] } }] : [])
  ];
  const put = (sets: Change['set'][]): PlanQuery => { const { ...next } = Object.assign({}, q, ...sets) as PlanQuery; for (const k of ['minutes', 'heat'] as const) if (next[k] === null) delete next[k]; return next; };
  const works = (sets: Change['set'][], limit = bounds.limit): Pick<Change, 'from' | 'kitchens'> | undefined => {
    const next = put(sets), { minutes: _, ...open } = bounds, best = solve(next.minutes ? city : timeless(city), next, { ...open, limit, ...(next.minutes ? { minutes: next.minutes } : {}) }).complete.sort((a, b) => a.total - b.total)[0];
    return best && { from: best.total, kitchens: best.parts.length };
  };
  const out: Change[] = [];
  // More money first, and only up to what this person saved as their own limit.
  if (most > bounds.limit) { const found = works([], most); if (found) { const budget = Math.min(most, Math.ceil(found.from / 10) * 10); out.push({ say: `Raise the total to ${rupees(budget)}`, set: { budget }, ...found }); } }
  for (const c of list) { const found = works([c.set]); if (found) out.push({ ...c, ...found }); }
  if (!out.length) pairs: for (const [i, a] of list.entries()) for (const b of list.slice(i + 1)) {
    if (Object.keys(a.set).some(k => k in b.set)) continue;
    const found = works([a.set, b.set]);
    if (found) { out.push({ say: `${a.say}, and ${b.say[0]!.toLowerCase()}${b.say.slice(1)}`, set: { ...a.set, ...b.set }, ...found }); if (out.length > 2) break pairs; }
  }
  return out.slice(0, 5);
}
const timeless = (city: CityDish[]): CityDish[] => city.map(c => c.by.includes('late') ? { ...c, by: c.by.filter(b => b !== 'late') } : c);

/** weather: moves meals that suit it a little up, as it does in Genie's lists. Without a report nothing changes. */
export async function planMeals(db: NodePgDatabase, userId: string, q: PlanQuery, weather?: WeatherService) {
  const saved = await accounts(db).read(userId), held = await readLimits(db, userId), say = replies('en');
  // An amount for the order in the cart is about that order. A plan of several kitchens is no cart.
  const own = [saved.budget, ...(q.mode === 'one' && held.cap !== undefined ? [held.cap / 100] : [])], limit = Math.min(q.budget, ...own);
  const query = { ...(q.minutes ? { max_eta_minutes: q.minutes } : {}), ...(held.each === undefined ? {} : { max_price: held.each / 100 }) };
  const city = await readCity(db, userId, query), menus = menusOf(city);
  let use: ReturnType<typeof signals>;
  // Taste only orders what fits. Without it there is still a plan.
  try { const learned = await memoryService(db, userId).read(); use = signals(learned, { ...query, ...(q.heat ? { max_spice: 5 } : {}) }, ''); } catch (error) { report('memory_unavailable', error); }
  const report_ = await weather?.read(saved.city), sky = report_ && report_.sky !== 'neutral' ? report_.sky as Marked : undefined, suits = (d: Dish) => !!sky && suitsSky(d, sky);
  const bounds: Bounds = { limit, ...(sky ? { sky: { fits: suits, points: skyPoints({ asked: false }) } } : {}), ...(q.minutes ? { minutes: q.minutes } : {}), ...(use ? { liked: (d: Dish) => habit(matching(d, use)) } : {}) };
  const { complete, partial, lacking, split } = solve(city, q, bounds), best = complete[0], list = needs(asked(q)), named = (name: string) => needSaid(name, list.find(n => n.name === name)?.kind);
  /** Why the first plan stands first, from what the order of the plans is made of. It only says it and changes no order. The amounts and the labels are on the card already. */
  const reasons = (p: Plan): string[] => {
    if (p !== best || complete.length < 2) return [];
    const rated = (o: Plan) => standing(o, complete).rated ?? 0, usual = use && p.parts.flatMap(m => m.items).filter(i => isMain(i) && habit(matching(i, use!)) > 0).map(i => i.name);
    const why = [...(q.mode === 'both' && p.parts.length === 1 && complete.some(o => o.parts.length > 1) ? ['one kitchen has all of it, so it is one order and one delivery'] : p.parts.length > 1 && complete.every(o => o.parts.length >= p.parts.length) && complete.some(o => o.parts.length > p.parts.length) ? ['it needs the fewest kitchens'] : []),
      ...(complete.every(o => o === p || rated(o) < rated(p)) ? [`its dishes are rated highest of these plans, ${rated(p).toFixed(1)} on average`] : []),
      ...(usual?.length ? [`${[...new Set(usual)].slice(0, 2).join(' and ')} ${new Set(usual).size > 1 ? 'are' : 'is'} close to what you often order`] : [])];
    return why.length ? why : ['the best balance of rating, price and delivery time of these plans'];
  };
  const show = (p: Plan) => {
    const mains = p.parts.flatMap(m => m.items).filter(isMain).reduce((n, i) => n + i.quantity, 0);
    return { ...p, ...standing(p, complete), left: +(limit - p.total).toFixed(2), covers: p.covers.map(named), missing: p.missing.map(named), /** Main dishes, one for each person. */ mains,
      why: sky && p.parts.some(m => m.items.some(suits)) ? [`${[...new Set(p.parts.flatMap(m => m.items).filter(suits).map(i => i.name))].slice(0, 2).join(' and ')} ${p.parts.flatMap(m => m.items).filter(suits).length > 1 ? 'suit' : 'suits'} ${{ rainy: 'the rain', cool: 'the cool weather', hot: 'the heat' }[sky]}`, ...reasons(p)] : reasons(p), parts: p.parts.map(m => ({ ...m, limit, left: +(limit - p.total).toFixed(2), why: [] as string[] })) };
  };
  // Either cuisine will do. When one of them cannot be had, that is said and not left to be noticed.
  const absent = best && q.match === 'either' && q.cuisines.length > 1 ? q.cuisines.map(c => c.toLowerCase()).filter(c => !complete.some(p => p.parts.some(m => m.items.some(i => isMain(i) && isOf(i.name, i.cuisine, c)))))
    .flatMap(c => findings(city, { people: q.people, suits: [q.meal], whole: true, cuisines: [c] }, bounds, [c]).filter(f => f.why !== 'together')) : [];
  const together = (list_: string[]) => list_.map((n, i) => (i ? i === list_.length - 1 ? ' and a ' : ', a ' : 'a ') + n).join('');
  const reason = complete.length ? undefined : split ? `Every part of this can be had in ${saved.city}, but no single kitchen has ${together(split)} within ${rupees(limit)}${q.minutes ? ` and ${q.minutes} minutes` : ''}.` : lacking.length ? say.plan.lacking(lacking, saved.city, limit) : say.plan.none;
  // A higher total is offered only up to the limits this person set themselves.
  const change = complete.length ? [] : changes(city, q, bounds, Math.min(...own));
  return { limit, limited_by: limit === q.budget ? 'asked' as const : limit === saved.budget ? 'saved' as const : 'order' as const, ...(sky && complete.some(p => p.parts.some(m => m.items.some(suits))) ? { weather: { sky, city: saved.city, condition: report_!.condition } } : {}), checked: menus.length, kept: { city: saved.city, diet: saved.diet, allergens: saved.allergens },
    asked: list.map(n => ({ name: needSaid(n.name, n.kind), quantity: n.quantity })), ...(reason ? { reason } : {}), ...(absent.length ? { also: say.plan.lacking(absent, saved.city, limit).replace(/^[^:]+: (.)/, (_, l: string) => l.toUpperCase()) } : {}), ...(complete.length && split ? { note: `No single kitchen in ${saved.city} has all of this within your limits, so every complete plan uses several.` } : {}), changes: change, options: (complete.length ? complete : partial.slice(0, 2)).map(show) };
}
