import { createDatabase } from '../server/db/client.ts';
import { official, seed } from '../server/commerce/seed.ts';
const db = createDatabase(process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED);
if (!db) throw Error('Direct database URL required');
try {
  console.log(await seed(db.db, official()));
} catch {
  console.error('Catalogue validation or transaction failed');
  process.exitCode = 1;
} finally {
  await db.close();
}
