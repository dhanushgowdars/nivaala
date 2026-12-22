// Application time per turn with an instant scripted model. Uses no provider quota.
// BENCH_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/postgres node --import tsx scripts/benchmark/overhead.mjs [turns]
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import express from 'express';
import pg from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { official, seed } from '../../server/commerce/seed.ts';

const server = new URL(process.env.BENCH_DATABASE_URL ?? '');
if (server.hostname !== '127.0.0.1' || server.search) throw Error('BENCH_DATABASE_URL must be 127.0.0.1');
const name = 'overhead_' + process.pid;
const admin = new pg.Client({ connectionString: server.href });
await admin.connect();
await admin.query('create database ' + name);
const target = new URL(server);
target.pathname = '/' + name;
process.env.DATABASE_URL = target.href;
let queries = 0, busy = 0, http = {};
const query = pg.Client.prototype.query;
pg.Client.prototype.query = function (...args) {
  const start = performance.now(), result = query.apply(this, args);
  queries++;
  if (result?.then) result.then(() => { busy += performance.now() - start; }, () => {});
  return result;
};
const { database } = await import('../../dist/db/client.js');
const { app } = await import('../../dist/app.js');
const { chatRoutes } = await import('../../dist/routes/chat.js');
await migrate(database.db, { migrationsFolder: 'db/migrations' });
await seed(database.db, official());
let step = 0;
const send = async (_url, { body }) => {
  const last = JSON.parse(body).messages.at(-1);
  const calls = [['search_restaurants', { dish: 'dosa' }], () => ['add_to_cart', { dish_id: JSON.parse(last.content).dishes[0].id }], ['preview_order', {}]];
  const next = calls[step++], [tool, args] = typeof next === 'function' ? next() : next;
  return Response.json({ choices: [{ message: { content: null, tool_calls: [{ id: 'c' + step, type: 'function', function: { name: tool, arguments: JSON.stringify(args) } }] } }], usage: {} });
};
const web = express();
web.use('/mcp', express.json(), (req, res, next) => {
  const start = performance.now(), method = req.body?.params?.name ?? req.body?.method ?? req.method;
  res.once('finish', () => { (http[method] ??= []).push(performance.now() - start); });
  next();
});
web.use('/api/chat', chatRoutes(database.db, { send, env: { AI_PROVIDER: 'groq', GROQ_API_KEY: 'unused', AI_DAILY_CALLS: '100000', GENIE_STATE_KEY: randomBytes(32).toString('base64') } }));
web.use(app);
const listener = web.listen(0, '127.0.0.1');
await once(listener, 'listening');
const post = (path, body, headers) => fetch(`http://127.0.0.1:${listener.address().port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }).then(r => r.json());
const middle = list => +[...list].sort((a, b) => a - b)[list.length >> 1].toFixed(1);
const turns = [], counts = [], database_ms = [], seen = {};
for (let i = 0; i < Number(process.argv[2] ?? 30); i++) {
  const { token } = await post('/api/eval/token', { city: 'Bengaluru', diet: 'veg', budget: 800, allergens: [] });
  step = queries = busy = 0;
  const start = performance.now();
  const body = await post('/api/chat', { turn_id: crypto.randomUUID(), message: 'order a dosa' }, { authorization: 'Bearer ' + token });
  if (!body.awaiting_approval) throw Error('Scripted turn failed: ' + body.reply);
  turns.push(performance.now() - start); counts.push(queries); database_ms.push(busy);
  for (const t of body.trace) (seen[t.tool] ??= []).push(t.ms);
}
console.log(JSON.stringify({ turns: turns.length, turn_ms: middle(turns), queries: middle(counts), query_ms_summed: middle(database_ms),
  mcp_server_ms: Object.fromEntries(Object.entries(http).map(([k, v]) => [k, [v.length / turns.length, middle(v)]])),
  mcp_client_ms: Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, middle(v)])) }, null, 1));
listener.close();
await database.close();
await admin.query(`drop database ${name} with (force)`);
await admin.end();
