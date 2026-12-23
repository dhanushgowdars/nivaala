import type { Diet, Dish } from './api.ts';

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
