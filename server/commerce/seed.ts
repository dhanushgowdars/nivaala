import { validate } from './input.js';
import { isDeepStrictEqual } from 'node:util';
import { readFileSync } from 'node:fs';
import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { restaurants, dishes } from '../db/schema.js';


export function official() {
  const read = (file: string) => JSON.parse(readFileSync('data/twiggy_genie_v1/' + file + '.json','utf8'));
  const source = { restaurants: read('restaurants'), dishes: read('dishes') };
  const data = validate(source);
  if (data.restaurants.length !== 120 || new Set(data.restaurants.map(r => r.city)).size !== 6 ||
      data.restaurants.some(r => data.dishes.filter(d => d.restaurant_id === r.id).length !== 25))
    throw Error('Incomplete v1 catalogue');
  return source;
}

function changes<T extends { id: string }>(rows: T[], previous: T[]) {
  const byId = new Map(previous.map(row => [row.id, row]));
  const insert = rows.filter(row => !byId.has(row.id));
  const update = rows.filter(row => byId.has(row.id) && !isDeepStrictEqual(row, byId.get(row.id)));
  return { insert, update, counts: { inserted: insert.length, updated: update.length,
    unchanged: rows.length - insert.length - update.length } };
}

export async function seed(db: NodePgDatabase, source: unknown) {
  const data = validate(source);
  return db.transaction(async tx => {
    await tx.execute(sql`lock table restaurants, dishes in share row exclusive mode`);
    const r = changes(data.restaurants, await tx.select().from(restaurants));
    const d = changes(data.dishes, await tx.select().from(dishes));
    if (r.insert.length) await tx.insert(restaurants).values(r.insert);
    for (const row of r.update) await tx.update(restaurants).set(row).where(eq(restaurants.id,row.id));
    if (d.insert.length) await tx.insert(dishes).values(d.insert);
    for (const row of d.update) await tx.update(dishes).set(row).where(eq(dishes.id,row.id));
    return { restaurants: r.counts, dishes: d.counts };
  });
}
