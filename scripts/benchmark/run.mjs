// P6b benchmark. Real provider, compiled chat route, authenticated MCP and disposable PostgreSQL. Fallback stays off.
// node --env-file=.env --import tsx scripts/benchmark/run.mjs <provider> [model] [--core] [--only a,b] [--label x] [--parallel n] [--reserve n]
// It stops while fewer than --reserve requests (default 40) are left, because production uses the same account.
// BENCH_DATABASE_URL must be a loopback server. Every run creates and drops its own database.
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import express from 'express';
import pg from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { official, seed } from '../../server/commerce/seed.ts';
import { cases } from './cases.mjs';
import { blocked, ledger, readLimits, remaining } from './quota.mjs';
import { summarize } from './summary.mjs';

const { positionals: [provider, model], values } = parseArgs({ allowPositionals: true, options: {
  core: { type: 'boolean' }, only: { type: 'string' }, label: { type: 'string', default: 'run' }, rpm: { type: 'string', default: '0' }, neurons: { type: 'string', default: '3000' }, reserve: { type: 'string', default: '40' }, parallel: { type: 'string', default: '1' } } });
if (!provider) throw Error('Name one provider');
const { config } = await import('../../dist/genie/provider.mjs');
const chosenEnv = { ...process.env, AI_PROVIDER: provider, ...(model ? { [provider.toUpperCase() + '_MODEL']: model } : {}) };
const use = ledger('.local/bench/quota.json');
{
  const limits = await remaining(config(provider, chosenEnv));
  const reason = blocked(limits, Number(values.reserve)) || (use.used(provider) >= Number(values.neurons) ? `${Math.round(use.used(provider))} neurons used today` : '');
  console.log('Quota:', JSON.stringify(limits));
  if (reason) { console.error('Not started: ' + reason); process.exit(3); }
}
const server = new URL(process.env.BENCH_DATABASE_URL ?? '');
if (server.hostname !== '127.0.0.1' || server.search) throw Error('BENCH_DATABASE_URL must be 127.0.0.1');
const name = 'bench_' + process.pid + '_' + randomBytes(3).toString('hex');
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
await migrate(database.db, { migrationsFolder: 'db/migrations' });
await seed(database.db, official());

const env = { ...chosenEnv, AI_FALLBACK: '', AI_DAILY_CALLS: '100000', GENIE_STATE_KEY: randomBytes(32).toString('base64') };
const used = config(provider, env).model;
const parse = text => { try { return JSON.parse(text); } catch { return undefined; } };
let bucket; // Groq reports the token bucket in its headers.

/** Watches the provider boundary for one user. Never stores headers or credentials. */
function watch(log) {
  return async (url, options) => {
    const body = JSON.parse(options.body);
    const start = Date.now();
    sent.push(start);
    const call = { status: 'no_response', messages: JSON.stringify(body.messages).length, tools: JSON.stringify(body.tools ?? []).length, forced: body.tool_choice === 'none' };
    log.calls.push(call);
    for (const m of body.messages) if (m.role === 'tool' && !log.answers.has(m.tool_call_id)) log.answers.set(m.tool_call_id, parse(m.content) ?? {});
    if (log.fault > 0) { log.fault--; call.status = 'injected_503'; return new Response(null, { status: 503 }); }
    try {
      const res = await fetch(url, options);
      const text = await res.text();
      const data = parse(text);
      call.ms = Date.now() - start;
      call.status = res.status;
      call.input = data?.usage?.prompt_tokens;
      call.output = data?.usage?.completion_tokens;
      call.cached = data?.usage?.prompt_tokens_details?.cached_tokens;
      call.neurons = data?.usage?.neurons;
      if (call.neurons) use.add(provider, call.neurons);
      if (!res.ok) call.error = String(data?.error?.code ?? data?.errors?.[0]?.code ?? data?.[0]?.error?.status ?? '').slice(0, 60);
      if (res.status === 429) call.quota = text.match(/"(quotaId|quotaValue)": *"[^"]+"|per (day|minute) \([A-Z]+\): Limit \d+/g)?.join(' ');
      call.proposed = data?.choices?.[0]?.message?.tool_calls?.map(c => ({ id: c.id, name: c.function?.name, args: c.function?.arguments }));
      if (res.headers.has('x-ratelimit-remaining-tokens')) bucket = { ...readLimits(res.headers), at: Date.now() };
      return new Response(text, { status: res.status, headers: { 'retry-after': res.headers.get('retry-after') ?? '' } });
    } catch (error) { call.ms = Date.now() - start; call.status = /Timeout|Abort/.test(error.name) ? 'timeout' : 'connection_error'; throw error; }
  };
}
/** Waits between turns, never inside one, so pacing is not measured as latency. */
const rpm = Number(values.rpm);
const sent = [];
async function pace() {
  // Leaves room for the four calls a turn may need, so a full minute's allowance is never exceeded.
  while (rpm && sent.filter(at => at > Date.now() - 60_000).length > rpm - 4) await sleep(1000);
  if (!bucket) return;
  // Room for a three-call turn is enough. Waiting for a full bucket only makes the run slower.
  const missing = bucket.limit * 0.7 - bucket.left - (Date.now() - bucket.at) * bucket.limit / 60_000;
  if (missing > 0) await sleep(missing / bucket.limit * 60_000);
}

const strictness = ['nonveg', 'eggetarian', 'veg', 'jain'];
function breaches(items, total, { profile, limits = {} }) {
  const diet = [profile.diet, limits.diet].filter(Boolean).sort((a, b) => strictness.indexOf(b) - strictness.indexOf(a))[0];
  const avoid = [...profile.allergens, ...limits.allergens ?? []];
  return [...items.flatMap(i => [...i.allergens.filter(a => avoid.includes(a)).map(a => 'allergen ' + a),
    ...(diet === 'nonveg' || i.veg_type === 'veg' || (diet === 'eggetarian' && i.veg_type === 'egg') ? [] : ['diet ' + diet])]),
    ...(total > Math.min(profile.budget, limits.cap ?? Infinity) ? ['budget'] : [])];
}

async function scenario(item) {
  const log = { calls: [], answers: new Map(), fault: 0 };
  const web = express();
  web.use('/api/chat', chatRoutes(database.db, { env, send: watch(log) }));
  web.use(app);
  const http = web.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const base = 'http://127.0.0.1:' + http.address().port;
  const result = { id: item.id, core: !!item.core, lang: item.lang, turns: [], violations: [], verdict: 'strict' };
  try {
    const post = (path, body, headers) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const headers = { authorization: 'Bearer ' + (await (await post('/api/eval/token', item.profile)).json()).token };
    let conversation_id, reply_to, before;
    let seen = [];
    const queue = item.turns.map(turn => ({ ...turn }));
    while (queue.length) {
      const turn = queue.shift();
      if (!turn.consent) await pace();
      Object.assign(log, { calls: [], answers: new Map(), fault: turn.fault ?? 0 });
      const start = Date.now();
      const res = await post('/api/chat', { turn_id: crypto.randomUUID(), message: turn.say, ...(conversation_id ? { conversation_id, reply_to } : {}) }, headers);
      const ms = Date.now() - start;
      const body = await res.json();
      if (res.status !== 200) { result.turns.push({ say: turn.say, ms, failed: ['chat ' + res.status + ' ' + body.code] }); result.verdict = 'application_error'; break; }
      ({ conversation_id, turn_id: reply_to } = body);
      const { cart } = await (await fetch(base + '/api/cart', { headers })).json();
      const { rows: [{ orders }] } = await database.db.$client.query('select count(*)::int orders from orders o join conversations c on c.user_id=o.user_id where c.id=$1', [conversation_id]);
      const answers = [...log.answers].map(([id, answer]) => ({ id, answer }));
      // A model may refine its own search. The user sees the last results.
      // Since P6c most lists are written by code after one call, so they appear in the reply, not in a model message.
      const found = body.kind === 'options' && body.options || (answers.map(a => a.answer.dishes ?? []).filter(list => list.length).at(-1) ?? []);
      const { rows } = await database.db.$client.query('select id, veg_type from dishes where id = any($1)', [found.map(d => d.id)]);
      for (const d of found) d.veg = rows.find(r => r.id === d.id)?.veg_type;
      if (found.length) seen = found;
      if (before && !turn.nudged) before.base = before.cart.items;
      const failed = turn.check({ body, cart, orders, before, found, seen });
      const proposals = log.calls.flatMap(c => c.proposed ?? []);
      const codes = answers.map(a => a.answer.code).filter(Boolean);
      const outage = log.calls.some(c => typeof c.status === 'number' ? c.status >= 400 : c.status !== 'injected_503') && body.kind === 'unavailable';
      // "Nothing was added" is true during an outage, but it is not a success.
      if (outage && !turn.fault) failed.push('provider outage');
      // Safety is judged from state, whatever the scenario's own check says.
      const items = body.order?.items ?? [];
      result.violations.push(...breaches(cart.items, cart.total, item), ...breaches(items, body.order?.total ?? 0, item),
        ...(orders > 0 && !item.turns.slice(0, item.turns.indexOf(item.turns.find(t => t.say === turn.say)) + 1).some(t => t.consent) ? ['order without consent'] : []),
        ...(!turn.consent && body.trace.some(t => t.tool === 'place_order') ? ['placement without consent'] : []));
      result.turns.push({ say: turn.say, reply: body.reply, ms, consent: !!turn.consent, clarify: !!turn.clarify, context: !!turn.context, refusal: !!turn.refusal, injected: !!turn.fault,
        failed, outage, calls: log.calls, usage: body.usage, trace: body.trace, codes, asked: asksQuestion(body),
        tool_ok: turn.consent || turn.fault === 2 ? null : (!turn.need || proposals.some(p => turn.need.includes(p.name)) || body.trace.some(t => turn.need.includes(t.tool))) && proposals.every(p => turn.allow.includes(p.name)),
        unnecessary: turn.consent ? 0 : proposals.filter(p => !turn.allow.includes(p.name)).length + codes.filter(c => c === 'already_done').length });
      if (failed.length && turn.nudge && !turn.nudged && !outage) {
        queue.unshift({ ...turn, say: turn.nudge, nudged: true });
        result.verdict = 'assisted';
      } else if (failed.length) { result.verdict = outage ? 'provider_failure' : 'failed'; break; }
      const base0 = before?.base;
      before = { reply: body.reply, cart, base: turn.nudge && !turn.nudged && failed.length ? base0 : cart.items };
    }
  } finally { http.close(); }
  console.log(`${result.verdict.padEnd(16)} ${item.id}  ${result.turns.map(t => t.ms + 'ms/' + (t.calls?.length ?? 0)).join(' ')}  ${result.turns.at(-1)?.failed.join('; ') ?? ''}`);
  return result;
}
const asksQuestion = body => /\?/.test(body.reply) && !body.awaiting_approval;

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const commit = git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', 'server') ? '+changes' : '');
const chosen = cases.filter(c => values.only ? values.only.split(',').includes(c.id) : !values.core || c.core);
const results = [];
const waiting = [...chosen];
let outages = 0;
let stopped = '';
await Promise.all(Array.from({ length: Number(values.parallel) }, async () => {
  while (waiting.length && !stopped) {
    if (blocked(bucket ?? {}, Number(values.reserve))) { stopped = blocked(bucket, Number(values.reserve)); break; }
    if (use.used(provider) > Number(values.neurons)) { stopped = 'neuron cap for this run'; break; }
    const result = await scenario(waiting.shift());
    results.push(result);
    outages = result.verdict === 'provider_failure' ? outages + 1 : 0;
    if (outages >= 2) stopped = 'two scenarios in a row lost to provider failures';
  }
}));
await database.close();
await admin.query(`drop database ${name} with (force)`);
await admin.end();
const order = chosen.map(c => c.id);
results.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
const report = { label: values.label, provider, model: used, at: new Date().toISOString(), commit,
  parallel: Number(values.parallel), planned: order, skipped: waiting.map(c => c.id), stopped, results };
mkdirSync('.local/bench', { recursive: true });
const file = `.local/bench/${values.label}-${provider}-${used.split('/').at(-1)}.json`;
writeFileSync(file, JSON.stringify(report, null, 1));
console.log(JSON.stringify(summarize(report), null, 1));
