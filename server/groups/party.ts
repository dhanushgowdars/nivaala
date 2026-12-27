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
/** Of one shared dish: who eats it, and who pays for it. Both are separate from who put it on the table. Nobody named means everybody, also those who join later.
    parts: for 'custom', how many equal portions of its price each payer takes, so the parts add up whatever it costs. */
export type Split = { eat: string[] | null, pay: 'equal' | 'host' | 'custom', parts?: Record<string, number> };
export type Chosen = { person: string, dish: string, shared: boolean, quantity: number, split?: Split };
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
    // Whoever hosts and covers the whole bill does that with the amount they allowed for this group. In every other case their saved budget holds for their part.
    budget: Math.min(p.userId === group.hostId && group.settle === 'host' ? Math.max(profile.budgetPaise, group.authorizedPaise ?? 0) : profile.budgetPaise, p.budgetPaise ?? Infinity), ...(limits?.each == null ? {} : { each: limits.each }),
    taste: { ...(p.heat ? { heat: p.heat } : {}), ...(p.appetite ? { appetite: p.appetite } : {}) }, ...(p.proposal ? { proposal: p.proposal } : {}), ...(p.ready ? { ready: p.ready } : {}) }));
  const items = people.length ? await tx.select().from(groupItems).where(inArray(groupItems.personId, people.map(p => p.id))).orderBy(groupItems.dishId, groupItems.personId) : [];
  return { group, people, chosen: items.map(i => ({ person: i.personId, dish: i.dishId, shared: i.shared, quantity: i.quantity, ...(i.split ? { split: i.split } : {}) })) };
}

/** Whether this person eats from food for the table. */
export const eats = (c: Chosen, person: string) => c.shared && (!c.split?.eat || c.split.eat.includes(person));
/** An amount in paise over people by weight. The paise that do not divide go to the first ones who pay, so the parts always add up to it. */
function divide(amount: number, weights: number[]) {
  const all = weights.reduce((a, b) => a + b, 0), parts = weights.map(w => Math.floor(amount * w / all));
  let rest = amount - parts.reduce((a, b) => a + b, 0);
  return parts.map((n, i) => weights[i] && rest > 0 ? (rest--, n + 1) : n);
}
/** Everybody who may eat from this dish: whoever chose it, or all when somebody chose it for the table. */
export function eaters({ people, chosen }: Pick<Party, 'people' | 'chosen'>, dish: string) {
  const own = chosen.filter(c => c.dish === dish);
  return people.filter(p => own.some(c => c.shared ? eats(c, p.id) : c.person === p.id));
}
/** One line for each dish, as a cart holds them. */
export function together(chosen: Chosen[]) {
  const lines = new Map<string, number>();
  for (const c of chosen) lines.set(c.dish, (lines.get(c.dish) ?? 0) + c.quantity);
  return lines;
}
/** What each person pays. own: what they chose for themselves. shared: their part of the shared food. total: what they pay once the whole bill is settled as the
    host set it, which is own and shared together unless the bill is divided in another way. The totals always add up to the bill. */
export function shares({ group, people, chosen }: Pick<Party, 'people' | 'chosen'> & { group?: Pick<Party['group'], 'settle' | 'settleParts'> }, price: (dish: string) => number) {
  const cost = (all: Chosen[]) => all.reduce((sum, c) => sum + c.quantity * price(c.dish), 0), shared = people.map(() => 0);
  // Dishes that are divided alike are divided as one amount, so rounding happens once.
  const alike = new Map<string, { weights: number[], cost: number }>();
  for (const c of chosen.filter(c => c.shared)) {
    const { pay = 'equal', parts } = c.split ?? {};
    let weights = people.map(p => pay === 'host' ? +p.host : pay === 'custom' ? parts?.[p.id] ?? 0 : +eats(c, p.id));
    // Everybody named has left. The group then pays together, because somebody has to.
    if (!weights.some(Boolean)) weights = people.map(() => 1);
    const key = weights.join(), line = alike.get(key) ?? { weights, cost: 0 };
    line.cost += cost([c]);
    alike.set(key, line);
  }
  for (const { weights, cost } of alike.values()) divide(cost, weights).forEach((n, i) => { shared[i]! += n; });
  const mode = group?.settle ?? 'individual', given = people.map(p => mode === 'equal' ? 1 : mode === 'host' ? +p.host : group?.settleParts?.[p.id] ?? 0);
  const settled = mode !== 'individual' && given.some(Boolean) ? divide(cost(chosen), given) : undefined;
  return new Map(people.map((p, i) => {
    const own = cost(chosen.filter(c => !c.shared && c.person === p.id));
    return [p.id, { own, shared: shared[i]!, total: settled ? settled[i]! : own + shared[i]! }];
  }));
}
/** What shared food has to fit. It names no person. */
export const everyone = (people: Person[]) => ({ diet: stricter(...people.map(p => p.diet)) ?? 'nonveg' as const, allergens: [...new Set(people.flatMap(p => p.allergens))].sort() });
/** What an approval was given for. Any difference asks for a new one. Names, wishes, proposals and the invitation say nothing about the order. */
export const agreed = ({ group, people, chosen }: Party) => [group.id, group.version, group.budgetPaise, group.authorizedPaise, group.settle, group.settleParts, people.map(({ name: _, taste: _t, proposal: _p, ready: _r, ...p }) => p), chosen];
/** What one person says yes to: the kitchen, their own food and the shared food at today's prices, their part, and the limits it was checked against.
    Being ready means that this is still the same, so any change of it asks the person again, wherever the change came from. Food that somebody else chose for themselves is in it only through what it makes this person pay. */
export function review(party: Party, person: Person, price: (dish: string) => number) {
  const lines = party.chosen.filter(c => c.shared ? eats(c, person.id) : c.person === person.id).map(c => [c.dish, c.shared, c.quantity, price(c.dish)]).sort();
  return createHash('sha256').update(JSON.stringify([party.group.id, party.group.restaurantId, party.group.settle, lines, shares(party, price).get(person.id)!.total, person.diet, person.allergens, person.budget, person.each ?? null])).digest('hex').slice(0, 32);
}
