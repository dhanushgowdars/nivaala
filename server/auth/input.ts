import { z } from 'zod';
import { city, diet } from '../db/schema.js';

export const origins: Record<typeof city.enumValues[number], [number, number]> = {
  Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209], Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707], Pune: [18.5204, 73.8567]
};

export const allergen = z.string().trim().toLowerCase()
  .transform(value => value.replace(/[ -]/g, '_').replace(/^moongfali$|^peanuts$/, 'peanut').replace(/^tree_nuts$/, 'tree_nut'))
  .pipe(z.enum(['dairy','gluten','soy','peanut','tree_nut','egg','shellfish']));

export const evaluation = z.strictObject({
  diet: z.enum(diet.enumValues),
  allergens: z.array(allergen).max(32).transform(values => [...new Set(values)]),
  city: z.enum(city.enumValues),
  budget: z.number().positive().max(21474836.47).multipleOf(0.01)
});
export const profile = evaluation.extend({
  address: z.string().trim().min(1).max(500).regex(/^[^\x00]+$/),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180)
});
export const patch = profile.partial().refine(data => Object.keys(data).length > 0);
export const login = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(12).max(256)
});
export const signup = login.extend({ profile });
