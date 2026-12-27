import { and, eq, getTableColumns, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { assess, lockedBasket } from '../commerce/cart.js';
import { readLimits } from '../commerce/limits.js';
import { dishes, mealPlanParts, mealPlans, orders, profiles, restaurants } from '../db/schema.js';
import { readParty, together, type Party } from '../groups/party.js';

// What an order is made from (9B): the personal cart, a locked group, or one kitchen of a meal plan. All three are judged by the same
// assess() and placed by the same checkout in service.ts. None of them reads or changes another, so a person's own cart stays as it is
// while a group or a plan is ordered. Locks are always taken in the order profile, group or plan, dishes.
export type Source = { kind: 'cart' } | { kind: 'group', id: string } | { kind: 'plan', id: string, part: string };
type Tx = NodePgDatabase;
export type PlanRow = typeof mealPlans.$inferSelect;
export type PartRow = typeof mealPlanParts.$inferSelect;
export type Product = { dish: typeof dishes.$inferSelect, restaurant: Omit<typeof restaurants.$inferSelect, 'description'> };

export async function productsOf(tx: Tx, ids: string[], lock = false) {
  if (!ids.length) return new Map<string, Product>();
  const { description: _, ...restaurant } = getTableColumns(restaurants);
  const wanted = tx.select({ dish: dishes, restaurant }).from(dishes).innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id)).where(inArray(dishes.id, ids)).orderBy(dishes.id);
  return new Map((await (lock ? wanted.for('share') : wanted)).map(p => [p.dish.id, p]));
}

/** A plan of this person with its kitchens and what was ordered of them. lock: nothing in it can change until the transaction ends. */
export async function readPlan(tx: Tx, userId: string, id: string, lock = false) {
  const wanted = tx.select().from(mealPlans).where(and(eq(mealPlans.id, id), eq(mealPlans.userId, userId)));
  const [plan] = await (lock ? wanted.for('update') : wanted);
  if (!plan) return;
  const parts = await tx.select().from(mealPlanParts).where(eq(mealPlanParts.planId, id)).orderBy(mealPlanParts.position);
  const placed = parts.length ? await tx.select().from(orders).where(and(eq(orders.userId, userId), inArray(orders.planPartId, parts.map(p => p.id)))) : [];
  return { plan, parts, placed: new Map(placed.map(o => [o.planPartId!, o])) };
}
export type Planned = NonNullable<Awaited<ReturnType<typeof readPlan>>>;

/** Sums of a whole plan in paise. What was ordered counts at the price that was paid, unless it was cancelled, and the rest at today's price.
    limit: the amount of the plan, and never more than the saved budget, so splitting a meal into orders gets round neither. */
export function sumsOf({ plan, parts, placed }: Planned, products: Map<string, Product>, savedBudget: number) {
  const cost = (p: PartRow) => p.items.reduce((n, i) => n + i.quantity * (products.get(i.dish)?.dish.price_paise ?? i.price), 0);
  const open = parts.filter(p => !p.skipped && !placed.has(p.id));
  const spent = [...placed.values()].reduce((n, o) => n + (o.cancelled ? 0 : o.total), 0), pending = open.reduce((n, p) => n + cost(p), 0);
  return { spent, pending, total: spent + pending, limit: Math.min(plan.budgetPaise, savedBudget), cost, open };
}
/** One kitchen of a plan, judged like a cart, with what the rest of the plan leaves for it. */
export function assessPart(planned: Planned, part: PartRow, products: Map<string, Product>, profile: typeof profiles.$inferSelect, limits: Awaited<ReturnType<typeof readLimits>>) {
  const sums = sumsOf(planned, products, profile.budgetPaise), rest = sums.total - (sums.open.includes(part) ? sums.cost(part) : 0);
  const lines = new Map(part.items.filter(i => products.has(i.dish)).map(i => [i.dish, i.quantity]));
  // An amount said for the order in the cart is about that order. A dish limit, a diet and an allergy hold everywhere.
  const { cap: _, ...held } = limits;
  const current = assess(lines, products, profile, null, planned.plan.version, held, undefined, { limit: Math.max(0, sums.limit - rest), total: sums.total });
  if (lines.size !== part.items.length) { current.valid = false; current.conflicts.unshift('gone'); }
  return { current, sums };
}

/** Reads and locks what an order would be made from. A string is the reason why it cannot be ordered at all. */
export async function basketOf(tx: Tx, userId: string, source: Source) {
  if (source.kind === 'cart') return { ...await lockedBasket(tx, userId), party: undefined as Party | undefined, plan: undefined as Planned | undefined };
  const [profile] = await tx.select().from(profiles).where(eq(profiles.userId, userId)).for('update');
  if (!profile) throw Error('Missing profile');
  const limits = await readLimits(tx, userId);
  if (source.kind === 'group') {
    const party = await readParty(tx, source.id, true);
    // Only the host orders, and everybody else learns no more than from an unknown group.
    if (!party || party.group.hostId !== userId) return 'not_found';
    if (party.group.status !== 'locked') return party.group.status === 'open' ? 'not_locked' : 'group_closed';
    const lines = together(party.chosen), products = await productsOf(tx, [...lines.keys()], true), version = party.group.version;
    return { current: assess(lines, products, profile, null, version, limits, party), profile, products, lines, previous: null, version, limits, party, plan: undefined };
  }
  const plan = await readPlan(tx, userId, source.id, true), part = plan?.parts.find(p => p.id === source.part);
  if (!plan || !part) return 'not_found';
  if (plan.placed.has(part.id)) return 'already_ordered';
  if (plan.plan.closed || part.skipped) return 'plan_closed';
  const all = await productsOf(tx, [...new Set(plan.parts.flatMap(p => p.items.map(i => i.dish)))], true), { current } = assessPart(plan, part, all, profile, limits);
  // Only this kitchen's food goes on: its longest preparation makes the estimate.
  const products = new Map([...all].filter(([id]) => part.items.some(i => i.dish === id)));
  return { current, profile, products, lines: new Map(part.items.map(i => [i.dish, i.quantity])), previous: null, version: plan.plan.version, limits, party: undefined, plan };
}
