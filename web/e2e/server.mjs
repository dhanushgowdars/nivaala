// Serves the compiled product for browser tests: real Express, MCP, PostgreSQL and streaming. Only the model is scripted,
// at the provider's HTTP boundary, so these tests use no quota. GENUINE_CALLS is the one exception, and no test sets it. Never use this file for a deployment.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import express from 'express';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { send as search } from '../../scripts/evaluation/scripted.mjs';
import { official, seed } from '../../server/commerce/seed.ts';
import { calls, last, streamed, text } from '../../tests/stream.mjs';
import { catalogue } from './catalogue.mjs';

const url = new URL(process.env.DATABASE_URL);
if (url.hostname !== '127.0.0.1' || !/^\/nivaala_(e2e|dev)(_[a-z0-9]+)?$/.test(url.pathname)) throw Error('Browser tests need a disposable local database whose name starts with nivaala_e2e or nivaala_dev');
const { database } = await import('../../dist/db/client.js');
const { app } = await import('../../dist/app.js');
const { chatRoutes } = await import('../../dist/routes/chat.js');
const { weatherRoutes } = await import('../../dist/routes/weather.js');
const { skyOf, source, weather: live } = await import('../../dist/weather.js');
await migrate(database.db, { migrationsFolder: 'db/migrations' });
await seed(database.db, process.env.REAL_CATALOGUE && existsSync('data/twiggy_genie_v1') ? official() : catalogue);

let up = true;
const pause = Number(process.env.MODEL_DELAY ?? 250);
/** What the model does for one exact message: its search, then its answer. Any other message gets the plain stand-in. */
const scripts = new Map();
const scripted = (url, options) => {
  const { messages, stream } = JSON.parse(options.body);
  const plan = scripts.get(messages.findLast(m => m.role === 'user')?.content);
  if (!plan) return search(url, options);
  // Pieces of text and pauses, sent as Groq sends a stream. `null` breaks the connection there.
  if (stream && plan.pieces) return messages.at(-1).role === 'tool' ? streamed([...plan.pieces.flatMap(p => typeof p === 'number' ? [p] : p === null ? [new TypeError('lost')] : text([p]).slice(1)), last()]) : streamed([...calls([['search_restaurants', plan.search]]), last('tool_calls')]);
  const message = messages.at(-1).role === 'tool' ? { content: plan.text } : { content: null, tool_calls: [{ id: 'scripted', type: 'function', function: { name: 'search_restaurants', arguments: JSON.stringify(plan.search) } }] };
  return Response.json({ choices: [{ message }], usage: { prompt_tokens: 0, completion_tokens: 0 } });
};
const send = async (url, options) => { await new Promise(r => setTimeout(r, pause)); return up ? scripted(url, options) : new Response(null, { status: 503 }); };
// Only for the owner's own look at Genie, and only when a number of requests is named: the genuine model answers, never more often than that,
// also after a restart. Every request is written down, so a genuine answer can be told from the rules. Only this one setting of .env is read.
const most = Number(process.env.GENUINE_CALLS ?? 0), log = '.local/genuine.json', used = most && existsSync(log) ? JSON.parse(readFileSync(log, 'utf8')) : [];
if (most && !(Number.isInteger(most) && most > 0 && most <= 40 && process.env.REAL_CATALOGUE)) throw Error('GENUINE_CALLS is a number up to 40 and needs REAL_CATALOGUE');
const key = most ? /^GROQ_API_KEY=(.*)$/m.exec(readFileSync('.env', 'utf8'))[1].trim().replace(/^(['"])(.*)\1$/, '$2') : 'fixture';
const genuine = async (url, options) => {
  if (!up) return new Response(null, { status: 503 });
  if (used.length >= most) return new Response(null, { status: 429 });
  const row = { n: used.length + 1, at: new Date().toISOString(), status: null };
  // Counted before it is sent, so one that fails or is cut off counts too.
  used.push(row); writeFileSync(log, JSON.stringify(used, null, 1));
  const res = await fetch(url, options);
  Object.assign(row, { status: res.status, model: JSON.parse(options.body).model, left_today: res.headers.get('x-ratelimit-remaining-requests'), left_this_minute: res.headers.get('x-ratelimit-remaining-tokens') });
  writeFileSync(log, JSON.stringify(used, null, 1));
  console.log(`genuine request ${row.n} of ${most}: ${row.status}, ${row.left_today} left today`);
  return res;
};
const env = { AI_PROVIDER: 'groq', GROQ_API_KEY: key, /* Replies name the model that helped. The stand-in is none, and says so. */ GROQ_MODEL: most ? 'openai/gpt-oss-120b' : 'scripted-stand-in', GENIE_STATE_KEY: randomBytes(32).toString('base64'), AI_DAILY_CALLS: '100000' };
// The hour counts in Genie's lists, so tests have a fixed one. The review site with the real catalogue keeps the real one.
const clock = process.env.REAL_CATALOGUE ? undefined : () => new Date('2026-12-25T13:00:00+05:30');
// The weather is made up too. Tests set it for a city, and without that it is unknown.
const skies = new Map();
const weather = { read: async city => { const s = skies.get(city); return s && { city, sky: skyOf(s.code, s.temperature), condition: s.condition, code: s.code, temperature: s.temperature, precipitation: 0, observed_at: new Date(Date.now() - 6e5).toISOString(), fetched_at: new Date().toISOString(), valid_until: new Date(Date.now() + 9e5).toISOString(), source }; } };
const web = express();
web.post('/__test/weather', express.json(), (req, res) => { if (req.body.code === undefined) skies.delete(req.body.city); else skies.set(req.body.city, req.body); res.sendStatus(204); });
web.use('/api/weather', weatherRoutes(database.db, process.env.REAL_CATALOGUE ? live : weather));
web.post('/__test/model/script', express.json(), (req, res) => { scripts.set(req.body.message, req.body); res.sendStatus(204); });
web.get('/__test/model', (req, res) => { res.json(most ? { model: 'genuine', allowed: most, used: used.length, answering: up, requests: used } : { model: 'scripted', answering: up }); });
web.post('/__test/model/:state', (req, res) => { up = req.params.state === 'up'; res.sendStatus(204); });
// Orders play in real time. A test may move one ahead, and may cut its live connections to see them return.
const streams = new Map();
web.use('/api/orders/:id/events', (req, res, next) => { const list = streams.get(req.params.id) ?? []; streams.set(req.params.id, [...list, { res, seen: req.get('last-event-id') ?? null }]); next(); });
web.get('/__test/order/:id', (req, res) => { const list = streams.get(req.params.id) ?? []; res.json({ opened: list.length, open: list.filter(s => !s.res.closed).length, seen: list.map(s => s.seen) }); });
web.post('/__test/order/:id/cut', (req, res) => { for (const s of streams.get(req.params.id) ?? []) s.res.destroy(); res.sendStatus(204); });
web.post('/__test/order/:id/ahead/:seconds', async (req, res) => { await database.db.execute(sql`update orders set placed = placed - make_interval(secs => ${Number(req.params.seconds)}), observed = observed - make_interval(secs => ${Number(req.params.seconds)}) where id = ${req.params.id}`); res.sendStatus(204); });
web.use('/api/chat', chatRoutes(database.db, { env, send: most ? genuine : send, clock, weather: process.env.REAL_CATALOGUE ? live : weather }));
web.use(app);
web.listen(Number(process.env.PORT ?? 3200), '127.0.0.1', () => console.log('ready'));
