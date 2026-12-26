import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import { evaluation } from '../auth/input.js';
import { accounts } from '../auth/service.js';
import { readLimits } from '../commerce/limits.js';
import { report } from '../log.js';
import { readCity } from './city.js';
import { choose, combine, reasons, signature, type Bounds, type Meal } from './meals.js';
import { matching, memoryService, points as habit, signals } from './memory.js';
import { compare, findings, instead, menusOf, needs, serves, type Finding, type Plan, type PlanAsk } from './plan.js';
import { replies } from './replies.js';
import type { Dish } from './types.js';

// The Meal Planner page (9B). A form in place of a sentence: it fills in what Genie would have read from words and hands it to the same
// meal builder and the same comparison of kitchens. Nothing is worked out twice, no model is asked, and nothing is added or ordered.
const food = z.string().trim().min(2).max(40).regex(/^[\p{L}\p{M}][\p{L}\p{M}\p{N} '&-]*$/u);
export const planQuery = z.strictObject({
  mode: z.enum(['one', 'several']), meal: z.enum(['breakfast', 'lunch', 'dinner', 'light', 'filling', 'meal']), people: z.int().min(1).max(20), budget: evaluation.shape.budget,
  /** Main dishes or foods that were named. */ foods: z.array(food).max(2).default([]), cuisines: z.array(z.enum(['South Indian', 'North Indian', 'Chinese', 'Healthy', 'Seafood', 'Biryani', 'Street Food'])).max(2).default([]),
  dessert: z.boolean().default(false), side: z.boolean().default(false), heat: z.enum(['hot', 'mild']).optional(), minutes: z.int().min(10).max(120).optional()
});
export type PlanQuery = z.output<typeof planQuery>;

export async function planMeals(db: NodePgDatabase, userId: string, q: PlanQuery) {
  const saved = await accounts(db).read(userId), held = await readLimits(db, userId), say = replies('en');
  // An amount for the order in the cart is about that order. A plan of several kitchens is no cart.
  const limits = [q.budget, saved.budget, ...(q.mode === 'one' && held.cap !== undefined ? [held.cap / 100] : [])], limit = Math.min(...limits);
  const query = { ...(q.minutes ? { max_eta_minutes: q.minutes } : {}), ...(held.each === undefined ? {} : { max_price: held.each / 100 }) };
  const city = await readCity(db, userId, query), menus = menusOf(city);
  let use: ReturnType<typeof signals>;
  // Taste only orders what fits. Without it there is still a plan.
  try { const learned = await memoryService(db, userId).read(); use = signals(learned, { ...query, ...(q.heat ? { max_spice: 5 } : {}) }, ''); } catch (error) { report('memory_unavailable', error); }
  const bounds: Bounds = { limit, ...(q.minutes ? { minutes: q.minutes } : {}), ...(use ? { liked: (d: Dish) => habit(matching(d, use)) } : {}) };
  const cuisines = q.cuisines.map(c => c.toLowerCase());
  const ask: PlanAsk = { people: q.people, suits: [q.meal], ...(q.mode === 'several' ? { apart: true } : {}), ...(q.foods.length ? { foods: q.foods } : {}), ...(q.dessert ? { sweet: 'yes' } : {}), ...(q.side ? { side: 'yes' } : {}), ...(q.heat ? { heat: q.heat } : {}),
    ...(cuisines.length === 1 ? { cuisine: cuisines[0]! } : cuisines.length ? { cuisines } : {}) };
  const answer = (list: Plan[], more: { why?: (p: Plan) => string[], reason?: string } = {}) => ({ limit, limited_by: limit === q.budget ? 'asked' as const : limit === saved.budget ? 'saved' as const : 'order' as const, checked: menus.length,
    ...(more.reason ? { reason: more.reason } : {}), options: list.map(p => ({ ...p, left: +(limit - p.total).toFixed(2), why: more.why?.(p) ?? say.plan.why(p, list[0]!, q.mode === 'several', saved.city), parts: p.parts.map(m => ({ ...m, limit, left: +(limit - p.total).toFixed(2), why: [] as string[] })) })) });
  const tell = (list: Finding[]) => list.length ? say.plan.lacking(list, saved.city, limit) : '';

  if (q.mode === 'several') {
    // One cuisine that was chosen is where the main course comes from, also in a plan of several kitchens.
    const wanted: PlanAsk = ask.cuisine ? { ...ask, cuisine: undefined, cuisines: [ask.cuisine] } : ask, found = compare(menus, wanted, bounds), missing = found[0]?.missing ?? needs(wanted).map(n => n.name);
    const lacking = missing.length ? findings(city, wanted, bounds, missing) : [], closest = missing.length ? instead(menus, wanted, bounds, missing) : undefined;
    const list = closest ? [closest, ...found.filter(p => p.kind !== 'cheaper' && p.kind !== 'faster')].slice(0, 3) : found;
    return answer(list, { reason: tell(lacking) || (list.length ? '' : say.plan.none) });
  }
  const from = cuisines.length ? menus.filter(m => cuisines.includes(m[0]!.cuisine?.toLowerCase() ?? '')) : menus, one = { ...ask, cuisines: undefined, cuisine: undefined };
  const made = from.flatMap(menu => combine(menu, one, bounds)), complete = made.filter(m => (!q.dessert || m.items.some(i => i.role === 'sweet')) && (!q.side || m.items.some(i => i.role === 'side')));
  // A meal that lacks what was asked for is only shown when no kitchen has all of it, and then says so.
  const pool = complete.length ? complete : made, list = choose(pool, one, bounds, { most: 3 }), best = list[0];
  if (!best) {
    const lacking = findings(city.filter(c => !cuisines.length || cuisines.includes(c.dish.cuisine?.toLowerCase() ?? '')), one, bounds, needs(one).map(n => n.name)).filter(f => f.why !== 'together');
    return answer([], { reason: tell(lacking) || (q.foods.length > 1 ? 'No single kitchen has all of that within your limits. Try several kitchens.' : say.plan.none) });
  }
  const shown = new Set(list.map(signature)), add = (m: Meal | undefined) => { if (m && !shown.has(signature(m))) { shown.add(signature(m)); list.push(m); } };
  const cheap = [...pool].sort((a, b) => a.total - b.total || b.items.length - a.items.length)[0]!, fast = [...pool].sort((a, b) => a.minutes - b.minutes || a.total - b.total)[0]!;
  if (best.total - Math.min(...list.map(m => m.total)) < Math.max(30, best.total * 0.1) && best.total - cheap.total >= Math.max(30, best.total * 0.1)) add(cheap);
  if (best.minutes - Math.min(...list.map(m => m.minutes)) < 10 && best.minutes - fast.minutes >= 10) add(fast);
  const least = Math.min(...list.map(m => m.total)), soonest = Math.min(...list.map(m => m.minutes)), all = needs(one).map(n => n.name);
  const lacks = (m: Meal) => [...(q.dessert && !m.items.some(i => i.role === 'sweet') ? ['dessert'] : []), ...(q.side && !m.items.some(i => i.role === 'side') ? ['side dish'] : [])];
  const plans = list.map((m, i): Plan => ({ kind: lacks(m).length ? 'partial' : !i ? 'recommended' : m.total === least && m.total < best.total ? 'cheaper' : m.minutes === soonest && m.minutes < best.minutes ? 'faster' : 'other', parts: [m], total: m.total, minutes: m.minutes, covers: all.filter(n => !lacks(m).includes(n)), missing: lacks(m) }));
  const gone = lacks(best), sold = gone.filter(n => !city.some(c => !c.by.length && serves(c.dish, { kind: n === 'dessert' ? 'sweet' : 'side', name: n, quantity: 1 }, one)));
  return answer(plans, { why: p => [...(p.kind === 'cheaper' ? [`₹${+(best.total - p.total).toFixed(2)} less than the first`] : p.kind === 'faster' ? [`about ${best.minutes - p.minutes} minutes sooner than the first`] : []), ...say.meal.whys(reasons(p.parts[0]!, list, one)).filter(w => p.kind !== 'cheaper' && p.kind !== 'faster' || !/^the (?:lowest|fastest|soonest)/.test(w))],
    ...(gone.length ? { reason: sold.length ? `No open kitchen in ${saved.city} has a ${sold.join(' or a ')} for you now.` : `No single kitchen has a main course and a ${gone.join(' and a ')} together within your limits. Several kitchens might.` } : {}) });
}
