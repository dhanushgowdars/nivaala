import type { Diet, Dish, Food, Memory, WhyNot } from './api.ts';
import { familiesFor, kindOf, rolesOf, type Suit } from '../../server/commerce/taxonomy.ts';

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
export const DIETS: Record<Diet, string> = { veg: 'Vegetarian', jain: 'Jain', eggetarian: 'Eggetarian', nonveg: 'Everything' };
export const ALLERGENS: Record<string, string> = { peanut: 'peanut', tree_nut: 'tree nuts', dairy: 'dairy', gluten: 'gluten', soy: 'soy', egg: 'egg', shellfish: 'shellfish' };
export const CUISINES = ['Biryani', 'Chinese', 'Desserts', 'Healthy', 'North Indian', 'Seafood', 'South Indian', 'Street Food'];
/** What a dish is, which can differ from the kitchen it comes from. A thali is no kind of kitchen. */
export const CATEGORIES = [...CUISINES, 'Thali'];
export const isKind = (d: Pick<Dish, 'name' | 'cuisine'>, category: string) => kindOf(d.name, d.cuisine ?? '').categories.includes(category);
/** What food can suit, by the kind of dish. Portions and nutrition are not listed, so nothing is said about them. */
export const SUITS: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks', dessert: 'Desserts', filling: 'Filling dishes', light: 'Lighter dishes' };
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

/** The hour where the food goes. Every city Nivaala delivers to keeps Indian time, whatever clock this device has. */
export const cityHour = (now = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(now));
/** Suggestions by that hour, with the same meals as Genie's (server/genie/daytime.ts). They never hide anything. */
export function meal(hour = cityHour()): { name: string, hello: string, suit: Suit, foods: string[] } {
  if (hour < 5 || hour >= 23) return { name: 'a late meal', suit: 'late', hello: hour < 5 ? 'Hello' : 'Good evening', foods: ['chicken-kathi-roll', 'veg-hakka-noodles', 'schezwan-fried-rice', 'egg-fried-rice', 'veg-manchurian', 'pav-bhaji', 'veg-dum-biryani', 'millet-khichdi'] };
  if (hour < 11) return { name: 'breakfast', suit: 'breakfast', hello: 'Good morning', foods: ['idli-sambar', 'masala-dosa', 'medu-vada', 'rava-upma', 'mysore-masala-dosa', 'aloo-paratha'] };
  if (hour < 16) return { name: 'lunch', suit: 'lunch', hello: hour < 12 ? 'Good morning' : 'Good afternoon', foods: ['chole-bhature', 'veg-thali', 'hyderabadi-chicken-biryani', 'dal-makhani', 'lemon-rice', 'veg-dum-biryani', 'paneer-biryani', 'pav-bhaji'] };
  if (hour < 19) return { name: 'the evening', suit: 'snacks', hello: hour < 17 ? 'Good afternoon' : 'Good evening', foods: ['pav-bhaji', 'vada-pav', 'pani-puri', 'bhel-puri', 'dabeli', 'medu-vada', 'gulab-jamun'] };
  return { name: 'dinner', suit: 'dinner', hello: 'Good evening', foods: ['paneer-butter-masala', 'dal-makhani', 'butter-chicken', 'kadai-paneer', 'hyderabadi-chicken-biryani', 'veg-dum-biryani', 'masala-dosa', 'veg-hakka-noodles'] };
}
/** The first foods on Home (8E.3A). Everything here already passed the diet, the allergens and the limits on the server, and nothing is hidden:
    the meal of the hour decides most, then the weather where the food goes, then what the person often orders. The weather and the taste only
    move food that suits the hour. `weather` and `taste` say what really changed the first `shown`, so the page claims no more than that. */
export function forNow(foods: Food[], { hour = cityHour(), sky, taste, shown = 8 }: { hour?: number, sky?: string, taste?: Pick<Memory, 'enabled' | 'cuisines' | 'dishes'>, shown?: number } = {}) {
  const now = meal(hour), families = sky && sky !== 'neutral' ? familiesFor(sky as 'rainy') : [];
  const rows = foods.map(food => {
    const kind = kindOf(food.name, food.best.cuisine ?? ''), at = now.foods.indexOf(food.slug), fits = at >= 0 || kind.suits.includes(now.suit);
    const likes = taste?.enabled ? (taste.cuisines.some(c => c.name === food.best.cuisine) ? 1.5 : 0) + (taste.dishes.some(d => d.name.toLowerCase() === food.name.toLowerCase()) ? 1.5 : 0) : 0;
    return { food, family: kind.family, usual: (fits ? 10 : 0) + (at < 0 ? 0 : 4 - at * .4), sky: fits && families.includes(kind.family) && rolesOf(food.name, food.best.cuisine).join() !== 'base' ? 4.5 : 0, taste: fits ? likes : 0 };
  });
  const order = (points: (r: typeof rows[number]) => number) => {
    const seen = new Map<string, number>(), first: typeof rows = [], rest: typeof rows = [];
    // Two of a family are enough at the top. The others follow in their order.
    for (const r of [...rows].sort((a, b) => points(b) - points(a))) { const n = seen.get(r.family) ?? 0; seen.set(r.family, n + 1); (n < 2 && first.length < shown ? first : rest).push(r); }
    return [...first, ...rest];
  };
  const all = order(r => r.usual + r.sky + r.taste);
  /** What stands higher at the top than it would without this one signal. */
  const raised = (without: typeof rows, by: (r: typeof rows[number]) => number) => all.slice(0, shown).filter((r, i) => by(r) > 0 && without.indexOf(r) > i).map(r => r.food.name);
  return { foods: all.map(r => r.food), weather: raised(order(r => r.usual + r.taste), r => r.sky), taste: raised(order(r => r.usual + r.sky), r => r.taste) };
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
    case 'address_city': return 'Your address names another city. Check it first.';
    case 'group_cart': return 'Your order holds a group order. Reopen the group to change its food, or take it out of your order.';
    case 'group_changed': return 'This order no longer matches its group. Open the group and check out again.';
    case 'personal_budget': return 'Somebody in the group would pay more than their own limit.';
    default: return 'That did not work. Your order is unchanged.';
  }
}

/** The same for food that a group chose. It never says whose diet, allergy or money it is about. */
export const together = (code: string, name = 'A dish') => ({ allergen: `${name} lists something that a person it is for avoids.`, diet: `${name} does not fit the diet of a person it is for.`, dish_limit: `${name} costs more than a person it is for allows for one dish.`,
  member_limits: 'Something does not fit the limits of a person it is for. That person sees what it is.', budget_exceeded: 'The food costs more than the group’s limit.', wrong_city: `${name} cannot be delivered to the host’s city.` } as Record<string, string>)[code] ?? problem(code, name);

/** The dataset's scale in words. 3 and more is what Genie and the tools call spicy. */
export const HEAT = ['Not spicy', 'Mild', 'Medium', 'Spicy', 'Extra spicy', 'Extra spicy'] as const;
/** Every filter of the page in the words of its own menu. */
export function filterName(key: string, value: string) {
  const n = Number(value);
  switch (key) {
    case 'max_price': return upTo(n);
    case 'max_eta_minutes': return `Within ${value} min`;
    case 'min_rating': return `Kitchen rated ${n.toFixed(1)}+`;
    case 'suits': return SUITS[value] ?? value;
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

/** The same check the server makes, so the page asks before it sends. */
export { otherCity } from '../../server/auth/place.ts';
