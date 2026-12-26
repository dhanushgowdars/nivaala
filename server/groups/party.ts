import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { stricter, type Diet } from '../commerce/limits.js';
import { groupItems, groupOrders, groupPeople, orderLimits, profiles } from '../db/schema.js';

// Who is in a group, what each of them may eat and spend, and what they chose. Cart, checkout and the group's own page all judge
// from this one reading, so none of them can forget somebody. Money is in paise.
export type Person = {
  id: string, userId: string, name: string | null, host: boolean,
  /** The saved profile, joined with everything the person added in a conversation or for this group. Never looser than the profile. */
  diet: Diet, allergens: string[], budget: number, /** Most for one portion. */ each?: number,
  /** What they feel like. It shapes a proposal and limits nothing. */ taste: Taste,
  /** Food worked out for them that they have not answered yet. */ proposal?: Proposal, /** Digest of what they said yes to. */ ready?: string
};
export type Taste = { heat?: 'hot' | 'mild', appetite?: 'light' | 'filling' };
export type Portion = { dish: string, quantity: number, /** The price at that time, in paise. */ price: number };
/** Offered food. It is no choice until somebody takes it, and it is checked again whenever it is shown or taken. */
export type Proposal = { id: string, from: 'plan' | 'meal', items: Portion[], why: string[], /** The person's earlier food, which the host gave up when the group went to another kitchen. */ lost?: string[] };
export type GroupPlan = { id: string, /** Food for everyone that the host may add. */ shared?: Omit<Proposal, 'id' | 'lost'>, /** The kitchen before this one. */ moved?: string };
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
    budget: Math.min(profile.budgetPaise, p.budgetPaise ?? Infinity), ...(limits?.each == null ? {} : { each: limits.each }),
    taste: { ...(p.heat ? { heat: p.heat } : {}), ...(p.appetite ? { appetite: p.appetite } : {}) }, ...(p.proposal ? { proposal: p.proposal } : {}), ...(p.ready ? { ready: p.ready } : {}) }));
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
/** What an approval was given for. Any difference asks for a new one. Names, wishes, proposals and the invitation say nothing about the order. */
export const agreed = ({ group, people, chosen }: Party) => [group.id, group.version, group.budgetPaise, group.authorizedPaise, people.map(({ name: _, taste: _t, proposal: _p, ready: _r, ...p }) => p), chosen];
/** What one person says yes to: the kitchen, their own food and the shared food at today's prices, their part, and the limits it was checked against.
    Being ready means that this is still the same, so any change of it asks the person again, wherever the change came from. Food that somebody else chose for themselves is not in it. */
export function review(party: Party, person: Person, price: (dish: string) => number) {
  const lines = party.chosen.filter(c => c.shared || c.person === person.id).map(c => [c.dish, c.shared, c.quantity, price(c.dish)]).sort();
  return createHash('sha256').update(JSON.stringify([party.group.id, party.group.restaurantId, lines, shares(party, price).get(person.id)!.total, person.diet, person.allergens, person.budget, person.each ?? null])).digest('hex').slice(0, 32);
}
