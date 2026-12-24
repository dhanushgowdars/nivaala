import type { City, Diet, Dish, WhyNot } from './api.ts';

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
export const DIETS: Record<Diet, string> = { veg: 'Vegetarian', jain: 'Jain', eggetarian: 'Eggetarian', nonveg: 'Everything' };
export const ALLERGENS: Record<string, string> = { peanut: 'peanut', tree_nut: 'tree nuts', dairy: 'dairy', gluten: 'gluten', soy: 'soy', egg: 'egg', shellfish: 'shellfish' };
export const CUISINES = ['Biryani', 'Chinese', 'Desserts', 'Healthy', 'North Indian', 'Seafood', 'South Indian', 'Street Food'];
export const SORTS: Record<string, string> = { best_match: 'Best match', fastest: 'Fastest', lowest_price: 'Lowest price', highest_rated: 'Highest rated', best_value: 'Best value' };

export const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: Number.isInteger(n) ? 0 : 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
/** Limits are inclusive. "Under ₹300" is stored as ₹299.99, which allows exactly the same totals, so it is shown in the words the person used. */
export const strict = (cap: number) => Math.round(cap * 100) % 100 === 99;
export const whole = (cap: number) => strict(cap) ? +(cap + .01).toFixed(2) : cap;
export const upTo = (cap: number) => `${strict(cap) ? 'Under' : 'Up to'} ${inr(whole(cap))}`;
export const within = (cap: number) => `${strict(cap) ? 'under' : 'within'} your ${inr(whole(cap))}`;
/** What can still be spent. A strict limit itself cannot be reached, so what is left is "under" an amount. */
export const room = (cap: number, total: number) => `${strict(cap) ? 'under ' : ''}${inr(+(whole(cap) - total).toFixed(2))} left`;
export const allergen = (a: string) => ALLERGENS[a] ?? a.replaceAll('_', ' ');
export const listed = (all: string[]) => all.map(allergen).join(', ');
export const capital = (text: string) => text.slice(0, 1).toUpperCase() + text.slice(1);
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** "Masala Dosa (Large)" is the Large version of Masala Dosa. The server groups names the same way. */
export const foodName = (name: string) => name.replace(/ \(.*$/, '');
/** "Prawn Curry (Coastal) (Special)" is the "Coastal, Special" version. */
export const version = (name: string) => [...name.matchAll(/\(([^()]*)\)/g)].map(m => m[1]).join(', ') || undefined;
export const slug = (name: string) => foodName(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const dishLink = (d: Pick<Dish, 'id' | 'name'>) => `/dish/${slug(d.name)}?d=${d.id}`;

/** Suggestions by the clock on this device. They never hide anything. */
export function meal(hour = new Date().getHours()) {
  if (hour < 11) return { name: 'breakfast', hello: 'Good morning', foods: ['idli-sambar', 'masala-dosa', 'medu-vada', 'rava-upma', 'mysore-masala-dosa', 'aloo-paratha'] };
  if (hour < 16) return { name: 'lunch', hello: hour < 12 ? 'Good morning' : 'Good afternoon', foods: ['chole-bhature', 'veg-thali', 'hyderabadi-chicken-biryani', 'dal-makhani', 'lemon-rice', 'veg-dum-biryani', 'paneer-biryani', 'pav-bhaji'] };
  if (hour < 19) return { name: 'the evening', hello: hour < 17 ? 'Good afternoon' : 'Good evening', foods: ['pav-bhaji', 'vada-pav', 'pani-puri', 'bhel-puri', 'dabeli', 'medu-vada', 'gulab-jamun'] };
  return { name: 'dinner', hello: 'Good evening', foods: ['paneer-butter-masala', 'dal-makhani', 'butter-chicken', 'kadai-paneer', 'hyderabadi-chicken-biryani', 'veg-dum-biryani', 'masala-dosa', 'veg-hakka-noodles'] };
}
export const day = (at: string) => {
  const then = new Date(at), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(then).setHours(0, 0, 0, 0)) / 864e5);
  return days < 1 ? 'Today' : days < 2 ? 'Yesterday' : then.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

/** A cart conflict in plain words, for a dish or the whole order. */
export function problem(code: string, name = 'This dish') {
  switch (code) {
    case 'allergen': return `${name} lists something you avoid.`;
    case 'diet': return `${name} does not fit your diet.`;
    case 'closed': return `${name} comes from a kitchen that has closed.`;
    case 'wrong_city': return `${name} cannot be delivered to your city.`;
    case 'dish_limit': return `${name} costs more than the limit you set for one dish.`;
    case 'budget_exceeded': return 'That takes the order over your limit.';
    case 'restaurant_conflict': return 'One order can only come from one kitchen.';
    case 'quantity_limit': return 'You can order up to 99 of a dish.';
    case 'stale_version': case 'changed_cart': return 'Your order changed. Check it again.';
    case 'changed_profile': case 'changed_snapshot': return 'Something changed since you checked this order. Check it again.';
    case 'expired_confirmation': return 'This check has expired. Check the order again.';
    case 'invalid_confirmation': return 'A newer check replaced this one. Check the order again.';
    case 'empty_cart': return 'Your order is empty.';
    default: return 'That did not work. Your order is unchanged.';
  }
}

/** The dataset's scale in words. 3 and more is what Genie and the tools call spicy. */
export const HEAT = ['Not spicy', 'Mild', 'Medium', 'Spicy', 'Extra spicy', 'Extra spicy'] as const;
/** Every filter of the page in the words of its own menu. */
export function filterName(key: string, value: string) {
  const n = Number(value);
  switch (key) {
    case 'max_price': return upTo(n);
    case 'max_eta_minutes': return `Within ${value} min`;
    case 'min_rating': return `Kitchen rated ${n.toFixed(1)}+`;
    case 'max_spice': return n ? `${HEAT[n] ?? 'Spice ' + value} or less` : 'Not spicy';
    case 'min_spice': return n === 3 || n === 4 ? HEAT[n]! : `Spice ${value} of 5 or more`;
    default: return value;
  }
}

/** Why matching food is not shown, when the reason is a rule or an hour and not a filter of the page. */
export function whyNot(why?: WhyNot) {
  if (!why?.limits.length) return;
  const said = why.limits.map(({ limit, source, values }) => {
    const amount = inr(whole(Number(values[0])));
    switch (limit) {
      case 'closed': return 'the kitchens that make it are closed now';
      case 'allergen': return `it lists ${listed(values)}, which you avoid`;
      case 'diet': return `it does not fit your diet, ${values.map(d => DIETS[d as Diet] ?? d).join(', ').toLowerCase()}`;
      case 'budget': return `it costs more than ${amount}, your limit for one order`;
      case 'max_price': return `it costs more than ${amount}, your limit ${source === 'request' ? 'for this order' : ''}`.trim();
      case 'max_eta_minutes': return `it takes longer than ${values[0]} minutes`;
      case 'spice': return 'its spice is outside what you asked for';
      default: return 'it is below the rating you asked for';
    }
  });
  const names = [...new Set((why.examples ?? []).map(foodName))];
  return `${names.length ? names.join(', ') + (names.length > 1 ? ' are' : ' is') : 'It is'} on a menu here, but ${said.join(' or ')}.`;
}

/* A saved address is free text, and Nivaala cannot look it up. It only notices when the text itself names another city, and then asks. */
const NAMES: Record<City, string[]> = { Bengaluru: ['bengaluru', 'bangalore'], Mumbai: ['mumbai', 'bombay'], Delhi: ['delhi'], Hyderabad: ['hyderabad', 'secunderabad'], Chennai: ['chennai', 'madras'], Pune: ['pune', 'poona'] };
/** Large cities Nivaala does not deliver in. The list is not complete, so silence proves nothing. */
const ELSEWHERE: Record<string, string[]> = { Mysuru: ['mysuru', 'mysore'], Mangaluru: ['mangaluru', 'mangalore'], Kolkata: ['kolkata', 'calcutta'], Ahmedabad: ['ahmedabad'], Jaipur: ['jaipur'], Kochi: ['kochi', 'cochin'], Lucknow: ['lucknow'],
  Surat: ['surat'], Nagpur: ['nagpur'], Nashik: ['nashik'], Indore: ['indore'], Bhopal: ['bhopal'], Coimbatore: ['coimbatore'], Madurai: ['madurai'], Visakhapatnam: ['visakhapatnam', 'vizag'], Vijayawada: ['vijayawada'],
  Thiruvananthapuram: ['thiruvananthapuram', 'trivandrum'], Chandigarh: ['chandigarh'], Vadodara: ['vadodara'], Patna: ['patna'] };
/** Another city that the address names, and whether Nivaala delivers there. A street called "Mysuru Road" is not a city, and an
 * address that also names the chosen city is taken at its word. */
export function otherCity(address: string | null | undefined, city: string): { name: string, served: boolean } | undefined {
  const text = ' ' + (address ?? '').toLowerCase().replace(/[^a-z]+/g, ' ').trim() + ' ';
  const named = (all: string[]) => all.some(n => new RegExp(` ${n} (?!(?:main |ring |trunk |service )?(?:road|rd|street|st|highway|hwy|expressway|lane|gate|circle|bank|cafe|house|bus|layout|colony|nagar)\\b)`).test(text));
  if (named(NAMES[city as City] ?? [])) return;
  const served = Object.entries(NAMES).find(([name, all]) => name !== city && named(all));
  const name = served?.[0] ?? Object.entries(ELSEWHERE).find(([, all]) => named(all))?.[0];
  return name ? { name, served: !!served } : undefined;
}
