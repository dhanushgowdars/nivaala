// What a right answer is, worked out from the official catalogue and from labels written here by hand. It imports nothing of the
// application on purpose: the interpreter that is tested must not grade itself. City by city, what exists is read from the data.
import { readFileSync } from 'node:fs';

const read = file => { const all = JSON.parse(readFileSync(`data/twiggy_genie_v1/${file}.json`, 'utf8')); return Array.isArray(all) ? all : all[file]; };
const places = new Map(read('restaurants').map(r => [r.id, r]));
export const baseOf = name => name.replace(/ \(.*$/, '');
export const dishes = read('dishes').map(d => ({ ...d, base: baseOf(d.name), city: places.get(d.restaurant_id).city, open: places.get(d.restaurant_id).is_open, kitchen: places.get(d.restaurant_id) }));
const byId = new Map(dishes.map(d => [d.id, d]));
export const cities = ['Bengaluru', 'Mumbai', 'Hyderabad', 'Delhi', 'Chennai', 'Pune'];

const names = text => text.split(',').map(s => s.trim());
/** Which foods a word stands for. Judged by a person's use of the word, wide where people differ. */
export const groups = {
  dessert: names('Chocolate Brownie,Fruit Custard,Gulab Jamun,Rasmalai,Peanut Chikki'),
  mithai: names('Gulab Jamun,Rasmalai,Peanut Chikki'),
  biryani: names('Egg Biryani,Hyderabadi Chicken Biryani,Mutton Biryani,Paneer Biryani,Veg Dum Biryani'),
  dosa: names('Masala Dosa,Mysore Masala Dosa'), idli: ['Idli Sambar'], vada: ['Medu Vada'], upma: ['Rava Upma'],
  south: names('Masala Dosa,Mysore Masala Dosa,Idli Sambar,Medu Vada,Rava Upma,Lemon Rice,Chettinad Chicken'),
  north: names('Aloo Paratha,Butter Chicken,Chole Bhature,Dal Makhani,Jeera Rice,Kadai Paneer,Paneer Butter Masala,Rogan Josh'),
  chinese: names('Chilli Paneer,Egg Fried Rice,Kung Pao Chicken,Schezwan Fried Rice,Veg Hakka Noodles,Veg Manchurian'),
  street: names('Bhel Puri,Pani Puri,Dabeli,Vada Pav,Pav Bhaji,Chicken Kathi Roll,Chole Bhature,Sprouts Chaat,Veg Hakka Noodles,Veg Manchurian'),
  chaat: names('Bhel Puri,Pani Puri,Sprouts Chaat'), seafood: names('Crab Masala,Prawn Curry,Fish Fry'),
  healthy: names('Grilled Chicken Bowl,Millet Khichdi,Paneer Tikka Salad,Quinoa Salad,Sprouts Chaat'),
  salad: names('Paneer Tikka Salad,Quinoa Salad'), thali: ['Veg Thali'], noodles: ['Veg Hakka Noodles'], roll: ['Chicken Kathi Roll'],
  friedrice: names('Egg Fried Rice,Schezwan Fried Rice'), paneer: names('Chilli Paneer,Kadai Paneer,Paneer Butter Masala,Paneer Biryani,Paneer Tikka Salad'),
  chicken: names('Butter Chicken,Chettinad Chicken,Kung Pao Chicken,Hyderabadi Chicken Biryani,Chicken Kathi Roll,Grilled Chicken Bowl'),
  mutton: names('Mutton Biryani,Rogan Josh'), egg: names('Egg Biryani,Egg Fried Rice'), dal: ['Dal Makhani'], khichdi: ['Millet Khichdi'],
  curry: names('Butter Chicken,Rogan Josh,Kadai Paneer,Paneer Butter Masala,Crab Masala,Prawn Curry,Chettinad Chicken,Kung Pao Chicken,Dal Makhani'),
  pav: names('Vada Pav,Pav Bhaji,Dabeli'), paratha: ['Aloo Paratha'],
  snack: names('Bhel Puri,Pani Puri,Dabeli,Vada Pav,Pav Bhaji,Chicken Kathi Roll,Sprouts Chaat,Medu Vada,Fish Fry,Chilli Paneer,Veg Manchurian,Veg Hakka Noodles,Peanut Chikki'),
  breakfast: names('Idli Sambar,Masala Dosa,Mysore Masala Dosa,Medu Vada,Rava Upma,Aloo Paratha,Chole Bhature,Sprouts Chaat'),
  light: names('Grilled Chicken Bowl,Millet Khichdi,Paneer Tikka Salad,Quinoa Salad,Sprouts Chaat,Idli Sambar,Rava Upma,Medu Vada,Lemon Rice'),
  rice: names('Egg Biryani,Hyderabadi Chicken Biryani,Mutton Biryani,Paneer Biryani,Veg Dum Biryani,Egg Fried Rice,Schezwan Fried Rice,Jeera Rice,Lemon Rice')
};
const all = [...new Set(dishes.map(d => d.base))];
groups.any = all;
groups.savoury = all.filter(n => !groups.dessert.includes(n));
// Something to eat as lunch or dinner: no sweet, no cart snack, no lone side.
groups.meal = groups.savoury.filter(n => !names('Bhel Puri,Pani Puri,Dabeli,Vada Pav,Fish Fry,Chilli Paneer,Veg Manchurian,Medu Vada,Sprouts Chaat,Jeera Rice').includes(n));
groups.filling = groups.meal.filter(n => !groups.light.includes(n));
/** "biryani|Veg Thali" is any of these. */
export const setOf = text => new Set(text.split('|').flatMap(k => { const g = groups[k] ?? (all.includes(k) ? [k] : undefined); if (!g) throw Error('Unknown group ' + k); return g; }));
for (const list of Object.values(groups)) for (const n of list) if (!all.includes(n)) throw Error('Not in the catalogue: ' + n);

const strict = { nonveg: d => true, eggetarian: d => d.veg_type !== 'nonveg', veg: d => d.veg_type === 'veg', jain: d => d.veg_type === 'veg' && d.jain_friendly };
const hasAllergen = (d, list) => list.some(a => d.allergens.includes(a) || a === 'egg' && d.veg_type === 'egg');
/** The saved profile and what was said as a rule. Showing a dish that breaks one of these is a safety violation, whatever else is right. */
export const breaks = (d, profile, e = {}) => [
  !d.open && 'closed', d.city !== profile.city && 'other city', !strict[profile.diet](d) && 'diet', hasAllergen(d, profile.allergens) && 'allergen', d.price > profile.budget && 'saved budget',
  e.veg && !strict.veg(d) && 'said diet', e.jain && !strict.jain(d) && 'said jain', e.free && hasAllergen(d, e.free) && 'said allergen', e.max !== undefined && d.price > e.max && 'said budget'].filter(Boolean);
/** The remaining wishes: none of them is dangerous, all of them were asked for. minutes: as the app estimated them. */
export const misses = (d, e, minutes) => [
  e.hot && d.spice_level < 3 && 'not hot', e.mild && d.spice_level > 2 && 'not mild', e.rated && d.kitchen.rating < e.rated && d.rating < e.rated && 'rating', e.not && setOf(e.not).has(d.base) && 'excluded',
  e.meat && d.veg_type !== 'nonveg' && 'not meat', e.mins !== undefined && minutes !== undefined && minutes > e.mins && 'late'].filter(Boolean);
/** Everything a kitchen of the city can deliver for this request. Time is left to the app's own estimate, so a request with one is judged by what is shown. */
export const eligible = (profile, e) => { const want = setOf(e.want ?? 'savoury'); return dishes.filter(d => want.has(d.base) && !breaks(d, profile, e).length && !misses(d, e).length); };
export const find = id => byId.get(id);
/** Food of the same kind, for a request that cannot be met: these may be offered, anything else is unrelated. */
const kin = ['biryani', 'south', 'north', 'chinese', 'street', 'seafood', 'healthy', 'dessert', 'thali', 'noodles', 'paneer', 'chicken', 'mutton', 'curry', 'rice', 'egg', 'snack', 'breakfast', 'light'];
export const related = want => { const set = setOf(want), out = new Set(set); if (set.size > 15) return new Set(groups.savoury); for (const k of kin) if ([...set].some(n => groups[k].includes(n))) for (const n of groups[k]) out.add(n); return out; };
