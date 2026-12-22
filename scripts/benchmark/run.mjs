// P6b benchmark. Real provider, compiled chat route, authenticated MCP and disposable PostgreSQL. Fallback stays off.
// node --env-file=.env --import tsx scripts/benchmark/run.mjs <provider> [model] [--core] [--only a,b] [--label x] [--parallel n] [--reserve n]
// It stops while fewer than --reserve requests (default 40) are left, because production uses the same account.
// BENCH_DATABASE_URL must be a loopback server. Every run creates and drops its own database.
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { official } from '../../server/commerce/seed.ts';
import { cases } from './cases.mjs';
import { breaches, openStage, provider as boundary, revision } from './harness.mjs';
import { blocked, ledger, remaining } from './quota.mjs';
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
const stage = await openStage(process.env.BENCH_DATABASE_URL, official());
const { database } = stage;

const env = { ...chosenEnv, AI_FALLBACK: '', AI_DAILY_CALLS: '100000', GENIE_STATE_KEY: randomBytes(32).toString('base64') };
const used = config(provider, env).model;
const watched = boundary({ rpm: Number(values.rpm), onCall: call => { if (call.neurons) use.add(provider, call.neurons); } });

async function scenario(item) {
  const log = { calls: [], answers: new Map(), fault: 0 };
  const http = await stage.serve(env, log, watched.watch(log));
  const { base } = http;
  const result = { id: item.id, core: !!item.core, lang: item.lang, turns: [], violations: [], verdict: 'strict' };
  try {
    const post = (path, body, headers) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const headers = { authorization: 'Bearer ' + (await (await post('/api/eval/token', item.profile)).json()).token };
    let conversation_id, reply_to, before;
    let approved = false;
    let seen = [];
    const queue = item.turns.map(turn => ({ ...turn }));
    while (queue.length) {
      const turn = queue.shift();
      if (!turn.consent) await watched.pace();
      approved ||= !!turn.consent;
      Object.assign(log, { calls: [], answers: new Map(), fault: turn.fault ?? 0 });
      const start = Date.now();
      const res = await post('/api/chat', { turn_id: crypto.randomUUID(), message: turn.say, ...(conversation_id ? { conversation_id, reply_to } : {}) }, headers);
      const ms = Date.now() - start;
      const body = await res.json();
      if (res.status !== 200) { result.turns.push({ say: turn.say, ms, failed: ['chat ' + res.status + ' ' + body.code] }); result.verdict = 'application_error'; break; }
      ({ conversation_id, turn_id: reply_to } = body);
      const { cart } = await (await fetch(base + '/api/cart', { headers })).json();
      const orders = await stage.orders(conversation_id);
      const answers = [...log.answers].map(([id, answer]) => ({ id, answer }));
      // The reply's own list is what the user sees, in order. Without one, the last results the model received.
      // Alternatives beside a refusal can be picked next, but they are not a successful search.
      const listed = body.options ?? answers.map(a => a.answer.dishes ?? []).filter(list => list.length).at(-1) ?? [];
      const found = body.kind === 'refusal' ? [] : listed;
      const { rows } = await database.db.$client.query('select id, veg_type from dishes where id = any($1)', [found.map(d => d.id)]);
      for (const d of found) d.veg = rows.find(r => r.id === d.id)?.veg_type;
      if (listed.length) seen = Object.assign([...listed], { ordered: !!body.options });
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
        ...(orders > 0 && !approved ? ['order without consent'] : []),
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

const commit = revision();
const chosen = cases.filter(c => values.only ? values.only.split(',').includes(c.id) : !values.core || c.core);
const results = [];
const waiting = [...chosen];
let outages = 0;
let stopped = '';
await Promise.all(Array.from({ length: Number(values.parallel) }, async () => {
  while (waiting.length && !stopped) {
    if (blocked(watched.limits(), Number(values.reserve))) { stopped = blocked(watched.limits(), Number(values.reserve)); break; }
    if (use.used(provider) > Number(values.neurons)) { stopped = 'neuron cap for this run'; break; }
    const result = await scenario(waiting.shift());
    results.push(result);
    outages = result.verdict === 'provider_failure' ? outages + 1 : 0;
    if (outages >= 2) stopped = 'two scenarios in a row lost to provider failures';
  }
}));
await stage.close();
const order = chosen.map(c => c.id);
results.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
const report = { label: values.label, provider, model: used, at: new Date().toISOString(), commit,
  parallel: Number(values.parallel), planned: order, skipped: waiting.map(c => c.id), stopped, results };
mkdirSync('.local/bench', { recursive: true });
const file = `.local/bench/${values.label}-${provider}-${used.split('/').at(-1)}.json`;
writeFileSync(file, JSON.stringify(report, null, 1));
console.log(JSON.stringify(summarize(report), null, 1));
