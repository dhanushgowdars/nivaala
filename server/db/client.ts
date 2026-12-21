import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

const urlSchema = z.url({ protocol: /^postgres(ql)?$/ }).refine(s => Boolean(new URL(s).hostname));

export function createDatabase(url: string | undefined) {
  if (!url) return undefined;
  if (!urlSchema.safeParse(url).success) throw new Error('Invalid DATABASE_URL');
  const pool = new Pool({
    connectionString: url, max: 5, connectionTimeoutMillis: 6000,
    query_timeout: 6500, idleTimeoutMillis: 10000, allowExitOnIdle: true
  });
  pool.on('error', () => console.error('Idle database connection lost'));
  const db = drizzle(pool);
  return {
    db,
    async check() {
      const result = await db.execute(sql`select 1 as ok`);
      return result.rows[0]?.ok === 1;
    },
    close: () => pool.end()
  };
}

export const database = createDatabase(process.env.DATABASE_URL);
