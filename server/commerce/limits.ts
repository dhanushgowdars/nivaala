import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { evaluation } from '../auth/input.js';
import { carts, orderLimits, profiles } from '../db/schema.js';
import { paise, type Filters } from './input.js';

// Three kinds of wishes are kept apart:
// 1. The saved profile. Lasting, and only the user edits it.
// 2. Order limits, here. Said in chat or set on the site for the current order. They only tighten the profile, and
//    search, cart, preview and placement all apply them, whether the request came by REST, MCP or Genie.
// 3. Taste, such as spice, cuisine or time. It filters a search and never blocks an order.
export type Diet = z.infer<typeof evaluation.shape.diet>;
/** Money is in paise and inclusive. cap is for the whole order, each for one portion of a dish. */
export type OrderLimits = { allergens: string[], diet?: Diet, cap?: number, each?: number };

const strictness: Diet[] = ['nonveg', 'eggetarian', 'veg', 'jain'];
export const stricter = (...diets: (Diet | null | undefined)[]) => diets.reduce<Diet | undefined>((a, b) =>
  !b ? a : !a || strictness.indexOf(b) > strictness.indexOf(a) ? b : a, undefined);

const least = (...values: (number | undefined)[]) => {
  const n = Math.min(...values.map(v => v ?? Infinity));
  return Number.isFinite(n) ? n : undefined;
};
const compact = ({ allergens, diet, cap, each }: OrderLimits): OrderLimits => ({ allergens: [...new Set(allergens)].sort(),
  ...(diet ? { diet } : {}), ...(cap !== undefined ? { cap } : {}), ...(each !== undefined ? { each } : {}) });
export const sameLimits = (a: OrderLimits, b: OrderLimits) => JSON.stringify(compact(a)) === JSON.stringify(compact(b));

/** What clients see. Omitted when nothing is set, so carts without limits look as they always did. */
export function presentLimits({ allergens, diet, cap, each }: OrderLimits) {
  if (!allergens.length && !diet && cap === undefined && each === undefined) return;
  return { allergens, ...(diet ? { diet } : {}), ...(cap !== undefined ? { max_total: cap / 100 } : {}),
    ...(each !== undefined ? { max_dish_price: each / 100 } : {}) };
}

/** Adds the order limits to a search. A search may ask for less, never for more. */
export function limitSearch<T extends Pick<Filters, 'allergens' | 'diet' | 'max_price'>>(q: T, limits?: OrderLimits): T {
  if (!limits) return q;
  const most = least(limits.cap, limits.each, q.max_price === undefined ? undefined : paise(q.max_price));
  return { ...q, allergens: [...new Set([...q.allergens, ...limits.allergens])],
    diet: stricter(q.diet, limits.diet), max_price: most === undefined ? undefined : most / 100 };
}

const amount = evaluation.shape.budget.nullable();
/** An explicit choice by the signed-in person. null removes a limit. Lists replace the old list. */
export const limitChange = z.strictObject({
  allergens: evaluation.shape.allergens.optional(), diet: evaluation.shape.diet.nullable().optional(),
  max_total: amount.optional(), max_dish_price: amount.optional()
}).refine(data => Object.keys(data).length > 0);

export async function readLimits(tx: NodePgDatabase, userId: string): Promise<OrderLimits> {
  const [row] = await tx.select().from(orderLimits).where(eq(orderLimits.userId, userId));
  return row ? compact({ allergens: row.allergens, diet: row.diet ?? undefined, cap: row.cap ?? undefined, each: row.each ?? undefined })
    : { allergens: [] };
}
export async function writeLimits(tx: NodePgDatabase, userId: string, limits: OrderLimits) {
  const data = { allergens: limits.allergens, diet: limits.diet ?? null, cap: limits.cap ?? null, each: limits.each ?? null, updatedAt: new Date() };
  await tx.insert(orderLimits).values({ userId, ...data }).onConflictDoUpdate({ target: orderLimits.userId, set: data });
}

export function limitService(db: NodePgDatabase, userId: string) {
  /** Cart edits, checkout and profile edits take the same row lock, so a limit never changes halfway through one of them. */
  const locked = <T>(work: (tx: NodePgDatabase, old: OrderLimits) => Promise<T>) => db.transaction(async tx => {
    await tx.select({ id: profiles.userId }).from(profiles).where(eq(profiles.userId, userId)).for('update');
    return work(tx, await readLimits(tx, userId));
  });
  return {
    read: () => readLimits(db, userId),
    /** Joins new limits with the stored ones. Nothing stored is ever loosened here. */
    tighten: (more: OrderLimits) => locked(async (tx, old) => {
      const next = compact({ allergens: [...old.allergens, ...more.allergens], diet: stricter(old.diet, more.diet),
        cap: least(old.cap, more.cap), each: least(old.each, more.each) });
      if (!sameLimits(old, next)) await writeLimits(tx, userId, next);
      return next;
    }),
    /** Replaces limits because the person said so. The saved profile still applies on top. */
    change: (edit: { allergens?: string[], diet?: Diet | null, cap?: number | null, each?: number | null }) => locked(async (tx, old) => {
      const pick = <T>(value: T | null | undefined, before: T | undefined) => value === undefined ? before : value ?? undefined;
      const next = compact({ allergens: edit.allergens ?? old.allergens, diet: pick(edit.diet, old.diet), cap: pick(edit.cap, old.cap), each: pick(edit.each, old.each) });
      if (!sameLimits(old, next)) await writeLimits(tx, userId, next);
      // The cart keeps its own copy of the order limit, so both change together. A new version also ends an open preview.
      if (edit.cap !== undefined) await tx.update(carts).set({ cap: edit.cap, version: sql`${carts.version} + 1` })
        .where(sql`${carts.userId} = ${userId} and ${carts.cap} is distinct from ${edit.cap}::integer`);
      return next;
    })
  };
}
