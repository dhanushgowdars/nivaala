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
  budget: { total: number, limit: number, from: 'saved' | 'order' | 'group', each?: number },
  prices: { name: string, quantity: number, unit_price: number }[],
  /** What the kitchen lists for these dishes, and the dishes it lists nothing for. */
  listed_allergens: string[], nothing_listed: string[],
  /** When each yes was given. Above ₹2,000 there are two. */
  approvals: string[],
  group?: { people: number }
};

export function record({ current, profile, limits, cap, party, stage, asked, now, kitchen }: {
  current: ReturnType<typeof assess>, profile: { diet: Diet, allergens: string[], budgetPaise: number, city: string }, limits: OrderLimits,
  /** The amount stored with the cart. */ cap: number | null, party?: Party, stage: number, /** When the last approval request was made. */ asked: Date, now: Date, kitchen: { id: string, name: string }
}): Receipt {
  const order = Math.min(cap ?? Infinity, limits.cap ?? Infinity), group = party?.group.budgetPaise ?? Infinity, limit = current.budget * 100;
  const diet = stricter(profile.diet, limits.diet)!;
  return {
    version: 1, checked_at: now.toISOString(), kitchen: { id: kitchen.id, name: kitchen.name, city: profile.city },
    ...(party ? {} : { diet: { applied: diet, from: diet === profile.diet ? 'saved' as const : 'order' as const },
      allergens: [...new Set([...profile.allergens, ...limits.allergens])].map(name => ({ name, from: profile.allergens.includes(name) ? 'saved' as const : 'order' as const })) }),
    budget: { total: current.total, limit: current.budget, from: limit >= profile.budgetPaise ? 'saved' : order <= group ? 'order' : 'group',
      ...(!party && limits.each !== undefined ? { each: limits.each / 100 } : {}) },
    prices: current.items.map(({ name, quantity, unit_price }) => ({ name, quantity, unit_price })),
    listed_allergens: [...new Set(current.items.flatMap(i => i.allergens))].sort(),
    nothing_listed: [...new Set(current.items.filter(i => !i.allergens.length).map(i => i.name))],
    // The second request was made when the first yes arrived.
    approvals: (stage === 2 ? [asked, now] : [now]).map(d => d.toISOString()),
    ...(party ? { group: { people: party.people.length } } : {})
  };
}
