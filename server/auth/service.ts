import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { and, count, desc, eq, gt, getTableColumns, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { z } from 'zod';
import { accessTokens, evaluationTokens, profiles, sessions, users } from '../db/schema.js';
import { otherCity } from './place.js';
import { locate, origins, type evaluation, type guestProfile, type signup, type login, type patch } from './input.js';

export const lifetime = 24 * 60 * 60 * 1000;
const random = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 },
      (error, key) => error ? reject(error) : resolve(key)));
}

function fields({ budget, ...rest }: Omit<z.infer<typeof patch>, 'address_confirmed'>) {
  return { ...rest, budgetPaise: budget === undefined ? undefined : Math.round(budget * 100) };
}

const place = (city: string, address: string) => digest(city + '|' + address);
/** The other city a saved address names, unless the person confirmed exactly this address for exactly this city. */
export function openQuestion({ city, address, addressConfirmed }: Pick<typeof profiles.$inferSelect, 'city' | 'address' | 'addressConfirmed'>) {
  const named = otherCity(address, city);
  return named && addressConfirmed !== place(city, address!) ? named : undefined;
}

function present({ userId, revision, budgetPaise, addressConfirmed, name, ...rest }: typeof profiles.$inferSelect) {
  const names = openQuestion({ ...rest, addressConfirmed });
  return { ...(name ? { name } : {}), ...rest, budget: budgetPaise / 100, ...(names ? { address_names: names } : {}),
    // They said that this address is in the delivery city. That is taken at their word and stays visible, because nothing here can look an address up.
    ...(!names && otherCity(rest.address, rest.city) ? { address_kept: otherCity(rest.address, rest.city) } : {}) };
}

async function issue(db: NodePgDatabase, table: typeof sessions, userId: string, ttl = lifetime) {
  const token = random();
  await db.insert(table).values({ digest: digest(token), userId, expiresAt: new Date(Date.now() + ttl) });
  return token;
}

export function accounts(db: NodePgDatabase) {
  async function resolve(table: typeof sessions, token?: string) {
    if (!token || !/^[\w-]{43}$/.test(token)) return;
    const [user] = await db.select({ id: users.id, email: users.email }).from(table)
      .innerJoin(users, eq(users.id, table.userId))
      .where(and(eq(table.digest, digest(token)), gt(table.expiresAt, sql`now()`)));
    return user;
  }

  return {
    /** With a guest, the guest becomes the account and keeps the cart, chats and orders. */
    async register({ email, password, profile }: z.infer<typeof signup>, guest?: string) {
      const { budget, latitude, longitude, address_confirmed, ...given } = profile;
      const point = locate(profile.city, latitude, longitude);
      if (!point) return 'outside_city' as const;
      const details = { ...given, addressConfirmed: address_confirmed ? place(given.city, given.address) : null };
      const names = openQuestion(details);
      if (names) return { names };
      const salt = random();
      const passwordHash = 'scrypt-v1:' + salt + ':' + (await derive(password, salt)).toString('hex');
      return db.transaction(async tx => {
        if (guest) {
          const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
          if (taken) return;
          const [user] = await tx.update(users).set({ email, passwordHash }).where(and(eq(users.id, guest), isNull(users.email))).returning({ id: users.id, email: users.email });
          if (!user) return;
          await tx.update(profiles).set({ ...details, ...point, budgetPaise: Math.round(budget * 100), revision: sql`${profiles.revision} + 1` }).where(eq(profiles.userId, user.id));
          // The guest's own session ends, so a copied guest cookie never opens the new account.
          await tx.delete(sessions).where(eq(sessions.userId, user.id));
          return { user, token: await issue(tx, sessions, user.id) };
        }
        const [user] = await tx.insert(users).values({ email, passwordHash })
          .onConflictDoNothing({ target: users.email }).returning({ id: users.id, email: users.email });
        if (!user) return;
        await tx.insert(profiles).values({ ...details, ...point, userId: user.id, budgetPaise: Math.round(budget * 100) });
        return { user, token: await issue(tx, sessions, user.id) };
      });
    },

    async authenticate({ email, password }: z.infer<typeof login>) {
      const [user] = await db.select().from(users).where(eq(users.email, email));
      const [, salt, expected] = user?.passwordHash?.split(':') ?? [];
      const key = await derive(password, salt ?? random());
      if (!expected || !timingSafeEqual(key, Buffer.from(expected, 'hex'))) return;
      return { user: { id: user.id, email }, token: await issue(db, sessions, user.id) };
    },

    session: (token?: string) => resolve(sessions, token),
    /** genie: the short token this server gave itself to work for somebody who is on the site. */
    async bearer(authorization?: string): Promise<{ id: string, email: string | null, genie?: true } | undefined> {
      const token = /^Bearer ([\w-]{43})$/i.exec(authorization ?? '')?.[1];
      const own = await resolve(evaluationTokens, token);
      if (own) { const [who] = await db.select({ evaluation: users.evaluationUntil }).from(users).where(eq(users.id, own.id)); return who?.evaluation ? own : { ...own, genie: true }; }
      return (
        // The same three columns are read from either table. Only the table's name and extra columns differ.
        await resolve(accessTokens as unknown as typeof sessions, token));
    },
    /** An isolated visitor: a real owner with a profile and a session, but no email or password. */
    async guest({ budget, ...data }: z.infer<typeof guestProfile>) {
      const [latitude, longitude] = origins[data.city];
      return db.transaction(async tx => {
        const [user] = await tx.insert(users).values({}).returning({ id: users.id, email: users.email });
        await tx.insert(profiles).values({ ...data, latitude, longitude, userId: user.id, budgetPaise: Math.round(budget * 100) });
        return { user, token: await issue(tx, sessions, user.id) };
      });
    },
    keys: {
      async list(userId: string) {
        const { digest: _, userId: __, ...shown } = getTableColumns(accessTokens);
        return db.select(shown).from(accessTokens).where(and(eq(accessTokens.userId, userId), gt(accessTokens.expiresAt, sql`now()`))).orderBy(desc(accessTokens.createdAt));
      },
      /** The key itself is returned once and never stored. */
      async create(userId: string, label: string) {
        const token = random();
        return db.transaction(async tx => {
          await tx.select({ id: profiles.userId }).from(profiles).where(eq(profiles.userId, userId)).for('update');
          const [{ held }] = await tx.select({ held: count() }).from(accessTokens).where(and(eq(accessTokens.userId, userId), gt(accessTokens.expiresAt, sql`now()`)));
          if (held >= 5) return;
          const [row] = await tx.insert(accessTokens).values({ userId, label, digest: digest(token), expiresAt: new Date(Date.now() + 30 * lifetime) })
            .returning({ id: accessTokens.id, label: accessTokens.label, createdAt: accessTokens.createdAt, expiresAt: accessTokens.expiresAt });
          return { ...row, token };
        });
      },
      async revoke(userId: string, id: string) {
        return (await db.delete(accessTokens).where(and(eq(accessTokens.userId, userId), eq(accessTokens.id, id))).returning({ id: accessTokens.id })).length > 0;
      }
    },
    // A short-lived MCP bearer for a user the server has already authenticated. Never send it to a client.
    async delegate(userId: string) {
      const token = await issue(db, evaluationTokens, userId, 2 * 60 * 1000);
      return { token, revoke: async () => { await db.delete(evaluationTokens).where(eq(evaluationTokens.digest, digest(token))); } };
    },
    async logout(token: string) {
      await db.delete(sessions).where(eq(sessions.digest, digest(token)));
    },

    /** Undefined when as many evaluation users as allowed were made in the last 24 hours. */
    async evaluate({ budget, ...data }: z.infer<typeof evaluation>, most: number) {
      const [latitude, longitude] = origins[data.city];
      return db.transaction(async tx => {
        // Requests at the same moment may pass the count together, so it can be exceeded by a handful. That is harmless.
        const [made] = await tx.select({ total: count() }).from(users).where(gt(users.evaluationUntil, sql`now()`));
        if (made!.total >= most) return;
        const [user] = await tx.insert(users).values({ evaluationUntil: new Date(Date.now() + lifetime) }).returning({ id: users.id });
        await tx.insert(profiles).values({ ...data, latitude, longitude, userId: user.id, budgetPaise: Math.round(budget * 100) });
        return issue(tx, evaluationTokens, user.id);
      });
    },

    async read(id: string) {
      const [row] = await db.select().from(profiles).where(eq(profiles.userId, id));
      return present(row);
    },
    async update(id: string, data: z.infer<typeof patch>) {
      return db.transaction(async tx => {
        const [old] = await tx.select().from(profiles).where(eq(profiles.userId, id)).for('update');
        const { latitude, longitude, address_confirmed, ...rest } = data;
        const city = data.city ?? old.city;
        const moved = city !== old.city || (data.address !== undefined && data.address !== old.address);
        // A form that sends every field repeats the old point. After a move that point is out of date.
        const given = latitude !== undefined && !(city !== old.city && latitude === old.latitude && longitude === old.longitude);
        const point = given ? locate(city, latitude, longitude) : moved ? locate(city) : {};
        if (!point) return 'outside_city' as const;
        // An address belongs to the city it was written for. A move without a new one leaves none, never the old street in the new city.
        const address: { address?: null } = city !== old.city && data.address === undefined ? { address: null } : {};
        const next = { city, address: data.address ?? address.address ?? (city === old.city ? old.address : null), addressConfirmed: old.addressConfirmed };
        if (address_confirmed && next.address) next.addressConfirmed = place(city, next.address);
        // Asked only when the place itself is being saved, so an old address never blocks a change of diet or budget.
        const names = data.address === undefined && data.city === undefined ? undefined : openQuestion(next);
        if (names) return { names };
        const [row] = await tx.update(profiles).set({ ...fields(rest), ...address, addressConfirmed: next.addressConfirmed, ...point,
          // A name changes nothing about an order, so an open check stays good.
          ...(Object.keys(data).every(k => k === 'name') ? {} : { revision: sql`${profiles.revision} + 1` }) })
          .where(eq(profiles.userId, id)).returning();
        return present(row);
      });
    }
  };
}
