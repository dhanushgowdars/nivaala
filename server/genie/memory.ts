import { and, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { includesWords, words } from '../commerce/text.js';
import { foodName } from '../commerce/search.js';
import { orderItems, orders, preferenceMemory, restaurants } from '../db/schema.js';
import { deliveredAfter } from '../orders/service.js';
import { varied } from './craving.js';
import type { Dish } from './types.js';
import { clean } from './understand.js';

// What a person's own delivered orders say about their taste. It is worked out from the orders each time and never stored, so it
// cannot disagree with them. Stored are only the person's two decisions: on or off, and the moment from which orders count.
// It has one effect: among dishes that a search already allows, it moves some up. It is no limit, and hides, adds and orders nothing.

/** Newest delivered orders that count, and how many must agree. One order is an event, not a preference. */
const span = 20, least = 2;
export type Past = { cuisine?: string, dishes: { name: string, spice: number }[] };
export type Learned = {
  /** Delivered orders that were looked at. */
  orders: number,
  cuisines: { name: string, orders: number }[], spice?: { level: 'spicy' | 'mild', orders: number }, dishes: { name: string, orders: number }[]
};
export type Memory = Learned & { enabled: boolean, since: Date | null };

const nothing = (): Learned => ({ orders: 0, cuisines: [], dishes: [] });
const often = (names: string[]) => {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, orders]) => ({ name, orders })).filter(x => x.orders >= least).sort((a, b) => b.orders - a.orders);
};

/** Newest first. Every order counts once, so ten plates for a party weigh no more than one lunch. */
export function derive(all: Past[]): Learned {
  const past = all.slice(0, span);
  // A dessert is never hot, which says nothing about how someone likes a curry.
  const heat = past.filter(o => o.cuisine !== 'Desserts' && o.dishes.length).map(o => o.dishes.reduce((sum, d) => sum + d.spice, 0) / o.dishes.length);
  const spicy = heat.filter(h => h >= 3).length, mild = heat.filter(h => h <= 2).length;
  const [level, held] = spicy >= mild ? ['spicy', spicy] as const : ['mild', mild] as const;
  return { orders: past.length,
    cuisines: often(past.flatMap(o => o.cuisine ?? [])).filter(c => c.orders * 3 >= past.length).slice(0, 2),
    ...(held >= least && held * 3 >= heat.length * 2 ? { spice: { level, orders: held } } : {}),
    dishes: often(past.flatMap(o => [...new Set(o.dishes.map(d => foodName(d.name)))])).slice(0, 3) };
}
export const knows = (l: Learned) => !!(l.cuisines.length || l.spice || l.dishes.length);

/** The memory of several people at once, each worked out from their own orders only. A group plan asks for up to twelve, and always in three queries. */
export async function memories(db: NodePgDatabase, users: string[]): Promise<Map<string, Memory>> {
  const rows = new Map((await db.select().from(preferenceMemory).where(inArray(preferenceMemory.userId, users))).map(r => [r.userId, r]));
  // Switched off, the orders are not even read.
  const on = users.filter(id => rows.get(id)?.enabled ?? true);
  // An order is delivered when its time has passed and nobody cancelled it, whether or not someone looked at it since.
  const newest = db.$with('newest').as(db.select({ id: orders.id, user: orders.userId, cuisine: restaurants.cuisine,
    place: sql<number>`(row_number() over (partition by ${orders.userId} order by ${orders.placed} desc, ${orders.id} desc))::int`.as('place') }).from(orders)
    .leftJoin(preferenceMemory, eq(preferenceMemory.userId, orders.userId)).leftJoin(restaurants, sql`${restaurants.id} = ${orders.summary} -> 'restaurant' ->> 'id'`)
    // What friends chose together says little about this person.
    .where(and(inArray(orders.userId, on), isNull(orders.cancelled), isNull(orders.groupId), sql`${orders.placed} + make_interval(secs => ${deliveredAfter}) <= clock_timestamp()`,
      sql`${orders.placed} > coalesce(${preferenceMemory.since}, '-infinity'::timestamptz)`)));
  const past = on.length ? await db.with(newest).select().from(newest).where(lte(newest.place, span)).orderBy(newest.user, newest.place) : [];
  const lines = past.length ? await db.select({ order: orderItems.orderId, detail: orderItems.detail }).from(orderItems).where(inArray(orderItems.orderId, past.map(o => o.id))) : [];
  return new Map(users.map(id => {
    const setting = { enabled: rows.get(id)?.enabled ?? true, since: rows.get(id)?.since ?? null };
    if (!setting.enabled) return [id, { ...setting, ...nothing() }];
    return [id, { ...setting, ...derive(past.filter(o => o.user === id).map(o => ({ cuisine: o.cuisine ?? undefined,
      dishes: lines.filter(l => l.order === o.id).map(({ detail }) => ({ name: detail.name, spice: detail.spice_level })) }))) }];
  }));
}

export function memoryService(db: NodePgDatabase, userId: string) {
  const mine = eq(preferenceMemory.userId, userId);
  const save = (data: { enabled?: boolean, since?: any }) => db.insert(preferenceMemory).values({ userId, ...data })
    .onConflictDoUpdate({ target: preferenceMemory.userId, set: { ...data, updatedAt: sql`now()` } });
  const read = async (): Promise<Memory> => (await memories(db, [userId])).get(userId)!;
  return {
    read,
    async enable(enabled: boolean) { await save({ enabled }); return read(); },
    /** Orders placed until now never count again. The orders themselves stay in the history. */
    async reset() { await save({ since: sql`clock_timestamp()` }); return read(); }
  };
}

const fresh = / (?:(?:something|anything|somewhere) (?:new|different|else)|different|alag|naya|nay[ai]|not (?:my|the) usual|surprise|never (?:had|tried)|(?:ignore|forget|without|not like|dont use) (?:my )?(?:past|previous|old|earlier|usual|last|history|taste|preferences?|memory)|puran[aei] (?:orders?|pasand) (?:mat|chhod\w*|bhool\w*|ignore)|(?:roz|hamesha) wal[aei] nahi) /;
const feel = / (?:spic\w*|mild\w*|hot|chill?i\w*|bland|teekh\w*|tikh\w*|mirch\w*|light|halk[aei]|heavy|health\w*|sweet\w*|meeth[aei]|mithai|desserts?|plain|sad[aei]|stomach|pet|fever|bukhar|sick|bimar) /;

export type Signals = Pick<Learned, 'cuisines' | 'spice' | 'dishes'>;
/** What of the memory may count for this search. Whatever the person says now replaces what they usually do. */
/** Food from several kitchens is about where it comes from. It asks for nothing new. */
const apart = / (?:(?:two|three|2|3|several|multiple) (?:different |separate )?|different |separate |alag alag |do alag )(?:kitchens|restaurants|places|shops)(?: se)? | alag alag (?:kitchen|restaurant|jagah|dukaan\w*)(?: se)? /g;
export function signals(l: Learned, query: Record<string, any>, message: string): Signals | undefined {
  const text = ` ${clean(message)} `.replace(apart, ' ');
  if (fresh.test(text) || query.mode && query.mode !== 'best_match' || query.restaurant || query.restaurant_id) return;
  const heat = ['spice', 'min_spice', 'max_spice'].some(key => query[key] !== undefined) || feel.test(text);
  const use: Signals = { cuisines: query.cuisine || query.category ? [] : l.cuisines, ...(l.spice && !heat ? { spice: l.spice } : {}),
    dishes: l.dishes.filter(d => !query.dish || includesWords(d.name, words(query.dish))) };
  return use.cuisines.length || use.spice || use.dishes.length ? use : undefined;
}

export type Why = { cuisine?: string, spice?: 'spicy' | 'mild', dish?: string };
export const matching = (d: Dish, use: Signals): Why => {
  const cuisine = use.cuisines.find(c => c.name === d.cuisine)?.name, dish = use.dishes.find(x => x.name.toLowerCase() === foodName(d.name).toLowerCase())?.name;
  // As when learning: a dessert that is not hot is no sign of mild food.
  const spice = use.spice && d.cuisine !== 'Desserts' && (use.spice.level === 'spicy' ? d.spice >= 3 : d.spice <= 2) ? use.spice.level : undefined;
  return { ...(cuisine ? { cuisine } : {}), ...(spice ? { spice } : {}), ...(dish ? { dish } : {}) };
};
/** In the points of best_match, where ten are one star. All three together are less than a star and a half of ten, so a clearly better kitchen stays ahead. */
export const points = (w: Why) => (w.cuisine ? 6 : 0) + (w.spice ? 3 : 0) + (w.dish ? 5 : 0);

/** The order of best_match with extra points, with other kinds of food and other kitchens before the same again. */
function ranked(pool: Dish[], extra: (d: Dish) => number, limit: number, first?: (d: Dish) => boolean) {
  const score = (d: Dish) => Math.round(10 * ((d.rating ?? 0) + (d.restaurant_rating ?? 0))) + extra(d);
  const all = [...pool].sort((a, b) => score(b) - score(a) || (b.restaurant_rating ?? 0) - (a.restaurant_rating ?? 0) || (a.minutes ?? 0) - (b.minutes ?? 0) || a.price - b.price || a.id.localeCompare(b.id));
  // Food for the meal that was named fills the list. Anything else only joins when there is too little of it.
  const own = first ? varied(all.filter(first), limit, false, true) : [];
  return own.length > 2 ? own : [...own, ...varied(all.filter(d => !own.some(o => o.restaurant_id === d.restaurant_id || foodName(o.name) === foodName(d.name))), limit - own.length, false)];
}
/** The best of `pool` with that weight, and which of them are higher than in `usual`, the order without it. */
export function favour(usual: Dish[], pool: Dish[], use: Signals, limit: number) {
  const dishes = ranked(pool, d => points(matching(d, use)), limit);
  const raised = new Map<string, Why>();
  dishes.forEach((d, i) => { const before = usual.findIndex(u => u.id === d.id), why = matching(d, use); if (points(why) && (before < 0 || i < before)) raised.set(d.id, why); });
  return raised.size ? { dishes, raised } : undefined;
}

/** The time of day on top of that. `before` is the list without it, so a dish counts as moved by the time only when nothing else explains its place. */
export function timely(before: Dish[], pool: Dish[], use: Signals | undefined, fits: (d: Dish) => boolean, weight: number, limit: number,
  /** What counts besides, for the weather on top of the time: its points, and what comes first in any case. */ also?: { extra: (d: Dish) => number, first?: (d: Dish) => boolean }) {
  const dishes = ranked(pool, d => (use ? points(matching(d, use)) : 0) + (fits(d) ? weight : 0) + (also?.extra(d) ?? 0), limit, also?.first ?? (weight > 20 ? fits : undefined));
  const raised = dishes.filter((d, i) => { const was = before.findIndex(b => b.id === d.id); return fits(d) && (was < 0 || i < was); }).map(d => d.id);
  return raised.length ? { dishes, raised } : undefined;
}

/** "What do you remember about me?" and "forget my taste". Only a question gets an answer here. Switching off and clearing stay on the profile page. */
export function aboutMemory(message: string): 'show' | 'change' | undefined {
  const text = ` ${clean(message)} `;
  const taste = '(?:taste|tastes|preferences?|preference memory|food memory|food habits?|pasand)';
  if (new RegExp(` (?:forget|delete|clear|reset|erase|wipe|remove|disable|turn off|switch off|stop) (?:\\w+ ){0,4}?(?:my ${taste}|preference memory|your memory|what you (?:\\w+ )?(?:know|knew|learne?d|learnt|remember\\w*)|(?:learning|remembering) (?:\\w+ )?(?:me|my)) | (?:meri|mera|puran[aei]) (?:pasand|taste|preferences?) (?:ko )?(?:bhool|bhul|hata|delete|reset|yaad (?:mat|na)|mat yaad)`).test(text)) return 'change';
  if (new RegExp([` what (?:do|did|have|all do) you (?:know|remember|learne?d?|learnt|have) (?:\\w+ ){0,3}?(?:about|of|on|from) (?:me|my (?:${taste}|orders|past orders|order history)) $`, ` (?:show|see|tell)(?: me)? (?:my ${taste}|what you (?:know|remember|have learned|learned) about me) $`,
    ' what (?:do i|food do i|dish do i) (?:usually|normally|often|like|always) (?:to )?(?:order|eat|have|get|like)? ?$', ` (?:what is|whats|what are) my (?:usual|usual orders?|${taste}) $`,
    ' (?:mere|mujhe|meri|mera) (?:\\w+ ){0,3}?(?:kya pasand hai|baare (?:mein|me) kya (?:\\w+ ){0,2}?(?:jaante|jante|pata|yaad)\\w*|usual kya hai|pasand kya hai) ',
    ' (?:main|mai) (?:aksar|usually|hamesha|zyadatar) kya (?:mang\\w*|order|khat\\w*|leta|leti) '].join('|')).test(text)) return 'show';
  return undefined;
}
