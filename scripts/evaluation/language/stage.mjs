// Runs one build of the app on a disposable database, so that two builds can answer the same messages.
// provider 'off' has no model at all, which is the fallback a person meets when the provider is down. 'standin' is the scripted
// stand-in of the review site. 'timeout', 'quota' and 'malformed' are a provider that is configured and fails that way. None is a genuine model, and no result of this file says anything about one.
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import pg from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { send as standin } from '../scripted.mjs';
import { official, seed } from '../../../server/commerce/seed.ts';

export async function openBuild({ url, folder = '.', provider = 'off', now = '2026-12-25T13:00:00+05:30', weather, send: own }) {
  process.env.WEATHER = 'off'; // Asked of nobody, so two runs see the same.
  const server = new URL(url ?? '');
  if (server.hostname !== '127.0.0.1' || server.search) throw Error('TEST_DATABASE_URL must be on 127.0.0.1');
  const name = `language_${process.pid}_${randomBytes(3).toString('hex')}`;
  const admin = new pg.Client({ connectionString: server.href });
  await admin.connect();
  await admin.query('create database ' + name);
  server.pathname = '/' + name;
  process.env.DATABASE_URL = server.href;
  // One run makes hundreds of invented people on its own database. The host's own settings for that, not a way round them.
  for (const key of ['EVAL_TOKENS_PER_MINUTE', 'EVAL_TOKENS_PER_MINUTE_TOTAL', 'EVAL_USERS_PER_DAY']) process.env[key] = '100000';
  const at = file => import(pathToFileURL(resolve(folder, 'dist', file)).href);
  const { database } = await at('db/client.js'), { app } = await at('app.js'), { chatRoutes } = await at('routes/chat.js');
  await migrate(database.db, { migrationsFolder: resolve(folder, 'db/migrations') });
  await seed(database.db, official());
  const env = { GENIE_STATE_KEY: randomBytes(32).toString('base64'), AI_DAILY_CALLS: '1000000', AI_PROVIDER: provider === 'off' ? '' : 'groq', GROQ_API_KEY: 'fixture' };
  // Reaching for a provider in 'off' mode is an error of this file, so it can never spend quota.
  const broken = {
    timeout: async () => { throw new DOMException('The operation timed out', 'TimeoutError'); },
    quota: async () => new Response(JSON.stringify({ error: { message: 'Rate limit reached', code: 'rate_limit_exceeded' } }), { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '3600' } }),
    malformed: async () => new Response('<html>not json', { status: 200, headers: { 'content-type': 'application/json' } })
  };
  const send = own ? own : provider === 'standin' ? standin : broken[provider] ?? (async () => { throw new TypeError('no provider here'); });
  const web = express();
  web.use('/api/chat', chatRoutes(database.db, { env, send, clock: () => new Date(now), weather }));
  web.use(app);
  const http = web.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const base = 'http://127.0.0.1:' + http.address().port, json = { 'content-type': 'application/json' };
  return {
    base, db: database.db,
    async person(profile) {
      const res = await fetch(base + '/api/eval/token', { method: 'POST', headers: json, body: JSON.stringify({ diet: 'nonveg', allergens: [], budget: 2000, ...profile }) });
      if (!res.ok) throw Error('No user: ' + res.status);
      const headers = { ...json, authorization: 'Bearer ' + (await res.json()).token };
      let last;
      const read = async path => (await fetch(base + '/api/' + path, { headers })).json();
      return { read, async say(message) {
        const start = performance.now();
        const res = await fetch(base + '/api/chat', { method: 'POST', headers, body: JSON.stringify({ turn_id: crypto.randomUUID(), message, ...(last ? { conversation_id: last.conversation_id, reply_to: last.turn_id } : {}) }) });
        const body = await res.json();
        if (res.status !== 200) throw Error(`${res.status} ${JSON.stringify(body)}`);
        last = body;
        return { ...body, ms: performance.now() - start };
      } };
    },
    async close() { http.closeAllConnections(); http.close(); await database.close(); await admin.query(`drop database ${name} with (force)`); await admin.end(); }
  };
}
