import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, count, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { z } from 'zod';
import { assess } from '../commerce/cart.js';
import { paise } from '../commerce/input.js';
import { readLimits } from '../commerce/limits.js';
import { most } from '../commerce/refusals.js';
import { available, compatible } from '../commerce/search.js';
import { cartItems, carts, dishes, groupItems, groupOrders, groupPeople, orders, profiles, restaurants, users } from '../db/schema.js';
import { choose, combine, isMain, reasons, type MealAsk } from '../genie/meals.js';
import { matching, memoryService } from '../genie/memory.js';
import { rolesOf } from '../commerce/taxonomy.js';
import { replies } from '../genie/replies.js';
import type { Dish } from '../genie/types.js';
import { timeline } from '../orders/service.js';
import type * as input from './input.js';
import { eaters, everyone, readParty, review, shares, together, type Chosen, type Party, type Person, type Portion } from './party.js';
import { kitchen, mealtime, partOf, personal, plain, remembered, workOut, type Offered, type Product } from './propose.js';

// Group orders (8E.4). Friends choose, the host decides. Nothing here places an order: a locked group is copied into the host's cart in one
// transaction, and the checkout that every order goes through asks for the host's approval as always. Nobody pays through Nivaala, so what
// each person's food costs is only a sum to settle among friends.
export const limits = { people: 12, groups: 5 };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const rupees = (n: number) => n / 100;
const until = (hours: number) => new Date(Date.now() + hours * 3600_000);
const refuse = (code: string, error: string, details?: Record<string, unknown>) => ({ code, error, ...(details ? { details } : {}) });
/** The same words whichever limit of the other person it is, so trying dishes tells no more than that one of them is reached. */
const somebody = () => refuse('member_limits', 'This does not fit the limits of somebody it is for. Choose something else or less.');
const missing = () => refuse('not_found', 'Group not found');
const hostOnly = () => refuse('host_only', 'Only the host of this group can do that.');
const closed = (status: string) => refuse('group_closed', status === 'locked' ? 'The host has locked this group. Nothing changed.' : status === 'ordered' ? 'This group has already ordered. Nothing changed.' : 'This group was cancelled. Nothing changed.');
/** One answer for a link that is wrong, old, withdrawn or for a group that takes nobody any more, so trying links teaches nothing. */
const noInvitation = () => refuse('invitation_invalid', 'This invitation does not work. It may have expired or been withdrawn. Ask your host for a new link.');

type Tx = NodePgDatabase;
/** Rules that belong to one person. That such a rule of somebody else is broken has to be said. Which one it is does not. */
const personalRules = ['diet', 'allergen', 'dish_limit', 'personal_budget'];
const breaks = (p: Person, code: string, { dish: d }: Product) => code === 'diet' ? !compatible(d, p.diet, []) : code === 'allergen' ? !compatible(d, 'nonveg', p.allergens) : code === 'dish_limit' && p.each !== undefined && d.price_paise > p.each;
/** Undoes what was written in this transaction and still answers with the reason. */
class Undone extends Error { constructor(readonly refusal: ReturnType<typeof refuse>) { super('undone'); } }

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

  /** What is wrong, in the words this member may read: own rules by their name, rules of the others only as "somebody's". The host also reads what
      shared food breaks, because the host chooses it and sees what it has to leave out. */
  function told({ people, chosen }: Party, state: Awaited<ReturnType<typeof judge>>, me: Person, all: Map<string, Product>, over: (id: string) => boolean) {
    const line = (c: Chosen) => [...new Set((state.items.find(i => i.dish_id === c.dish)?.conflicts ?? []).flatMap(code => {
      if (!personalRules.includes(code)) return [code];
      if (!c.shared) return !breaks(people.find(p => p.id === c.person)!, code, all.get(c.dish)!) ? [] : [c.person === me.id ? code : 'member_limits'];
      return people.some(p => breaks(p, code, all.get(c.dish)!)) ? [breaks(me, code, all.get(c.dish)!) || me.host && code !== 'dish_limit' ? code : 'member_limits'] : [];
    }))];
    return { line, conflicts: [...new Set([...state.conflicts.filter(c => !personalRules.includes(c)), ...chosen.flatMap(line).filter(c => personalRules.includes(c) || c === 'member_limits'),
      ...(over(me.id) ? ['personal_budget'] : []), ...(people.some(p => p !== me && over(p.id)) ? ['member_limits'] : [])])] };
  }

  /** The group for one member. Diet, allergens and money of the others are not in it. Only the host learns what shared food has to fit, without
      names, because the host chooses it, and that somebody's food has to change. */
  async function show(tx: Tx, party: Party) {
    const { group, people, chosen } = party, me = mine(party)!, open = group.status === 'open';
    const offered = open ? me.proposal : undefined, extra = open && me.host ? group.plan?.shared : undefined;
    const all = await products(tx, [...new Set([...chosen.map(c => c.dish), ...[...offered?.items ?? [], ...extra?.items ?? []].map(i => i.dish)])]);
    const state = await judge(tx, party, all), price = (id: string) => all.get(id)!.dish.price_paise, parts = shares(party, price);
    const [place] = await tx.select(kitchen).from(restaurants).where(eq(restaurants.id, group.restaurantId));
    const [own] = await tx.select().from(groupPeople).where(eq(groupPeople.id, me.id));
    const saved = await profileOf(tx, userId);
    const [order] = group.status === 'ordered' ? await tx.select().from(orders).where(eq(orders.groupId, group.id)) : [];
    const [cart] = me.host ? await tx.select({ id: carts.userId }).from(carts).where(eq(carts.groupId, group.id)) : [];
    // Once ordered, limits are history, and a later change of a profile says nothing about the food that was approved.
    const checking = open || group.status === 'locked';
    const line = (c: Pick<Chosen, 'dish' | 'quantity'>) => { const d = all.get(c.dish)!.dish; return { dish_id: d.id, name: d.name, quantity: c.quantity, unit_price: rupees(d.price_paise), line_total: rupees(d.price_paise * c.quantity),
      veg_type: d.veg_type, spice_level: d.spice_level, allergens: d.allergens }; };
    const over = (id: string) => checking && parts.get(id)!.total > people.find(p => p.id === id)!.budget;
    const said = told(party, state, me, all, over), wrong = (c: Chosen) => checking ? said.line(c) : [];
    const ownFood = (id: string) => chosen.filter(c => !c.shared && c.person === id), seen = review(party, me, price);
    /** Offered food as it is today: its present prices, what changed since, and why it could not be taken now. */
    const offer = async (o: { items: Portion[], why: string[], from: 'plan' | 'meal' }, shared: boolean) => {
      const total = o.items.reduce((sum, i) => sum + i.quantity * price(i.dish), 0), problem = await barred(tx, party, me, o.items, shared, all);
      return { from: o.from, items: o.items.map(i => ({ ...line(i), ...(i.price === price(i.dish) ? {} : { was: rupees(i.price) }) })), total: rupees(total), why: o.why, ...(problem ? { problem: { code: problem.code, error: problem.error } } : {}) };
    };
    const main = offered?.items.map(i => all.get(i.dish)!).find(p => isMain({ role: rolesOf(p.dish.name, p.restaurant.cuisine)[0]! }));
    // What past orders say is read again and not stored with the offer, so it is gone as soon as the person clears their memory.
    const usual = offered?.from === 'plan' && main ? remembered(matching(plain(main), await memoryService(tx, userId).read())) : [];
    return {
      id: group.id, title: group.title, status: group.status, version: group.version, city: group.city, host: me.host, me: me.id,
      restaurant: { id: place!.id, name: place!.name, cuisine: place!.cuisine, rating: place!.rating, is_open: place!.is_open },
      budget: rupees(group.budgetPaise), limit: state.budget, total: state.total, remaining: state.remaining,
      valid: !checking || state.valid, conflicts: checking ? said.conflicts : [], additional_approval_required: state.additional_approval_required,
      ...(me.host ? { /** What food for the table has to fit. */ table: everyone(people) } : {}),
      people: people.map((p, i) => ({ id: p.id, name: p.name ?? (p.host ? 'Host' : `Guest ${i}`), host: p.host, items: ownFood(p.id).map(line),
        own: rupees(parts.get(p.id)!.own), shared: rupees(parts.get(p.id)!.shared), total: rupees(parts.get(p.id)!.total),
        ...(checking ? { state: p.ready && p.ready === review(party, p, price) ? 'ready' as const : ownFood(p.id).length ? 'chosen' as const : p.proposal?.items.length ? 'proposed' as const : 'choosing' as const } : {}),
        // That something has to change, and not whose diet, allergy or money it is about. The other members do not even learn that.
        ...(me.host || p === me ? { attention: over(p.id) || ownFood(p.id).some(c => wrong(c).length > 0) } : {}) })),
      shared: chosen.filter(c => c.shared).map(c => ({ ...line(c), conflicts: wrong(c) })),
      mine: { name: me.name, diet: me.diet, allergens: me.allergens, budget: rupees(me.budget), remaining: rupees(me.budget - parts.get(me.id)!.total), over: over(me.id),
        conflicts: Object.fromEntries(ownFood(me.id).filter(c => wrong(c).length).map(c => [c.dish, wrong(c)])), taste: me.taste,
        saved: { diet: saved.diet, allergens: saved.allergens, budget: rupees(saved.budgetPaise) },
        extra: { diet: own!.diet, allergens: own!.allergens, budget: own!.budgetPaise === null ? null : rupees(own!.budgetPaise) },
        /** Names what this person would say yes to now. again: they had said yes, and something of it changed. */ review: seen, ready: checking && me.ready === seen, again: checking && !!me.ready && me.ready !== seen,
        ...(offered ? { proposal: { id: offered.id, ...await offer(offered, false), ...(usual.length ? { usual } : {}), ...(offered.lost ? { lost: offered.lost } : {}) } } : {}) },
      ...(open && group.plan?.moved ? { moved: group.plan.moved } : {}),
      ...(extra && !extra.items.every(i => chosen.some(c => c.shared && c.dish === i.dish)) ? { suggested: { id: group.plan!.id, ...await offer(extra, true) } } : {}),
      ...(me.host ? { invitation: group.inviteExpires && +group.inviteExpires > Date.now() ? { expires_at: group.inviteExpires, /** Tells the page whether the link it still has is this one. */ mark: group.inviteDigest!.slice(0, 8) } : null, in_cart: !!cart } : {}),
      ...(order ? { order: { status: timeline(order.placed, order.cancelled ?? new Date(), order.cancelled).status, placed_at: order.placed, ...(me.host ? { order_id: order.id } : {}) } } : {})
    };
  }
  /** Changes whenever the answer of `show` can have changed, and costs one small query. */
  async function stamp(tx: Tx, id: string) {
    const { rows: [row] } = await tx.execute(sql`select g.version, g.status, extract(epoch from g.invite_expires)::text as invited, g.invite_expires > now() as inviting, r.is_open,
      (select sum(p.revision)::text || ':' || coalesce(max(l.updated_at)::text, '') from group_people x join profiles p on p.user_id = x.user_id left join order_limits l on l.user_id = x.user_id where x.group_id = g.id and x.removed is null) as people,
      (select string_agg(coalesce(x.ready, '') || ':' || coalesce(x.proposal ->> 'id', ''), ',' order by x.id) from group_people x where x.group_id = g.id and x.removed is null) as said,
      (select sum(d.price_paise * i.quantity) from group_items i join group_people x on x.id = i.person_id join dishes d on d.id = i.dish_id where x.group_id = g.id) as cost,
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
  /** Food as it would be when this person had `next` in place of what they chose, for themselves or for everyone. */
  const having = (party: Party, me: Person, shared: boolean, next: Map<string, number>): Party => ({ ...party, chosen: [...party.chosen.filter(c => !(c.person === me.id && c.shared === shared)), ...[...next].map(([dish, quantity]) => ({ person: me.id, dish, shared, quantity }))] });
  /** Why more food does not fit, or nothing. The same for a person who adds it, a suggestion that is shown and one that is taken. Somebody else's rule is
      never told apart from another of theirs, except what shared food has to leave out, which the host can see anyway. */
  async function refusedBy(tx: Tx, party: Party, after: Party, me: Person, touched: string[], shared: boolean, all: Map<string, Product>) {
    const { group } = party, next = after.chosen.filter(c => c.person === me.id && c.shared === shared);
    if (next.some(c => c.quantity > most)) return refuse('quantity_limit', `A dish can be ordered 1 to ${most} times.`);
    const now = await judge(tx, after, all), was = await judge(tx, party, all);
    // A dish that somebody else took as well may have become wrong for them. That is no reason to keep it from this person.
    const code = now.items.filter(i => touched.includes(i.dish_id)).flatMap(i => i.conflicts.filter(c => !personalRules.includes(c) || (shared ? party.people : [me]).some(p => breaks(p, c, all.get(i.dish_id)!))))[0];
    if (code === 'dish_limit' && !touched.some(id => breaks(me, code, all.get(id)!))) return somebody();
    if (code) return refuse(code, ({ closed: 'This kitchen is closed now.', wrong_city: `This kitchen cannot deliver to the host in ${group.city}.`, quantity_limit: `One order holds at most ${most} of a dish.`, dish_limit: 'This dish costs more than your own limit for one dish.' } as Record<string, string>)[code]
      ?? (shared ? 'This dish does not fit what everybody it is for can eat.' : code === 'diet' ? 'This dish does not fit your diet.' : 'This dish lists something you avoid.'));
    if (now.total > now.budget && now.total > was.total) return refuse('budget_exceeded', `That would make INR ${now.total}, INR ${now.excess} over the group’s limit of INR ${now.budget}.`, { limit: now.budget, total: now.total, excess: now.excess, remaining: was.remaining });
    const parts = shares(after, d => all.get(d)!.dish.price_paise), old = shares(party, d => all.get(d)!.dish.price_paise);
    const short = party.people.filter(p => parts.get(p.id)!.total > p.budget && parts.get(p.id)!.total > old.get(p.id)!.total);
    if (short.some(p => p.id === me.id)) return refuse('personal_budget', `Your part would be INR ${rupees(parts.get(me.id)!.total)}, over your own limit of INR ${rupees(me.budget)}.`, { limit: rupees(me.budget), total: rupees(parts.get(me.id)!.total), remaining: rupees(me.budget - old.get(me.id)!.total) });
    if (short.length) return somebody();
  }
  const sums = (party: Party, me: Person, shared: boolean) => new Map(party.chosen.filter(c => c.person === me.id && c.shared === shared).map(c => [c.dish, c.quantity]));
  /** Why offered food could not be taken as it is. Its price may have changed, which the person sees and agrees to. */
  async function barred(tx: Tx, party: Party, me: Person, items: Portion[], shared: boolean, all: Map<string, Product>) {
    if (items.some(i => all.get(i.dish)?.restaurant.id !== party.group.restaurantId)) return refuse('restaurant_conflict', 'The group orders from another kitchen now.');
    if (!items.length) return;
    const next = sums(party, me, shared);
    for (const i of items) next.set(i.dish, (next.get(i.dish) ?? 0) + i.quantity);
    return refusedBy(tx, party, having(party, me, shared, next), me, items.map(i => i.dish), shared, all);
  }
  /** One person's change of their own food or of the food for everyone. Whatever they choose answers what was suggested to them. */
  async function choosing(tx: Tx, party: Party, edit: z.output<typeof input.edit>) {
    const { group, chosen } = party, me = mine(party)!, shared = edit.shared;
    if (group.status !== 'open') return closed(group.status);
    // Food for the table spends everybody's money, so only the host puts it there.
    if (shared && !me.host) return refuse('host_only', 'Only the host adds food for everyone.');
    const next = sums(party, me, shared), before = new Map(next);
    const touched = edit.operation === 'add' ? edit.items.map(i => i.dish_id) : [edit.dish_id];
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
    // Taking food away is always possible. More food has to fit, whatever else in the group still waits to be put right.
    if ([...next].some(([dish, n]) => n > (before.get(dish) ?? 0))) {
      const no = await refusedBy(tx, party, having(party, me, shared, next), me, touched, shared, all);
      if (no) return no;
    }
    if (next.size === before.size && [...next].every(([d, n]) => before.get(d) === n)) return;
    await tx.delete(groupItems).where(and(eq(groupItems.personId, me.id), eq(groupItems.shared, shared)));
    if (next.size) await tx.insert(groupItems).values([...next].map(([dishId, quantity]) => ({ personId: me.id, dishId, shared, quantity })));
    if (!shared && me.proposal) await tx.update(groupPeople).set({ proposal: null }).where(eq(groupPeople.id, me.id));
    await bump(tx, group.id);
  }
  /** Plans for this group as it is now, each judged by the checkout's own rule before the host sees it. */
  async function planned(tx: Tx, party: Party, now: Date) {
    const host = await profileOf(tx, userId), limit = paise((await judge(tx, { ...party, chosen: [] }, new Map())).budget);
    return workOut(tx, party, host, limit, async (after, all) => (await judge(tx, after, all)).valid, now);
  }

  const link = () => { const secret = randomBytes(32).toString('base64url'); return { secret, digest: hash(secret) }; };

  const undoing = async <T>(work: (tx: Tx) => Promise<T>) => { try { return await db.transaction(work); } catch (error) { if (error instanceof Undone) return error.refusal; throw error; } };
  const active = and(eq(groupOrders.status, 'open'), gt(groupOrders.inviteExpires, sql`now()`));
  return {
    async create({ title, restaurant_id, city, budget, name, hours, meal }: z.output<typeof input.create>) {
      return undoing(async tx => {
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
        if (meal) {
          // Read again from the menu and checked like any choice. All of it can come along, or the group is not started like this.
          const party = (await readParty(tx, group!.id))!, all = await products(tx, meal.items.map(i => i.dish_id)), me = mine(party)!, shared = meal.for === 'everyone';
          const items = meal.items.map(i => ({ dish: i.dish_id, quantity: i.quantity, price: paise(i.expected_price) })), no = await barred(tx, party, me, items, shared, all);
          if (no) throw new Undone(no.code === 'restaurant_conflict' ? refuse(no.code, 'This meal is not from the kitchen you chose.') : no);
          const dearer = items.find(i => all.get(i.dish)!.dish.price_paise !== i.price);
          if (dearer) throw new Undone(refuse('changed_price', 'A price in this meal changed since you saw it. Look at the meal again first.', { dish_id: dearer.dish, unit_price: rupees(all.get(dearer.dish)!.dish.price_paise) }));
          if (shared) await tx.update(groupOrders).set({ plan: { id: randomUUID(), shared: { from: 'meal', items, why: [] } } }).where(eq(groupOrders.id, group!.id));
          else await tx.update(groupPeople).set({ proposal: { id: randomUUID(), from: 'meal', items, why: [] } }).where(eq(groupPeople.id, me.id));
        }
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
    /** The newest group that is still going on, in numbers and without a name. For Genie, which says how far it is and sends the person to its page. */
    async glance() {
      const [found] = await db.select({ id: groupOrders.id }).from(groupPeople).innerJoin(groupOrders, eq(groupOrders.id, groupPeople.groupId))
        .where(and(eq(groupPeople.userId, userId), isNull(groupPeople.removed), inArray(groupOrders.status, ['open', 'locked']))).orderBy(desc(groupOrders.updatedAt)).limit(1);
      const party = found && await readParty(db, found.id), me = mine(party);
      if (!party || !me) return;
      const { people, chosen, group } = party, { restaurant, limit, total } = await show(db, party), all = await products(db, [...new Set(chosen.map(c => c.dish))]), friends = people.filter(p => !p.host);
      return { id: group.id, title: group.title, kitchen: restaurant.name, status: group.status as 'open' | 'locked', host: me.host, people: people.length, chosen: people.filter(p => chosen.some(c => c.person === p.id && !c.shared)).length,
        friends: friends.length, done: friends.filter(p => p.ready && p.ready === review(party, p, d => all.get(d)!.dish.price_paise)).length, total, limit };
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
      const say = replies('en').meal, time = mealtime(group.city, now);
      // shown: the amount the page may name. What the table can spend follows from somebody's own limit, which is nobody else's business.
      const meals = (fit: Product[], eating: number, most: number, shown = most) => {
        const ask: MealAsk = { people: eating, suits: ['meal'] };
        if (most <= 0) return [];
        const bounds = { limit: rupees(most), ...(time ? { now: time } : {}) };
        const list = choose(combine(fit.map(p => plain(p)), ask, bounds), ask, bounds);
        return list.map(m => ({ ...m, limit: rupees(shown), left: +(rupees(shown) - m.total).toFixed(2), why: say.whys(reasons(m, list, ask)) }));
      };
      const fits = open.filter(p => may(me, p)), table = open.filter(p => people.every(x => may(x, p)));
      const ranked = [...fits].sort((a, b) => b.dish.rating - a.dish.rating || a.dish.price_paise - b.dish.price_paise || a.dish.id.localeCompare(b.dish.id));
      return { version: group.version, dishes: ranked.map(p => ({ ...plain(p), ...(me.host ? { /** Fits everybody, so the host may put it on the table. */ table: table.includes(p) } : {}) })), hidden: rows.length - fits.length,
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
    me: (id: string, { name, diet, allergens, budget, heat, appetite }: z.output<typeof input.me>) => change(id, false, async (tx, party) => {
      if (party.group.status !== 'open') return closed(party.group.status);
      await tx.update(groupPeople).set({ name, diet, allergens, heat, appetite, budgetPaise: budget == null ? budget : paise(budget) }).where(eq(groupPeople.id, mine(party)!.id));
      await bump(tx, id);
    }),

    edit: (id: string, edit: z.output<typeof input.edit>) => change(id, false, (tx, party) => choosing(tx, party, edit)),

    /** Plans for the whole group, for the host to compare. They are worked out and shown, and nothing changes. */
    async plans(id: string, now = new Date()) {
      return db.transaction(async tx => {
        const party = await readParty(tx, id), me = mine(party);
        if (!party || !me) return missing();
        if (!me.host) return hostOnly();
        if (party.group.status !== 'open') return closed(party.group.status);
        if ((await profileOf(tx, userId)).city !== party.group.city) return refuse('wrong_city', `This group orders in ${party.group.city}, and your saved delivery city is another one now.`, { city: party.group.city });
        const { plans, checked, fitting, problem } = await planned(tx, party, now);
        return { version: party.group.version, checked, fitting, plans: plans.map(p => pictured(party, p)), ...(problem ? { problem: problem.why === 'group_budget' ? { ...problem, least: rupees(problem.least) } : problem } : {}) };
      }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    },
    /** Sends a plan round: everybody without food gets their own suggestion, and the host one for the table. Nobody's choice is made or changed by it,
        except when the kitchen changes, because one order comes from one kitchen. The host has to say so, and the people are told what they lost. */
    take: (id: string, { expected_version, plan: key, give_up_choices }: z.output<typeof input.take>, now = new Date()) => change(id, true, async (tx, party) => {
      const { group, people, chosen } = party;
      if (group.status !== 'open') return closed(group.status);
      if (group.version !== expected_version) return stale(group.version);
      const plan = (await planned(tx, party, now)).plans.find(p => p.key === key);
      if (!plan) return refuse('stale_plan', 'This plan no longer fits the group as it is now. Ask for new plans.');
      const moving = plan.kitchen.id !== group.restaurantId, losing = new Set(chosen.filter(c => !c.shared).map(c => c.person)).size;
      if (moving && chosen.length && !give_up_choices) return refuse('choices_lost', `The group would go to ${plan.kitchen.name}, and food from another kitchen cannot come along. Nothing changed. Say whether to give it up.`, { people: losing, shared: chosen.filter(c => c.shared).length });
      const names = moving && chosen.length ? await products(tx, [...new Set(chosen.map(c => c.dish))]) : undefined;
      if (names) await tx.delete(groupItems).where(inArray(groupItems.personId, people.map(p => p.id)));
      for (const p of people) {
        const pick = plan.picks.find(x => x.person === p.id), lost = names && chosen.filter(c => c.person === p.id && !c.shared).map(c => `${c.quantity} × ${names.get(c.dish)!.dish.name}`);
        const proposal = pick || lost?.length ? { id: randomUUID(), from: 'plan' as const, items: pick?.meal.items.map(i => ({ dish: i.id, quantity: i.quantity, price: paise(i.price) })) ?? [], why: pick ? personal(pick) : [], ...(lost?.length ? { lost } : {}) } : null;
        if (proposal || p.proposal) await tx.update(groupPeople).set({ proposal }).where(eq(groupPeople.id, p.id));
      }
      const [from] = moving ? await tx.select({ name: restaurants.name }).from(restaurants).where(eq(restaurants.id, group.restaurantId)) : [];
      await bump(tx, id, { restaurantId: plan.kitchen.id, plan: { id: randomUUID(), ...(from ? { moved: from.name } : {}),
        ...(plan.shared ? { shared: { from: 'plan' as const, items: [{ dish: plan.shared.dish.id, quantity: plan.shared.quantity, price: paise(plan.shared.dish.price) }], why: [] } } : {}) } });
    }),
    /** A person's answer to what was suggested to them. Taking it is their own choice, under the same rules as any other. */
    propose: (id: string, answer: z.output<typeof input.proposal>) => change(id, false, async (tx, party) => {
      const { group } = party, me = mine(party)!;
      if (group.status !== 'open') return closed(group.status);
      if (me.host && group.plan?.shared && group.plan.id === answer.proposal) {
        const { shared, ...plan } = group.plan;
        if (answer.operation === 'accept') { const no = await agree(tx, party, shared.items, true, answer.expected_total); if (no) return no; }
        await tx.update(groupOrders).set({ plan }).where(eq(groupOrders.id, id));
        return;
      }
      if (me.proposal?.id !== answer.proposal) return refuse('stale_proposal', 'This suggestion was replaced or answered already. Look at the group as it is now.');
      if (answer.operation === 'dismiss') { await tx.update(groupPeople).set({ proposal: null }).where(eq(groupPeople.id, me.id)); return; }
      if (!me.proposal.items.length) return refuse('stale_proposal', 'There is no food in this suggestion.');
      return agree(tx, party, me.proposal.items, false, answer.expected_total);
    }),
    /** "I am done", said for exactly what the person sees. It ends by itself when any of it changes. Nobody can say it for somebody else. */
    ready: (id: string, data: z.output<typeof input.ready>) => change(id, false, async (tx, party) => {
      const me = mine(party)!;
      if (party.group.status !== 'open') return closed(party.group.status);
      if (!data.ready) { await tx.update(groupPeople).set({ ready: null }).where(eq(groupPeople.id, me.id)); return; }
      const all = await products(tx, [...new Set(party.chosen.map(c => c.dish))]), price = (dish: string) => all.get(dish)!.dish.price_paise, now = review(party, me, price);
      if (now !== data.review) return refuse('stale_review', 'Your part changed since you looked at it. Check it again first.');
      const state = await judge(tx, party, all), over = (p: string) => shares(party, price).get(p)!.total > party.people.find(x => x.id === p)!.budget, { line } = told(party, state, me, all, over);
      const own = party.chosen.filter(c => c.person === me.id && !c.shared).flatMap(line), table = party.chosen.filter(c => c.shared).flatMap(line);
      if (own.length || over(me.id) || table.some(c => c !== 'member_limits')) return refuse('not_fitting', 'Your food does not fit your limits yet. Change it, or ask the host to change what is shared.');
      // Being done without any food is an answer to a suggestion too.
      await tx.update(groupPeople).set({ ready: now, ...(me.proposal ? { proposal: null } : {}) }).where(eq(groupPeople.id, me.id));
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
      await tx.update(groupPeople).set({ removed: new Date(), proposal: null, ready: null }).where(eq(groupPeople.id, other.id));
      // They know the link, and could come back with it as somebody new or pass it on. A new one takes its place and ends when the old one would have.
      const { inviteDigest, inviteExpires } = party.group, live = !!inviteDigest && !!inviteExpires && +inviteExpires > Date.now(), next = live ? link() : undefined;
      await bump(tx, id, next ? { inviteDigest: next.digest } : { inviteDigest: null, inviteExpires: null });
      if (next) return { data: { invitation: next.secret } };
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
    lock: (id: string, { expected_version, everyone_ready }: z.output<typeof input.lock>) => change(id, true, async (tx, party) => {
      if (party.group.status !== 'open') return closed(party.group.status);
      if (party.group.version !== expected_version) return stale(party.group.version);
      const problem = await unfit(tx, party);
      if (problem) return problem;
      if (everyone_ready) {
        const all = await products(tx, [...new Set(party.chosen.map(c => c.dish))]), waiting = party.people.filter(p => !p.host && p.ready !== review(party, p, d => all.get(d)!.dish.price_paise)).length;
        if (waiting) return refuse('not_ready', `${waiting} ${waiting === 1 ? 'person has' : 'people have'} not said that they are done. Nothing is locked.`, { waiting });
      }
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

  /** Adds suggested food at today's prices, when their sum is the one that the person agreed to. */
  async function agree(tx: Tx, party: Party, items: Portion[], shared: boolean, expected: number) {
    const all = await products(tx, items.map(i => i.dish), true), total = items.reduce((sum, i) => sum + i.quantity * (all.get(i.dish)?.dish.price_paise ?? 0), 0);
    if (total !== paise(expected)) return refuse('changed_price', `This now costs INR ${rupees(total)}. Look at it again first.`, { total: rupees(total) });
    return choosing(tx, party, { operation: 'add', shared, items: items.map(i => ({ dish_id: i.dish, quantity: i.quantity, expected_price: rupees(all.get(i.dish)!.dish.price_paise) })) });
  }
  /** A plan as the host sees it. The others are counted and not named, and what each of them is offered stays between the page and them. */
  function pictured(party: Party, p: Offered) {
    const me = mine(party)!, own = p.picks.find(x => x.person === me.id), extra = p.shared && paise(p.shared.dish.price) * p.shared.quantity;
    return { key: p.key, kind: p.kind, kitchen: p.kitchen, here: p.kitchen.id === party.group.restaurantId, total: rupees(p.total), minutes: p.minutes, offered: p.picks.length, kept: p.kept, missing: p.missing.length, given_up: p.given_up,
      ...(p.shared ? { shared: { name: p.shared.dish.name, quantity: p.shared.quantity, total: rupees(extra!), part: rupees(partOf(party, extra!, me.id)) } } : {}),
      ...(own ? { mine: { items: own.meal.items.map(i => ({ dish_id: i.id, name: i.name, quantity: i.quantity, price: i.price })), total: own.meal.total } } : {}), why: p.why };
  }
  /** Why this food cannot be ordered as it is. */
  async function unfit(tx: Tx, party: Party) {
    if (!party.chosen.length) return refuse('empty_group', 'Nobody has chosen anything yet.');
    const all = await products(tx, [...new Set(party.chosen.map(c => c.dish))], true), state = await judge(tx, party, all);
    if (state.valid) return;
    const parts = shares(party, d => all.get(d)!.dish.price_paise), { conflicts } = told(party, state, mine(party)!, all, id => parts.get(id)!.total > party.people.find(p => p.id === id)!.budget);
    return refuse(conflicts[0]!, 'Something in this group has to change before it can be ordered. The page marks it.', { conflicts });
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
