import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts } from '../auth/service.js';
import { dishes, orderItems, orders, restaurants } from '../db/schema.js';
import { cart } from '../commerce/cart.js';
import { limitService, stricter } from '../commerce/limits.js';
import { available, compatible, foodName } from '../commerce/search.js';
import { kindOf } from '../commerce/taxonomy.js';
import { includesWords, words } from '../commerce/text.js';
import { deliveredAfter } from './service.js';

// An earlier order looked at again (8F.1). Nothing here changes anything: it says what each dish of that order would be today,
// under the person's profile and order limits of now, and what could stand in for one that cannot be had. The cart is changed
// afterwards, by the ordinary cart operation, only when the person says so, and that checks everything once more.

export type Past = { order_id: string, placed_at: Date, restaurant: { id: string, name: string }, items: { dish_id: string, name: string, quantity: number, price: number }[] };

/** The person's own delivered orders, newest first. A group order holds other people's choices, so it is never among them,
    also after its group is gone. picked: one order that the person pointed at, which may still be on its way or cancelled. */
export async function history(db: NodePgDatabase, userId: string, since?: Date | null, picked?: string): Promise<Past[]> {
  const rows = await db.select({ id: orders.id, placed: orders.placed, summary: orders.summary }).from(orders)
    .where(and(eq(orders.userId, userId), isNull(orders.groupId), sql`${orders.summary} -> 'group' is null`,
      ...(picked ? [eq(orders.id, picked)] : [isNull(orders.cancelled), sql`${orders.placed} + make_interval(secs => ${deliveredAfter}) <= clock_timestamp()`]), since ? sql`${orders.placed} > ${since.toISOString()}::timestamptz` : undefined))
    .orderBy(desc(orders.placed), desc(orders.id)).limit(50);
  const lines = rows.length ? await db.select().from(orderItems).where(inArray(orderItems.orderId, rows.map(r => r.id))).orderBy(orderItems.dishId) : [];
  return rows.map(r => ({ order_id: r.id, placed_at: r.placed, restaurant: r.summary.restaurant,
    items: lines.filter(l => l.orderId === r.id).map(l => ({ dish_id: l.dishId, name: l.detail.name, quantity: l.quantity, price: l.price / 100 })) }));
}

/** Why a dish of the order cannot be added as it was. price alone does not stop it. */
export type Problem = 'gone' | 'closed' | 'city' | 'diet' | 'allergen' | 'dish_limit' | 'avoided';
export type Stand = { dish_id: string, name: string, price: number, restaurant_id: string, restaurant: string };
export type RepeatLine = { dish_id: string, name: string, quantity: number,
  /** What one portion cost then. */ was: number, /** What it costs today. Absent when the dish is no longer sold. */ price?: number,
  problems: Problem[], /** Portions of it that the cart holds already, which adding would add to. */ in_cart: number,
  /** A dish that keeps every limit and could be had instead. It is never taken without being asked for. */ replacement?: Stand };
export type RepeatPlan = { order_id: string, placed_at: string, restaurant: { id: string, name: string }, items: RepeatLine[],
  /** The most this order may cost today, and what the cart already holds from the same kitchen. */ budget: number, beside: number,
  cart_version: number, /** The kitchen whose food the cart holds, when it is another one and would have to be given up. */ cart_from?: string };

type Row = { dish: typeof dishes.$inferSelect, restaurant: typeof restaurants.$inferSelect };

/** avoid: foods the person said they do not want to see, by name. */
export async function repeatPlan(db: NodePgDatabase, userId: string, past: Past, avoid: string[] = []): Promise<RepeatPlan> {
  const profile = await accounts(db).read(userId) as { city: Row['restaurant']['city'], diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg', allergens: string[], budget: number };
  const limits = await limitService(db, userId).read();
  const { cart: now } = await cart(db, userId);
  const diet = stricter(profile.diet, limits.diet)!, avoided = [...new Set([...profile.allergens, ...limits.allergens])];
  const read = () => db.select({ dish: dishes, restaurant: restaurants }).from(dishes).innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id));
  const listed = new Map((await read().where(inArray(dishes.id, past.items.map(i => i.dish_id)))).map(r => [r.dish.id, r]));
  const named = (name: string) => avoid.some(a => includesWords(name, words(a)));
  const problems = ({ dish: d, restaurant: r }: Row): Problem[] => [
    ...(r.city !== profile.city ? ['city' as const] : !available(r) ? ['closed' as const] : []),
    ...(!compatible(d, diet, []) ? ['diet' as const] : []), ...(!compatible(d, 'nonveg', avoided) ? ['allergen' as const] : []),
    ...(limits.each !== undefined && d.price_paise > limits.each ? ['dish_limit' as const] : []), ...(named(d.name) ? ['avoided' as const] : [])];
  const items: RepeatLine[] = past.items.map(line => {
    const found = listed.get(line.dish_id);
    // An ID that now belongs to another kitchen is not the dish that was ordered.
    const row = found && found.restaurant.id === past.restaurant.id ? found : undefined;
    return { dish_id: line.dish_id, name: row?.dish.name ?? line.name, quantity: line.quantity, was: line.price,
      ...(row ? { price: row.dish.price_paise / 100 } : {}), problems: row ? problems(row) : ['gone'], in_cart: now.items.find(i => i.dish_id === line.dish_id)?.quantity ?? 0 };
  });
  if (items.some(i => i.problems.length)) {
    const fitting = (await read().where(and(eq(restaurants.city, profile.city), eq(restaurants.is_open, true)))).filter(r => !problems(r).length);
    const taken = new Set(past.items.map(i => i.dish_id));
    for (const item of items.filter(i => i.problems.length)) {
      const food = foodName(item.name), kind = kindOf(food).family;
      // The same food of the same kitchen first, such as another size, then its kind there, and only then another kitchen.
      const rank = (r: Row) => (r.restaurant.id === past.restaurant.id ? 0 : 2) + (foodName(r.dish.name) === food ? 0 : 1);
      const best = fitting.filter(r => !taken.has(r.dish.id) && (foodName(r.dish.name) === food || kindOf(r.dish.name, r.restaurant.cuisine).family === kind))
        .sort((a, b) => rank(a) - rank(b) || Math.abs(a.dish.price_paise / 100 - item.was) - Math.abs(b.dish.price_paise / 100 - item.was) || a.dish.id.localeCompare(b.dish.id))[0];
      if (!best) continue;
      taken.add(best.dish.id);
      item.replacement = { dish_id: best.dish.id, name: best.dish.name, price: best.dish.price_paise / 100, restaurant_id: best.restaurant.id, restaurant: best.restaurant.name };
    }
  }
  const same = now.items.length > 0 && now.items.every(i => i.restaurant_id === past.restaurant.id);
  return { order_id: past.order_id, placed_at: past.placed_at.toISOString(), restaurant: past.restaurant, items,
    budget: Math.min(profile.budget, (limits.cap ?? Infinity) / 100), beside: same ? now.total : 0, cart_version: now.version,
    ...(now.items.length && !same ? { cart_from: now.items[0]!.restaurant_name } : {}) };
}

export type Adding = { dish_id: string, name: string, quantity: number, expected_price: number };
/** What can be added today: the dishes chosen that nothing stands against, and, when asked for, replacements from the same kitchen. */
export function addable(plan: RepeatPlan, chosen: string[], replacements = false): Adding[] {
  const wanted = plan.items.filter(i => chosen.includes(i.dish_id));
  return wanted.flatMap(i => {
    if (!i.problems.length) return [{ dish_id: i.dish_id, name: i.name, quantity: i.quantity, expected_price: i.price! }];
    const r = i.replacement;
    return replacements && r && r.restaurant_id === plan.restaurant.id ? [{ dish_id: r.dish_id, name: r.name, quantity: i.quantity, expected_price: r.price }] : [];
  });
}
export const sum = (items: Adding[]) => +items.reduce((all, i) => all + i.quantity * i.expected_price, 0).toFixed(2);
