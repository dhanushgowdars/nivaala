import { and, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { dishes, restaurants } from '../db/schema.js';
import { origins } from '../auth/input.js';
import { paise, type Filters } from './input.js';
import { describes, includesWords, sameWords, words } from './text.js';

type Restaurant = typeof restaurants.$inferSelect;
type Dish = typeof dishes.$inferSelect;
type Diet = NonNullable<Filters['diet']>;
type Profile = {
  diet: Diet, city: Restaurant['city'], allergens: string[], budget: number,
  latitude?: number, longitude?: number, address?: string | null
};
type Place = Pick<Restaurant,'id'|'name'|'city'|'cuisine'|'rating'|'is_open'|'lat'|'lng'>;
type Row = { restaurant: Place, dish: Dish };

export function estimate(r: Place, prep: number, profile?: Profile) {
  const precise = profile && profile.address !== null && profile.latitude != null && profile.longitude != null;
  const [lat, lng] = precise ? [profile.latitude!, profile.longitude!] : origins[r.city];
  const rad = Math.PI / 180;
  const a = Math.sin((lat-r.lat)*rad/2)**2 +
    Math.cos(lat*rad)*Math.cos(r.lat*rad)*Math.sin((lng-r.lng)*rad/2)**2;
  const km = 12742 * Math.asin(Math.sqrt(Math.min(1,a)));
  const travel = Math.ceil(km * 3);
  return { origin: precise ? 'profile' : 'city_reference', distance_km: +km.toFixed(3),
    prep_minutes: prep, travel_minutes: travel, minutes: prep + travel };
}

export function compatible(d: Pick<Dish,'veg_type'|'jain_friendly'|'allergens'>, diet: Diet, exclusions: string[]) {
  if (!Array.isArray(d.allergens) || d.allergens.some(a => !a || exclusions.includes(a))) return false;
  if (d.veg_type === 'egg' && exclusions.includes('egg')) return false;
  switch (diet) {
    case 'jain': return d.veg_type === 'veg' && d.jain_friendly === true;
    case 'veg': return d.veg_type === 'veg';
    case 'eggetarian': return ['egg','veg'].includes(d.veg_type);
    case 'nonveg': return ['egg','veg','nonveg'].includes(d.veg_type);
  }
}

export const available = (r: Place) => r.is_open === true;

// Any literal substring match keeps the original behaviour. Word matching is only a fallback.
function matcher(rows: Row[], term: string | undefined, literal: (row: Row) => string[], text: (row: Row) => string) {
  if (!term) return () => true;
  const exact = (row: Row) => literal(row).some(value => value.toLowerCase().includes(term));
  return rows.some(exact) ? exact : (row: Row) => describes(text(row),row.dish,term);
}

function classify(rows: Row[], q: Filters, profile?: Profile) {
  const queried = matcher(rows,q.query,x => [x.dish.name,x.restaurant.name,x.restaurant.cuisine],
    x => x.dish.name+' '+x.restaurant.cuisine);
  const named = matcher(rows,q.dish,x => [x.dish.name],x => x.dish.name);
  const unwanted = words(q.exclude_dish ?? '');
  const diets = [...new Set<Diet>([profile?.diet ?? 'nonveg', ...(q.diet ? [q.diet] : []),
    ...(q.veg ? ['veg'] as const : [])])];
  const excluded = [...new Set([...(profile?.allergens ?? []), ...q.allergens])];
  const cap = Math.min(profile ? paise(profile.budget) : Infinity,
    q.max_price == null ? Infinity : paise(q.max_price));
  return rows.flatMap(row => {
    const { restaurant: r, dish: d } = row;
    const cuisine = r.cuisine.toLowerCase();
    const name = d.name.toLowerCase();
    if (!queried(row) || !named(row)) return [];
    if (!available(r) || !Number.isFinite(r.lat) || !Number.isFinite(r.lng) || r.id !== d.restaurant_id || (profile && profile.city !== r.city) ||
        (q.city && q.city !== r.city) || q.exclude_restaurants.includes(r.id) ||
        q.exclude_dishes.includes(d.id) ||
        !r.name.toLowerCase().includes(q.restaurant ?? '') ||
        (q.cuisine && !sameWords(cuisine,q.cuisine)) ||
        (q.exclude_cuisine && sameWords(cuisine,q.exclude_cuisine)) ||
        (q.exclude_dish && (name.includes(q.exclude_dish) || includesWords(name,unwanted))) ||
        r.rating < (q.min_rating ?? 0) || d.rating < (q.min_dish_rating ?? 0) ||
        d.spice_level < (q.min_spice ?? 0) || d.spice_level > (q.max_spice ?? 5) ||
        (q.spice != null && d.spice_level !== q.spice) ||
        !diets.every(diet => compatible(d, diet, excluded))) return [];
    const eta = estimate(r,d.prep_minutes,profile);
    const over = d.price_paise > cap;
    const late = eta.minutes > (q.max_eta_minutes ?? Infinity);
    if ((over && late) || (over && profile && d.price_paise > paise(profile.budget))) return [];
    const item = {
      restaurant: { id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating, is_open: true },
      dish: { id: d.id, name: d.name, price: d.price_paise/100, rating: d.rating,
        veg_type: d.veg_type, jain_friendly: d.jain_friendly, spice_level: d.spice_level, allergens: d.allergens },
      evidence: { compatible_diets: diets, excluded_allergens: excluded, eta,
        budget_remaining: Number.isFinite(cap) ? (cap-d.price_paise)/100 : null,
        cuisine_match: q.cuisine ? true : null, spice_match: (q.spice ?? q.min_spice ?? q.max_spice) != null ? true : null }
    };
    return [{ item, conflict: over ? 'max_price' : late ? 'max_eta_minutes' : null }];
  });
}

type Candidate = ReturnType<typeof classify>[number];
type Item = Candidate['item'];
export function eligible(rows: Row[], q: Filters, profile?: Profile) {
  const candidates = classify(rows,q,profile);
  return {
    items: candidates.filter(c => !c.conflict).map(c => c.item),
    nearMisses: candidates.filter(c => c.conflict)
  };
}
export function rank(items: Item[], mode: Filters['mode']) {
  const score = (x: Item) => {
    switch (mode) {
      case 'fastest': return -x.evidence.eta.minutes;
      case 'lowest_price': return -x.dish.price;
      case 'highest_rated': return x.dish.rating;
      case 'best_value': return x.dish.rating / x.dish.price;
      case 'best_match': return Math.round(10*(x.dish.rating+x.restaurant.rating));
    }
  };
  return [...items].sort((a,b) => score(b)-score(a) || b.restaurant.rating-a.restaurant.rating ||
    a.evidence.eta.minutes-b.evidence.eta.minutes || a.dish.price-b.dish.price ||
    a.dish.id.localeCompare(b.dish.id));
}

export function recommend(rows: Row[], q: Filters, profile?: Profile, distinct = false) {
  const { items, nearMisses } = eligible(rows,q,profile);
  const ranked = rank(items,q.mode);
  const seen = new Set<string>();
  const results = distinct ? ranked.filter(x => {
    if (seen.has(x.restaurant.id)) return false;
    seen.add(x.restaurant.id);
    return true;
  }) : ranked;
  const alternatives = results.length ? [] : ['max_price','max_eta_minutes'].flatMap(conflict => {
    const options = nearMisses.filter(c => c.conflict === conflict).map(c => c.item);
    const cost = (x: Item) => conflict === 'max_price' ? x.dish.price : x.evidence.eta.minutes;
    const item = options.sort((a,b) => cost(a)-cost(b) || a.dish.id.localeCompare(b.dish.id))[0];
    return item ? [{ conflict, actionable: false, item }] : [];
  });
  return { status: results.length ? 'matches' : 'no_match', total: results.length,
    items: results.slice(q.offset,q.offset+q.limit), alternatives };
}

const place = { id: restaurants.id, name: restaurants.name, city: restaurants.city,
  cuisine: restaurants.cuisine, rating: restaurants.rating, is_open: restaurants.is_open,
  lat: restaurants.lat, lng: restaurants.lng };

export function catalogue(db: NodePgDatabase, profile?: Profile) {
  async function details(id: string) {
    const [row] = await db.select(place).from(restaurants).where(and(eq(restaurants.id,id),
      profile && eq(restaurants.city,profile.city)));
    return row;
  }
  async function search(q: Filters, distinct = false, id?: string) {
    const city = profile?.city ?? q.city;
    const rows = await db.select({ restaurant: place, dish: dishes }).from(restaurants)
      .innerJoin(dishes,eq(restaurants.id,dishes.restaurant_id))
      .where(and(eq(restaurants.is_open,true),city && eq(restaurants.city,city),
        id ? eq(restaurants.id,id) : undefined));
    return recommend(rows,q,profile,distinct);
  }
  return { details, searchDishes: (q: Filters) => search(q),
    search_restaurants: (q: Filters) => search(q,true),
    async get_menu(id: string, q: Filters) {
      const restaurant = await details(id);
      if (!restaurant) return;
      return { restaurant, ...await search(q,false,id) };
    }
  };
}
