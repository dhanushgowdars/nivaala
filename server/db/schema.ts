import { sql } from 'drizzle-orm';
import { check, doublePrecision, index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const diet = pgEnum('diet', ['veg', 'jain', 'eggetarian', 'nonveg']);
export const city = pgEnum('city', ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']);

export const users = pgTable('users', {
  id: uuid().defaultRandom().primaryKey(),
  email: text().unique(),
  passwordHash: text('password_hash'),
}, t => [
  check('credentials_pair', sql`(${t.email} is null) = (${t.passwordHash} is null)`),
  check('canonical_email', sql`${t.email} = lower(trim(${t.email}))`)
]);

const owner = () => uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' });

export const profiles = pgTable('profiles', {
  userId: owner().primaryKey(),
  address: text(),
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
export const evaluationTokens = credentials('evaluation_tokens');
