import { z } from 'zod';
import { evaluation } from '../auth/input.js';
import { dishId, restaurantId } from '../commerce/input.js';

const text = z.string();
const amount = z.number();
const count = z.int().nonnegative();
const date = z.iso.datetime();
const flag = z.boolean();
const veg_type = z.enum(['veg', 'egg', 'nonveg']);
const ingredients = {
  veg_type, jain_friendly: flag, spice_level: z.int().min(0).max(5), allergens: z.array(text)
};
const restaurant = z.strictObject({
  id: restaurantId, name: text, city: evaluation.shape.city, cuisine: text, rating: amount, is_open: flag
});
const eta = z.strictObject({
  origin: z.enum(['city_reference', 'profile']), distance_km: amount,
  prep_minutes: count, travel_minutes: count, minutes: count
});
const match = z.strictObject({
  restaurant,
  dish: z.strictObject({ id: dishId, name: text, price: amount, rating: amount, ...ingredients }),
  evidence: z.strictObject({
    compatible_diets: z.array(evaluation.shape.diet), excluded_allergens: z.array(text), eta,
    budget_remaining: amount.nullable(), cuisine_match: flag.nullable(), spice_match: flag.nullable()
  })
});
export const searchResult = z.strictObject({
  status: z.enum(['matches', 'no_match']), total: count, offset: count, limit: count,
  next_offset: count.nullable(),
  items: z.array(match), alternatives: z.array(z.strictObject({
    conflict: z.enum(['max_price', 'max_eta_minutes']), actionable: z.literal(false), item: match
  })),
  // Present only when nothing matched.
  explanation: z.strictObject({
    reason: z.enum(['limits', 'not_listed', 'other_city']), message: text, examples: z.array(text), combined: flag.optional(),
    limits: z.array(z.strictObject({
      limit: z.enum(['closed', 'allergen', 'diet', 'budget', 'max_price', 'max_eta_minutes', 'spice', 'rating', 'excluded']),
      source: z.enum(['profile', 'request', 'restaurant']), values: z.array(text)
    }))
  }).optional(),
  suggestions: z.array(z.strictObject({ basis: z.enum(['similar', 'other']), item: match })).optional()
});
export const menuResult = searchResult.extend({ restaurant,
  // False for a restaurant in another city. Its menu can be read, but the cart refuses its dishes.
  deliverable: flag, notice: text.optional() });

const line = z.strictObject({
  dish_id: dishId, name: text, restaurant_id: restaurantId, restaurant_name: text, quantity: count,
  unit_price: amount, line_total: amount, ...ingredients, conflicts: z.array(text)
});
const group = z.strictObject({ id: z.uuid(), people: count });
const basket = z.strictObject({
  items: z.array(line), version: count, total: amount, budget: amount, remaining: amount,
  excess: amount, valid: flag, conflicts: z.array(text), additional_approval_required: flag,
  // Limits the person stated for this order, on top of the saved profile. Absent when there are none.
  order_limits: z.strictObject({ allergens: z.array(text), diet: evaluation.shape.diet.optional(),
    max_total: amount.optional(), max_dish_price: amount.optional() }).optional(),
  // Only for a cart that the host of a group order filled from the website. Its dishes were checked for the people who eat them.
  group: group.optional()
});
export const cartResult = z.strictObject({ cart: basket });
const summary = {
  restaurant: z.strictObject({ id: restaurantId, name: text }),
  destination: z.strictObject({ city: evaluation.shape.city, source: eta.shape.origin }), eta, group: group.optional()
};
const status = z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']);
const order = z.strictObject({
  order_id: z.uuid(), ...summary, items: z.array(line), total: amount,
  placed_at: date, cancelled_at: date.nullable(), status, can_cancel: flag,
  history: z.array(z.strictObject({ status, at: date }))
});
export const orderResult = z.strictObject({ order });
export const confirmation = z.string().regex(/^[a-f0-9]{64}$/, 'Expected the confirmation_id from the latest preview_order or place_order result');
export const previewResult = z.strictObject({
  code: z.literal('preview'), preview: basket.extend({ ...summary, profile_revision: count }),
  confirmation_id: confirmation, expires_at: date, stage: z.literal(1)
});
export const placementResult = z.union([
  orderResult.extend({ replayed: z.literal(true).optional() }),
  previewResult.extend({ code: z.literal('additional_confirmation_required'), stage: z.literal(2) })
]);
export const refusal = z.strictObject({
  code: text, error: text,
  // The rule behind the refusal, for programs. Only the fields that apply are present. Amounts are INR.
  details: z.strictObject({
    limit: amount, limit_source: z.enum(['profile', 'order']), total: amount, excess: amount,
    dish_id: dishId, unit_price: amount, resulting_quantity: count,
    max_total_quantity: count.describe('Most portions of dish_id the whole cart can hold'),
    max_additional_quantity: count.describe('How many of those can still be added to what the cart has now'),
    max_dish_price: amount, diet: evaluation.shape.diet, allergens: z.array(text), city: evaluation.shape.city,
    restaurant_id: restaurantId, version: count
  }).partial().optional(),
  cart: basket.optional(), proposal: basket.optional(), order: order.optional()
});
