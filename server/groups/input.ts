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

/** Every price is the one the person saw. Several dishes are one step that happens fully or not at all. */
const items = z.array(z.strictObject({ dish_id: dishId, quantity, expected_price: evaluation.shape.budget })).min(1).max(8).refine(all => new Set(all.map(i => i.dish_id)).size === all.length);
export const create = z.strictObject({ title: displayName.nullable().default(null), restaurant_id: restaurantId, city: evaluation.shape.city,
  budget: evaluation.shape.budget, /** The host's own yes to a limit above their saved budget, for this group only. */ above_saved: z.literal(true).optional(), name: displayName.nullable().default(null), hours: hours.default(6),
  /** Food the host was looking at. It comes along as a suggestion, for the host alone or for everybody, and is nobody's choice yet. */
  meal: z.strictObject({ for: z.enum(['me', 'everyone']), items }).optional() });
export const look = z.strictObject({ invitation });
export const join = z.strictObject({ invitation, name: displayName.nullable().default(null), diet: needs.diet.default(null), allergens: needs.allergens.default([]), budget: needs.budget.default(null) });
export const me = z.strictObject({ name: displayName.nullable().optional(), diet: needs.diet.optional(), allergens: needs.allergens.optional(), budget: needs.budget.optional(),
  /** Wishes. They shape what is suggested and limit nothing. */ heat: z.enum(['hot', 'mild']).nullable().optional(), appetite: z.enum(['light', 'filling']).nullable().optional() })
  .refine(data => Object.keys(data).length > 0);
const line = { dish_id: dishId, shared: z.boolean().default(false) };
export const edit = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('add'), shared: z.boolean().default(false), items }),
  z.strictObject({ operation: z.literal('set'), ...line, quantity }),
  z.strictObject({ operation: z.literal('remove'), ...line })
]);
export const invite = z.strictObject({ hours: hours.default(6) });
export const budget = z.strictObject({ budget: evaluation.shape.budget, above_saved: z.literal(true).optional() });
/** The version is what the host saw, so nothing that changed since can be locked or bought. */
export const reviewed = z.strictObject({ expected_version: version });
/** everyone_ready: refuse while somebody has not said that they are done. */
export const lock = reviewed.extend({ everyone_ready: z.literal(true).optional() });
/** plan: the name of a plan the host saw. give_up_choices: going to another kitchen may cost people what they already chose. */
export const take = reviewed.extend({ plan: z.string().regex(/^[0-9a-f]{24}$/), give_up_choices: z.literal(true).optional() });
export const proposal = z.discriminatedUnion('operation', [
  // The sum is what the person saw, so a changed price is never accepted unseen.
  z.strictObject({ operation: z.literal('accept'), proposal: z.uuid(), expected_total: evaluation.shape.budget }),
  z.strictObject({ operation: z.literal('dismiss'), proposal: z.uuid() })
]);
/** review: names exactly what the person saw, so nobody is ready for something else. */
export const ready = z.discriminatedUnion('ready', [z.strictObject({ ready: z.literal(true), review: z.string().regex(/^[0-9a-f]{32}$/) }), z.strictObject({ ready: z.literal(false) })]);
export const placement = z.strictObject({ confirmation_id: z.string().regex(/^[a-f0-9]{64}$/) });
export const nothing = z.strictObject({});
