import type { ConversationState, Dish } from './types.js';
import { clean } from './understand.js';

// What would have to give when the limits of one order exclude each other. Dishes come from searches only, and the
// differences are arithmetic on them. A diet, an allergen and the saved budget are never among what can give: a search
// never returns a dish that breaks one of them, and nothing here can name them.
export type Limit = 'price' | 'time' | 'rating' | 'spice';
/** order: said for this order and held until it is placed. taste: a wish of this search, which never blocks an order. */
export type Change = { limit: Limit, kind: 'order' | 'taste', from: number, to: number, by: number, /** What a price limit covers, when it is known. */ scope?: 'dish' | 'order' };
/** say is what the button sends. Only that sentence or the letter chooses it. */
export type Choice = { id: string, say: string, dish: Dish, changes: Change[] };
export type Tradeoff = { subject: string, choices: Choice[],
  /** What stays whatever is chosen. */
  fixed: { diet?: string, allergens: string[], budget: number } };
/** The open question, with the search it is about and the limits it was asked under. until is set once, when it is offered, and never moved. */
export type OpenTradeoff = { name: string, query: Args, subject: string, choices: Choice[], under: string, until: string };
/** How long an offer can be taken. Everything it rests on is looked up again anyway before a limit moves. */
export const offerMinutes = 15;
export const isOpen = (offer: { until?: string }, now: Date) => Date.parse(offer.until ?? '') > now.getTime();

type Args = Record<string, any>;
type State = Pick<ConversationState, 'restrictions' | 'wishes'>;
type Found = { items: Dish[], near: Dish[] };
export type Probe = (query: Args) => Promise<Found>;

const paise = (n: number) => Math.round(n * 100);
const order: Limit[] = ['price', 'time', 'rating', 'spice'];
const fields: Record<Limit, string[]> = { price: ['max_price'], time: ['max_eta_minutes'], rating: ['min_rating'], spice: ['min_spice', 'max_spice'] };
export const without = (query: Args, ...limits: Limit[]) => Object.fromEntries(Object.entries(query).filter(([key]) => !limits.some(l => fields[l].includes(key))));

/** The limits a choice was offered under. If any of them moved since, the offer no longer says what a person would get. */
export const standing = ({ restrictions: { allergens, diet, cap, each }, wishes }: State, saved: { diet: string, allergens: string[], budget: number, city: string }) =>
  JSON.stringify([[...allergens].sort(), diet ?? '', cap ?? '', each ?? '', wishes?.minutes ?? '', wishes?.rating ?? '', wishes?.price ?? '', wishes?.diet ?? '', saved.diet, [...saved.allergens].sort(), saved.budget, saved.city]);

/** Every limit of the search this dish breaks, and by how much. */
export function changes(d: Dish, query: Args, { restrictions: { cap, each, unclear }, wishes }: State): Change[] {
  const out: Change[] = [];
  const most = Math.min(query.max_price ?? Infinity, (cap ?? Infinity) / 100, (each ?? Infinity) / 100);
  if (paise(d.price) > paise(most)) {
    const whole = cap !== undefined && paise(d.price) > cap, single = each !== undefined && paise(d.price) > each;
    // "Under 200" is kept as 199.99. The difference is to the amount the person said.
    const said = paise(most) % 100 === 99 ? Math.round(most) : most;
    out.push({ limit: 'price', kind: whole || single ? 'order' : 'taste', from: most, to: d.price, by: +(d.price - said).toFixed(2),
      ...(whole && !single && !unclear ? { scope: 'order' as const } : single && !whole ? { scope: 'dish' as const } : {}) });
  }
  if (d.minutes !== undefined && d.minutes > (query.max_eta_minutes ?? Infinity)) out.push({ limit: 'time', kind: wishes?.minutes === undefined ? 'taste' : 'order', from: query.max_eta_minutes, to: d.minutes, by: d.minutes - query.max_eta_minutes });
  if (d.restaurant_rating !== undefined && d.restaurant_rating < (query.min_rating ?? 0)) out.push({ limit: 'rating', kind: wishes?.rating === undefined ? 'taste' : 'order', from: query.min_rating, to: d.restaurant_rating, by: +(query.min_rating - d.restaurant_rating).toFixed(1) });
  const bound = d.spice < (query.min_spice ?? 0) ? query.min_spice : d.spice > (query.max_spice ?? 5) ? query.max_spice : undefined;
  if (bound !== undefined) out.push({ limit: 'spice', kind: 'taste', from: bound, to: d.spice, by: Math.abs(bound - d.spice) });
  return out;
}

/** The smallest step away from the limits for each way out: one limit at a time, and two only when no single one is enough. */
export async function weigh(near: Dish[], query: Args, state: State, probe: Probe): Promise<Omit<Choice, 'id' | 'say'>[]> {
  const found = near.map(dish => ({ dish, changes: changes(dish, query, state) }));
  const look = async (...limits: Limit[]) => {
    const { items, near } = await probe(without(query, ...limits));
    found.push(...[...items, ...near].map(dish => ({ dish, changes: changes(dish, query, state) })));
  };
  const has = (limit: Limit) => limit === 'price' ? query.max_price !== undefined || state.restrictions.cap !== undefined || state.restrictions.each !== undefined : fields[limit].some(key => query[key] !== undefined);
  // Price and time are answered by the search that failed. It names the cheapest and the quickest dish beyond them.
  for (const limit of ['rating', 'spice'] as const) if (has(limit)) await look(limit);
  if (!found.some(f => f.changes.length === 1)) {
    if (has('price') && has('time')) await look('time');
    if (has('rating') && has('spice')) await look('rating', 'spice');
  }
  const fewest = Math.min(...found.map(f => f.changes.length || Infinity));
  if (fewest > 2) return [];
  const key = (f: { changes: Change[] }) => f.changes.map(c => c.limit).join();
  const best = new Map<string, Omit<Choice, 'id' | 'say'>>();
  // Steps in the order of the limits, then the price, so equal steps always give the same dish.
  const closer = (a: Omit<Choice, 'id' | 'say'>, b: Omit<Choice, 'id' | 'say'>) => a.changes.map((c, i) => c.by - b.changes[i]!.by).find(n => n) || a.dish.price - b.dish.price || (a.dish.minutes ?? 0) - (b.dish.minutes ?? 0) || a.dish.id.localeCompare(b.dish.id);
  for (const f of found) if (f.changes.length === fewest && (!best.has(key(f)) || closer(f, best.get(key(f))!) < 0)) best.set(key(f), f);
  const at = (f: { changes: Change[] }) => f.changes.reduce((n, c) => n * 10 + order.indexOf(c.limit), 0);
  return [...best.values()].sort((a, b) => at(a) - at(b)).slice(0, 4);
}

/** The search as it would be after a choice. */
export function relaxed(query: Args, list: Change[]) {
  const out: Args = { ...query };
  for (const { limit, from, to } of list) {
    if (limit === 'price') out.max_price = to;
    if (limit === 'time') out.max_eta_minutes = to;
    if (limit === 'rating') out.min_rating = to;
    if (limit === 'spice') out[to < from ? 'min_spice' : 'max_spice'] = to;
  }
  return out;
}

const letter = /^(?:(?:i(?:ll| will)?|please|okay|ok|haan|yes|choose|pick|take|go with|want|add|order|get|give me|the|option|choice) )*([a-d])(?: (?:please|hi|wala|wali|one|option|chahiye|theek hai|sahi hai|chalega|chalegi|karo|kar do|kardo|lelo|le lo|de do|add|order|it|daal do|daalo))*$/;
/** The letter of a choice, when the whole message is one. */
export const lettered = (message: string) => letter.exec(clean(message))?.[1]?.toUpperCase();
/** More than one letter and nothing else. It names no single choice. */
export const undecided = (message: string) => /^(?:either )?[a-d](?: (?:or|ya|and|aur) (?:maybe )?[a-d])+$/.test(clean(message));
/** The one choice the message names. A yes, a number or a wish in other words is not one. */
export const picked = (message: string, choices: Choice[]) => choices.find(c => clean(c.say) === clean(message)) ?? choices.find(c => c.id === lettered(message));

const gone: [Limit & ('time' | 'rating'), RegExp][] = [['time', /^(?:no time limit|no rush|no hurry|any time is fine|time (?:ki )?limit hata (?:do|dijiye)|(?:koi )?jaldi nahi(?: hai)?|time koi bhi chalega|time ki (?:koi )?(?:chinta|dikkat|limit) nahi(?: hai)?)$/], ['rating', /^(?:no rating limit|any rating|any rating is fine|rating (?:ki )?limit hata (?:do|dijiye)|rating koi bhi chaleg[ai]|rating se (?:koi )?(?:farak|fark) nahi padta|rating ki (?:koi )?(?:chinta|limit) nahi(?: hai)?)$/]];
/** The whole message takes back a time or a rating limit. */
export const takesBack = (message: string) => gone.find(([, words]) => words.test(clean(message)))?.[0];
