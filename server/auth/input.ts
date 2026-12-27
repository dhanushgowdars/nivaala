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

// The evaluation endpoint is called by programs we do not control, and most official intents have no budget.
// Known spellings and missing optional fields are accepted here only. Anything unknown is still an error,
// because dropping a diet or an allergen would be unsafe.
export const defaultBudget = 500;
const diets: Record<string, typeof diet.enumValues[number]> = { vegetarian: 'veg', pureveg: 'veg', nonvegetarian: 'nonveg', eggitarian: 'eggetarian' };
const cities: Record<string, typeof city.enumValues[number]> = { bangalore: 'Bengaluru', bombay: 'Mumbai', newdelhi: 'Delhi', madras: 'Chennai', poona: 'Pune',
  ...Object.fromEntries(city.enumValues.map(name => [name.toLowerCase(), name])) };
const letters = (value: string) => value.toLowerCase().replace(/[\s_-]+/g, '');
const known = <T extends string>(table: Record<string, T>, key: string) => Object.hasOwn(table, key) ? table[key]! : key;
export const evaluationRequest = evaluation.extend({
  diet: z.string().max(40).transform(value => known(diets, letters(value))).pipe(evaluation.shape.diet),
  city: z.string().max(40).transform(value => known(cities, letters(value))).pipe(evaluation.shape.city),
  allergens: evaluation.shape.allergens.default([]),
  // "500" and "299.99" can only mean one amount, and the MCP filters already read them. No signs, exponents or units.
  budget: z.union([z.number(), z.string().max(11).regex(/^\d+(\.\d{1,2})?$/).transform(Number)]).pipe(evaluation.shape.budget).default(defaultBudget)
});

/** What to correct in a refused evaluation profile. Names fields and accepted values, and never repeats a value it was sent. */
export function evaluationIssues(error: z.ZodError) {
  const fields = Object.keys(evaluation.shape);
  const help: Record<string, { message: string, accepted?: readonly string[] }> = {
    diet: { message: 'Required. Send one accepted diet.', accepted: diet.enumValues },
    city: { message: 'Required. Send one accepted city.', accepted: city.enumValues },
    allergens: { message: 'Send an array of accepted allergens, or [] for none.', accepted: allergen.out.options },
    budget: { message: `Send an amount in INR above 0 with at most two decimals. Leave it out for ${defaultBudget}.` }
  };
  const found = error.issues.flatMap(issue => issue.code === 'unrecognized_keys'
    ? issue.keys.map(key => ({ field: key.slice(0, 40), message: 'Unknown field. Nothing is ignored, in case it is a restriction.', accepted: fields }))
    : [{ field: issue.path.join('.') || 'body', ...(help[String(issue.path[0])] ?? { message: 'Send a JSON object.', accepted: fields }) }]);
  return found.filter(({ field }, i) => found.findIndex(other => other.field === field) === i).slice(0, 8);
}

/** A name as people write them: letters of any script, spaces, dots, hyphens and apostrophes. So no markup, no line breaks, no
 * invisible or direction marks. The page escapes it as well. */
export const displayName = z.string().max(200).normalize('NFC').transform(text => text.trim().replace(/ +/g, ' '))
  .pipe(z.string().min(1).max(40).regex(/^[\p{L}\p{M}][\p{L}\p{M}\p{N} .'’-]*$/u));

const together = (data: { latitude?: number, longitude?: number }) => (data.latitude === undefined) === (data.longitude === undefined);
const account = evaluation.extend({
  /** null takes the name away again. */
  name: displayName.nullable().optional(),
  address: z.string().trim().min(1).max(500).regex(/^[^\x00]+$/),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  budget_from: z.enum(['start', 'person']).optional(),
  /** Still accepted from older pages, and without any effect since 9D: a yes does not move an address into another city. */
  address_confirmed: z.literal(true).optional()
});
/** Coordinates are optional. Without them the city reference point is used and ETAs say they are approximate. */
export const profile = account.refine(together);
export const patch = account.partial().refine(data => Object.keys(data).length > 0).refine(together);

/** The point for a profile: the one given, or the city's reference. Undefined when it is nowhere near the city. */
export function locate(place: typeof city.enumValues[number], latitude?: number, longitude?: number) {
  const [lat, lng] = origins[place];
  if (latitude === undefined || longitude === undefined) return { latitude: lat, longitude: lng };
  // A rough distance is enough to catch coordinates left over from another city. Mumbai and Pune are only
  // about 120 km apart, so the point must also be closer to this city than to any other.
  const km = ([y, x]: readonly [number, number]) => 111 * Math.hypot(latitude - y, (longitude - x) * Math.cos(y * Math.PI / 180));
  const here = km([lat, lng]);
  return here <= 130 && Object.values(origins).every(o => km(o) >= here) ? { latitude, longitude } : undefined;
}
export const login = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(12).max(256)
});
/** What a visitor tells us before the first search. Nothing is assumed for them. */
/** budget_from: whether the amount is Nivaala's starting amount or one the person set. Left out, nothing is said about it. */
export const guestProfile = evaluation.extend({ budget_from: z.enum(['start', 'person']).optional() });
export const keyLabel = z.strictObject({ label: z.string().trim().min(1).max(40).regex(/^[^\x00-\x1f]+$/) });
export const signup = login.extend({ profile });
