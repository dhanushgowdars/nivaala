import { and, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import { evaluation } from '../auth/input.js';
import { dishId, paise, restaurantId } from '../commerce/input.js';
import { readLimits } from '../commerce/limits.js';
import { most } from '../commerce/refusals.js';
import { estimate } from '../commerce/search.js';
import { mealPlanParts, mealPlans, orders, profiles, restaurants, sourceApprovals } from '../db/schema.js';
import { orderService, timeline } from './service.js';
import { assessPart, productsOf, readPlan, sumsOf, type PartRow, type Planned, type Product } from './source.js';

// Meals from several kitchens that are ordered kitchen by kitchen (9B). A plan belongs to one person, keeps its own amount and is never in
// their cart. Every kitchen is one order with its own preview and yes. What was ordered, what is left and what the whole plan may cost are
// counted here from the orders themselves, so a reload, another tab or an order that failed changes no sum.
const quantity = z.int().min(1).max(most), version = z.int32().positive();
const items = z.array(z.strictObject({ dish_id: dishId, quantity, expected_price: evaluation.shape.budget })).min(1).max(8).refine(all => new Set(all.map(i => i.dish_id)).size === all.length);
export const input = {
  create: z.strictObject({ people: z.int().min(1).max(20), budget: evaluation.shape.budget, parts: z.array(z.strictObject({ restaurant_id: restaurantId, items })).min(2).max(4).refine(all => new Set(all.map(p => p.restaurant_id)).size === all.length) }),
  edit: z.strictObject({ expected_version: version, items }), skip: z.strictObject({ expected_version: version, skipped: z.boolean() }), budget: z.strictObject({ expected_version: version, budget: evaluation.shape.budget }),
  place: z.strictObject({ confirmation_id: z.string().regex(/^[a-f0-9]{64}$/) }), nothing: z.strictObject({})
};
type Tx = NodePgDatabase;
const rupees = (n: number) => n / 100;
const refuse = (code: string, error: string, details?: object) => ({ code, error, ...(details ? { details } : {}) });
const missing = () => refuse('not_found', 'Plan not found');
/** Open plans of one person. An old one is put away before a new one is made. */
export const openPlans = 20;

export function planService(db: Tx, userId: string) {
  async function show(tx: Tx, planned: Planned, profile: typeof profiles.$inferSelect) {
    const { plan, parts, placed } = planned, limits = await readLimits(tx, userId);
    const products = await productsOf(tx, [...new Set(parts.flatMap(p => p.items.map(i => i.dish)))]);
    const places = new Map((await tx.select().from(restaurants).where(inArray(restaurants.id, parts.map(p => p.restaurantId)))).map(r => [r.id, r]));
    const waiting = parts.length ? await tx.select({ part: sourceApprovals.partId }).from(sourceApprovals).where(and(inArray(sourceApprovals.partId, parts.map(p => p.id)), eq(sourceApprovals.stage, 2), sql`${sourceApprovals.expires} > now()`)) : [];
    const sums = sumsOf(planned, products, profile.budgetPaise), now = new Date();
    return {
      id: plan.id, version: plan.version, created_at: plan.createdAt, city: plan.city, people: plan.people, closed: !!plan.closed, budget: rupees(plan.budgetPaise),
      /** Never more than the saved budget, also when that was lowered since. */ limit: rupees(sums.limit), saved_budget: rupees(profile.budgetPaise),
      spent: rupees(sums.spent), pending: rupees(sums.pending), total: rupees(sums.total), remaining: rupees(sums.limit - sums.total), additional_approval_required: sums.total > 200000,
      parts: parts.map(part => {
        const order = placed.get(part.id), r = places.get(part.restaurantId)!, { current } = assessPart(planned, part, products, profile, limits);
        const dishes = part.items.flatMap(i => products.get(i.dish)?.dish ?? []);
        const status = order ? order.cancelled ? 'cancelled' as const : 'placed' as const : part.skipped ? 'skipped' as const : part.error ? 'failed' as const : waiting.some(w => w.part === part.id) ? 'approving' as const : 'pending' as const;
        return { id: part.id, position: part.position, status, restaurant: { id: r.id, name: r.name, cuisine: r.cuisine, rating: r.rating, is_open: r.is_open },
          items: part.items.map(i => {
            const line = current.items.find(l => l.dish_id === i.dish), d = products.get(i.dish)?.dish, price = d?.price_paise ?? i.price;
            return { dish_id: i.dish, name: line?.name ?? i.dish, quantity: i.quantity, unit_price: rupees(price), line_total: rupees(price * i.quantity), ...(price === i.price ? {} : { was: rupees(i.price) }),
              veg_type: d?.veg_type ?? 'nonveg' as const, spice_level: d?.spice_level ?? 0, allergens: d?.allergens ?? [], conflicts: line ? line.conflicts : ['gone'] };
          }),
          total: rupees(order ? order.total : sums.cost(part)), minutes: dishes.length ? estimate(r, Math.max(...dishes.map(d => d.prep_minutes)), { ...profile, budget: rupees(profile.budgetPaise) }).minutes : null,
          conflicts: order || part.skipped ? [] : current.conflicts, ...(part.error && !order ? { error: part.error } : {}),
          ...(order ? { order: { order_id: order.id, placed_at: order.placed, status: timeline(order.placed, order.cancelled ?? now, order.cancelled).status } } : {}) };
      })
    };
  }
  const profileOf = async (tx: Tx, lock = false) => { const wanted = tx.select().from(profiles).where(eq(profiles.userId, userId)); return (await (lock ? wanted.for('update') : wanted))[0]!; };
  const answer = async (tx: Tx, id: string) => ({ plan: await show(tx, (await readPlan(tx, userId, id))!, await profileOf(tx)) });
  type Refusal = ReturnType<typeof refuse>;
  /** One change under the locks that a checkout takes too, so an order and an edit never pass each other. */
  function change(id: string, expected: number | undefined, work: (tx: Tx, planned: Planned, profile: typeof profiles.$inferSelect) => Promise<Refusal | void>) {
    return db.transaction(async tx => {
      const profile = await profileOf(tx, true), planned = await readPlan(tx, userId, id, true);
      if (!planned) return missing();
      const no = expected !== undefined && planned.plan.version !== expected ? refuse('stale_version', 'This plan changed since you looked at it. Look at it again first.') : await work(tx, planned, profile);
      if (no) return { ...no, ...await answer(tx, id) };
      await tx.update(mealPlans).set({ version: planned.plan.version + 1, updatedAt: new Date() }).where(eq(mealPlans.id, id));
      return answer(tx, id);
    });
  }
  const openPart = ({ plan, parts, placed }: Planned, part: string) => {
    const found = parts.find(p => p.id === part);
    return !found ? missing() : placed.has(part) ? refuse('already_ordered', 'This kitchen was ordered already, so its food no longer changes.') : plan.closed ? refuse('plan_closed', 'This plan was put away. Take it up again first.') : found;
  };
  /** Food as it is asked for, from one kitchen at the prices the person saw. */
  function priced(list: z.output<typeof items>, restaurant: string, products: Map<string, Product>) {
    for (const i of list) {
      const found = products.get(i.dish_id);
      if (!found || found.restaurant.id !== restaurant) return refuse('unknown_dish', 'This dish is not on the menu of that kitchen.', { dish_id: i.dish_id });
      if (found.dish.price_paise !== paise(i.expected_price)) return refuse('changed_price', `${found.dish.name} now costs ₹${rupees(found.dish.price_paise)}. Look at the new price first.`, { dish_id: i.dish_id, unit_price: rupees(found.dish.price_paise) });
    }
    return list.map(i => ({ dish: i.dish_id, quantity: i.quantity, price: paise(i.expected_price) }));
  }
  /** The first rule this kitchen's food would break, in words. More food has to fit, less is always possible. */
  async function unfit(tx: Tx, planned: Planned, part: PartRow, products: Map<string, Product>, profile: typeof profiles.$inferSelect) {
    const { current, sums } = assessPart(planned, part, products, profile, await readLimits(tx, userId));
    if (current.valid) return;
    const code = current.conflicts[0]!, bad = current.items.find(i => i.conflicts.length)?.name ?? 'A dish';
    return refuse(code, ({ gone: 'A dish is no longer sold.', closed: 'This kitchen is closed now.', wrong_city: 'This kitchen does not deliver to your city.', diet: `${bad} does not fit your diet.`, allergen: `${bad} lists something you avoid.`,
      dish_limit: `${bad} costs more than your limit for one dish.`, quantity_limit: `One order holds at most ${most} of a dish.`,
      budget_exceeded: `The whole plan would cost ₹${rupees(sums.total)}, and it may cost ₹${rupees(sums.limit)}.` } as Record<string, string>)[code] ?? 'This does not fit.', { total: rupees(sums.total), limit: rupees(sums.limit) });
  }
  const service = orderService(db, userId, { site: true });
  return {
    async create({ people, budget, parts }: z.output<typeof input.create>) {
      return db.transaction(async tx => {
        const profile = await profileOf(tx, true);
        if (paise(budget) > profile.budgetPaise) return refuse('over_saved_budget', `All kitchens together may cost what you saved for one order, ₹${rupees(profile.budgetPaise)}. Splitting a meal does not raise it.`, { limit: rupees(profile.budgetPaise) });
        const [{ held }] = await tx.select({ held: count() }).from(mealPlans).where(and(eq(mealPlans.userId, userId), isNull(mealPlans.closed))) as [{ held: number }];
        if (held >= openPlans) return refuse('too_many_plans', `You already have ${openPlans} open plans. Put one away first.`);
        const products = await productsOf(tx, [...new Set(parts.flatMap(p => p.items.map(i => i.dish_id)))], true), rows = [];
        for (const [i, p] of parts.entries()) { const list = priced(p.items, p.restaurant_id, products); if ('error' in list) return list; rows.push({ position: i + 1, restaurantId: p.restaurant_id, items: list }); }
        const plan = { id: crypto.randomUUID(), userId, city: profile.city, people, budgetPaise: paise(budget), version: 1, closed: null, createdAt: new Date(), updatedAt: new Date() };
        const full = rows.map(r => ({ id: crypto.randomUUID(), planId: plan.id, skipped: false, error: null, ...r })), planned: Planned = { plan, parts: full, placed: new Map() };
        // Checked before it is kept, so a plan starts as one that can be ordered.
        for (const part of full) { const no = await unfit(tx, planned, part, products, profile); if (no) return no; }
        await tx.insert(mealPlans).values(plan);
        await tx.insert(mealPlanParts).values(full);
        return answer(tx, plan.id);
      });
    },
    async list() {
      const rows = await db.select({ id: mealPlans.id }).from(mealPlans).where(eq(mealPlans.userId, userId)).orderBy(sql`${mealPlans.closed} is not null`, desc(mealPlans.updatedAt)).limit(12), plans = [];
      const profile = await profileOf(db);
      for (const { id } of rows) { const planned = await readPlan(db, userId, id); if (planned) plans.push(await show(db, planned, profile)); }
      return { plans };
    },
    view: (id: string) => db.transaction(async tx => { const planned = await readPlan(tx, userId, id); return planned ? { plan: await show(tx, planned, await profileOf(tx)) } : missing(); }, { isolationLevel: 'repeatable read', accessMode: 'read only' }),
    /** The whole food of one kitchen as it should be now. */
    edit: (id: string, part: string, data: z.output<typeof input.edit>) => change(id, data.expected_version, async (tx, planned, profile) => {
      const row = openPart(planned, part);
      if ('code' in row) return row;
      const ids = [...new Set([...planned.parts.flatMap(p => p.items.map(i => i.dish)), ...data.items.map(i => i.dish_id)])], products = await productsOf(tx, ids, true);
      const list = priced(data.items, row.restaurantId, products);
      if ('error' in list) return list;
      const next = { ...row, items: list, skipped: false }, less = !row.skipped && list.every(i => i.quantity <= (row.items.find(o => o.dish === i.dish)?.quantity ?? 0));
      const no = less ? undefined : await unfit(tx, { ...planned, parts: planned.parts.map(p => p.id === part ? next : p) }, next, products, profile);
      if (no) return no;
      await tx.update(mealPlanParts).set({ items: list, skipped: false, error: null }).where(eq(mealPlanParts.id, part));
    }),
    /** Leaves one kitchen out, or takes it back. The others keep theirs. */
    skip: (id: string, part: string, data: z.output<typeof input.skip>) => change(id, data.expected_version, async (tx, planned, profile) => {
      const row = openPart(planned, part);
      if ('code' in row) return row;
      if (!data.skipped) {
        const next = { ...row, skipped: false }, no = await unfit(tx, { ...planned, parts: planned.parts.map(p => p.id === part ? next : p) }, next, await productsOf(tx, [...new Set(planned.parts.flatMap(p => p.items.map(i => i.dish)))], true), profile);
        if (no) return no;
      }
      await tx.update(mealPlanParts).set({ skipped: data.skipped, error: null }).where(eq(mealPlanParts.id, part));
    }),
    /** What all kitchens may cost together, said by the person on the plan's page. Never more than their saved budget. */
    budget: (id: string, data: z.output<typeof input.budget>) => change(id, data.expected_version, async (tx, planned, profile) => {
      if (paise(data.budget) > profile.budgetPaise) return refuse('over_saved_budget', `All kitchens together may cost what you saved for one order, ₹${rupees(profile.budgetPaise)}.`, { limit: rupees(profile.budgetPaise) });
      await tx.update(mealPlans).set({ budgetPaise: paise(data.budget) }).where(eq(mealPlans.id, id));
    }),
    close: (id: string, closed: boolean) => change(id, undefined, async tx => { await tx.update(mealPlans).set({ closed: closed ? new Date() : null }).where(eq(mealPlans.id, id)); }),
    preview: async (id: string, part: string) => { const result = await service.preview_of({ kind: 'plan', id, part });
      if (!('error' in result && result.error)) await db.update(mealPlanParts).set({ error: null }).where(eq(mealPlanParts.id, part));
      return { ...result, ...await now(id) }; },
    async place(id: string, part: string, confirmation: string) {
      const result = await service.place_of({ kind: 'plan', id, part }, confirmation);
      // Written after the attempt, because a refused one leaves nothing behind. An order that did go through is never marked as failed.
      if ('error' in result && result.error && result.code !== 'not_found') await db.update(mealPlanParts).set({ error: result.code }).where(and(eq(mealPlanParts.id, part), eq(mealPlanParts.planId, id), sql`exists (select 1 from meal_plans p where p.id = ${id} and p.user_id = ${userId})`,
        sql`not exists (select 1 from orders o where o.plan_part_id = ${part})`));
      return { ...result, ...await now(id) };
    },
    /** Every kitchen that is left, reviewed and ordered together. */
    previewAll: async (id: string) => ({ ...await service.preview_plan(id), ...await now(id) }),
    async placeAll(id: string, confirmation: string) {
      const result = await service.place_plan(id, confirmation);
      // Nothing was placed then. What stopped it is kept with the kitchen it was about, and no other kitchen is marked.
      if ('parts' in result && result.parts) for (const p of result.parts) await db.update(mealPlanParts).set({ error: p.code }).where(and(eq(mealPlanParts.id, p.part), sql`not exists (select 1 from orders o where o.plan_part_id = ${p.part})`));
      return { ...result, ...await now(id) };
    }
  };
  async function now(id: string) { const planned = await readPlan(db, userId, id); return planned ? { plan: await show(db, planned, await profileOf(db)) } : {}; }
}

/** Which of these orders belong to a meal plan, for the site. The order itself, as MCP and Genie see it, says nothing of it. */
export async function plansOf(db: Tx, userId: string, ids: string[]) {
  if (!ids.length) return new Map<string, { id: string, position: number, kitchens: number }>();
  const rows = await db.select({ order: orders.id, id: mealPlanParts.planId, position: mealPlanParts.position, kitchens: sql<number>`(select count(*)::int from meal_plan_parts x where x.plan_id = ${mealPlanParts.planId})` })
    .from(orders).innerJoin(mealPlanParts, eq(mealPlanParts.id, orders.planPartId)).where(and(eq(orders.userId, userId), inArray(orders.id, ids)));
  return new Map(rows.map(({ order, ...plan }) => [order, plan]));
}
