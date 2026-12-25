import { createHash } from 'node:crypto';
import { eq, getTableColumns } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { available, estimate } from '../commerce/search.js';
import { dishes, restaurants, type profiles } from '../db/schema.js';
import { localHour, mealAt } from '../genie/daytime.js';
import { memories, type Why } from '../genie/memory.js';
import { replies } from '../genie/replies.js';
import type { Dish } from '../genie/types.js';
import { review, shares, type Chosen, type Party, type Portion } from './party.js';
import { planGroup, type Plan, type Planned, type Serving } from './plan.js';

// Between the group in the database and the planner, which knows neither (8E.4B). Reads the open kitchens and what the people like, and turns a plan
// into words and into food that can be offered. Every sentence comes from a fact of the plan. Nothing is written here.
export type Product = { dish: typeof dishes.$inferSelect, restaurant: Omit<typeof restaurants.$inferSelect, 'description'> };
export const { description: _, ...kitchen } = getTableColumns(restaurants);
const rupees = (n: number) => n / 100;
const inr = (n: number) => '₹' + rupees(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** host: whose address the food goes to. Only the host may see times that were measured from it. */
export const plain = ({ dish: d, restaurant: r }: Product, host?: typeof profiles.$inferSelect): Dish => { const eta = estimate(r, d.prep_minutes, host && { ...host, budget: rupees(host.budgetPaise), latitude: host.latitude ?? undefined, longitude: host.longitude ?? undefined }); return { id: d.id, name: d.name, restaurant_id: r.id, restaurant: r.name, price: rupees(d.price_paise), spice: d.spice_level, veg_type: d.veg_type,
  jain_friendly: d.jain_friendly, allergens: d.allergens, minutes: eta.minutes, prep: eta.prep_minutes, travel: eta.travel_minutes, rating: d.rating, cuisine: r.cuisine, restaurant_rating: r.rating }; };
/** The meal it is time for in the city, or nothing between meals. */
export function mealtime(city: string, now: Date) {
  const hour = localHour(city, now), time = hour === undefined ? undefined : mealAt(hour);
  return time === 'snacks' || time === 'late' ? undefined : time;
}

const portions = (p: Serving): Portion[] => p.meal.items.map(i => ({ dish: i.id, quantity: i.quantity, price: Math.round(i.price * 100) }));
/** Names a plan by its content, so the one that is sent round is the one the host saw, or none. */
const digest = (p: Plan) => createHash('sha256').update(JSON.stringify([p.kitchen.id, p.total, p.picks.map(s => [s.person, portions(s)]), p.missing, p.shared ? [p.shared.dish.id, p.shared.quantity, p.shared.dish.price] : null])).digest('hex').slice(0, 24);
/** What the group would hold if everybody took what the plan offers them. */
export const asChosen = ({ group, chosen }: Party, p: Plan): Chosen[] => [...(p.kitchen.id === group.restaurantId ? chosen : []), ...p.picks.flatMap(s => portions(s).map(i => ({ person: s.person, dish: i.dish, shared: false, quantity: i.quantity })))];

export type Offered = Plan & { key: string, why: string[] };
/** limit: most for the whole order, in paise. fits: the judgement of the checkout on what a plan would make of the group. */
export async function workOut(tx: NodePgDatabase, party: Party, host: typeof profiles.$inferSelect, limit: number, fits: (after: Party, all: Map<string, Product>) => Promise<boolean>, now: Date) {
  const { group, people, chosen } = party;
  const rows: Product[] = await tx.select({ dish: dishes, restaurant: kitchen }).from(dishes).innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id)).where(eq(restaurants.city, group.city)).orderBy(dishes.id);
  const all = new Map(rows.map(p => [p.dish.id, p])), menus = new Map<string, Product[]>();
  for (const p of rows) if (available(p.restaurant)) menus.set(p.restaurant.id, [...menus.get(p.restaurant.id) ?? [], p]);
  // Taste is no limit. Without it there is still a plan.
  const known = await memories(tx, people.map(p => p.userId));
  const price = (id: string) => all.get(id)?.dish.price_paise ?? 0, kept = (id: string) => chosen.filter(c => c.person === id && !c.shared).map(({ dish, quantity }) => ({ dish, quantity }));
  const time = mealtime(group.city, now);
  const planned = planGroup({ home: group.restaurantId, limit, ...(time ? { now: time } : {}), shared: chosen.filter(c => c.shared).map(({ dish, quantity }) => ({ dish, quantity })),
    kitchens: [...menus].map(([id, list]) => ({ id, name: list[0]!.restaurant.name, cuisine: list[0]!.restaurant.cuisine, rating: list[0]!.restaurant.rating, dishes: list.map(p => plain(p, host)) })),
    eaters: people.map(p => ({ id: p.id, diet: p.diet, allergens: p.allergens, budget: p.budget, ...(p.each === undefined ? {} : { each: p.each }), taste: p.taste, liked: known.get(p.userId)!,
      // Somebody who said yes to having nothing is left in peace.
      ...(kept(p.id).length || p.ready && p.ready === review(party, p, price) ? { kept: kept(p.id) } : {}) })) });
  const plans: Offered[] = [];
  for (const plan of planned.plans) {
    const after: Party = { ...party, group: { ...group, restaurantId: plan.kitchen.id }, chosen: asChosen(party, plan) };
    if (!await fits(after, all)) continue;
    const extra = plan.shared && { person: people[0]!.id, dish: plan.shared.dish.id, shared: true, quantity: plan.shared.quantity };
    const { shared, ...bare } = plan, sure: Plan = extra && await fits({ ...after, chosen: [...after.chosen, extra] }, all) ? { ...bare, shared: shared! } : bare;
    plans.push({ ...sure, key: digest(sure), why: [] });
  }
  return { ...planned, plans: plans.map(p => ({ ...p, why: explain(p, plans, planned, people.length, limit) })) };
}

const s = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Why the host may want this plan. Nobody is named, and no limit of a person is given away beyond what the numbers beside it show. */
function explain(p: Offered, all: Offered[], { checked, fitting }: Planned, people: number, limit: number) {
  const others = all.filter(o => o !== p), first = all[0]!, out: string[] = [];
  const least = (of: (x: Offered) => number) => others.length > 0 && others.every(o => of(p) < of(o));
  if (p.missing.length) return [`It has a meal for ${people - p.missing.length} of ${people} people within their limits. No open kitchen has one for everybody.`];
  if (p === first) out.push(fitting === 1 ? `The only one of ${s(checked, 'open kitchen', 'open kitchens')} with a meal for ${people === 1 ? 'you' : `all ${people} people`} within everybody’s limits`
    : `${fitting} of ${checked} open kitchens have a meal for everybody. This plan has the best balance of food, ratings, cost and time`);
  if (p !== first && p.total < first.total) out.push(`${inr(first.total - p.total)} less than the first plan`);
  if (p !== first && p.minutes < first.minutes) out.push(`${s(first.minutes - p.minutes, 'minute', 'minutes')} faster than the first plan`);
  // How much less or faster another plan is was said above already.
  const best = [p === first && least(o => o.total) && 'lowest total', p === first && least(o => o.minutes) && 'shortest estimate', least(o => -o.kitchen.rating) && 'best rated kitchen'].filter(Boolean) as string[];
  if (best.length) out.push(`${best.join(', ').replace(/^./, c => c.toUpperCase())} of these plans`);
  if (p.kept) out.push(`${s(p.kept, 'person keeps', 'people keep')} what they already chose`);
  if (p.wishes.asked) out.push(p.wishes.met === p.wishes.asked ? 'Meets every wish for spice and size' : `Meets ${p.wishes.met} of ${p.wishes.asked} wishes for spice and size`);
  out.push(`${inr(limit - p.total)} left of the group’s ${inr(limit)}`);
  return out;
}

/** Why one person is offered this meal. Only that person reads it. */
export const personal = (p: Serving) => [...replies('en').meal.whys(p.reasons), ...p.unmet.map(w => w === 'heat' ? 'nothing within your limits here is as spicy or mild as you asked' : 'nothing within your limits here is as light or filling as you asked')];
/** Said from the memory each time it is shown and never stored, so clearing the memory clears this too. */
export const remembered = (w: Why) => [...(w.dish ? [`you ordered ${w.dish} before`] : []), ...(w.cuisine ? [`you often order ${w.cuisine} food`] : []), ...(w.spice ? [w.spice === 'spicy' ? 'you usually choose spicy food' : 'you usually choose mild food'] : [])];

/** The shared part of one person when something is added for everyone. */
export const partOf = (party: Party, total: number, person: string) => shares({ people: party.people, chosen: [{ person, dish: '', shared: true, quantity: 1 }] }, () => total).get(person)!.shared;
