import { jsonb, unique } from 'drizzle-orm/pg-core';
import type { ConversationState, PendingApproval, TurnResult } from '../genie/types.js';
import type { OrderSummary, ItemDetail } from '../orders/service.js';
import type { Receipt } from '../orders/receipt.js';
import type { GroupPlan, Proposal } from '../groups/party.js';
import { boolean, primaryKey } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { check, doublePrecision, index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const diet = pgEnum('diet', ['veg', 'jain', 'eggetarian', 'nonveg']);
export const city = pgEnum('city', ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']);

export const users = pgTable('users', {
  id: uuid().defaultRandom().primaryKey(),
  email: text().unique(),
  passwordHash: text('password_hash'),
  /** Set only for users of POST /api/eval/token: when their token ends. Cleanup looks at nobody else, see server/auth/cleanup.ts. */
  evaluationUntil: timestamp('evaluation_until', { withTimezone: true })
}, t => [
  // The database itself refuses to mark a customer account as disposable.
  check('evaluation_has_no_account', sql`${t.evaluationUntil} is null or ${t.email} is null`),
  index('evaluation_users').on(t.evaluationUntil).where(sql`${t.evaluationUntil} is not null`),
  check('credentials_pair', sql`(${t.email} is null) = (${t.passwordHash} is null)`),
  check('canonical_email', sql`${t.email} = lower(trim(${t.email}))`)
]);

const owner = () => uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' });

export const profiles = pgTable('profiles', {
  userId: owner().primaryKey(),
  /** What the site calls this person. Theirs to give, change or leave out, and never guessed. No model or MCP client gets it. */
  name: text(),
  address: text(),
  /** Digest of the city and address that the person said belong together although the address names another city. */
  addressConfirmed: text('address_confirmed'),
  city: city().notNull(),
  latitude: doublePrecision().notNull(),
  longitude: doublePrecision().notNull(),
  diet: diet().notNull(),
  allergens: text().array().notNull(),
  budgetPaise: integer('budget_paise').notNull(),
  revision: integer().notNull().default(1)
}, t => [
  check('valid_location', sql`${t.latitude} between -90 and 90 and ${t.longitude} between -180 and 180`),
  check('positive_budget', sql`${t.budgetPaise} > 0`),
  check('name_length', sql`length(trim(${t.name})) between 1 and 40`),
  check('address_length', sql`length(trim(${t.address})) between 1 and 500`)
]);

function credentials(name: 'sessions' | 'evaluation_tokens') {
  return pgTable(name, {
    digest: text().primaryKey(),
    userId: owner(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
  }, t => [index().on(t.userId), index().on(t.expiresAt)]);
}

export const sessions = credentials('sessions');

/** Keys a person creates for their own MCP client. Only the digest is stored. */
export const accessTokens = pgTable('access_tokens', {
  id: uuid().defaultRandom().primaryKey(),
  digest: text().notNull().unique(),
  userId: owner(),
  label: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
}, t => [index().on(t.userId), check('access_token_label', sql`length(trim(${t.label})) between 1 and 40`)]);

/** Limits for the current order, on top of the profile. See server/commerce/limits.ts. */
export const orderLimits = pgTable('order_limits', {
  userId: owner().primaryKey(),
  allergens: text().array().notNull(),
  diet: diet(),
  cap: integer('cap_paise'),
  each: integer('each_paise'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
}, t => [check('order_limit_amounts', sql`${t.cap} >= 0 and ${t.each} >= 0`)]);
export const evaluationTokens = credentials('evaluation_tokens');

/** What a person decided about the memory of their taste. What it learned is never stored, see server/genie/memory.ts. No row: on, and every order counts. */
export const preferenceMemory = pgTable('preference_memory', {
  userId: owner().primaryKey(),
  enabled: boolean().notNull().default(true),
  /** The last reset. Only orders placed after it count. */
  since: timestamp({ withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
});


export const restaurants = pgTable('restaurants', {
  id: text().primaryKey(), name: text().notNull(), city: city().notNull(),
  cuisine: text().notNull(), description: text().notNull(),
  lat: doublePrecision().notNull(), lng: doublePrecision().notNull(),
  rating: doublePrecision().notNull(), open_hours: text().notNull(),
  is_open: boolean().notNull(), price_band: integer().notNull()
}, r => [
  index('restaurant_city').on(r.city, r.is_open),
  check('restaurant_fields', sql`${r.id} ~ '^R[0-9]{3}$' and ${r.rating} between 0 and 5 and ${r.lat} between -90 and 90 and ${r.lng} between -180 and 180 and ${r.price_band} between 1 and 4`)
]);

export const dishes = pgTable('dishes', {
  id: text().primaryKey(), restaurant_id: text().notNull().references(() => restaurants.id),
  name: text().notNull(), veg_type: text({ enum: ['veg','egg','nonveg'] }).notNull(),
  jain_friendly: boolean().notNull(), spice_level: integer().notNull(),
  allergens: text().array().notNull(), price_paise: integer().notNull(),
  prep_minutes: integer().notNull(), rating: doublePrecision().notNull()
}, d => [
  index('menu_price').on(d.restaurant_id, d.price_paise),
  check('dish_fields', sql`${d.id} ~ '^D[0-9]{4}$' and ${d.rating} between 0 and 5 and ${d.price_paise} > 0 and ${d.prep_minutes} > 0 and ${d.spice_level} between 0 and 5 and ${d.veg_type} in ('veg','egg','nonveg')`)
]);

const times = () => ({
  createdAt: timestamp('created_at',{withTimezone:true}).defaultNow().notNull(),
  updatedAt: timestamp('updated_at',{withTimezone:true}).defaultNow().notNull()
});

/** One order that several people choose for together (8E.4). The group is apart from every personal cart until its host checks out. */
export const groupOrders = pgTable('group_orders', {
  id: uuid().primaryKey().defaultRandom(),
  hostId: uuid('host_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text(),
  city: city().notNull(),
  restaurantId: text('restaurant_id').notNull().references(() => restaurants.id),
  /** Most the whole order may cost. The host's saved budget always applies on top. */
  budgetPaise: integer('budget_paise').notNull(),
  status: text({ enum: ['open', 'locked', 'ordered', 'cancelled'] }).notNull().default('open'),
  /** Counts every change that somebody has to see before the host approves. */
  version: integer().notNull().default(1),
  /** Only the digest of the invitation is kept. Without one nobody can join. */
  inviteDigest: text('invite_digest').unique(),
  inviteExpires: timestamp('invite_expires', { withTimezone: true }),
  /** The plan the host sent round last (8E.4B): what may be shared, and which kitchen the group came from. It chooses nothing. */
  plan: jsonb().$type<GroupPlan>(),
  ...times()
}, t => [
  index().on(t.hostId),
  check('group_title', sql`length(trim(${t.title})) between 1 and 40`),
  check('group_limits', sql`${t.budgetPaise} > 0 and ${t.version} > 0`),
  check('group_status', sql`${t.status} in ('open','locked','ordered','cancelled')`),
  check('group_invite', sql`(${t.inviteDigest} is null) = (${t.inviteExpires} is null)`)
]);

/** Somebody in a group. Diet, allergens and budget here only add to the person's saved profile, which is read again at every check. */
export const groupPeople = pgTable('group_people', {
  id: uuid().primaryKey().defaultRandom(),
  groupId: uuid('group_id').notNull().references(() => groupOrders.id, { onDelete: 'cascade' }),
  userId: owner(),
  name: text(),
  diet: diet(),
  allergens: text().array().notNull(),
  budgetPaise: integer('budget_paise'),
  /** Wishes for this group. They decide what is proposed and never what may be chosen. */
  heat: text({ enum: ['hot', 'mild'] }),
  appetite: text({ enum: ['light', 'filling'] }),
  /** Food worked out for this person, which they have neither taken nor turned down. */
  proposal: jsonb().$type<Proposal>(),
  /** Digest of exactly what the person agreed to. It stops counting by itself when their food, its price, shared food, the kitchen or their limits change. */
  ready: text(),
  joined: timestamp({ withTimezone: true }).defaultNow().notNull(),
  /** Taken out by the host. The row stays, so the same person cannot come back with the link. */
  removed: timestamp({ withTimezone: true })
}, t => [
  unique().on(t.groupId, t.userId), index().on(t.userId),
  check('group_person_name', sql`length(trim(${t.name})) between 1 and 40`),
  check('group_person_budget', sql`${t.budgetPaise} > 0`),
  check('group_person_wishes', sql`${t.heat} in ('hot','mild') and ${t.appetite} in ('light','filling')`)
]);

/** What somebody chose. Shared food is for everyone in the group and is paid for by all. */
export const groupItems = pgTable('group_items', {
  personId: uuid('person_id').notNull().references(() => groupPeople.id, { onDelete: 'cascade' }),
  dishId: text('dish_id').notNull().references(() => dishes.id),
  shared: boolean().notNull(),
  quantity: integer().notNull()
}, t => [
  primaryKey({ columns: [t.personId, t.dishId, t.shared] }), index().on(t.dishId),
  check('group_quantity', sql`${t.quantity} between 1 and 99`)
]);

export const carts = pgTable('carts', {
  userId: owner().primaryKey(),
  version: integer().notNull(),
  cap: integer('cap_paise'),
  /** The locked group whose food this cart holds. The cart is then checked for everybody in it, and only emptying it is allowed. */
  groupId: uuid('group_id').unique().references(() => groupOrders.id, { onDelete: 'set null' }),
  ...times()
}, t => [check('cart_limits', sql`${t.version} > 0 and ${t.cap} >= 0`)]);

export const cartItems = pgTable('cart_items', {
  userId: uuid('user_id').notNull().references(() => carts.userId,{onDelete:'cascade'}),
  dishId: text('dish_id').notNull().references(() => dishes.id),
  quantity: integer().notNull(),
  ...times()
}, t => [
  primaryKey({columns:[t.userId,t.dishId]}), index().on(t.dishId),
  check('cart_quantity', sql`${t.quantity} between 1 and 99`)
]);

export const approvals = pgTable('approvals',{
  userId: uuid('user_id').primaryKey().references(()=>carts.userId,{onDelete:'cascade'}),
  digest:text().unique().notNull(),
  binding:text().notNull(),
  stage:integer().notNull(),
  version:integer().notNull(),
  revision:integer().notNull(),
  created:timestamp({withTimezone:true}).notNull(),
  expires:timestamp({withTimezone:true}).notNull()
}, t=>[check('approval_limits',sql`${t.stage} in (1,2) and ${t.expires} > ${t.created}`)]);

export const orders = pgTable('orders',{
  id:uuid().primaryKey().defaultRandom(),
  userId:owner(),
  digest:text().unique().notNull(),
  version:integer().notNull(),
  /** Unique, so the database itself refuses a second order for the same group. */
  groupId:uuid('group_id').unique().references(()=>groupOrders.id,{onDelete:'set null'}),
  total:integer('total_paise').notNull(),
  summary:jsonb().$type<OrderSummary>().notNull(),
  /** What was checked at placement (8F.2). Apart from the summary, which order replies carry whole. Orders from before have none. */
  receipt:jsonb().$type<Receipt>(),
  placed:timestamp({withTimezone:true}).notNull(),
  observed:timestamp({withTimezone:true}).notNull(),
  cancelled:timestamp({withTimezone:true})
}, t=>[
  unique().on(t.userId,t.version),
  check('order_limits',sql`${t.total}>0 and ${t.observed}>=${t.placed} and
    (${t.cancelled} is null or (${t.cancelled}=${t.observed} and ${t.cancelled}<${t.placed}+interval '35 seconds'))`)
]);

export const orderItems = pgTable('order_items',{
  orderId:uuid('order_id').notNull().references(()=>orders.id,{onDelete:'cascade'}),
  dishId:text('dish_id').notNull(),
  quantity:integer().notNull(),
  price:integer('unit_paise').notNull(),
  detail:jsonb().$type<ItemDetail>().notNull()
}, t=>[primaryKey({columns:[t.orderId,t.dishId]}),
  check('order_item_limits',sql`${t.quantity} between 1 and 99 and ${t.price}>0`)]);

export const conversations = pgTable('conversations', {
  id: uuid().primaryKey().defaultRandom(),
  userId: owner(),
  state: jsonb().$type<ConversationState>().notNull(),
  // The confirmation reference inside is encrypted. See server/genie/seal.ts.
  pending: jsonb().$type<PendingApproval>(),
  lastTurn: uuid('last_turn'),
  lease: uuid(),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  ...times()
}, t => [index().on(t.userId), check('conversation_lease', sql`(${t.lease} is null) = (${t.leaseUntil} is null)`)]);

// Keyed by owner, so a retried first message cannot open a second conversation.
export const turns = pgTable('turns', {
  userId: owner(),
  id: uuid().notNull(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  message: text().notNull(),
  journal: jsonb().$type<string[]>().notNull(),
  result: jsonb().$type<TurnResult>(),
  modelCalls: integer('model_calls').notNull().default(0),
  /** The same calls by provider. Each provider has its own daily allowance. */
  providerCalls: jsonb('provider_calls').$type<Record<string, number>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
}, t => [primaryKey({ columns: [t.userId, t.id] }), index().on(t.conversationId, t.createdAt), index().on(t.createdAt)]);
