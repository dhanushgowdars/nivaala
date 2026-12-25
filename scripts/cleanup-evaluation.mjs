// Evaluation users whose token ended long ago. Without --delete it only counts and changes nothing.
//   npm run db:cleanup                          what would go
//   npm run db:cleanup -- --delete --expect 40  removes them, if exactly 40 would go
//   --days 7                                    days to keep them after the token ended, 2 at least
// Uses DIRECT_DATABASE_URL or DATABASE_URL_UNPOOLED. Never runs by itself.
import { parseArgs } from 'node:util';
import { keepDays, remove, review } from '../server/auth/cleanup.ts';
import { createDatabase } from '../server/db/client.ts';

const { values } = parseArgs({ options: { delete: { type: 'boolean', default: false }, expect: { type: 'string' }, days: { type: 'string', default: String(keepDays) } } });
const link = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
if (!link) throw Error('Direct database URL required');
const db = createDatabase(link);
try {
  const found = await review(db.db, Number(values.days));
  console.log(new URL(link).hostname === '127.0.0.1' ? 'Local database' : 'REMOTE database', found);
  if (!values.delete) console.log('Nothing was changed. To remove them add --delete --expect ' + found.removable);
  else if (values.expect !== String(found.removable)) { console.error(`Nothing was changed: ${found.removable} would go, and --expect says ${values.expect ?? 'nothing'}.`); process.exitCode = 1; }
  else console.log('Removed', await remove(db.db, Number(values.days)));
} catch (error) {
  // A database error can hold connection details.
  console.error('Nothing more was changed.', error.cause?.code ?? error.code ?? (/^Keep/.test(error.message) ? error.message : 'failed'));
  process.exitCode = 1;
} finally { await db.close(); }
