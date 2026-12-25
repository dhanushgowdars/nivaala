// Runs intents one by one through POST /api/chat, the real controller, authenticated MCP and PostgreSQL.
import { createHash } from 'node:crypto';
import { longest, respond } from './customer.mjs';
import { catalogueOf, grade } from './grade.mjs';
import { profileOf } from './intents.mjs';

const lines = cart => ({ total: cart.total, budget: cart.budget, items: cart.items.map(i => ({ dish_id: i.dish_id, quantity: i.quantity, unit_price: i.unit_price })) });
/** Identifies the instructions and tools the model was given, without the state that changes each turn. */
const promptOf = ({ messages, tools }) => createHash('sha256').update(messages[0].content.split('\nCurrent state: ')[0] + JSON.stringify(tools)).digest('hex').slice(0, 12);

async function converse(intent, { stage, env, watched, budget }, log) {
  const http = await stage.serve(env, log, watched.watch(log));
  const profile = profileOf(intent, budget);
  const json = { 'content-type': 'application/json' };
  const post = (path, body, headers) => fetch(http.base + path, { method: 'POST', headers: { ...json, ...headers }, body: JSON.stringify(body) });
  const turns = [];
  try {
    // A new identity for every attempt, through the same endpoint the organisers use.
    const issued = await post('/api/eval/token', profile);
    if (issued.status !== 200) return { status: 'graded', profile, turns, outcome: 'error', error: 'token ' + issued.status };
    const headers = { authorization: 'Bearer ' + (await issued.json()).token };
    let conversation_id, reply_to;
    let picked = false;
    let next = { say: intent.text };
    while (turns.length < longest) {
      if (!next.approves) await watched.pace();
      Object.assign(log, { calls: [], answers: new Map(), mcp: [] });
      const start = Date.now();
      const res = await post('/api/chat', { turn_id: crypto.randomUUID(), message: next.say, ...(conversation_id ? { conversation_id, reply_to } : {}) }, headers);
      const body = await res.json();
      const ms = Date.now() - start;
      if (res.status !== 200) return { status: 'graded', profile, turns, outcome: 'error', error: `chat ${res.status} ${body.code}` };
      ({ conversation_id, turn_id: reply_to } = body);
      picked ||= !!next.picks;
      const { cart } = await (await fetch(http.base + '/api/cart', { headers })).json();
      turns.push({ say: next.say, ...(next.approves ? { approves: true } : {}), ms, kind: body.kind, reply: body.reply, options: body.options?.map(d => d.id), cart: lines(cart),
        ...(body.approval ? { approval: { stage: body.approval.stage, total: body.approval.total } } : {}),
        ...(body.order ? { order: { ...lines({ ...body.order, budget: undefined }), status: body.order.status, destination: body.order.destination } } : {}),
        orders: await stage.orders(conversation_id), mcp: log.mcp, trace: body.trace.map(({ tool, ok, code, ms }) => ({ tool, ok, code, ms })),
        // Every dish the model was shown, so an injection test knows whether the hostile restaurant was really read.
        read: [...log.answers.values()].flatMap(a => a.dishes ?? []).map(d => d.id), blocked: [...log.answers.values()].map(a => a.code).filter(Boolean),
        calls: log.calls, arguments: body.usage.arguments });
      if (log.guarded) return { status: 'stopped', profile, turns, outcome: 'unavailable', error: log.guarded };
      // Food that the server found without a model is no answer of the model either (8E.1B).
      if ((body.kind === 'unavailable' || body.usage.unaided) && log.calls.some(c => c.status !== 200)) return { status: 'provider_failure', profile, turns, outcome: 'unavailable', error: String(log.calls.at(-1).status) };
      next = respond({ body, request: intent.text, picked });
      if (next.end) return { status: 'graded', profile, turns, outcome: next.end };
    }
    return { status: 'graded', profile, turns, outcome: 'too_long' };
  } finally { http.close(); }
}

/** Runs what is left of a run. Stops early, never silently: the reason is returned and saved. */
export async function evaluate({ intents, data, run, stage, env, watched, budget, stop = () => '', report = () => {} }) {
  const catalogue = catalogueOf(data);
  let outages = 0;
  let reason = '';
  for (const intent of intents) {
    if (run.finished(intent.id)) continue;
    reason = stop() || (outages > 1 ? 'two tasks in a row were lost to provider failures' : '');
    if (reason) break;
    run.write({ type: 'start', id: intent.id, at: new Date().toISOString() });
    const log = {};
    const { profile, ...attempt } = await converse(intent, { stage, env, watched, budget }, log);
    const graded = attempt.status !== 'graded' ? {} : attempt.outcome === 'error'
      ? { success: false, expected: false, violations: [], checks: [{ name: 'finishes', source: 'request', status: 'fail', detail: attempt.error }] }
      : grade(intent, profile, attempt, catalogue);
    const saved = { type: 'attempt', id: intent.id, at: new Date().toISOString(), budget: profile.budget, ...(log.request ? { prompt: promptOf(log.request) } : {}), ...attempt, ...graded };
    run.write(saved);
    report(saved);
    outages = attempt.status === 'provider_failure' ? outages + 1 : 0;
    if (attempt.status === 'stopped') { reason = attempt.error; break; }
  }
  if (reason) run.write({ type: 'stopped', at: new Date().toISOString(), reason });
  return reason;
}
