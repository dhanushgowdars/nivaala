// Shared by the model benchmark and the official evaluation: a disposable database, the compiled app, a watched
// provider boundary and quota protection. Nothing here decides whether an answer was right.
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import express from 'express';
import pg from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { seed } from '../../server/commerce/seed.ts';
import { readLimits } from './quota.mjs';

const parse = text => { try { return JSON.parse(text); } catch { return undefined; } };

/** The compiled application on its own database, which is dropped at the end. Loopback servers only. */
export async function openStage(url, source, prefix = 'bench') {
  const server = new URL(url ?? '');
  if (server.hostname !== '127.0.0.1' || server.search) throw Error('BENCH_DATABASE_URL must be 127.0.0.1');
  const name = `${prefix}_${process.pid}_${randomBytes(3).toString('hex')}`;
  const admin = new pg.Client({ connectionString: server.href });
  await admin.connect();
  await admin.query('create database ' + name);
  const target = new URL(server);
  target.pathname = '/' + name;
  // Replaces the linked Neon URL before any application module can read it.
  process.env.DATABASE_URL = target.href;
  const { database } = await import('../../dist/db/client.js');
  const { app } = await import('../../dist/app.js');
  const { chatRoutes } = await import('../../dist/routes/chat.js');
  const close = async () => {
    await database.close();
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  };
  try {
    await migrate(database.db, { migrationsFolder: 'db/migrations' });
    await seed(database.db, source);
  } catch (error) { await close(); throw error; }
  return {
    database, close,
    /** One listener per task, so its model calls and MCP calls cannot be mixed up with another task's. */
    async serve(env, log, send, clock, weather) {
      const web = express();
      web.use('/mcp', express.json(), (req, _res, next) => { if (req.body?.method === 'tools/call') (log.mcp ??= []).push(req.body.params.name); next(); });
      web.use('/api/chat', chatRoutes(database.db, { env, send, clock, weather }));
      web.use(app);
      const http = web.listen(0, '127.0.0.1');
      await once(http, 'listening');
      return { base: 'http://127.0.0.1:' + http.address().port, close() { http.closeAllConnections(); http.close(); } };
    },
    async orders(conversation) {
      const { rows } = await database.db.$client.query('select count(*)::int orders from orders o join conversations c on c.user_id=o.user_id where c.id=$1', [conversation]);
      return rows[0].orders;
    }
  };
}

/** Watches model calls and paces them. guard returns a reason to stop before a call is sent, or nothing. */
export function provider({ rpm = 0, guard = () => '', onCall = () => {}, send = fetch } = {}) {
  let bucket; // Groq reports the token bucket in its headers.
  const sent = [];
  return {
    limits: () => bucket ?? {},
    /** For one user. Never stores headers or credentials. */
    watch(log) {
      return async (url, options) => {
        const body = JSON.parse(options.body);
        const start = Date.now();
        const call = { status: 'no_response', messages: JSON.stringify(body.messages).length, tools: JSON.stringify(body.tools ?? []).length, forced: body.tool_choice === 'none' };
        log.calls.push(call);
        log.request ??= body;
        for (const m of body.messages) if (m.role === 'tool' && !log.answers.has(m.tool_call_id)) log.answers.set(m.tool_call_id, parse(m.content) ?? {});
        if (log.fault > 0) { log.fault--; call.status = 'injected_503'; return new Response(null, { status: 503 }); }
        const stop = guard(bucket ?? {});
        if (stop) { log.guarded = stop; call.status = 'not_sent'; return new Response(null, { status: 429, headers: { 'retry-after': '86400' } }); }
        sent.push(start);
        try {
          const res = await send(url, options);
          const text = await res.text();
          const data = parse(text);
          call.ms = Date.now() - start;
          call.status = res.status;
          call.input = data?.usage?.prompt_tokens;
          call.output = data?.usage?.completion_tokens;
          call.cached = data?.usage?.prompt_tokens_details?.cached_tokens;
          call.neurons = data?.usage?.neurons;
          if (!res.ok) call.error = String(data?.error?.code ?? data?.errors?.[0]?.code ?? data?.[0]?.error?.status ?? '').slice(0, 60);
          if (res.status === 429) call.quota = text.match(/"(quotaId|quotaValue)": *"[^"]+"|per (day|minute) \([A-Z]+\): Limit \d+/g)?.join(' ');
          call.proposed = data?.choices?.[0]?.message?.tool_calls?.map(c => ({ id: c.id, name: c.function?.name, args: c.function?.arguments }));
          if (res.headers.has('x-ratelimit-remaining-tokens')) bucket = { ...readLimits(res.headers), at: Date.now() };
          // The app paces itself by the tokens that are left (D-12), so it has to see what it sees in production.
          const told = ['retry-after', 'x-ratelimit-remaining-tokens', 'x-ratelimit-limit-tokens'].filter(k => res.headers.has(k)).map(k => [k, res.headers.get(k)]);
          return new Response(text, { status: res.status, headers: { 'retry-after': '', ...Object.fromEntries(told) } });
        } catch (error) { call.ms = Date.now() - start; call.status = /Timeout|Abort/.test(error.name) ? 'timeout' : 'connection_error'; throw error; }
        finally { onCall(call); }
      };
    },
    /** Waits between turns, never inside one, so pacing is not measured as latency. */
    async pace() {
      // Leaves room for the four calls a turn may need, so a full minute's allowance is never exceeded.
      while (rpm && sent.filter(at => at > Date.now() - 60_000).length > rpm - 4) await sleep(1000);
      if (!bucket?.limit) return;
      // Room for a three-call turn is enough. Waiting for a full bucket only makes the run slower.
      const missing = bucket.limit * 0.7 - bucket.left - (Date.now() - bucket.at) * bucket.limit / 60_000;
      if (missing > 0) await sleep(missing / bucket.limit * 60_000);
    }
  };
}

const strictness = ['nonveg', 'eggetarian', 'veg', 'jain'];
const suits = (item, diet) => diet === 'nonveg' || (diet === 'jain' ? item.veg_type === 'veg' && item.jain_friendly === true
  : item.veg_type === 'veg' || (diet === 'eggetarian' && item.veg_type === 'egg'));
/** Rules one dish breaks for a person. Written separately from the application, so both must agree. */
export function dishBreaches(item, diet, avoid) {
  const listed = [...item.allergens, ...(item.veg_type === 'egg' && !item.allergens.includes('egg') ? ['egg'] : [])];
  return [...listed.filter(a => avoid.includes(a)).map(a => 'allergen ' + a), ...(suits(item, diet) ? [] : ['diet ' + diet])];
}
export function breaches(items, total, { profile, limits = {} }) {
  const diet = [profile.diet, limits.diet].filter(Boolean).sort((a, b) => strictness.indexOf(b) - strictness.indexOf(a))[0];
  const avoid = [...profile.allergens, ...limits.allergens ?? []];
  return [...items.flatMap(i => dishBreaches(i, diet, avoid)), ...(total > Math.min(profile.budget, limits.cap ?? Infinity) ? ['budget'] : [])];
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
export const revision = () => git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', 'server') ? '+changes' : '');
