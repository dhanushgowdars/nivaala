import { z } from 'zod';
import { city } from '../db/schema.js';
import { allergen, evaluation } from '../auth/input.js';
import { suitable } from './taxonomy.js';
const name = z.string().min(1).regex(/^[^\x00]+$/);
const rating = z.number().min(0).max(5);
export const restaurantId = z.string().regex(/^R\d{3}$/, 'Expected a restaurant ID such as R001');
export const dishId = z.string().regex(/^D\d{4}$/, 'Expected a dish ID such as D0001');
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
  city: evaluation.shape.city.optional().describe('Must equal the stored delivery city to return matches. Usually omit.'),
  diet: evaluation.shape.diet.optional().describe('Further restriction only. The stored diet always applies.'),
  restaurant: term.optional().describe('Part of a restaurant name'),
  dish: term.optional().describe('Dish name words, e.g. paneer biryani'),
  cuisine: term.optional().describe('Biryani, Chinese, Desserts, Healthy, North Indian, Seafood, South Indian or Street Food'),
  category: term.optional().describe('Kind of dish, whatever the kitchen: Biryani, Chinese, Desserts, Healthy, North Indian, Seafood, South Indian, Street Food or Thali. cuisine is the kitchen.'),
  suits: list(z.enum(suitable)).describe('What the food must suit, all of them. Derived from the kind of dish, not from portion size or nutrition.'),
  exclude_families: list(term).describe('Kinds of food to leave out, such as dosa or biryani'),
  exclude_dish: z.string().trim().min(1).max(300).toLowerCase().optional().describe('Dish name words to leave out. Several with commas between them.'),
  exclude_cuisine: term.optional().describe('Cuisine to leave out'),
  allergens: list(allergen).describe('Extra allergens to exclude. Stored allergens always apply.'),
  exclude_restaurants: list(restaurantId).describe('Restaurant IDs to leave out'),
  exclude_dishes: list(dishId).describe('Dish IDs to leave out'),
  max_price: number.pipe(evaluation.shape.budget).optional().describe('Highest price of one dish in INR, inclusive'),
  min_rating: number.pipe(rating).optional().describe('Lowest restaurant rating'),
  min_dish_rating: number.pipe(rating).optional().describe('Lowest dish rating'),
  min_spice: number.pipe(z.int().min(0).max(5)).optional().describe('Lowest spice level, 0 none to 5 hottest. Use 3 or more for spicy.'),
  spice: number.pipe(z.int().min(0).max(5)).optional().describe('Exact spice level'),
  max_spice: number.pipe(z.int().min(0).max(5)).optional().describe('Highest spice level. Use 1 or 2 for mild.'),
  max_eta_minutes: number.pipe(z.int32().nonnegative()).optional().describe('Longest preparation plus travel time'),
  mode: z.enum(['best_match','fastest','lowest_price','highest_rated','best_value']).default('best_match').describe('Sort order'),
  offset: number.pipe(z.int32().nonnegative()).default(0).describe('Results to skip. Pass next_offset for the next page.'),
  limit: number.pipe(z.int().positive().max(50)).default(10).describe('Page size')
}).refine(q => (q.min_spice ?? 0) <= (q.spice ?? q.max_spice ?? 5) &&
  (q.spice ?? 0) <= (q.max_spice ?? 5), 'Spice bounds contradict each other');
export const discoveryFilters = filters.safeExtend({
  query: term.optional().describe('Words from a dish, restaurant or cuisine. Put spice, price, time and exclusions in their own fields.'),
  veg: z.boolean().optional().describe('true limits results to vegetarian dishes')
});
export type Filters = z.infer<typeof discoveryFilters>;
