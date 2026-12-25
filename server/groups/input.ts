import { z } from 'zod';
import { displayName, evaluation } from '../auth/input.js';
import { dishId, restaurantId } from '../commerce/input.js';
import { most } from '../commerce/refusals.js';

const version = z.int32().positive();
const quantity = z.int().min(1).max(most);
const hours = z.int().min(1).max(24);
/** What a person adds for this group only. The saved profile applies anyway, so none of this can loosen it. */
const needs = { diet: evaluation.shape.diet.nullable(), allergens: evaluation.shape.allergens, budget: evaluation.shape.budget.nullable() };
export const invitation = z.string().regex(/^[\w-]{43}$/);

export const create = z.strictObject({ title: displayName.nullable().default(null), restaurant_id: restaurantId, city: evaluation.shape.city,
  budget: evaluation.shape.budget, name: displayName.nullable().default(null), hours: hours.default(6) });
export const look = z.strictObject({ invitation });
export const join = z.strictObject({ invitation, name: displayName.nullable().default(null), diet: needs.diet.default(null), allergens: needs.allergens.default([]), budget: needs.budget.default(null) });
export const me = z.strictObject({ name: displayName.nullable().optional(), diet: needs.diet.optional(), allergens: needs.allergens.optional(), budget: needs.budget.optional() })
  .refine(data => Object.keys(data).length > 0);
const line = { dish_id: dishId, shared: z.boolean().default(false) };
export const edit = z.discriminatedUnion('operation', [
  // Every price is the one the person saw. Several dishes are one change that happens fully or not at all.
  z.strictObject({ operation: z.literal('add'), shared: z.boolean().default(false), items: z.array(z.strictObject({ dish_id: dishId, quantity, expected_price: evaluation.shape.budget })).min(1).max(8)
    .refine(all => new Set(all.map(i => i.dish_id)).size === all.length) }),
  z.strictObject({ operation: z.literal('set'), ...line, quantity }),
  z.strictObject({ operation: z.literal('remove'), ...line })
]);
export const invite = z.strictObject({ hours: hours.default(6) });
export const budget = z.strictObject({ budget: evaluation.shape.budget });
/** The version is what the host saw, so nothing that changed since can be locked or bought. */
export const reviewed = z.strictObject({ expected_version: version });
export const checkout = reviewed.extend({ /** The version of the personal cart that the host agreed to give up. */ replace_cart: z.int32().nonnegative().optional() });
export const nothing = z.strictObject({});
