import type { assess } from '../commerce/cart.js';
import { stricter, type Diet, type OrderLimits } from '../commerce/limits.js';
import type { Party } from '../groups/party.js';

// The record of what was checked when an order was placed (8F.2). It is written once, inside the transaction that placed the
// order, from the very values the checks used, and is never worked out again. An order from before has none.

export type Receipt = {
  version: 1, checked_at: string,
  kitchen: { id: string, name: string, city: string },
  /** Absent for a group order: what each person set stays theirs. */
  diet?: { applied: Diet, from: 'saved' | 'order' }, allergens?: { name: string, from: 'saved' | 'order' }[],
  budget: { total: number, limit: number, from: 'saved' | 'order' | 'group' | 'plan', each?: number },
  prices: { name: string, quantity: number, unit_price: number }[],
  /** What the kitchen lists for these dishes, and the dishes it lists nothing for. */
  listed_allergens: string[], nothing_listed: string[],
  /** When each yes was given. Above ₹2,000 there are two. */
  approvals: string[],
  /** What was ordered: one's own cart, the food of a group, or one kitchen of a meal plan. Always by its owner, or the group's host. Older records do not have it. */
  source?: 'cart' | 'group' | 'plan',
  /** checked: what was held for each person. Whose limits these are, and what they say, is never written down. Older records do not have it. */
  group?: { people: number, checked?: ('diet' | 'allergens' | 'own_limits')[] }
};

export type GroupReceipt = Pick<Receipt, 'version' | 'checked_at' | 'kitchen' | 'prices' | 'listed_allergens' | 'nothing_listed' | 'approvals' | 'source' | 'group'> & { budget: Pick<Receipt['budget'], 'total' | 'limit' | 'from'> };
/** The part of a group's record that everybody in it may read. Each field is named here, so nothing that is added to the record later is shared by accident:
    not an address, not a saved diet, allergy or budget. The limit is the one of the group, which its page shows to all of them. */
export const forGroup = ({ version, checked_at, kitchen, prices, listed_allergens, nothing_listed, approvals, source, group, budget: { total, limit, from } }: Receipt): GroupReceipt =>
  ({ version, checked_at, kitchen, prices, listed_allergens, nothing_listed, approvals, ...(source ? { source } : {}), ...(group ? { group } : {}), budget: { total, limit, from } });

export function record({ current, profile, limits, party, plan, stage, asked, now, kitchen }: {
  current: ReturnType<typeof assess>, profile: { diet: Diet, allergens: string[], budgetPaise: number, city: string }, limits: OrderLimits,
  party?: Party, /** One kitchen of a meal plan. The limit is what the rest of the plan left. */ plan?: unknown, stage: number, /** When the last approval request was made. */ asked: Date, now: Date, kitchen: { id: string, name: string }
}): Receipt {
  const limit = Math.round(current.budget * 100);
  const diet = stricter(profile.diet, limits.diet)!;
  return {
    version: 1, checked_at: now.toISOString(), kitchen: { id: kitchen.id, name: kitchen.name, city: profile.city },
    ...(party ? {} : { diet: { applied: diet, from: diet === profile.diet ? 'saved' as const : 'order' as const },
      allergens: [...new Set([...profile.allergens, ...limits.allergens])].map(name => ({ name, from: profile.allergens.includes(name) ? 'saved' as const : 'order' as const })) }),
    budget: { total: current.total, limit: current.budget, from: party ? 'group' : limit >= profile.budgetPaise ? 'saved' : plan ? 'plan' : 'order',
      ...(!party && limits.each !== undefined ? { each: limits.each / 100 } : {}) },
    prices: current.items.map(({ name, quantity, unit_price }) => ({ name, quantity, unit_price })),
    listed_allergens: [...new Set(current.items.flatMap(i => i.allergens))].sort(),
    nothing_listed: [...new Set(current.items.filter(i => !i.allergens.length).map(i => i.name))],
    // The second request was made when the first yes arrived.
    approvals: (stage === 2 ? [asked, now] : [now]).map(d => d.toISOString()),
    source: party ? 'group' : plan ? 'plan' : 'cart',
    // An order is only placed when nothing conflicts, and for a group that was judged for every eater. If it ever were otherwise, this says nothing.
    ...(party ? { group: { people: party.people.length, ...(current.valid ? { checked: ['diet' as const, 'allergens' as const, 'own_limits' as const] } : {}) } } : {})
  };
}
