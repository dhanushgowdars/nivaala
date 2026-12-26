import { and, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { dishes, restaurants } from '../db/schema.js';
import { locate, origins } from '../auth/input.js';
import { discoveryFilters, paise, type Filters } from './input.js';
import { limitSearch, type OrderLimits } from './limits.js';
import { kindOf, suitsAll } from './taxonomy.js';
import { describes, includesWords, nameRank, sameWords, taste, wantsSweet, words } from './text.js';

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
  // A profile at exactly the city's reference point has no location of its own, so its ETA is approximate.
  // So is one whose saved point belongs to another city, which older city changes could leave behind.
  const [refLat, refLng] = origins[profile?.city ?? r.city];
  const precise = profile && profile.address !== null && profile.latitude != null && profile.longitude != null &&
    !(profile.latitude === refLat && profile.longitude === refLng) && !!locate(profile.city, profile.latitude, profile.longitude);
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

function wording(rows: Row[], q: Filters) {
  const queried = matcher(rows,q.query,x => [x.dish.name,x.restaurant.name,x.restaurant.cuisine],
    x => x.dish.name+' '+x.restaurant.cuisine);
  const named = matcher(rows,q.dish,x => [x.dish.name],x => x.dish.name);
  return (row: Row) => queried(row) && named(row);
}

/** "spicy dosa" is a dish and a spice level. Skipped when a listing really contains the words, or the caller set a level. */
function heat(rows: Row[], q: Filters): Filters {
  const out = { ...q };
  for (const field of ['query','dish'] as const) {
    const term = q[field];
    if (!term) continue;
    const { level, rest } = taste(term);
    if (!level || rows.some(x => [x.dish.name,...(field === 'query' ? [x.restaurant.name] : [])].some(v => v.toLowerCase().includes(term)))) continue;
    out[field] = words(rest).length ? rest : undefined;
    if (q.spice == null && q.min_spice == null && q.max_spice == null) {
      if (level === 'hot') out.min_spice = 3; else out.max_spice = 2;
    }
  }
  return out;
}

/** The dish is the kind of food that was asked for. This belongs to what is looked for, like its name, and is no limit on it. */
function ofKind({ restaurant: r, dish: d }: Row, q: Filters) {
  if (!q.category && !q.suits.length) return true;
  const kind = kindOf(d.name,r.cuisine);
  return (!q.category || kind.categories.some(c => sameWords(c.toLowerCase(),q.category!))) && suitsAll(kind,q.suits);
}

/** One phrase to leave out, or several with commas between them. */
const unwanted = (phrases = '') => {
  const list = phrases.split(',').map(p => p.trim()).filter(Boolean).map(p => [p,words(p)] as const);
  return (name: string) => list.some(([phrase,all]) => name.includes(phrase) || includesWords(name,all));
};

function classify(rows: Row[], q: Filters, profile?: Profile) {
  const worded = wording(rows,q);
  const leftOut = unwanted(q.exclude_dish);
  const diets = [...new Set<Diet>([profile?.diet ?? 'nonveg', ...(q.diet ? [q.diet] : []),
    ...(q.veg ? ['veg'] as const : [])])];
  const excluded = [...new Set([...(profile?.allergens ?? []), ...q.allergens])];
  const cap = Math.min(profile ? paise(profile.budget) : Infinity,
    q.max_price == null ? Infinity : paise(q.max_price));
  return rows.flatMap(row => {
    const { restaurant: r, dish: d } = row;
    const cuisine = r.cuisine.toLowerCase();
    const name = d.name.toLowerCase();
    if (!worded(row) || !ofKind(row,q)) return [];
    if (!available(r) || !Number.isFinite(r.lat) || !Number.isFinite(r.lng) || r.id !== d.restaurant_id || (profile && profile.city !== r.city) ||
        (q.city && q.city !== r.city) || q.exclude_restaurants.includes(r.id) ||
        q.exclude_dishes.includes(d.id) ||
        (q.exclude_families.length && q.exclude_families.includes(kindOf(d.name,r.cuisine).family)) ||
        !r.name.toLowerCase().includes(q.restaurant ?? '') ||
        (q.cuisine && !sameWords(cuisine,q.cuisine)) ||
        (q.exclude_cuisine && sameWords(cuisine,q.exclude_cuisine)) ||
        leftOut(name) ||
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

type Limit = 'closed'|'allergen'|'diet'|'budget'|'max_price'|'max_eta_minutes'|'spice'|'rating'|'excluded';
type Blocker = { limit: Limit, source: 'profile'|'request'|'restaurant', values: string[] };

/** Every rule that keeps this dish out of the results. Mirrors classify, which decides what is shown. */
export function blockers({ restaurant: r, dish: d }: Row, q: Filters, profile?: Profile): Blocker[] {
  const found: Blocker[] = [];
  const block = (limit: Limit, source: Blocker['source'], ...values: (string|number)[]) =>
    found.push({ limit, source, values: values.map(String) });
  if (!available(r)) block('closed','restaurant');
  const listed = [...new Set([...d.allergens, ...(d.veg_type === 'egg' ? ['egg'] : [])])];
  const saved = listed.filter(a => profile?.allergens.includes(a));
  const asked = listed.filter(a => q.allergens.includes(a as never) && !saved.includes(a));
  if (saved.length) block('allergen','profile',...saved);
  if (asked.length) block('allergen','request',...asked);
  const wanted: Diet|undefined = q.diet && !compatible(d,q.diet,[]) ? q.diet : q.veg && d.veg_type !== 'veg' ? 'veg' : undefined;
  if (profile && !compatible(d,profile.diet,[])) block('diet','profile',profile.diet);
  else if (wanted) block('diet','request',wanted);
  if (profile && d.price_paise > paise(profile.budget)) block('budget','profile',profile.budget);
  else if (q.max_price != null && d.price_paise > paise(q.max_price)) block('max_price','request',q.max_price);
  if (q.max_eta_minutes != null && estimate(r,d.prep_minutes,profile).minutes > q.max_eta_minutes)
    block('max_eta_minutes','request',q.max_eta_minutes);
  if (d.spice_level < (q.min_spice ?? 0) || d.spice_level > (q.max_spice ?? 5) || (q.spice != null && d.spice_level !== q.spice))
    block('spice','request');
  if (r.rating < (q.min_rating ?? 0) || d.rating < (q.min_dish_rating ?? 0)) block('rating','request');
  const name = d.name.toLowerCase();
  if (q.exclude_restaurants.includes(r.id) || q.exclude_dishes.includes(d.id) || q.exclude_families.includes(kindOf(d.name,r.cuisine).family) ||
      (q.exclude_cuisine && sameWords(r.cuisine.toLowerCase(),q.exclude_cuisine)) ||
      unwanted(q.exclude_dish)(name)) block('excluded','request');
  return found;
}

const sentence = ({ limit, source, values }: Blocker) => {
  const list = values.join(', ').replaceAll('_',' ');
  switch (limit) {
    case 'closed': return 'are at restaurants that are closed now';
    case 'allergen': return `list ${list}, which ${source === 'profile' ? 'the stored profile avoids' : 'this request excludes'}`;
    case 'diet': return `do not fit the ${source === 'profile' ? 'stored' : 'requested'} ${list} diet`;
    case 'budget': return `cost more than the stored budget of INR ${list}`;
    case 'max_price': return `cost more than the requested INR ${list}`;
    case 'max_eta_minutes': return `take longer than the requested ${list} minutes`;
    case 'spice': return 'are outside the requested spice level';
    case 'rating': return 'are below the requested rating';
    case 'excluded': return 'were excluded by this request';
  }
};

/** Why nothing matched, taken from the dishes that came closest. rows must include closed restaurants. */
export function explain(rows: Row[], q: Filters, profile?: Profile) {
  const worded = wording(rows,q);
  const asked = rows.filter(row => worded(row) && ofKind(row,q) && row.restaurant.name.toLowerCase().includes(q.restaurant ?? '') &&
    (!q.cuisine || sameWords(row.restaurant.cuisine.toLowerCase(),q.cuisine)));
  const otherCity = !!profile && !!q.city && q.city !== profile.city;
  const held = otherCity ? [] : asked.map(row => ({ row, by: blockers(row,q,profile) })).filter(x => x.by.length);
  const fewest = Math.min(...held.map(x => x.by.length));
  const closest = held.filter(x => x.by.length === fewest);
  const limits = new Map<string,Blocker>();
  for (const { limit, source, values } of closest.flatMap(x => x.by)) {
    const key = limit+source;
    limits.set(key,{ limit, source, values: [...new Set([...limits.get(key)?.values ?? [], ...values])].sort() });
  }
  const found = [...limits.values()];
  const reason = otherCity ? 'other_city' as const : found.length ? 'limits' as const : 'not_listed' as const;
  // combined: every one of these limits holds back the same dish. Otherwise each holds back another one.
  const explanation = { reason, limits: found, ...(found.length > 1 ? { combined: closest.every(x => x.by.length === found.length) } : {}),
    message: reason === 'other_city' ? 'Only the stored delivery city can be searched.'
      : reason === 'not_listed' ? 'No listed dish in the delivery city matches those words. Put price, time, spice and exclusions in their own fields.'
      : `Matching dishes exist, but the closest ones ${found.map(sentence).join(fewest > 1 ? ' and ' : ' or ')}.`,
    examples: [...new Set(closest.map(x => x.row.dish.name))].slice(0,3) };

  // Keep every limit and drop only the wording, then prefer the same kind of food.
  // Something filling that cannot be had is answered with a meal, never with a dessert.
  const { query, dish, restaurant, cuisine, category, ...rest } = q;
  const kept = { ...rest, suits: q.suits.some(s => ['filling','light','breakfast','lunch','dinner','meal'].includes(s)) ? ['meal' as const] : [] };
  const terms = words([query,dish].filter(Boolean).join(' ')).filter(w => !['veg','vegetarian','jain'].includes(w));
  const cuisines = new Set(asked.map(x => x.restaurant.cuisine));
  const closeness = (x: Item) => (cuisines.has(x.restaurant.cuisine) ? 1 : 0) +
    terms.filter(term => includesWords(x.dish.name,[term])).length;
  const names = new Set<string>();
  const suggestions = otherCity ? [] : rank(eligible(rows,{ ...kept, city: undefined },profile).items,q.mode)
    .map(item => ({ item, score: closeness(item) }))
    .filter(x => x.score || reason === 'limits').sort((a,b) => b.score-a.score)
    .filter(({ item }) => {
      const name = item.dish.name.replace(/ \(.*/,'');
      return !names.has(name) && !!names.add(name);
    }).slice(0,3).map(({ item, score }) => ({ basis: score ? 'similar' as const : 'other' as const, item }));
  return { explanation, suggestions };
}

// Choices a person makes on the page and can take back there. Diet, allergens, budget and what was said for this order are not among them.
const choices = ['cuisine','category','suits','max_price','max_eta_minutes','min_spice','max_spice','spice','min_rating','min_dish_rating'] as const;
type Choice = typeof choices[number];
const without = (q: Filters, keys: readonly Choice[]): Filters => ({ ...q, ...Object.fromEntries(keys.map(key => [key,key === 'suits' ? [] : undefined])) });

/** What typed words name, for the site. A dish is found by its own name and a kitchen by its own, so the menu of
 * "Dosa Junction" is not a list of dosas. MCP search keeps its wider matching, see `wording`. */
function naming(rows: Row[], term: string) {
  const name = ({ dish: d }: Pick<Row,'dish'>) => {
    const ranks = [nameRank(foodName(d.name),term),nameRank(d.name,term)].filter(r => r !== undefined);
    return ranks.length ? Math.min(...ranks) : undefined;
  };
  // Words in any order, declared diet and "south indian dosa" count only when no name holds the words as they were typed.
  const literal = rows.some(row => (name(row) ?? 4) < 4);
  const loose = ({ restaurant: r, dish: d }: Row) => describes(d.name,d,term) ||
    (describes(d.name+' '+r.cuisine,d,term) && words(term).some(w => includesWords(d.name,[w])));
  const dish = (row: Row) => { const rank = name(row); return literal ? rank !== undefined && rank < 4 ? rank : undefined : rank ?? (loose(row) ? 5 : undefined); };
  // "Seafood" typed for a dish means food from the sea, not everything a seafood kitchen sells.
  const cuisine = ({ restaurant: r, dish: d }: Row) => kindOf(d.name,r.cuisine).categories.some(c => nameRank(c,term) !== undefined || describes(c,d,term) || (c === 'Desserts' && wantsSweet(term)));
  const kitchen = ({ restaurant: r }: { restaurant: { name: string } }) => nameRank(r.name,term);
  const named = rows.some(row => dish(row) !== undefined);
  return { dish, kitchen, cuisine, named };
}

/** Why a page of the site is empty, and which of its own filters would have to go. rows must include closed restaurants. */
function empty(rows: Row[], asked: Filters, given: Filters, hard: Filters, profile?: Profile) {
  const usual = explain(rows,given,profile);
  if (usual.explanation.reason === 'other_city') return usual;
  const term = hard.query;
  const by = term ? naming(rows,term) : undefined;
  const about = !by ? rows.filter(row => (!asked.cuisine || sameWords(row.restaurant.cuisine.toLowerCase(),asked.cuisine)) && ofKind(row,{ ...asked, suits: [] }))
    : [(row: Row) => by.dish(row) !== undefined,by.cuisine,(row: Row) => by.kitchen(row) !== undefined].map(test => rows.filter(test)).find(found => found.length) ?? [];
  const plain = { ...hard, query: undefined };
  const { suggestions } = usual;
  if (!about.length) return { suggestions, explanation: { reason: 'not_listed' as const, limits: [], examples: [], message: 'No dish or restaurant in the delivery city has that name.' } };
  const fits = eligible(about,plain,profile).items;
  // It could be ordered now, so only filters chosen on the page are in the way.
  if (fits.length) {
    const blocked = fits.map(item => ({ item, by: choices.filter(key => asked[key] !== undefined && !(key === 'suits' && !asked.suits.length) && !((key === 'cuisine' || key === 'category') && !term) &&
      !eligible(about.filter(row => row.dish.id === item.dish.id),{ ...plain, [key]: asked[key] },profile).items.length) }));
    const least = Math.min(...blocked.map(b => b.by.length));
    const sets = new Map<string,Item[]>();
    for (const { item, by } of blocked) if (by.length === least) sets.set(by.join(),[...sets.get(by.join()) ?? [], item]);
    const [clear, items] = [...sets].sort((a,b) => b[1].length-a[1].length)[0]!;
    const names = [...new Set(items.map(i => foodName(i.dish.name)))];
    return { suggestions, explanation: { reason: 'filters' as const, limits: [], clear: clear.split(',').filter(Boolean), found: names.length, examples: names.slice(0,3),
      message: 'Matching dishes can be ordered now, but not with the chosen filters.' } };
  }
  return { suggestions, explanation: explain(about,plain,profile).explanation };
}

/** "Masala Dosa (Large)" is a version of "Masala Dosa". */
export const foodName = (name: string) => name.replace(/ \(.*$/,'');
export const foodSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

const place = { id: restaurants.id, name: restaurants.name, city: restaurants.city,
  cuisine: restaurants.cuisine, rating: restaurants.rating, is_open: restaurants.is_open,
  lat: restaurants.lat, lng: restaurants.lng };

/** How many different dishes of each kitchen fit, and the lowest price among them. */
function menus(items: Item[]) {
  const out: Record<string,{ dishes: number, from: number }> = {};
  const names = new Map<string,Set<string>>();
  for (const { restaurant: { id }, dish } of items) {
    const own = names.get(id) ?? new Set<string>();
    names.set(id,own.add(foodName(dish.name)));
    out[id] = { dishes: own.size, from: Math.min(dish.price,out[id]?.from ?? Infinity) };
  }
  return out;
}

const KINDS = ['Biryani','North Indian','South Indian','Chinese','Street Food','Seafood','Healthy','Desserts'];
export function catalogue(db: NodePgDatabase, profile?: Profile, limits?: OrderLimits) {
  async function details(id: string) {
    const [row] = await db.select(place).from(restaurants).where(and(eq(restaurants.id,id),
      profile && eq(restaurants.city,profile.city)));
    return row;
  }
  const reader = (city?: Restaurant['city'], id?: string) => (open?: boolean) => db.select({ restaurant: place, dish: dishes }).from(restaurants)
    .innerJoin(dishes,eq(restaurants.id,dishes.restaurant_id))
    .where(and(open ? eq(restaurants.is_open,true) : undefined,city && eq(restaurants.city,city),
      id ? eq(restaurants.id,id) : undefined));
  async function search(asked: Filters, distinct = false, id?: string, who = profile) {
    const given = limitSearch(asked,limits);
    const read = reader(who?.city ?? given.city,id);
    const open = await read(true);
    const q = heat(open,given);
    const found = recommend(open,q,who,distinct);
    // Only a failed search pays for the second read, which adds closed restaurants to the explanation.
    return found.total ? found : { ...found, ...explain(await read(),q,who) };
  }
  return { details, searchDishes: (q: Filters) => search(q),
    search_restaurants: (q: Filters) => search(q,true),
    /** The same list for the site's kitchen cards, with what each menu holds within the same limits and filters. */
    async kitchens(asked: Filters) {
      const given = limitSearch(asked,limits), open = await reader(profile?.city ?? given.city)(true), q = heat(open,given);
      const found = recommend(open,q,profile,true);
      // How many kitchens have a dish of each kind that this person can have, whatever the kitchen calls itself.
      const all = eligible(open,{ ...q, category: undefined, suits: [], restaurant: undefined, dish: undefined, query: undefined, cuisine: undefined },profile).items, kinds: Record<string,number> = {};
      const count = (name: string, fits: (i: Item) => boolean) => { kinds[name] = new Set(all.filter(fits).map(i => i.restaurant.id)).size; };
      for (const c of KINDS) count(c, i => kindOf(i.dish.name,i.restaurant.cuisine).categories.some(x => sameWords(x.toLowerCase(),c.toLowerCase())));
      count('Light', i => kindOf(i.dish.name,i.restaurant.cuisine).suits.includes('light'));
      return { ...(found.total ? { ...found, menus: menus(eligible(open,q,profile).items) } : await search(asked,true)), kinds };
    },
    /** One entry per food name, because the same names appear in every size and kitchen. */
    async foods(asked: Filters) {
      const read = reader(profile?.city ?? asked.city);
      const open = await read(true);
      const given = heat(open,limitSearch(asked,limits));
      const by = given.query ? naming(open,given.query) : undefined;
      const items = rank(eligible(open,{ ...given, query: undefined },profile).items,given.mode);
      const rows = new Map(open.map(row => [row.dish.id,row]));
      const groups = new Map<string,{ items: Item[], rank: number }>();
      for (const item of items) {
        const row = rows.get(item.dish.id)!, name = foodName(item.dish.name);
        const found = !by ? 0 : by.named ? by.dish(row) : by.cuisine(row) ? 0 : undefined;
        if (found === undefined) continue;
        const group = groups.get(name);
        groups.set(name,{ items: [...group?.items ?? [],item], rank: Math.min(found,group?.rank ?? found) });
      }
      const foods = [...groups].map(([name,{ items, rank }]) => ({ rank, food: { name, slug: foodSlug(name), versions: items.length,
        kitchens: new Set(items.map(i => i.restaurant.id)).size, from: Math.min(...items.map(i => i.dish.price)),
        fastest: Math.min(...items.map(i => i.evidence.eta.minutes)), best: items[0]! } }))
        // The closest names first. Any other order was asked for and is kept as it is.
        .sort((a,b) => given.mode === 'best_match' ? a.rank-b.rank : 0).map(x => x.food);
      const shown = { total: foods.length, foods };
      const called = new Map<string,Item>();
      if (by) for (const item of items) if (by.kitchen(item) !== undefined && !called.has(item.restaurant.id)) called.set(item.restaurant.id,item);
      return { ...shown, ...(by ? { matched: by.named ? 'dish' as const : 'cuisine' as const, kitchens: [...called.values()].sort((a,b) => by.kitchen(a)!-by.kitchen(b)!), menus: menus(items) } : {}),
        ...(foods.length ? {} : empty(await read(),asked,given,heat(open,limitSearch(without(asked,choices),limits)),profile)) };
    },
    /** Every version of one food that can be ordered now, and what to have instead of the chosen one. */
    async food(slug: string, chosen?: string) {
      const read = reader(profile?.city);
      const rows = await read();
      const same = rows.filter(row => foodSlug(foodName(row.dish.name)) === slug);
      if (!same.length) return;
      const q = limitSearch(discoveryFilters.parse({}),limits);
      const items = rank(eligible(same,q,profile).items,'best_match');
      const { allergens, veg_type, jain_friendly } = same[0]!.dish;
      const about = { name: foodName(same[0]!.dish.name), slug, allergens, veg_type, jain_friendly };
      const pick = items.find(i => i.dish.id === chosen) ?? items[0];
      if (!pick) return { ...about, items, ...explain(rows,{ ...q, dish: about.name.toLowerCase() },profile) };
      const kind = kindOf(pick.dish.name,pick.restaurant.cuisine).categories[0];
      // The same kind of food, so an alternative is still the kind of food the person chose.
      const others = rank(eligible(rows,q,profile).items,'best_match').filter(i => i.dish.id !== pick.dish.id && kindOf(i.dish.name,i.restaurant.cuisine).categories[0] === kind);
      const find = (better: (i: Item) => boolean) => others.find(i => better(i) && i.dish.rating >= 3.5) ?? others.find(better);
      return { ...about, items, chosen: pick.dish.id, instead: {
        cheaper: find(i => i.dish.price < pick.dish.price), milder: find(i => i.dish.spice_level < pick.dish.spice_level),
        faster: find(i => i.evidence.eta.minutes < pick.evidence.eta.minutes) } };
    },
    /** Every dish of the city with what keeps it from being had now, for an answer that has to know the whole city. */
    async everything(asked: Filters) {
      const q = limitSearch(asked,limits);
      return (await reader(profile?.city ?? q.city)()).map(row => ({ row, by: blockers(row,q,profile), eta: estimate(row.restaurant,row.dish.prep_minutes,profile) }));
    },
    async get_menu(id: string, q: Filters) {
      const [restaurant] = await db.select(place).from(restaurants).where(eq(restaurants.id,id));
      if (!restaurant) return;
      if (!profile || profile.city === restaurant.city) return { restaurant, deliverable: true, ...await search(q,false,id) };
      // Reading is harmless and the rest of the profile still applies. The cart refuses this city on its own.
      const visitor = { ...profile, city: restaurant.city, address: null };
      return { restaurant, deliverable: false,
        notice: `This restaurant is in ${restaurant.city} and does not deliver to ${profile.city}, the stored city. Its dishes cannot be ordered. Times are measured from the centre of ${restaurant.city}.`,
        ...await search(q,false,id,visitor) };
    }
  };
}
