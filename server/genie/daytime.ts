import type { Dish } from './types.js';
import { clean } from './understand.js';

// What time it is where the food goes, and which food people usually eat then. Like the memory of past orders it has one effect: among
// dishes that a search already allows, some move up a little. It hides nothing and says nothing about when a kitchen opens.
// The menus have no field for a meal, so which food suits which meal is a rule of this file, read from the name of the food.

export type Meal = 'breakfast' | 'lunch' | 'snacks' | 'dinner' | 'late';
/** Every city Nivaala delivers to, with its own clock. A new city needs its zone here, or time counts for nothing there. */
const zones: Record<string, string> = Object.fromEntries(['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'].map(city => [city, 'Asia/Kolkata']));
export function localHour(city: string, now: Date) {
  const timeZone = zones[city];
  return timeZone && !Number.isNaN(+now) ? Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(now)) : undefined;
}
/** 5 to 11, 11 to 16, 16 to 19, 19 to 23, and the night. The first minute belongs to the new meal. */
export const mealAt = (hour: number): Meal => hour < 5 || hour >= 23 ? 'late' : hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 19 ? 'snacks' : 'dinner';

const food: Record<Meal, RegExp> = {
  breakfast: /\b(?:idli|dosa|vada(?! pav)|upma|poha|paratha|pongal|uttapam)\b/i,
  lunch: /\b(?:thali|biryani|lemon rice|jeera rice|curd rice|chole|rajma|dal|khichdi|curry)\b/i,
  snacks: /\b(?:vada pav|pani puri|bhel|dabeli|pav bhaji|chaat|samosa|pakora|roll|medu vada|chikki)\b/i,
  dinner: /\b(?:biryani|thali|dal|curry|paneer butter masala|kadai paneer|butter chicken|rogan josh|chettinad|hakka noodles|fried rice)\b/i,
  late: /\b(?:roll|noodles|fried rice|manchurian|biryani|pav bhaji|khichdi)\b/i
};
/** The name in front of the brackets says what the food is: "Fruit Salad (Thali)" is no thali. */
export const suits = (d: Pick<Dish, 'name'>, meal: Meal) => food[meal].test(d.name.replace(/ \(.*$/, ''));

const named: [Meal, RegExp][] = [
  ['late', / (?:(?:late|mid) ?night|aadhi raat|der raat) /],
  ['breakfast', / (?:breakfast|brekkie|na+shta|na+shte|subah) /], ['lunch', / (?:lunch|dopahar|dupahar) /],
  ['snacks', / (?:snacks?|tea time|chai (?:ke )?(?:time|sath|saath)|shaam|sham) /], ['dinner', / (?:dinner|supper|raat) /]];
/** The meal the person names, "none" when their words leave no room for one, and nothing when they do not speak of it. */
export function mealSaid(message: string): Meal | 'none' | undefined {
  const text = ` ${clean(message)} `;
  if (/ (?:any ?time|(?:not|no|skip|except|without) (?:for |a |my |the |any |usual )*(?:breakfast|lunch|dinner|snacks?)|(?:breakfast|lunch|dinner|snacks?|nashta) (?:nahi|mat|chhod\w*)) /.test(text)) return 'none';
  // "Something after dinner" is not dinner. "Late night snack" is about the night, and "dinner this evening" about dinner.
  const plain = text.replace(/ (?:after|before) (?:my |the )?(?:breakfast|lunch|dinner) | (?:breakfast|lunch|dinner|khane) ke baad /g, ' ');
  const hits = named.filter(([, words]) => words.test(plain)).map(([meal]) => meal);
  if (hits[0] === 'late') return 'late';
  if (hits.length > 1 && hits.includes('snacks') && / (?:shaam|sham) /.test(plain) && !/ snacks? /.test(plain)) hits.splice(hits.indexOf('snacks'), 1);
  return hits.length > 1 ? 'none' : hits[0] ?? (plain === text ? undefined : 'none');
}
const gentle = / (?:light|halk[aei]|health\w*|diet|protein|plain|sad[aei]|stomach|pet|fever|bukhar|sick|bimar|ill|sweet\w*|meeth[aei]|mithai|desserts?|drinks?) /;

export type Time = { meal: Meal, said: boolean };
/** The meal that may count for this search. A named food or kitchen, an order by price, speed or rating and special wishes come before the clock. */
export function timeFor(query: Record<string, any>, message: string, city: string, now: Date): Time | undefined {
  if (query.dish || query.query || query.restaurant || query.restaurant_id || query.mode && query.mode !== 'best_match' || gentle.test(` ${clean(message)} `)) return;
  const said = mealSaid(message);
  if (said) return said === 'none' ? undefined : { meal: said, said: true };
  const hour = localHour(city, now);
  return hour === undefined ? undefined : { meal: mealAt(hour), said: false };
}
/** Two foods of each meal to look up by name, because a search gives only the best dish of a kitchen and that may be for another meal. */
export const usual: Record<Meal, [string, string]> = { breakfast: ['dosa', 'idli'], lunch: ['thali', 'biryani'], snacks: ['vada pav', 'bhel'], dinner: ['curry', 'biryani'], late: ['roll', 'noodles'] };
/** In the points of best_match, where ten are one star. The clock counts less than a cuisine or a dish the person often orders. A meal
    they name counts for a whole star, or for less where habits count too: all of a person's habits together stay ahead of it. */
export const timePoints = ({ said }: Time, habit = false) => !said ? 4 : habit ? 6 : 10;
