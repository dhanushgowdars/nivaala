import { foodOf, isOf, kindOf, rolesOf, suitsAll, type Role, type Suit } from '../commerce/taxonomy.js';
import { includesWords, words } from '../commerce/text.js';
import { forToday, onlyKind, someHeat, wants, wantsHeat } from './craving.js';
import { mealSaid } from './daytime.js';
import type { Dish, Restrictions } from './types.js';
import { digits } from './spelling.js';
import { clean, namedFood, people } from './understand.js';

// Whole meals from one kitchen (8E.2). Code reads the request, puts dishes together, checks the sum and explains it. No model is asked.
// Which foods go together comes from the table in commerce/taxonomy.ts. No menu lists portion sizes, so nothing here says how many
// people a dish serves: one main per person is a count that the reply names, and the person can change.

export type MealAsk = {
  /** Asked as a surprise, so dishes new to the person count for more. */
  novel?: boolean,
  people: number, suits: Suit[],
  /** Nobody asked for several dishes, only for something filling. One dish may do, and then the usual list is the better answer. */
  loose?: boolean,
  side?: 'yes' | 'no', sweet?: 'yes' | 'no', heat?: 'hot' | 'mild', /** Foods that were named. Every one of them has to be in the meal. */ foods?: string[], cuisine?: string,
  /** The main dishes have to be of one of these cuisines. Without it, of `cuisine` when one was named. */ kinds?: string[]
};
export type MealItem = Dish & { quantity: number, role: Role };
export type Meal = { restaurant_id: string, restaurant: string, cuisine: string, rating?: number, items: MealItem[], total: number, minutes: number };
export type Offer = { list: Meal[], ask: MealAsk, /** Kitchen and mains of every meal shown for this request. */ seen: string[], /** Foods that were already exchanged away. */ tried: string[], until: string,
  /** What each of these could cost when they were shown, in rupees, and the amount that was being looked under then. A later search has its own amount, which is not theirs. */ limit?: number, search?: Pick<Restrictions, 'cap' | 'each' | 'unclear'> };

const cents = (n: number) => Math.round(n * 100);
const sum = (items: Pick<MealItem, 'price' | 'quantity'>[]) => items.reduce((all, i) => all + cents(i.price) * i.quantity, 0) / 100;
const spaced = (message: string) => ` ${clean(message)} `;

const whole = '(?:complete|full|proper|whole|entire|poor[aei]|pur[aei]|balanced)';
const built = new RegExp(` (?:${whole} (?:\\w+ )?(?:meals?|lunch|dinner|breakfast|khan[ae]|thali jaisa)|combos?|combinations?|set meals?|meal (?:deal|plan|box|set)|main (?:course |dish )?(?:and|with|plus|aur|ke saath) (?:a |some |kuch )?(?:sides?|starters?|rice|desserts?|sweets?|meetha)|(?:build|make|plan|put together|create|suggest|design|bana\\w*) (?:me |us |a |an |the |my |ek )*(?:meals?|lunch|dinner)|(?:lunch|dinner|meal|khan[ae]) (?:bana\\w*|plan)) `);
const group = / (?:meals?|lunch|dinner|breakfast|food|khan[ae]|khaana|nashta) /;
/** Words for the occasion. They name no food. */
const occasion = /\b(?:family|parivaar|friends?|dost\w*|party|office|team|guests?|mehman\w*|parents|kids|weekend|date|night|tonight|today|aaj|raat|dopahar|combos?|combinations?|complete|full|proper|whole|entire|poor[ae]|pur[ae]|(?<!\b(?:pani|paani|bhel|sev|dahi|masala|aloo) )p(?:oo|u)ri|balanced|course|main|sides?|starters?|desserts?|sweets?|meetha|build|plan|create|design|together|put|set|deal|box|meals?|lunch|dinner|breakfast|khan[ae]|khaana|person|people|log\w*|good|nice|best|bana\w*|make|filling|heavy|hearty|within|budget|indian|south|north|chinese|healthy|seafood|combin(?:e|ed|ing)|mil(?:a|akar|ake|a ?kar|a ?ke)|jod\w*|mix\w*|bata\w*|suggest\w*|recommend\w*|dono|both|cuisines?|taraf|tarah|kitchens?|restaurants?|courses?|teen|three|total|kul|our|their|hamar[aei]|liye|prati|vyakti|bande|heads?|per|each|only|sirf|keval|just|single|one)\b/g;
const cuisines = ['south indian', 'north indian', 'chinese', 'healthy', 'seafood'];
export const mildly = (said: string, message = forToday(said)) => !someHeat(message) && / (?:(?:not|less|isnt|dont|no|kam|zyada|bahut|without) (?:too |very |so |that |want |zyada )*(?:spicy|teekh\w*|tikh\w*)(?: (?:nahi|nahin|mat|na))?|mild|(?:spicy|teekh\w*|tikh\w*) (?:nahi|nahin|mat|na|kam)) /.test(spaced(message)) && !/ (?:zyada|bahut) (?:spicy|teekh\w*|tikh\w*) (?!nahi|nahin|mat|na)/.test(spaced(message));

export const cuisinesSaid = (message: string) => cuisines.filter(c => spaced(message).includes(` ${c} `));
export const sweetSaid = (message: string) => / (?:no|without|skip|avoid|forget|except|bina) (?:any |a |the )?(?:desserts?|sweets?|meeth[aei]|mithai) | (?:desserts?|sweets?|meeth[aei]|mithai) (?:nahi|nahin|mat|rehne|chhod\w*|chodo) /.test(spaced(message)) ? 'no' as const
  : / (?:desserts?|sweet dish|meeth[aei]|mithai) /.test(spaced(message)) ? 'yes' as const : undefined;
/** The foods a message names beside each other, at most three. */
export function foodsSaid(message: string): string[] {
  const bare = message.toLowerCase().replace(/\S+ (?:log|band|jan[eo]|aadmi)\w*(?: (?:ke|k) (?:liye|liy))?|\b(?:we|hum)(?: are)? (?:two|three|four|five|six|do|teen|chaar|char|paanch|\d+)\b|\b(?:sort|figure|work)(?: it)? out\b|\b(?:arrange|organi[sz]e|sort|manage)\b/g, ' ').replace(occasion, ' ');
  const foods = bare.split(/\s(?:and|aur|with|plus|ke saath)\s|[&+]/).map(part => namedFood(part.replace(/\s+/g, ' ').trim())).filter(f => f && !onlyKind(f) && !mildlyOnly(f));
  return [...new Set(foods)].slice(0, 3);
}
/** What kind of whole meal a message asks for, or nothing when it is about single dishes. */
/** "A three-course meal" in its parts. */
export const inCourses = (message: string) => message.replace(/\b(?:three|teen|3)[ -]?courses?(?: (?:ka|ki|ke|wal[aei]))*(?: (?:meal|khana|dinner|lunch))?/i, ' starter main course and dessert meal ');
export function mealAsked(message: string): MealAsk | undefined {
  message = inCourses(message);
  // "Butter Chicken (Combo)" is the name of one dish.
  if (/\(\s*combo\s*\)/i.test(message)) return;
  const text = spaced(message);
  if (/^ (?:is|are|was|does|did|has|kya (?:ye|yeh|wo|woh)) | (?:no|not|dont|without|cancel|remove) (?:\w+ ){0,2}(?:combos?|combinations?) /.test(text)) return;
  const count = people(message) ?? 1, craving = wants(message);
  const said = mealSaid(message), time = said === 'lunch' || said === 'dinner' || said === 'breakfast' ? said : undefined;
  const sweet = sweetSaid(message);
  const complete = built.test(text), filling = craving?.[0] === 'filling' && !!time;
  const party = count > 1 && !craving?.includes('snacks') && ((craving?.includes('dessert') ? / (?:meals?|lunch|dinner|breakfast) / : group).test(text) || perPerson(message) || / (?:total|kul|budget) /.test(text));
  if (!complete && !filling && !party) return;
  const cuisine = cuisines.find(c => text.includes(` ${c} `));
  const foods = foodsSaid(message), named = foods.length ? foods : undefined;
  // "Biryani for two" is about one dish, and so is a filling one that was named.
  if (named && !complete) return;
  const side = / (?:no|without|bina) (?:any |a )?(?:sides?|starters?) | (?:only|just|sirf) (?:the |a )?main /.test(text) ? 'no' as const : / (?:sides?|starters?) /.test(text) ? 'yes' as const : undefined;
  const kind = craving?.filter(s => s === 'filling' || s === 'light') ?? [];
  return { people: count, suits: [...kind, ...(time ? [time] : kind.length ? [] : ['meal' as const])], ...(complete || count > 1 ? {} : { loose: true }),
    ...(side ? { side } : {}), ...(sweet ? { sweet } : {}), ...(mildly(message) ? { heat: 'mild' as const } : wantsHeat(message) ? { heat: 'hot' as const } : {}),
    ...(named ? { foods: named } : {}), ...(cuisine ? { cuisine } : {}) };
}
const mildlyOnly = (food: string) => /^(?:(?:less|not|too|kam|zyada|spicy|mild|teekh\w*|tikh\w*)\s*)+$/.test(food);
/** "₹300 per person" is an amount for each eater and not for each dish. */
export const perPerson = (message: string) => !!people(message) && / \d{3,} (?:rs |rupees? |rupaye )?each /.test(digits(spaced(message))) && !/ (?:dish\w*|plates?|items?|portions?) /.test(spaced(message)) || / (?:per (?:person|head|banda)|each person|a head|(?:har|prati|ek) (?:bande|aadmi|insaan|person|vyakti)) /.test(spaced(message));

export type Bounds = {
  /** Most the whole meal may cost, in rupees. */ limit: number, minutes?: number,
  /** The kitchen of the cart, which needs no exchange. */ home?: string,
  /** Points for a meal whose mains suit the weather, half of them when only a side does. */ sky?: { fits: (d: Dish) => boolean, points: number },
  /** The meal it is time for, when nobody named one. */ now?: Suit,
  /** Points for what past orders show, where ten are one star. */ liked?: (d: Dish) => number
};
const fits = (d: Dish, suits: Suit[]) => suitsAll(kindOf(d.name, d.cuisine), suits);
/** Ten points are one star, as in the search. Price counts by its share of what may be spent. */
const worth = (d: Dish, limit: number) => (d.rating ?? 3) * 10 - 12 * d.price / limit - 0.3 * (d.minutes ?? 0);

/** Points of a whole meal, on facts of its dishes only. */
export function points(meal: Meal, ask: MealAsk, bounds: Bounds) {
  const eaten = meal.items.reduce((n, i) => n + i.quantity, 0), mains = meal.items.filter(isMain);
  const stars = meal.items.reduce((all, i) => all + (i.rating ?? 3) * i.quantity, 0) / eaten;
  const joined = meal.items.some(i => i.role === 'base') ? 10 : meal.items.some(i => i.role === 'side') ? 7 : 0;
  return stars * 10 + (meal.rating ?? 3) * 3 + joined * (ask.loose ? 1 : 1.5) - 12 * meal.total / bounds.limit - 0.3 * meal.minutes +
    (bounds.now && mains.every(d => fits(d, [bounds.now!])) ? 4 : 0) + (bounds.home === meal.restaurant_id ? 8 : 0) +
    (bounds.sky && mains.length ? bounds.sky.points * Math.max(mains.filter(bounds.sky.fits).length / mains.length, meal.items.some(i => i.role === 'side' && bounds.sky!.fits(i)) ? 0.5 : 0) : 0) +
    mains.reduce((all, d) => all + (bounds.liked?.(d) ?? 0), 0) / Math.max(1, mains.length);
}
export const isMain = (i: Pick<MealItem, 'role'>) => i.role === 'whole' || i.role === 'curry';
const made = (dishes: Dish[], items: [Dish, Role, number][]): Meal => {
  const first = dishes[0]!, all = items.map(([d, role, quantity]) => ({ ...d, role, quantity }));
  return { restaurant_id: first.restaurant_id, restaurant: first.restaurant, cuisine: first.cuisine ?? '', ...(first.restaurant_rating === undefined ? {} : { rating: first.restaurant_rating }), items: all, ...totals(all) };
};
/** The sum of real prices, and the time of the slowest dish, as an order of them is estimated. */
export const totals = (items: MealItem[]) => ({ total: sum(items), minutes: Math.max(...items.map(i => i.minutes ?? 0)) });
const within = (meal: Meal, { limit, minutes }: Bounds) => cents(meal.total) <= cents(limit) && meal.minutes <= (minutes ?? Infinity);

/** The best and the cheapest version of every food, so sizes do not multiply the combinations. */
function versions(dishes: Dish[], limit: number) {
  const by = new Map<string, Dish[]>();
  for (const d of dishes) by.set(foodOf(d.name), [...by.get(foodOf(d.name)) ?? [], d]);
  return [...by.values()].flatMap(all => {
    const best = all.reduce((a, b) => worth(b, limit) > worth(a, limit) ? b : a), least = all.reduce((a, b) => b.price < a.price ? b : a);
    return best === least ? [best] : [best, least];
  });
}
/** The most dishes of one role that are combined. With it a kitchen has a few hundred combinations at most, whatever its menu. */
const width = 8;

/** Every sensible meal of one kitchen that keeps the limits. dishes: what its menu may offer this person, limits of a single dish applied. */
export function combine(dishes: Dish[], ask: MealAsk, bounds: Bounds): Meal[] {
  if (!dishes.length) return [];
  const n = ask.people, few = Math.ceil(n / 2), light = ask.suits.includes('light');
  const all = versions(dishes, bounds.limit).sort((a, b) => worth(b, bounds.limit) - worth(a, bounds.limit));
  const kinds = ask.kinds ?? (ask.cuisine ? [ask.cuisine] : undefined);
  const has = (d: Dish, role: Role) => rolesOf(d.name, d.cuisine).includes(role);
  // A salad or an idli is a meal when something light or a breakfast was wanted. Otherwise it goes beside one.
  const small = light || ask.suits.includes('breakfast') || !!ask.foods;
  const mains = all.filter(d => (has(d, 'whole') || has(d, 'curry')) && (small || !has(d, 'side')) && fits(d, ask.suits) && (!kinds || kinds.some(k => isOf(d.name, d.cuisine, k))) &&
    (ask.heat === undefined || (ask.heat === 'hot' ? d.spice >= 3 : d.spice <= 2)) && (!light || fits(d, ['light'])));
  const beside = (d: Dish) => (ask.heat !== 'mild' || d.spice <= 2) && (!light || fits(d, ['light']));
  const bases = all.filter(d => has(d, 'base') && beside(d)).slice(0, width), sides = ask.side === 'no' ? [] : all.filter(d => has(d, 'side') && beside(d)).slice(0, width);
  const sweets = ask.sweet === 'yes' ? all.filter(d => has(d, 'sweet')).slice(0, 3) : [];
  const out: Meal[] = [];
  const add = (items: [Dish, Role, number][]) => {
    if (new Set(items.map(([d]) => foodOf(d.name))).size < items.length) return;
    for (const sweet of [undefined, ...sweets]) {
      if (ask.foods?.some(food => ![...items.map(([d]) => d), ...(sweet ? [sweet] : [])].some(d => includesWords(d.name, words(food))))) continue;
      const meal = made(dishes, sweet ? [...items, [sweet, 'sweet', n]] : items);
      if (within(meal, bounds)) out.push(meal);
    }
  };
  // For several people two different mains are a choice at the table.
  const top = [...new Map([...mains].reverse().map(d => [foodOf(d.name), d])).values()].reverse().slice(0, 4);
  const plates: [Dish, number][][] = [...mains.slice(0, 2 * width).map(d => [[d, n] as [Dish, number]]),
    ...(n > 1 ? top.flatMap((a, i) => top.slice(i + 1).map(b => [[a, few], [b, n - few]] as [Dish, number][])) : [])];
  for (const plate of plates) {
    const curry = plate.every(([d]) => has(d, 'curry'));
    if (!curry && plate.some(([d]) => has(d, 'curry'))) continue;
    const main = plate.map(([d, q]) => [d, curry ? 'curry' : 'whole', q] as [Dish, Role, number]);
    // A curry alone is no meal. What it is eaten with has to be on the same menu. When a curry was asked for by its name or cuisine and its
    // kitchen sells neither rice nor bread, it is offered as it is, and the reason says so.
    for (const base of curry ? bases.length || !ask.foods && !kinds ? bases : [undefined] : [undefined]) {
      const items = base ? [...main, [base, 'base', n] as [Dish, Role, number]] : main;
      if (ask.side !== 'yes') add(items);
      // Rice and a curry are a meal. A third dish is only added when it was asked for, or when more people share it.
      if (!base || ask.side === 'yes' || n > 2) for (const side of sides) add([...items, [side, 'side', few]]);
    }
  }
  return out;
}

export const signature = (m: Meal) => m.restaurant_id + ':' + m.items.filter(isMain).map(i => foodOf(i.name)).sort().join('+');
/** The best meals, each from another kitchen and with another main food than those before it. Cuisines are varied first. */
export function choose(meals: Meal[], ask: MealAsk, bounds: Bounds, { most = 3, seen = [] as string[] } = {}) {
  const ranked = meals.filter(m => !seen.includes(signature(m))).map(m => ({ m, p: points(m, ask, bounds) + (ask.sweet === 'yes' && m.items.some(i => i.role === 'sweet') ? 40 : 0) }))
    .sort((a, b) => b.p - a.p || a.m.total - b.m.total || signature(a.m).localeCompare(signature(b.m))).map(x => x.m);
  const out: Meal[] = [], foods = (m: Meal) => m.items.filter(isMain).map(i => foodOf(i.name));
  const pass = (fits: (m: Meal) => boolean) => { for (const m of ranked) if (out.length < most && !out.includes(m) && fits(m)) out.push(m); };
  const other = (m: Meal) => !out.some(o => foods(o).some(f => foods(m).includes(f)));
  pass(m => other(m) && !out.some(o => o.cuisine === m.cuisine));
  pass(m => other(m) && !out.some(o => o.restaurant_id === m.restaurant_id));
  pass(other);
  // Several people often want different food, so one of the choices has two main dishes when some kitchen can do that.
  const mixed = (m: Meal) => m.items.filter(isMain).length > 1, both = ask.people > 1 && out.length > 1 && !out.some(mixed) && ranked.find(m => mixed(m) && !out.slice(0, -1).some(o => o.restaurant_id === m.restaurant_id && signature(o) === signature(m)));
  if (both) out[out.length - 1] = both;
  return out.sort((a, b) => ranked.indexOf(a) - ranked.indexOf(b));
}

/** The same meal with one dish exchanged for another of its place in the meal, best first. */
export function exchange(meal: Meal, at: number, menu: Dish[], ask: MealAsk, bounds: Bounds, tried: string[], wish = '') {
  const old = meal.items[at]!, kept = meal.items.filter((_, i) => i !== at), foods = kept.map(i => foodOf(i.name));
  const said = words(wish);
  return versions(menu, bounds.limit).filter(d => !foods.includes(foodOf(d.name)) && d.id !== old.id && (said.length ? includesWords(d.name, said)
      : rolesOf(d.name, d.cuisine).includes(old.role) && foodOf(d.name) !== foodOf(old.name) && !tried.includes(foodOf(d.name)) && (!isMain(old) || fits(d, ask.suits)) &&
        (ask.heat !== 'mild' || d.spice <= 2)))
    .map(d => { const roles = rolesOf(d.name, d.cuisine), items = meal.items.map((i, x) => x === at ? { ...d, quantity: old.quantity, role: roles.includes(old.role) ? old.role : roles[0]! } : i); return { ...meal, items, ...totals(items) }; })
    .sort((a, b) => points(b, ask, bounds) - points(a, ask, bounds));
}
export const allows = within;
/** The same dishes for another number of people, counted as they are when a meal is built. Only for a meal with one main. */
export function scaled(meal: Meal, people: number): Meal | undefined {
  if (meal.items.filter(isMain).length !== 1) return;
  const items = meal.items.map(i => ({ ...i, quantity: i.role === 'side' ? Math.ceil(people / 2) : people }));
  return { ...meal, items, ...totals(items) };
}

export type Reason = { why: 'base', main: string[], base: string } | { why: 'alone' | 'plain', main: string[] } |
  { why: 'suits', suit: Suit } | { why: 'hot' | 'mild' | 'cheapest' | 'fastest' | 'rated' | 'home' };
/** Why a meal fits, from the table and from comparing it with the others in the same reply. What sets it apart comes first. What holds for
    every meal in the reply was asked for, and a dish on the side or for dessert is on the list already. Neither is said, and a meal with nothing to say about it gets no reason. */
export function reasons(meal: Meal, all: Meal[], ask: MealAsk, home?: string): Reason[] {
  const key = (r: Reason) => 'suit' in r ? r.why + r.suit : r.why, own = everyReason(meal, all, ask, home), rest = all.filter(m => m !== meal).map(m => everyReason(m, all, ask, home).map(key));
  const listed = (r: Reason) => ['suits', 'hot', 'mild', 'alone'].includes(r.why) && rest.length > 0 && rest.every(o => o.includes(key(r)));
  const rank = (r: Reason) => ['cheapest', 'fastest', 'rated'].includes(r.why) ? 0 : 1;
  return own.filter(r => !listed(r)).sort((a, b) => rank(a) - rank(b));
}
function everyReason(meal: Meal, all: Meal[], ask: MealAsk, home?: string): Reason[] {
  const mains = meal.items.filter(isMain), main = mains.map(i => i.name), by = (role: Role) => meal.items.find(i => i.role === role)?.name;
  const base = by('base'), side = by('side'), others = all.filter(m => m !== meal);
  const first = (score: (m: Meal) => number) => others.length > 0 && others.every(o => score(meal) > score(o));
  const suit = ask.suits.find(s => ['filling', 'light'].includes(s)) ?? ask.suits.find(s => ['breakfast', 'lunch', 'dinner'].includes(s));
  return [...(base ? [{ why: 'base' as const, main, base }] : []), ...(!base && !side && main.length ? [{ why: mains.every(d => d.role === 'whole') ? 'alone' as const : 'plain' as const, main }] : []),
    ...(suit && mains.length && mains.every(d => fits(d, [suit])) ? [{ why: 'suits' as const, suit }] : []),
    ...(ask.heat && mains.length && mains.every(d => ask.heat === 'hot' ? d.spice >= 3 : d.spice <= 2) ? [{ why: ask.heat }] : []),
    ...(home === meal.restaurant_id ? [{ why: 'home' as const }] : []),
    ...(first(m => -m.total) ? [{ why: 'cheapest' as const }] : []), ...(first(m => -m.minutes) ? [{ why: 'fastest' as const }] : []), ...(first(m => m.rating ?? 0) ? [{ why: 'rated' as const }] : [])];
}

/** Several people who each choose their own food. A meal for several people is something else, so the words have to say that it is about ordering together. */
const friends = '(?:friends?|colleagues?|team|teammates?|roommates?|flatmates?|classmates?|family|office|group|dost\\w*|yaar\\w*|parivaar)';
const groupOrder = new RegExp(` (?:group order(?:s|ing)?|order (?:food |lunch |dinner |something )?(?:together|as a group|in a group)|order (?:food |lunch |dinner |something |it )?(?:together )?with (?:my |our |some |the )?${friends}|invite (?:my |some |a )?${friends}|(?:mere |apne |hamare )?${friends} ke (?:saath|sath) (?:milkar |milke |khana |kuch )*order|(?:milkar|milke) (?:khana )?order) `);
export const ordersTogether = (message: string) => groupOrder.test(spaced(message)) && !/ (?:not?|dont|without|nahi|mat|cancel|track|status|where|kahan) /.test(spaced(message));

/** A question about a group that is already going on. Asking to change or cancel it is something else, and so is a question about an order that was placed. */
const groupWords = '(?:(?:my|our|this|the|mer[aei]|hamar[aei]) group|group orders?)', everyoneWords = '(?:everyone|everybody|all of them|(?:my |the )?(?:friends|group|team)|sab|sabhi|sabne|dost\\w*|doston)';
const groupAsked = new RegExp([` (?:how|what|where|when|show|see|open|check|status|update|kahan|kaisa|kaise|kya|kitna|kitne|dikha\\w*|batao) (?:\\w+ ){0,4}?${groupWords} `, ` ${groupWords} (?:order )?(?:ka |ki |ke |mein )?(?:status|update|progress|kahan|kaisa|kya|kitna|kitne|dikha\\w*|batao|total) `,
  ` (?:is|are|has|have|did|kya) ${everyoneWords} (?:\\w+ ){0,3}?(?:ready|done|chosen|choose|finished|decided|chun\\w*|taiyar|tayyar) `, ` ${everyoneWords} (?:ne )?(?:\\w+ ){0,2}?(?:ready|chun\\w*|taiyar|tayyar|decide) (?:\\w+ ){0,2}?(?:kya|hain|hai|liya|gaye)? ?`,
  ` (?:who|kisne|kaun) (?:\\w+ ){0,4}?(?:in|of|from|mein) (?:my |the )?group `, ` (?:plan|suggest\\w*|recommend\\w*|choose|find) (?:\\w+ ){0,5}?(?:for|in) (?:my |our |the )?${groupWords} `].join('|'));
export const asksAboutGroup = (message: string) => groupAsked.test(spaced(message)) && !/ (?:start|begin|create|new|make|cancel|delete|leave|remove|add|join|shuru|hata\w*|cancelled|works?|mean|kaam) /.test(spaced(message));

export type MealAnswer = { act: 'add' | 'pick' | 'another' | 'cheaper' | 'faster', n?: number } | { act: 'part', n?: number, at: number } |
  { act: 'remove' | 'replace', n?: number, part: string, wish?: string };
const counted: Record<string, number> = { one: 1, two: 2, three: 3, ek: 1, do: 2, teen: 3, '1': 1, '2': 2, '3': 3, first: 1, second: 2, third: 3, '1st': 1, '2nd': 2, '3rd': 3, pehla: 1, pehli: 1, pehle: 1, pahla: 1, doosra: 2, doosri: 2, dusra: 2, dusri: 2, teesra: 3, teesri: 3, tisra: 3 };
const numbers = Object.keys(counted).join('|');
const ordinal = 'first|second|third|1st|2nd|3rd|pehl[aei]|pahla|doosr[ai]|dusr[ai]|teesr[ai]|tisra';
const mealWord = '(?:meals?|combos?|combinations?|options?|number|no)';
/** Names a meal of the last offer: "add meal 2", "the second combo". Without the word it may as well be about a dish. */
export const namesMeal = (message: string) => new RegExp(` (?:meal|combo|combination) (?:${numbers}) | (?:${ordinal}) (?:meal|combo|combination) `).test(spaced(message)) && !people(message);
const adding = '(?:add|take|get|order|buy|lelo|le lo|le|lo|lunga|lungi|daal\\w*|dal|dalo|mangwa\\w*|manga\\w*|want|chahiye|have|choose|pick|go with|go for|put)';
const known = new RegExp(` (?:${adding}|${mealWord}|${numbers}|the|a|an|this|that|it|all|of|whole|complete|full|please|pls|ji|bhai|yaar|ok|okay|yes|haan|ha|han|theek|thik|hai|ill|i|will|would|like|lets|let|us|me|mujhe|wal[aei]|kar|karo|kardo|do|de|dena|dijiye|to|my|mera|mere|cart|basket|mein|ko|in|into|now|abhi|sab|pura|poora|just|only|sirf|and|aur|cheapest|sasta|sabse|fastest|quickest|for|checkout|sure|great|good|yeh|ye|isko|ise|se|from|show|see|open|dikha\\w*|batao|about|tell|number) `);

/** What a message says about the offered meals, or nothing when it is about something else. */
export function mealAnswer(message: string, list: Meal[]): MealAnswer | undefined {
  const text = spaced(message);
  const at = new RegExp(` (?:${mealWord}) (${numbers}) `).exec(text)?.[1] ?? new RegExp(` (${ordinal}) `).exec(text)?.[1] ?? /^ (one|two|three|ek|do|teen|1|2|3) $/.exec(text)?.[1];
  const least = (score: (m: Meal) => number) => { const best = [...list].sort((a, b) => score(a) - score(b))[0]!; return list.indexOf(best) + 1; };
  const n = at ? counted[at] : / (?:cheapest|sabse sast\w*) /.test(text) ? least(m => m.total) : / (?:fastest|quickest|sabse jaldi\w*) /.test(text) ? least(m => m.minutes) : undefined;
  const more = n === undefined ? {} : { n };
  const rest = text.replace(new RegExp(` (?:from|in|of|se|mein|me|ka|ke|ki)?(?: the)? ?(?:${mealWord}) (?:${numbers})(?: (?:se|mein|me|ka|ke|ki))? `), ' ').replace(new RegExp(` (?:from|in|of)(?: the)? (?:${ordinal}) (?:one|${mealWord}) `), ' ');
  const instead = / instead of (?:the )?(.+?) $/.exec(rest) ?? undefined, place = /^ (.+?) (?:ki|ke|ka) (?:jagah|badle) (.+?) $/.exec(rest);
  const tidy = (s = '') => s.replace(/\b(?:the|a|an|some|with|please|pls|ji|add|put|use|have|give|me|do|de|dena|dijiye|kar|karo|kardo|daal\w*|dal|dalo|lao|rakh\w*|want|i|chahiye|something|else|kuch|aur|one|another|different|other|dish|item|ko|se|wala|wali|mera|my|it|this|that|cart|for|from|in|to)\b/g, ' ').replace(/\s+/g, ' ').trim();
  // The cart has its own words.
  const cart = / (?:cart|basket) /.test(text);
  if (place) return { act: 'replace', ...more, part: tidy(place[1]), ...(tidy(place[2]) ? { wish: tidy(place[2]) } : {}) };
  if (instead) { const wish = tidy(rest.slice(0, instead.index + 1)); return { act: 'replace', ...more, part: tidy(instead[1]), ...(wish ? { wish } : {}) }; }
  const change = / (?:replace|swap|change|exchange|badal\w*|badl\w*) /;
  if (change.test(rest) && !cart) {
    const [part, wish] = rest.replace(change, ' ').split(/ (?:with|by|for|to) (?=\S)/);
    if (tidy(part)) return { act: 'replace', ...more, part: tidy(part), ...(tidy(wish) ? { wish: tidy(wish) } : {}) };
  }
  const drop = / (?:remove|delete|drop|skip|hata\w*|nikal\w*|without|bina|no|dont (?:want|need|add)|leave out|nahi chahiye|mat (?:daal\w*|dalo)|ke bina) /;
  if (drop.test(rest) && !cart && tidy(rest.replace(drop, ' '))) return { act: 'remove', ...more, part: tidy(rest.replace(drop, ' ')) };
  if (/ (?:cheaper|less expensive|(?:aur|thod[aei]|kuch) sast\w*|sast[aei]) /.test(text) && !/ sabse /.test(text)) return { act: 'cheaper' };
  if (/ (?:faster|quicker|sooner|jaldi wal\w*) /.test(text) && !/ sabse /.test(text)) return { act: 'faster' };
  if (/ (?:(?:another|other|different|more|new|next|aur|alag|dusr[aei]|doosr[aei]|koi aur|kuch aur) (?:meals?|combos?|combinations?|options?|ones?|dikha\w*)|(?:something|anything) (?:else|different)|(?:kuch|koi) (?:aur|alag)|aur dikha\w*|show(?: me)? more) /.test(text) || /^ (?:another|others?|more|different|next) $/.test(text)) return { act: 'another' };
  if (/ (?:dont|do not|not|mat|nahi|nahin|never) /.test(text)) return;
  let left = text;
  for (let i = 0; i < 30 && known.test(left); i++) left = left.replace(known, ' ');
  left = left.trim();
  const says = new RegExp(` ${adding} `).test(text);
  if (left) {
    // One dish of a meal, named on its own: "just the butter chicken".
    const hits = list.flatMap((m, i) => n === undefined || i === n - 1 ? [{ n: i + 1, at: partOf(m, left) }] : []).filter(h => h.at !== undefined && words(left).every(w => includesWords(list[h.n - 1]!.items[h.at!]!.name, [w])));
    return says && hits.length === 1 ? { act: 'part', n: hits[0]!.n, at: hits[0]!.at! } : undefined;
  }
  if (says) return { act: 'add', ...more };
  return n !== undefined ? { act: 'pick', n } : undefined;
}

const called: [Role[], RegExp][] = [[['side'], /^(?:sides?|side dish|starters?|snack)$/], [['base'], /^(?:rice|bread|roti|noodles?|paratha|chawal)$/], [['sweet'], /^(?:desserts?|sweets?|sweet dish|meeth[aei]|mithai)$/], [['whole', 'curry'], /^(?:main|mains|main course|main dish|curry|sabzi)$/]];
/** The place in a meal that these words mean: the name that shares most words, or the role. */
export function partOf(meal: Meal, said: string): number | undefined {
  const wanted = words(said), scored = meal.items.map((i, at) => ({ at, hits: wanted.filter(w => includesWords(i.name, [w])).length })).sort((a, b) => b.hits - a.hits);
  const best = scored[0]!;
  if (best.hits && best.hits > (scored[1]?.hits ?? 0) && best.hits >= wanted.length / 2) return best.at;
  const roles = called.find(([, words]) => words.test(said.trim()))?.[0];
  const hits = roles ? meal.items.flatMap((i, at) => roles.includes(i.role) ? [at] : []) : [];
  return hits.length === 1 ? hits[0] : undefined;
}
/** Which kitchens to read: those of the search in its order, two of a cuisine first, and never more than `most`. */
export function kitchens(found: Dish[], first: string[], most = 6) {
  const all = [...new Map(found.map(d => [d.restaurant_id, d])).values()], out: Dish[] = [];
  const pass = (fits: (d: Dish) => boolean) => { for (const d of all) if (out.length < most && !out.includes(d) && fits(d)) out.push(d); };
  pass(d => first.includes(d.restaurant_id));
  pass(d => out.filter(o => o.cuisine === d.cuisine).length < 2);
  pass(() => true);
  return out;
}
