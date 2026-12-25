import { createHash, randomBytes } from 'node:crypto';
import { and, count, desc, eq, getTableColumns, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { z } from 'zod';
import { assess } from '../commerce/cart.js';
import { paise } from '../commerce/input.js';
import { readLimits } from '../commerce/limits.js';
import { most } from '../commerce/refusals.js';
import { available, compatible, estimate } from '../commerce/search.js';
import { cartItems, carts, dishes, groupItems, groupOrders, groupPeople, orders, profiles, restaurants, users } from '../db/schema.js';
import { localHour, mealAt } from '../genie/daytime.js';
import { choose, combine, reasons, type MealAsk } from '../genie/meals.js';
import { replies } from '../genie/replies.js';
import type { Dish } from '../genie/types.js';
import { timeline } from '../orders/service.js';
import type * as input from './input.js';
import { eaters, everyone, readParty, shares, together, type Chosen, type Party } from './party.js';

// Group orders (8E.4). Friends choose, the host decides. Nothing here places an order: a locked group is copied into the host's cart in one
// transaction, and the checkout that every order goes through asks for the host's approval as always. Nobody pays through Nivaala, so what
// each person's food costs is only a sum to settle among friends.
export const limits = { people: 12, groups: 5 };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const rupees = (n: number) => n / 100;
const until = (hours: number) => new Date(Date.now() + hours * 3600_000);
const refuse = (code: string, error: string, details?: Record<string, unknown>) => ({ code, error, ...(details ? { details } : {}) });
const missing = () => refuse('not_found', 'Group not found');
const hostOnly = () => refuse('host_only', 'Only the host of this group can do that.');
const closed = (status: string) => refuse('group_closed', status === 'locked' ? 'The host has locked this group. Nothing changed.' : status === 'ordered' ? 'This group has already ordered. Nothing changed.' : 'This group was cancelled. Nothing changed.');
/** One answer for a link that is wrong, old, withdrawn or for a group that takes nobody any more, so trying links teaches nothing. */
const noInvitation = () => refuse('invitation_invalid', 'This invitation does not work. It may have expired or been withdrawn. Ask your host for a new link.');

type Tx = NodePgDatabase;
type Product = { dish: typeof dishes.$inferSelect, restaurant: Omit<typeof restaurants.$inferSelect, 'description'> };
const { description: _, ...kitchen } = getTableColumns(restaurants);

export function groupService(db: Tx, userId: string) {
  const products = async (tx: Tx, ids: string[], lock = false) => {
    if (!ids.length) return new Map<string, Product>();
    const wanted = tx.select({ dish: dishes, restaurant: kitchen }).from(dishes).innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id)).where(inArray(dishes.id, ids)).orderBy(dishes.id);
    return new Map((await (lock ? wanted.for('share') : wanted)).map(p => [p.dish.id, p]));
  };
  const profileOf = async (tx: Tx, id: string, lock = false) => {
    const wanted = tx.select().from(profiles).where(eq(profiles.userId, id));
    return (await (lock ? wanted.for('update') : wanted))[0]!;
  };
  /** The same judgement that checkout makes, on what the group holds or would hold. */
  const judge = async (tx: Tx, party: Party, all: Map<string, Product>) =>
    assess(together(party.chosen), all, await profileOf(tx, party.group.hostId), null, party.group.version, await readLimits(tx, party.group.hostId), party);
  const mine = (party?: Party) => party?.people.find(p => p.userId === userId);

  /** The group for one member. Diet, allergens and money of the others are not in it: only what shared food has to fit, without names. */
  async function show(tx: Tx, party: Party) {
    const { group, people, chosen } = party, me = mine(party)!;
    const all = await products(tx, [...new Set(chosen.map(c => c.dish))]);
    const state = await judge(tx, party, all), parts = shares(party, id => all.get(id)!.dish.price_paise);
    const [place] = await tx.select(kitchen).from(restaurants).where(eq(restaurants.id, group.restaurantId));
    const [own] = await tx.select().from(groupPeople).where(eq(groupPeople.id, me.id));
    const saved = await profileOf(tx, userId);
    const [order] = group.status === 'ordered' ? await tx.select().from(orders).where(eq(orders.groupId, group.id)) : [];
    const [cart] = me.host ? await tx.select({ id: carts.userId }).from(carts).where(eq(carts.groupId, group.id)) : [];
    // Once ordered, limits are history, and a later change of a profile says nothing about the food that was approved.
    const checking = group.status === 'open' || group.status === 'locked';
    const line = (c: Chosen) => { const d = all.get(c.dish)!.dish; return { dish_id: d.id, name: d.name, quantity: c.quantity, unit_price: rupees(d.price_paise), line_total: rupees(d.price_paise * c.quantity),
      veg_type: d.veg_type, spice_level: d.spice_level, allergens: d.allergens }; };
    const wrong = (dish: string) => checking ? state.items.find(i => i.dish_id === dish)!.conflicts : [];
    const over = (id: string) => checking && parts.get(id)!.total > people.find(p => p.id === id)!.budget;
    return {
      id: group.id, title: group.title, status: group.status, version: group.version, city: group.city, host: me.host, me: me.id,
      restaurant: { id: place!.id, name: place!.name, cuisine: place!.cuisine, rating: place!.rating, is_open: place!.is_open },
      budget: rupees(group.budgetPaise), limit: state.budget, total: state.total, remaining: state.remaining,
      valid: !checking || state.valid, conflicts: checking ? state.conflicts : [], additional_approval_required: state.additional_approval_required,
      /** What food for the table has to fit. */ table: everyone(people),
      people: people.map((p, i) => ({ id: p.id, name: p.name ?? (p.host ? 'Host' : `Guest ${i}`), host: p.host, items: chosen.filter(c => !c.shared && c.person === p.id).map(line),
        own: rupees(parts.get(p.id)!.own), shared: rupees(parts.get(p.id)!.shared), total: rupees(parts.get(p.id)!.total),
        // That something has to change, and not whose diet, allergy or money it is about.
        attention: over(p.id) || chosen.some(c => !c.shared && c.person === p.id && wrong(c.dish).length > 0) })),
      shared: chosen.filter(c => c.shared).map(c => ({ ...line(c), conflicts: wrong(c.dish) })),
      mine: { name: me.name, diet: me.diet, allergens: me.allergens, budget: rupees(me.budget), remaining: rupees(me.budget - parts.get(me.id)!.total), over: over(me.id),
        conflicts: Object.fromEntries(chosen.filter(c => !c.shared && c.person === me.id && wrong(c.dish).length).map(c => [c.dish, wrong(c.dish)])),
        saved: { diet: saved.diet, allergens: saved.allergens, budget: rupees(saved.budgetPaise) },
        extra: { diet: own!.diet, allergens: own!.allergens, budget: own!.budgetPaise === null ? null : rupees(own!.budgetPaise) } },
      ...(me.host ? { invitation: group.inviteExpires && +group.inviteExpires > Date.now() ? { expires_at: group.inviteExpires } : null, in_cart: !!cart } : {}),
      ...(order ? { order: { status: timeline(order.placed, order.cancelled ?? new Date(), order.cancelled).status, placed_at: order.placed, ...(me.host ? { order_id: order.id } : {}) } } : {})
    };
  }
  /** Changes whenever the answer of `show` can have changed, and costs one small query. */
  async function stamp(tx: Tx, id: string) {
    const { rows: [row] } = await tx.execute(sql`select g.version, g.status, extract(epoch from g.invite_expires)::text as invited, g.invite_expires > now() as inviting, r.is_open,
      (select sum(p.revision)::text || ':' || coalesce(max(l.updated_at)::text, '') from group_people x join profiles p on p.user_id = x.user_id left join order_limits l on l.user_id = x.user_id where x.group_id = g.id and x.removed is null) as people,
      exists (select 1 from carts c where c.group_id = g.id) as in_cart, o.placed, o.cancelled
      from group_orders g join restaurants r on r.id = g.restaurant_id left join orders o on o.group_id = g.id
      where g.id = ${id} and exists (select 1 from group_people x where x.group_id = g.id and x.user_id = ${userId} and x.removed is null)`);
    if (!row) return;
    const { placed, cancelled, ...rest } = row as Record<string, any>;
    return hash(JSON.stringify([rest, placed && timeline(new Date(placed), cancelled ? new Date(cancelled) : new Date(), cancelled && new Date(cancelled)).status])).slice(0, 20);
  }
  const answer = async (tx: Tx, id: string) => ({ group: { ...await show(tx, (await readParty(tx, id))!), stamp: (await stamp(tx, id))! } });

  type Refusal = ReturnType<typeof refuse>;
  /** Runs one change under the lock of the group, so changes of several people happen one after the other. A refusal leaves everything as it was.
      asHost: the host's profile is locked first, in the order in which the cart does it. */
  function change(id: string, asHost: boolean, work: (tx: Tx, party: Party) => Promise<Refusal | { data?: object } | void>) {
    return db.transaction(async tx => {
      const profile = asHost ? await profileOf(tx, userId, true) : undefined;
      const party = await readParty(tx, id, true);
      if (!party || !mine(party)) return missing();
      if (asHost && (!profile || party.group.hostId !== userId)) return hostOnly();
      const done = await work(tx, party);
      if (done && 'error' in done) return { ...done, ...await answer(tx, id) };
      return { ...done?.data, ...await answer(tx, id) };
    });
  }
  const bump = (tx: Tx, id: string, more: Partial<typeof groupOrders.$inferInsert> = {}) => tx.update(groupOrders).set({ ...more, version: sql`${groupOrders.version} + 1` as any, updatedAt: new Date() }).where(eq(groupOrders.id, id));
  /** Takes a group's food out of the host's cart again. A cart that holds something else is not touched. */
  const uncart = async (tx: Tx, id: string) => {
    const [held] = await tx.update(carts).set({ groupId: null, cap: null, version: sql`${carts.version} + 1`, updatedAt: new Date() }).where(and(eq(carts.userId, userId), eq(carts.groupId, id))).returning({ id: carts.userId });
    if (held) await tx.delete(cartItems).where(eq(cartItems.userId, userId));
  };
  const stale = (version: number) => refuse('stale_version', `The group changed since you looked at it. It is now at version ${version}. Check it again.`, { version });
  const link = () => { const secret = randomBytes(32).toString('base64url'); return { secret, digest: hash(secret) }; };

  const active = and(eq(groupOrders.status, 'open'), gt(groupOrders.inviteExpires, sql`now()`));
  return {
    async create({ title, restaurant_id, city, budget, name, hours }: z.output<typeof input.create>) {
      return db.transaction(async tx => {
        const profile = await profileOf(tx, userId, true);
        const [user] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId));
        if (!user?.email) return refuse('account_needed', 'The host of a group needs an account. Your visit, your order and your limits are kept when you create one.');
        const [place] = await tx.select(kitchen).from(restaurants).where(eq(restaurants.id, restaurant_id));
        if (!place) return refuse('not_found', 'Restaurant not found');
        if (city !== profile.city) return refuse('wrong_city', `The food goes to the host, and your saved delivery city is ${profile.city}. Change it in your profile first.`, { city: profile.city });
        if (place.city !== city) return refuse('wrong_city', `This kitchen is in ${place.city} and cannot deliver in ${city}.`, { city: place.city });
        if (!available(place)) return refuse('closed', 'This kitchen is closed now. Choose another one.');
        // No order may cost more than its owner's saved budget, and only the owner raises that, in the profile.
        if (paise(budget) > profile.budgetPaise) return refuse('over_saved_budget', `Your saved limit for one order is INR ${rupees(profile.budgetPaise)}, and it applies to a group too. Raise it in your profile first, or choose less.`, { limit: rupees(profile.budgetPaise) });
        const [{ held }] = await tx.select({ held: count() }).from(groupOrders).where(and(eq(groupOrders.hostId, userId), inArray(groupOrders.status, ['open', 'locked']))) as [{ held: number }];
        if (held >= limits.groups) return refuse('too_many_groups', `You already host ${limits.groups} groups. Cancel one first.`);
        const { secret, digest } = link();
        const [group] = await tx.insert(groupOrders).values({ hostId: userId, title, city, restaurantId: restaurant_id, budgetPaise: paise(budget), inviteDigest: digest, inviteExpires: until(hours) }).returning({ id: groupOrders.id });
        await tx.insert(groupPeople).values({ groupId: group!.id, userId, name, allergens: [] });
        return { invitation: secret, ...await answer(tx, group!.id) };
      });
    },
    async list() {
      const rows = await db.select({ id: groupOrders.id, title: groupOrders.title, status: groupOrders.status, restaurant: { id: restaurants.id, name: restaurants.name }, host: sql<boolean>`${groupOrders.hostId} = ${userId}`,
        people: sql<number>`(select count(*)::int from group_people x where x.group_id = ${groupOrders.id} and x.removed is null)`, updated_at: groupOrders.updatedAt })
        .from(groupPeople).innerJoin(groupOrders, eq(groupOrders.id, groupPeople.groupId)).innerJoin(restaurants, eq(restaurants.id, groupOrders.restaurantId))
        .where(and(eq(groupPeople.userId, userId), isNull(groupPeople.removed))).orderBy(desc(groupOrders.updatedAt)).limit(20);
      return { groups: rows };
    },
    /** since: the stamp of what the page shows. Undefined in `group` means that nothing changed. */
    async view(id: string, since?: string) {
      const now = await stamp(db, id);
      if (!now) return missing();
      if (since === now) return { group: undefined };
      return db.transaction(tx => answer(tx, id), { isolationLevel: 'repeatable read', accessMode: 'read only' });
    },

    /** The kitchen's menu for this person, and whole meals from the meal builder for them and for the table. */
    async menu(id: string, now = new Date()) {
      const party = await readParty(db, id), me = mine(party);
      if (!party || !me) return missing();
      const { group, people } = party;
      const rows = await db.select({ dish: dishes, restaurant: kitchen }).from(dishes).innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id)).where(eq(dishes.restaurant_id, group.restaurantId));
      const all = new Map<string, Product>(rows.map(p => [p.dish.id, p])), state = await judge(db, party, all), parts = shares(party, d => all.get(d)!.dish.price_paise);
      const spare = (p: Party['people'][number]) => p.budget - parts.get(p.id)!.total, left = Math.max(0, paise(state.remaining));
      const open = rows.filter(p => available(p.restaurant));
      const may = (p: Party['people'][number], { dish: d }: Product) => compatible(d, p.diet, p.allergens) && !(p.each !== undefined && d.price_paise > p.each);
      const plain = ({ dish: d, restaurant: r }: Product): Dish => { const eta = estimate(r, d.prep_minutes); return { id: d.id, name: d.name, restaurant_id: r.id, restaurant: r.name, price: rupees(d.price_paise), spice: d.spice_level, veg_type: d.veg_type,
        jain_friendly: d.jain_friendly, allergens: d.allergens, minutes: eta.minutes, prep: eta.prep_minutes, travel: eta.travel_minutes, rating: d.rating, cuisine: r.cuisine, restaurant_rating: r.rating }; };
      const say = replies('en').meal, hour = localHour(group.city, now), time = hour === undefined ? undefined : mealAt(hour);
      // shown: the amount the page may name. What the table can spend follows from somebody's own limit, which is nobody else's business.
      const meals = (fit: Product[], eating: number, most: number, shown = most) => {
        const ask: MealAsk = { people: eating, suits: ['meal'] };
        if (most <= 0) return [];
        const bounds = { limit: rupees(most), ...(time && time !== 'snacks' && time !== 'late' ? { now: time } : {}) };
        const list = choose(combine(fit.map(plain), ask, bounds), ask, bounds);
        return list.map(m => ({ ...m, limit: rupees(shown), left: +(rupees(shown) - m.total).toFixed(2), why: say.whys(reasons(m, list, ask)) }));
      };
      const fits = open.filter(p => may(me, p)), table = open.filter(p => people.every(x => may(x, p)));
      const ranked = [...fits].sort((a, b) => b.dish.rating - a.dish.rating || a.dish.price_paise - b.dish.price_paise || a.dish.id.localeCompare(b.dish.id));
      return { version: group.version, dishes: ranked.map(p => ({ ...plain(p), /** Fits everybody, so the host may put it on the table. */ table: table.includes(p) })), hidden: rows.length - fits.length,
        meals: { mine: meals(fits, 1, Math.min(left, spare(me))),
          // Everyone pays an equal part, so the person with the least left decides how much food for all may cost.
          table: me.host && people.length > 1 ? meals(table, people.length, Math.min(left, people.length * Math.min(...people.map(spare))), left) : [] } };
    },

    /** Joining twice changes nothing, so a repeated request is harmless. */
    async join({ invitation, name, diet, allergens, budget }: z.output<typeof input.join>) {
      return db.transaction(async tx => {
        const [group] = await tx.select({ id: groupOrders.id }).from(groupOrders).where(and(eq(groupOrders.inviteDigest, hash(invitation)), active)).for('update');
        if (!group) return noInvitation();
        const [was] = await tx.select().from(groupPeople).where(and(eq(groupPeople.groupId, group.id), eq(groupPeople.userId, userId)));
        if (was?.removed) return noInvitation();
        if (was) return answer(tx, group.id);
        const [{ held }] = await tx.select({ held: count() }).from(groupPeople).where(and(eq(groupPeople.groupId, group.id), isNull(groupPeople.removed))) as [{ held: number }];
        if (held >= limits.people) return refuse('group_full', `This group already has ${limits.people} people.`);
        await tx.insert(groupPeople).values({ groupId: group.id, userId, name, diet, allergens, budgetPaise: budget === null ? null : paise(budget) });
        await bump(tx, group.id);
        return answer(tx, group.id);
      });
    },
    me: (id: string, { name, diet, allergens, budget }: z.output<typeof input.me>) => change(id, false, async (tx, party) => {
      if (party.group.status !== 'open') return closed(party.group.status);
      await tx.update(groupPeople).set({ name, diet, allergens, budgetPaise: budget == null ? budget : paise(budget) }).where(eq(groupPeople.id, mine(party)!.id));
      await bump(tx, id);
    }),

    edit: (id: string, edit: z.output<typeof input.edit>) => change(id, false, async (tx, party) => {
      const { group, chosen } = party, me = mine(party)!, shared = edit.shared;
      if (group.status !== 'open') return closed(group.status);
      // Food for the table spends everybody's money, so only the host puts it there.
      if (shared && !me.host) return refuse('host_only', 'Only the host adds food for everyone.');
      const own = (c: Chosen) => c.person === me.id && c.shared === shared, next = new Map(chosen.filter(own).map(c => [c.dish, c.quantity]));
      const touched = edit.operation === 'add' ? edit.items.map(i => i.dish_id) : [edit.dish_id], before = new Map(next);
      const all = await products(tx, [...new Set([...chosen.map(c => c.dish), ...touched])], true);
      if (edit.operation === 'add') for (const i of edit.items) {
        const found = all.get(i.dish_id);
        if (!found || found.restaurant.id !== group.restaurantId) return refuse('restaurant_conflict', 'One order comes from one kitchen, and this dish is not on the menu of this group’s kitchen.', { restaurant_id: group.restaurantId });
        if (found.dish.price_paise !== paise(i.expected_price)) return refuse('changed_price', `${found.dish.id} now costs INR ${rupees(found.dish.price_paise)}. Look at the new price first.`, { dish_id: found.dish.id, unit_price: rupees(found.dish.price_paise) });
        next.set(i.dish_id, (next.get(i.dish_id) ?? 0) + i.quantity);
      } else {
        if (!next.has(edit.dish_id)) return refuse('missing_line', 'You have not chosen this dish.');
        if (edit.operation === 'set') next.set(edit.dish_id, edit.quantity); else next.delete(edit.dish_id);
      }
      const after: Party = { ...party, chosen: [...chosen.filter(c => !own(c)), ...[...next].map(([dish, quantity]) => ({ person: me.id, dish, shared, quantity }))] };
      // Taking food away is always possible. More food has to fit, whatever else in the group still waits to be put right.
      if ([...next].some(([dish, n]) => n > (before.get(dish) ?? 0))) {
        if ([...next.values()].some(n => n > most)) return refuse('quantity_limit', `A dish can be ordered 1 to ${most} times.`);
        const now = await judge(tx, after, all), was = await judge(tx, party, all);
        const code = now.items.filter(i => touched.includes(i.dish_id)).flatMap(i => i.conflicts)[0];
        if (code) return refuse(code, ({ closed: 'This kitchen is closed now.', wrong_city: `This kitchen cannot deliver to the host in ${group.city}.`, quantity_limit: `One order holds at most ${most} of a dish.`,
          dish_limit: 'This dish costs more than a limit for one dish that somebody it is for has set.' } as Record<string, string>)[code]
          ?? (shared || eaters(after, touched[0]!).length > 1 ? 'This dish does not fit what everybody it is for can eat.' : code === 'diet' ? 'This dish does not fit your diet.' : 'This dish lists something you avoid.'));
        if (now.total > now.budget && now.total > was.total) return refuse('budget_exceeded', `That would make INR ${now.total}, INR ${now.excess} over the group’s limit of INR ${now.budget}.`, { limit: now.budget, total: now.total, excess: now.excess, remaining: was.remaining });
        const parts = shares(after, d => all.get(d)!.dish.price_paise), old = shares(party, d => all.get(d)!.dish.price_paise);
        const short = party.people.filter(p => parts.get(p.id)!.total > p.budget && parts.get(p.id)!.total > old.get(p.id)!.total);
        if (short.some(p => p.id === me.id)) return refuse('personal_budget', `Your part would be INR ${rupees(parts.get(me.id)!.total)}, over your own limit of INR ${rupees(me.budget)}.`, { limit: rupees(me.budget), total: rupees(parts.get(me.id)!.total), remaining: rupees(me.budget - old.get(me.id)!.total) });
        if (short.length) return refuse('personal_budget', 'Somebody’s part would go over their own limit. Choose less for everyone.');
      }
      if (next.size === before.size && [...next].every(([d, n]) => before.get(d) === n)) return;
      await tx.delete(groupItems).where(and(eq(groupItems.personId, me.id), eq(groupItems.shared, shared)));
      if (next.size) await tx.insert(groupItems).values([...next].map(([dishId, quantity]) => ({ personId: me.id, dishId, shared, quantity })));
      await bump(tx, id);
    }),

    /** Leaving takes the person's food along. The host cancels the group instead. */
    leave: (id: string) => db.transaction(async tx => {
      const party = await readParty(tx, id, true), me = mine(party);
      if (!party || !me) return missing();
      if (me.host) return refuse('host_stays', 'The host cannot leave. Cancel the group instead.');
      if (party.group.status === 'locked') return closed('locked');
      // After an order the row only decides who may still look at it.
      await tx.delete(groupPeople).where(eq(groupPeople.id, me.id));
      if (party.group.status === 'open') await bump(tx, id);
      return { left: true };
    }),
    remove: (id: string, person: string) => change(id, true, async (tx, party) => {
      if (party.group.status !== 'open') return closed(party.group.status);
      const other = party.people.find(p => p.id === person);
      if (!other || other.host) return refuse('not_found', 'This person is not in the group.');
      await tx.delete(groupItems).where(eq(groupItems.personId, other.id));
      await tx.update(groupPeople).set({ removed: new Date() }).where(eq(groupPeople.id, other.id));
      await bump(tx, id);
    }),
    /** A new link. The one before it stops working at once. */
    invite: (id: string, { hours }: z.output<typeof input.invite>) => change(id, true, async (tx, party) => {
      if (party.group.status !== 'open') return closed(party.group.status);
      const { secret, digest } = link();
      await tx.update(groupOrders).set({ inviteDigest: digest, inviteExpires: until(hours) }).where(eq(groupOrders.id, id));
      return { data: { invitation: secret } };
    }),
    revoke: (id: string) => change(id, true, async tx => { await tx.update(groupOrders).set({ inviteDigest: null, inviteExpires: null }).where(eq(groupOrders.id, id)); }),
    budget: (id: string, { budget }: z.output<typeof input.budget>) => change(id, true, async (tx, party) => {
      if (party.group.status !== 'open') return closed(party.group.status);
      const { budgetPaise } = await profileOf(tx, userId);
      if (paise(budget) > budgetPaise) return refuse('over_saved_budget', `Your saved limit for one order is INR ${rupees(budgetPaise)}, and it applies to a group too. Raise it in your profile first, or choose less.`, { limit: rupees(budgetPaise) });
      await bump(tx, id, { budgetPaise: paise(budget) });
    }),

    /** Ends choosing. Only what the host has just seen can be locked, and only when it fits everybody. */
    lock: (id: string, { expected_version }: z.output<typeof input.reviewed>) => change(id, true, async (tx, party) => {
      if (party.group.status !== 'open') return closed(party.group.status);
      if (party.group.version !== expected_version) return stale(party.group.version);
      const problem = await unfit(tx, party);
      if (problem) return problem;
      await bump(tx, id, { status: 'locked' });
    }),
    /** Opens it again. Its food leaves the host's cart in the same step, so an approval that was asked for no longer counts. */
    unlock: (id: string) => change(id, true, async (tx, party) => {
      if (party.group.status !== 'locked') return party.group.status === 'open' ? undefined : closed(party.group.status);
      await uncart(tx, id);
      await bump(tx, id, { status: 'open' });
    }),
    cancel: (id: string) => change(id, true, async (tx, party) => {
      if (party.group.status === 'cancelled') return;
      if (party.group.status === 'ordered') return closed('ordered');
      await uncart(tx, id);
      await bump(tx, id, { status: 'cancelled', inviteDigest: null, inviteExpires: null });
    }),
    /** Copies the locked group into the host's cart, whole or not at all. The usual preview and approvals follow there. A cart that holds
        something else is only given up when the host said so for exactly that cart. */
    checkout: (id: string, { expected_version, replace_cart }: z.output<typeof input.checkout>) => change(id, true, async (tx, party) => {
      if (party.group.status !== 'locked') return party.group.status === 'open' ? refuse('not_locked', 'Lock the group first, so nobody changes it while you check out.') : closed(party.group.status);
      if (party.group.version !== expected_version) return stale(party.group.version);
      const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId));
      if (cart?.groupId === id) return;
      const held = await tx.select().from(cartItems).where(eq(cartItems.userId, userId));
      if (held.length && replace_cart !== cart!.version) return refuse('cart_not_empty', 'Your own cart holds other food, and one order comes from one kitchen. Nothing changed. Say whether to give it up.', { version: cart!.version, dishes: held.reduce((n, i) => n + i.quantity, 0) });
      const problem = await unfit(tx, party);
      if (problem) return problem;
      const to = { version: (cart?.version ?? 0) + 1, cap: null, groupId: id, updatedAt: new Date() };
      await tx.insert(carts).values({ userId, ...to }).onConflictDoUpdate({ target: carts.userId, set: to });
      await tx.delete(cartItems).where(eq(cartItems.userId, userId));
      await tx.insert(cartItems).values([...together(party.chosen)].map(([dishId, quantity]) => ({ userId, dishId, quantity })));
    })
  };

  /** Why this food cannot be ordered as it is. */
  async function unfit(tx: Tx, party: Party) {
    if (!party.chosen.length) return refuse('empty_group', 'Nobody has chosen anything yet.');
    const state = await judge(tx, party, await products(tx, [...new Set(party.chosen.map(c => c.dish))], true));
    if (!state.valid) return refuse(state.conflicts[0]!, 'Something in this group has to change before it can be ordered. The page marks it.', { conflicts: state.conflicts });
  }
}

/** What a link shows before anybody joins: where the food comes from, and nothing about the people in it. */
export async function invited(db: Tx, invitation: string, userId?: string) {
  const [found] = await db.select({ id: groupOrders.id, title: groupOrders.title, city: groupOrders.city, expires_at: groupOrders.inviteExpires, restaurant: { id: restaurants.id, name: restaurants.name, cuisine: restaurants.cuisine } })
    .from(groupOrders).innerJoin(restaurants, eq(restaurants.id, groupOrders.restaurantId))
    .where(and(eq(groupOrders.inviteDigest, hash(invitation)), eq(groupOrders.status, 'open'), gt(groupOrders.inviteExpires, sql`now()`)));
  if (!found) return noInvitation();
  const { id, ...shown } = found;
  const [member] = userId ? await db.select({ id: groupPeople.id }).from(groupPeople).where(and(eq(groupPeople.groupId, id), eq(groupPeople.userId, userId), isNull(groupPeople.removed))) : [];
  return { invitation: { ...shown, ...(member ? { group_id: id } : {}) } };
}
