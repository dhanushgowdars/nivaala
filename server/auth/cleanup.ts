import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/** Days an evaluation user is kept after its token ended. Never fewer than 2: the daily limit of model calls is counted from the
 * turns of the last 24 hours, and deleting those would hand out calls that were already used. */
export const keepDays = 7;
const batch = 200;

/** Who may go. Only a user made by POST /api/eval/token has evaluation_until, and the database refuses it for anybody with an email.
 * Everything after the first line should already follow from the age. It is asked anyway, because deleting cannot be undone. */
const spent = (days: number) => sql`u.evaluation_until < now() - make_interval(days => ${days}) and u.email is null
  and not exists (select 1 from sessions x where x.user_id = u.id)
  and not exists (select 1 from access_tokens x where x.user_id = u.id)
  and not exists (select 1 from evaluation_tokens x where x.user_id = u.id and x.expires_at > now())
  and not exists (select 1 from orders x where x.user_id = u.id and x.placed > now() - interval '2 days')
  and not exists (select 1 from turns x where x.user_id = u.id and x.created_at > now() - interval '2 days')
  and not exists (select 1 from conversations x where x.user_id = u.id and x.lease_until > now())`;

const valid = (days: number) => { if (!Number.isInteger(days) || days < 2) throw Error('Keep evaluation users for at least 2 days'); };

/** Counts only, so the result can be shown and logged. */
export async function review(db: NodePgDatabase, days = keepDays) {
  valid(days);
  const { rows: [row] } = await db.execute(sql`with gone as (select u.id from users u where ${spent(days)})
    select (select count(*)::int from gone) as removable,
      (select count(*)::int from users where evaluation_until is not null) as evaluation_users,
      (select count(*)::int from users where email is not null) as accounts,
      (select count(*)::int from users where email is null and evaluation_until is null) as other_visitors,
      (select count(*)::int from orders where user_id in (select id from gone)) as their_orders,
      (select count(*)::int from conversations where user_id in (select id from gone)) as their_conversations`);
  return row as { removable: number, evaluation_users: number, accounts: number, other_visitors: number, their_orders: number, their_conversations: number };
}

/** Removes them in small transactions. Profile, cart, orders and conversations go with the user through the foreign keys. */
export async function remove(db: NodePgDatabase, days = keepDays) {
  valid(days);
  let removed = 0;
  for (;;) {
    const { found, gone } = await db.transaction(async tx => {
      // The lock stops anything new for these users. Users somebody is working with are skipped, and a second cleanup takes others.
      const { rows } = await tx.execute(sql`select u.id from users u where ${spent(days)} order by u.id limit ${batch} for update of u skip locked`);
      if (!rows.length) return { found: 0, gone: 0 };
      const ids = sql.join(rows.map(row => sql`${row.id}::uuid`), sql`, `);
      // Asked again now that they are locked.
      const { rowCount } = await tx.execute(sql`delete from users u where u.id in (${ids}) and ${spent(days)}`);
      return { found: rows.length, gone: rowCount ?? 0 };
    });
    removed += gone;
    if (found < batch || !gone) return removed;
  }
}
