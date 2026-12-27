/** The browser's view of the public API in docs/API.md. Prices, totals, limits and statuses always come from here. */
export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type City = 'Bengaluru' | 'Mumbai' | 'Delhi' | 'Hyderabad' | 'Chennai' | 'Pune';
export type User = { id: string, email: string | null };
export type Profile = { /** What the site calls the person. Absent until they give one. */ name?: string, city: City, address: string | null, latitude: number, longitude: number, diet: Diet, allergens: string[], budget: number,
  /** Whether the budget is our starting amount or one that the person set. Absent where that was never kept. */ budget_from?: 'start' | 'person',
  /** Another city that the saved address names. Nothing is ordered until one of the two is corrected. */ address_names?: { name: string, served: boolean } };
export type OrderLimits = { allergens: string[], diet?: Diet, max_total?: number, max_dish_price?: number };
export type Limits = { saved: Pick<Profile, 'city' | 'diet' | 'allergens' | 'budget' | 'budget_from'>, order: OrderLimits };

/** One dish from one kitchen. Search, menus and Genie all use this shape on screen. */
export type Dish = {
  id: string, name: string, restaurant_id: string, restaurant: string, price: number, spice: number, veg_type: 'veg' | 'egg' | 'nonveg',
  jain_friendly: boolean, allergens: string[], minutes?: number, prep?: number, travel?: number, rating?: number, cuisine?: string, restaurant_rating?: number,
  /** Whether travel is measured from the person's own point or from the centre of the city. */
  origin?: string
};
type Place = { id: string, name: string, city: City, cuisine: string, rating: number, is_open: boolean };
type Match = { restaurant: Place, dish: Omit<Dish, 'restaurant' | 'restaurant_id' | 'spice'> & { spice_level: number, rating: number },
  evidence: { eta: { prep_minutes: number, travel_minutes: number, minutes: number, distance_km: number, origin: string } } };
/** Why nothing is shown. `clear` names the filters of the page that are in the way, never a diet, an allergy or a budget. */
export type WhyNot = { reason: string, message: string, limits: { limit: string, source: string, values: string[] }[], examples?: string[], clear?: string[], found?: number };
type Empty = { explanation?: WhyNot, suggestions?: { item: Match }[] };
type Found = Empty & { total: number, items: Match[] };
export type Food = { name: string, slug: string, versions: number, kitchens: number, from: number, fastest: number, best: Dish };

export type Line = { dish_id: string, name: string, restaurant_id: string, restaurant_name: string, quantity: number, unit_price: number, line_total: number,
  veg_type: Dish['veg_type'], spice_level: number, allergens: string[], conflicts: string[] };
export type Cart = { items: Line[], version: number, total: number, budget: number, remaining: number, excess: number, valid: boolean, conflicts: string[],
  additional_approval_required: boolean, order_limits?: OrderLimits, /** Only in the preview of a group's order. */ group?: { id: string, people: number } };
type Eta = { origin: 'profile' | 'city_reference', minutes: number, prep_minutes: number, travel_minutes: number };
export type Preview = { preview: Cart & { restaurant: { id: string, name: string }, destination: { city: City, source: string }, eta: Eta },
  confirmation_id: string, expires_at: string, stage: 1 | 2, code: string };
/** Every kitchen of a plan that is left, for one yes. */
export type PlanPreview = { preview: { kitchens: { part: string, position: number, restaurant: { id: string, name: string }, items: Line[], total: number, eta: Eta }[], total: number, spent: number, combined: number, limit: number, remaining: number,
  destination: { city: City, source: string }, additional_approval_required: boolean }, confirmation_id: string, expires_at: string, stage: 1 | 2, code: string };
export type Status = 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
export type Order = { order_id: string, restaurant: { id: string, name: string }, destination: { city: City }, eta: Eta, items: Line[], total: number,
  placed_at: string, cancelled_at: string | null, status: Status, can_cancel: boolean, group?: { id: string, people: number }, /** The meal plan it is one kitchen of. */ plan?: { id: string, position: number, kitchens: number }, history: { status: Status, at: string }[] };
export type Edit = { operation: 'add' | 'set' | 'remove' | 'clear' | 'swap', dish_id?: string, quantity?: number, replacement_dish_id?: string, expected_version?: number } |
  { operation: 'replace', lines: { dish_id: string, quantity: number }[], expected_version?: number, order_limit?: number | null } |
  { operation: 'add_meal' | 'replace_with_meal', restaurant_id: string, items: { dish_id: string, quantity: number, expected_price: number }[], expected_version: number, cap?: { mode: 'up_to', amount: number } };
/** An earlier order as it would be today. Nothing in it has changed the cart. */
export type RepeatLine = { dish_id: string, name: string, quantity: number, was: number, price?: number, in_cart: number,
  problems: ('gone' | 'closed' | 'city' | 'diet' | 'allergen' | 'dish_limit' | 'avoided')[], replacement?: Stand, /** For a dish of an order that costs more than it may. */ cheaper?: Stand };
type Stand = { dish_id: string, name: string, price: number, restaurant_id: string, restaurant: string };
export type RepeatPlan = { order_id: string, placed_at: string, restaurant: { id: string, name: string }, items: RepeatLine[], budget: number, limited_by: 'saved' | 'order' | 'now', beside: number, cart_version: number, cart_from?: string };
/** What was checked when an order was placed. An older order has none. */
export type Receipt = { checked_at: string, kitchen: { name: string, city: string }, diet?: { applied: Diet, from: 'saved' | 'order' }, allergens?: { name: string, from: 'saved' | 'order' }[],
  budget: { total: number, limit: number, from: 'saved' | 'order' | 'group' | 'plan', each?: number }, prices: { name: string, quantity: number, unit_price: number }[],
  listed_allergens: string[], nothing_listed: string[], approvals: string[], source?: 'cart' | 'group' | 'plan', group?: { people: number, checked?: ('diet' | 'allergens' | 'own_limits')[] } };
/** What the server worked out from this person's delivered orders. Empty while it is switched off. */
export type Memory = { enabled: boolean, since: string | null, orders: number, cuisines: { name: string, orders: number }[], spice?: { level: 'spicy' | 'mild', orders: number }, dishes: { name: string, orders: number }[] };
export type AccessKey = { id: string, label: string, createdAt: string, expiresAt: string };

export type Trace = { tool: string, args?: Record<string, unknown>, ok: boolean, code?: string, ms: number, compared?: true, remembered?: true, timed?: true, weather?: true };
/** Who did what for one reply, counted by the server. */
export type Usage = { model_calls: number, model?: string, unaided?: true, combined?: number };
/** Limits of one order that exclude each other. Each choice names the limit that would move, and by how much. */
export type Change = { limit: 'price' | 'time' | 'rating' | 'spice', kind: 'order' | 'taste', from: number, to: number, by: number, scope?: 'dish' | 'order' };
export type Tradeoff = { subject: string, choices: { id: string, say: string, dish: Dish, changes: Change[] }[], fixed: { diet?: Diet, allergens: string[], budget: number } };
/** Several dishes of one kitchen that make a meal. left is what remains of limit with everything else in the cart. */
export type Combination = { restaurant_id: string, restaurant: string, cuisine: string, rating?: number, items: (Dish & { quantity: number, role: string })[], total: number, minutes: number, limit: number, left: number, why: string[],
  /** Where it stands among the meals shown with it. */ versus?: { rupees: number, minutes: number }, cheapest?: boolean, soonest?: boolean, rated?: number };
/** Meals compared across kitchens. Nothing in it is in the cart. */
export type Plan = { kind: 'recommended' | 'one' | 'cheaper' | 'faster' | 'other' | 'partial' | 'alternative', /** What it has in place of something missing. */ instead?: string[], total: number, left: number, minutes: number, missing: string[], why: string[],
  /** Has everything that was asked for. Only then it is compared: with the first complete plan, and as the lowest total or the soonest of them. */ complete?: boolean, versus?: { rupees: number, minutes: number }, cheapest?: boolean, soonest?: boolean, /** The mean rating of its portions. */ rated?: number, mains?: number, parts: (Combination & { ordered?: boolean })[] };
export type Reply = {
  reply: string, kind: 'options' | 'question' | 'refusal' | 'cart' | 'preview' | 'order' | 'cancelled' | 'unavailable' | 'answer', asks?: string, language: 'en' | 'hi',
  /** Past orders counted in this list. `says` is the sentence of the reply that explains how. */
  memory?: { says: string, dishes: string[] },
  /** The meal it is time for, or that was named, counted in this list. */
  daytime?: { meal: string, says: string, dishes: string[] },
  /** What the weather did to the list. by: the provider's report or the person's own word. */
  weather?: { by: 'person' | 'provider', sky?: string, says: string, dishes: string[], report?: Weather },
  /** Where the person ordered when this was written. Older conversations do not say. */
  city?: City,
  /** An amount for looking around in this conversation. It is no limit of the order. */
  looking?: { max_price: number, max_total?: number, max_dish_price?: number },
  /** A change refused because of money. */
  /** The dishes are offered in place of this one of the cart. */
  exchange?: { dish_id: string, name: string, quantity: number, left: number },
  over?: { total: number, proposed: number, limit: number, excess: number, source: 'order' | 'saved' },
  /** `text` says in words what the cards show. */
  plans?: { text: string, /** Why no plan has everything. */ reason?: string, limit: number, spent: number, until?: string, options: Plan[] },
  /** An earlier order offered again, what was chosen of it and what a yes would add. */
  repeat?: RepeatPlan & { chosen: string[], add: { dish_id: string }[] },
  receipt?: { order_id: string, placed_at?: string, cancelled?: boolean, receipt?: Receipt | null },
  /** The parts of the text around cards, each exactly as it stands in the reply. */
  said?: { lead?: string, reason?: string, notes: string[], checked?: string, ask?: string },
  /** The part of the text that only says how the answer was made. */
  aside?: string,
  /** `says` is the sentence of the reply that explains why these are new. */
  surprise?: { says: string, dishes: string[] },
  /** The person wants to order together with others, which has its own page. */
  group?: true, group_id?: string, /** A plan of several kitchens that was made of what was chosen. */ plan_id?: string,
  tradeoff?: Tradeoff, meals?: Combination[], options?: Dish[], awaiting_approval?: boolean, approval?: { stage: number, expires_at: string, total: number }, order?: Order, /** Several orders one answer is about. */ orders?: Order[], cart?: Cart, trace?: Trace[], usage?: Usage
};
/** What the provider reports for a delivery city. The link to it has to stand beside the data. */
export type Weather = { city: string, sky: 'rainy' | 'cool' | 'hot' | 'neutral', condition: string, temperature: number, precipitation: number, observed_at: string, valid_until: string,
  source: { name: string, url: string, licence: string, licence_url: string } };
export type Conversation = { conversation_id: string, title: string, updated_at: string };
export type Past = { conversation_id: string, last_turn: string | null, busy: boolean, awaiting_approval: boolean,
  turns: (Reply & { turn_id: string, message: string, at: string })[] };

export type GroupLine = { dish_id: string, name: string, quantity: number, unit_price: number, line_total: number, veg_type: Dish['veg_type'], spice_level: number, allergens: string[] };
/** Food for the table: who eats it, who pays, and by how many portions each. */
export type SharedLine = GroupLine & { conflicts: string[], eat: string[], everybody: boolean, pay: 'equal' | 'host' | 'custom', parts?: Record<string, number> };
/** A group as one member sees it. What others may not eat or how much they can pay is never in it, only that something has to change. */
export type Group = { id: string, title: string | null, status: 'open' | 'locked' | 'ordered' | 'cancelled', version: number, stamp: string, city: City, host: boolean, me: string, restaurant: Place,
  budget: number, limit: number, total: number, remaining: number, valid: boolean, conflicts: string[], additional_approval_required: boolean, /** Only for the host. */ table?: { diet: Diet, allergens: string[] },
  people: { id: string, name: string, host: boolean, items: GroupLine[], own: number, shared: number, total: number, /** While nothing is ordered. */ state?: 'ready' | 'chosen' | 'proposed' | 'choosing', /** For the host, and about oneself. */ attention?: boolean }[], shared: SharedLine[], /** How the whole bill is divided. A person's total is what they pay. */ settle: { mode: 'individual' | 'equal' | 'host' | 'custom', parts?: Record<string, number> },
  mine: { name: string | null, diet: Diet, allergens: string[], budget: number, remaining: number, over: boolean, conflicts: Record<string, string[]>, saved: { diet: Diet, allergens: string[], budget: number }, extra: { diet: Diet | null, allergens: string[], budget: number | null },
    taste: Taste, /** Names what this person sees now. */ review: string, ready: boolean, /** They were done, and something changed. */ again: boolean, proposal?: Offered },
  /** The kitchen before this one. */ moved?: string, /** For everyone, and for the host to decide. */ suggested?: Offered,
  /** For the host: this group may cost more than their saved limit. */ authorized?: boolean, invitation?: { expires_at: string, mark: string } | null, /** For everybody in the group. */ order?: { status: Status, history: { status: Status, at: string }[], number: string, placed_at: string, city: City, total: number, /** Only for the host. */ order_id?: string } };
export type Taste = { heat?: 'hot' | 'mild', appetite?: 'light' | 'filling' };
/** Food that somebody was offered and has not answered. was: the price when it was suggested. */
export type Offered = { id: string, from: 'plan' | 'meal', items: (GroupLine & { was?: number })[], total: number, why: string[], usual?: string[], lost?: string[], problem?: { code: string, error: string } };
/** A plan for the host. The others are counted and never named. */
export type GroupPlan = { key: string, kind: 'best' | 'cheaper' | 'faster' | 'stay' | 'other' | 'closest', kitchen: { id: string, name: string, cuisine: string, rating: number }, here: boolean, total: number, minutes: number,
  offered: number, kept: number, missing: number, given_up: number, shared?: { name: string, quantity: number, total: number, part: number }, mine?: { items: { dish_id: string, name: string, quantity: number, price: number }[], total: number }, why: string[] };
export type Plans = { version: number, checked: number, fitting: number, plans: GroupPlan[], problem?: { why: 'group_budget', least: number } | { why: 'limits', fed: number, people: number } };
export type GroupMenu = { version: number, hidden: number, dishes: (Dish & { table?: boolean, part?: 'main' | 'base' | 'side' | 'sweet' })[], meals: { mine: Combination[], table: Combination[] } };
export type PlanPart = { id: string, position: number, status: 'pending' | 'approving' | 'failed' | 'placed' | 'cancelled' | 'skipped', restaurant: { id: string, name: string, cuisine: string, rating: number, is_open: boolean },
  items: (GroupLine & { /** The price seen before. */ was?: number, conflicts: string[] })[], total: number, minutes: number | null, conflicts: string[], error?: string, order?: { order_id: string, placed_at: string, status: Status } };
/** A meal from several kitchens. Every sum is the server's. */
export type MealPlan = { id: string, version: number, created_at: string, city: City, people: number, closed: boolean, budget: number, limit: number, saved_budget: number, spent: number, pending: number, total: number, remaining: number, additional_approval_required: boolean, parts: PlanPart[] };
export type GroupBrief = { id: string, title: string | null, status: Group['status'], city: City, restaurant: { id: string, name: string }, host: boolean, people: number, updated_at: string, created_at: string, /** What was ordered cost, or what is chosen costs today. */ total: number, order_status?: Status };
export type Invited = { title: string | null, city: City, expires_at: string, restaurant: { id: string, name: string, cuisine: string }, group_id?: string };

export class ApiError extends Error {
  constructor(readonly status: number, readonly body: { code?: string, error?: string, cart?: Cart, proposal?: Cart, [key: string]: unknown }) {
    super(body.error ?? 'Something went wrong');
  }
  get code() { return this.body.code; }
}
/** The server could not be reached, so nothing is known about the result. */
export const offline = (error: unknown) => !(error instanceof ApiError) || error.status >= 502;

export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', signal?: AbortSignal): Promise<T> {
  const res = await fetch('/api/' + path, { method, credentials: 'same-origin', signal,
    headers: method === 'GET' ? {} : { 'X-Nivaala': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : undefined;
  if (!res.ok) throw new ApiError(res.status, data ?? {});
  return data as T;
}

export const toDish = ({ restaurant, dish, evidence: { eta } }: Match): Dish => ({ id: dish.id, name: dish.name, restaurant_id: restaurant.id, restaurant: restaurant.name,
  price: dish.price, spice: dish.spice_level, veg_type: dish.veg_type, jain_friendly: dish.jain_friendly, allergens: dish.allergens, rating: dish.rating,
  minutes: eta.minutes, prep: eta.prep_minutes, travel: eta.travel_minutes, origin: eta.origin, cuisine: restaurant.cuisine, restaurant_rating: restaurant.rating });
export type Search = Record<string, string | number | undefined>;
const query = (q: Search) => { const text = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString(); return text && '?' + text; };
const instead = (data: Empty) => ({ why: data.explanation, suggestions: (data.suggestions ?? []).map(s => toDish(s.item)) });

/** What fits on each menu, worked out by the server for the same limits and filters. */
type Menus = Record<string, { dishes: number, from: number }>;
const toKitchen = (menus: Menus = {}) => (m: Match) => ({ ...m.restaurant, travel: m.evidence.eta.travel_minutes, best: toDish(m), menu: menus[m.restaurant.id] });
/** With words, `foods` are dishes of that name, or of that cuisine when no dish has it, and `kitchens` are kitchens of that name. */
export async function getFoods(q: Search, signal?: AbortSignal) {
  const data = await api<Empty & { total: number, matched?: 'dish' | 'cuisine', kitchens?: Match[], menus?: Menus, foods: (Omit<Food, 'best'> & { best: Match })[] }>('foods' + query(q), undefined, 'GET', signal);
  return { ...instead(data), matched: data.matched, kitchens: (data.kitchens ?? []).map(toKitchen(data.menus)), foods: data.foods.map((f): Food => ({ ...f, best: toDish(f.best) })) };
}
export async function getFood(slug: string, dish?: string) {
  const data = await api<Empty & { name: string, slug: string, allergens: string[], veg_type: Dish['veg_type'], items: Match[], chosen?: string,
    instead?: Partial<Record<'cheaper' | 'milder' | 'faster', Match>> }>(`foods/${encodeURIComponent(slug)}` + query({ dish }));
  const items = data.items.map(toDish);
  const other = (key: 'cheaper' | 'milder' | 'faster') => data.instead?.[key] && toDish(data.instead[key]);
  return { ...instead(data), name: data.name, slug: data.slug, allergens: data.allergens, veg_type: data.veg_type, items, chosen: items.find(i => i.id === data.chosen),
    cheaper: other('cheaper'), milder: other('milder'), faster: other('faster') };
}
export async function getKitchens(q: Search) {
  const data = await api<Found & { menus?: Menus, /** Kitchens that have a dish of this kind for this person. */ kinds?: Record<string, number> }>('restaurants' + query({ limit: 50, ...q }));
  return { ...instead(data), kitchens: data.items.map(toKitchen(data.menus)), kinds: data.kinds };
}
export async function getMenu(id: string, only: Search = {}) {
  const data = await api<Found & { restaurant: Place, deliverable: boolean, notice?: string }>(`restaurants/${encodeURIComponent(id)}/menu` + query({ limit: 50, ...only }));
  return { ...instead(data), restaurant: data.restaurant, notice: data.notice, total: data.total, dishes: data.items.map(toDish) };
}
