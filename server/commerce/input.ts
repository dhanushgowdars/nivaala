import { z } from 'zod';
import { city } from '../db/schema.js';
import { allergen, evaluation } from '../auth/input.js';
const name = z.string().min(1).regex(/^[^\x00]+$/);
const rating = z.number().min(0).max(5);
export const restaurantId = z.string().regex(/^R\d{3}$/);
export const dishId = z.string().regex(/^D\d{4}$/);
const restaurant = z.strictObject({
  id: restaurantId, name, city: z.enum(city.enumValues), cuisine: name, description: name,
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
  rating, open_hours: name, is_open: z.boolean(), price_band: z.int().min(1).max(4)
});
export const paise = (rupees: number) => Math.round(rupees * 100);
const dish = z.strictObject({
  id: dishId, restaurant_id: restaurantId, name, veg_type: z.enum(['veg','egg','nonveg']),
  jain_friendly: z.boolean(), spice_level: z.int().min(0).max(5),
  allergens: z.array(allergen), price: evaluation.shape.budget, prep_minutes: z.int32().positive(), rating
}).transform(({ price, ...row }) => ({ ...row, price_paise: paise(price) }));

export function validate(source: unknown) {
  const data = z.strictObject({
    restaurants: z.array(restaurant).nonempty(), dishes: z.array(dish).nonempty()
  }).parse(source);
  const ids = new Set(data.restaurants.map(r => r.id));
  if (ids.size !== data.restaurants.length ||
      new Set(data.dishes.map(d => d.id)).size !== data.dishes.length ||
      data.dishes.some(d => !ids.has(d.restaurant_id))) throw Error('Duplicate or orphan catalogue record');
  return data;
}

const term = z.string().trim().min(1).max(100).toLowerCase();
const number = z.union([z.number(), z.string().regex(/^\d+(\.\d{1,2})?$/).transform(Number)]);
const list = <T extends z.ZodType<string,string>>(item: T) => z.union([
  z.string().transform(s => s.split(',')), z.array(z.string())
]).pipe(z.array(item).max(100)).default([]);

export const filters = z.strictObject({
  city: evaluation.shape.city.optional(), diet: evaluation.shape.diet.optional(),
  restaurant: term.optional(), dish: term.optional(), cuisine: term.optional(),
  exclude_dish: term.optional(), exclude_cuisine: term.optional(),
  allergens: list(allergen), exclude_restaurants: list(restaurantId), exclude_dishes: list(dishId),
  max_price: number.pipe(evaluation.shape.budget).optional(),
  min_rating: number.pipe(rating).optional(), min_dish_rating: number.pipe(rating).optional(),
  min_spice: number.pipe(z.int().min(0).max(5)).optional(),
  spice: number.pipe(z.int().min(0).max(5)).optional(),
  max_spice: number.pipe(z.int().min(0).max(5)).optional(),
  max_eta_minutes: number.pipe(z.int32().nonnegative()).optional(),
  mode: z.enum(['best_match','fastest','lowest_price','highest_rated','best_value']).default('best_match'),
  offset: number.pipe(z.int32().nonnegative()).default(0),
  limit: number.pipe(z.int().positive().max(50)).default(10)
}).refine(q => (q.min_spice ?? 0) <= (q.spice ?? q.max_spice ?? 5) &&
  (q.spice ?? 0) <= (q.max_spice ?? 5));
export const discoveryFilters = filters.safeExtend({
  query: term.optional(),
  veg: z.boolean().optional()
});
export type Filters = z.infer<typeof discoveryFilters>;
