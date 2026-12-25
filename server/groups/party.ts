import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { stricter, type Diet } from '../commerce/limits.js';
import { groupItems, groupOrders, groupPeople, orderLimits, profiles } from '../db/schema.js';

// Who is in a group, what each of them may eat and spend, and what they chose. Cart, checkout and the group's own page all judge
// from this one reading, so none of them can forget somebody. Money is in paise.
export type Person = {
  id: string, userId: string, name: string | null, host: boolean,
  /** The saved profile, joined with everything the person added in a conversation or for this group. Never looser than the profile. */
  diet: Diet, allergens: string[], budget: number, /** Most for one portion. */ each?: number
};
export type Chosen = { person: string, dish: string, shared: boolean, quantity: number };
export type Party = { group: typeof groupOrders.$inferSelect, people: Person[], chosen: Chosen[] };

/** Reads the group as it is now. lock: nothing in it can change until the transaction ends. The locks are always taken in the order
    host's profile, group, dishes. Profiles of the others are only read, because two hosts in each other's groups would wait for each other. */
export async function readParty(tx: NodePgDatabase, id: string, lock = false): Promise<Party | undefined> {
  const wanted = tx.select().from(groupOrders).where(eq(groupOrders.id, id));
  const [group] = await (lock ? wanted.for('update') : wanted);
  if (!group) return;
  const rows = await tx.select({ person: groupPeople, profile: profiles, limits: orderLimits }).from(groupPeople)
    .innerJoin(profiles, eq(profiles.userId, groupPeople.userId)).leftJoin(orderLimits, eq(orderLimits.userId, groupPeople.userId))
    .where(and(eq(groupPeople.groupId, id), isNull(groupPeople.removed))).orderBy(asc(groupPeople.joined), asc(groupPeople.id));
  const people = rows.map(({ person: p, profile, limits }): Person => ({ id: p.id, userId: p.userId, name: p.name, host: p.userId === group.hostId,
    diet: stricter(profile.diet, limits?.diet, p.diet)!, allergens: [...new Set([...profile.allergens, ...limits?.allergens ?? [], ...p.allergens])].sort(),
    budget: Math.min(profile.budgetPaise, p.budgetPaise ?? Infinity), ...(limits?.each == null ? {} : { each: limits.each }) }));
  const items = people.length ? await tx.select().from(groupItems).where(inArray(groupItems.personId, people.map(p => p.id))).orderBy(groupItems.dishId, groupItems.personId) : [];
  return { group, people, chosen: items.map(i => ({ person: i.personId, dish: i.dishId, shared: i.shared, quantity: i.quantity })) };
}

/** Everybody who may eat from this dish: whoever chose it, or all when somebody chose it for the table. */
export function eaters({ people, chosen }: Pick<Party, 'people' | 'chosen'>, dish: string) {
  const own = chosen.filter(c => c.dish === dish);
  return own.some(c => c.shared) ? people : people.filter(p => own.some(c => c.person === p.id));
}
/** One line for each dish, as a cart holds them. */
export function together(chosen: Chosen[]) {
  const lines = new Map<string, number>();
  for (const c of chosen) lines.set(c.dish, (lines.get(c.dish) ?? 0) + c.quantity);
  return lines;
}
/** What each person's food costs. Shared food is split evenly, and the paise that do not divide go to the first ones, so the parts always add up to the total. */
export function shares({ people, chosen }: Pick<Party, 'people' | 'chosen'>, price: (dish: string) => number) {
  const cost = (all: Chosen[]) => all.reduce((sum, c) => sum + c.quantity * price(c.dish), 0);
  const table = cost(chosen.filter(c => c.shared));
  return new Map(people.map((p, i) => {
    const own = cost(chosen.filter(c => !c.shared && c.person === p.id));
    const shared = Math.floor(table / people.length) + (i < table % people.length ? 1 : 0);
    return [p.id, { own, shared, total: own + shared }];
  }));
}
/** What shared food has to fit. It names no person. */
export const everyone = (people: Person[]) => ({ diet: stricter(...people.map(p => p.diet)) ?? 'nonveg' as const, allergens: [...new Set(people.flatMap(p => p.allergens))].sort() });
/** What an approval was given for. Any difference asks for a new one. Names and the invitation say nothing about the order. */
export const agreed = ({ group, people, chosen }: Party) => [group.id, group.version, group.budgetPaise, people.map(({ name: _, ...p }) => p), chosen];
