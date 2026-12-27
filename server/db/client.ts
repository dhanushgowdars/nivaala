import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { report } from '../log.js';

// The refinement also runs for text that is no URL. `new URL` would throw there, and Node prints the text, password included.
const urlSchema = z.url({ protocol: /^postgres(ql)?$/ }).refine(s => URL.canParse(s) && Boolean(new URL(s).hostname));

export function createDatabase(url: string | undefined) {
  if (!url) return undefined;
  if (!urlSchema.safeParse(url).success) throw new Error('Invalid DATABASE_URL');
  const pool = new Pool({
    connectionString: url, max: 5, connectionTimeoutMillis: 6000,
    query_timeout: 6500, idleTimeoutMillis: 10000, allowExitOnIdle: true
  });
  pool.on('error', error => report('idle_connection_lost', error));
  const db = drizzle(pool);
  return {
    db,
    async check() {
      // The columns of the newest migration. Code that was released before its migration is not ready, whatever `select 1` says.
      const result = await db.execute(sql`select count(*)::int as found from information_schema.columns where table_schema = current_schema()
        and (table_name, column_name) in (('users', 'evaluation_until'), ('profiles', 'address_confirmed'), ('order_limits', 'user_id'), ('preference_memory', 'since'), ('profiles', 'name'), ('carts', 'group_id'), ('orders', 'group_id'), ('group_items', 'shared'), ('group_orders', 'plan'), ('group_people', 'ready'), ('orders', 'receipt'), ('orders', 'plan_part_id'), ('group_messages', 'text'),
          ('profiles', 'budget_from'), ('group_items', 'split'), ('group_orders', 'settle'), ('source_approvals', 'plan_id'))`);
      return result.rows[0]?.found === 17;
    },
    close: () => pool.end()
  };
}

export const database = createDatabase(process.env.DATABASE_URL);
