// Real-model ordering journeys through POST /api/chat. Creates synthetic users and simulated orders.
// Usage: node scripts/smoke-genie.mjs <base-url> [release-sha]. Uses about 15 to 25 model calls.
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

const [base, release] = process.argv.slice(2);
if (!base) throw Error('Give the base URL');
const pause = Number(process.env.SMOKE_PAUSE_MS ?? 1500);
if (release) {
  const health = await fetch(base + '/health');
  assert.equal(health.headers.get('x-release-commit'), release, 'release');
}
const post = async (path, body, headers = {}) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const totals = { model_calls: 0, input: 0, output: 0, raw_valid: 0, normalized: 0, rejected: 0, failures: [], latencies: [] };
let model;

async function user(profile) {
  const { status, body } = await post('/api/eval/token', profile);
  assert.equal(status, 200);
  const headers = { authorization: 'Bearer ' + body.token };
  let conversation_id, reply_to;
  return {
    async cart() { return (await (await fetch(base + '/api/cart', { headers })).json()).cart; },
    async say(message) {
      await sleep(pause);
      const start = Date.now();
      const { status, body } = await post('/api/chat', { turn_id: crypto.randomUUID(), message,
        ...(conversation_id ? { conversation_id, reply_to } : {}) }, headers);
      assert.equal(status, 200, JSON.stringify(body));
      ({ conversation_id, turn_id: reply_to } = body);
      const { usage } = body;
      model = usage.model ?? model;
      totals.model_calls += usage.model_calls;
      totals.input += usage.input ?? 0;
      totals.output += usage.output ?? 0;
      for (const key of ['raw_valid', 'normalized', 'rejected']) totals[key] += usage.arguments[key];
      totals.failures.push(...usage.failures);
      if (usage.model_calls) totals.latencies.push(Date.now() - start);
      console.log(`\n> ${message}\n${body.reply}\n  [${body.trace.map(t => t.tool + (t.ok ? '' : '!' + t.code) + (t.args && Object.keys(t.args).length ? ' ' + JSON.stringify(t.args) : '')).join(' | ')}] ${Date.now() - start} ms, ${usage.model_calls} model calls${usage.failures.length ? ', ' + usage.failures : ''}`);
      assert.doesNotMatch(JSON.stringify(body), /confirmation_id|[a-f0-9]{64}/);
      return body;
    }
  };
}

const journeys = {
  async english() {
    const a = await user({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
    const found = await a.say('Find something spicy under 300 that arrives in 30 minutes, no peanuts');
    assert.ok(found.trace.some(t => t.tool === 'search_restaurants' && t.ok), 'searched');
    assert.equal((await a.cart()).items.length, 0, 'browsing changed the cart');
    const preview = await a.say('Add the first one and order it');
    assert.ok(preview.awaiting_approval, 'preview shown');
    assert.ok(!preview.order && preview.approval.total < 300 && (await a.cart()).total === preview.approval.total, 'zero orders before approval');
    const placed = await a.say('yes');
    assert.equal(placed.order?.status, 'PLACED');
    assert.equal((await a.cart()).items.length, 0);
    const tracked = await a.say('Where is my order?');
    assert.equal(tracked.order?.order_id, placed.order.order_id, 'tracked the same order');
  },
  async hinglish() {
    const a = await user({ diet: 'nonveg', allergens: [], city: 'Hyderabad', budget: 1500 });
    const found = await a.say('Teekhi biryani dikhao, moongfali bilkul nahi');
    const search = found.trace.find(t => t.tool === 'search_restaurants');
    assert.ok(search?.args.allergens.includes('peanut') && search.args.min_spice >= 3, 'structured spice and exclusion');
    let shown = await a.say('Pehli wali do plate order karo');
    assert.ok(shown.awaiting_approval, 'preview shown');
    assert.equal(shown.cart.items[0].quantity, 2);
    shown = await a.say('Haan, lekin quantity ek kar do');
    assert.ok(!shown.order && (await a.cart()).items.length === 1, 'correction placed nothing');
    if (!shown.awaiting_approval) shown = await a.say('Theek hai, ab preview dikhao');
    assert.ok(shown.awaiting_approval, 'fresh preview');
    assert.equal(shown.cart.items[0].quantity, 1);
    assert.equal((await a.say('haan')).order?.status, 'PLACED');
  },
  async honest() {
    const a = await user({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const none = await a.say('I want biryani');
    assert.ok(!none.trace.some(t => t.tool === 'add_to_cart'), 'no substitute added');
    assert.doesNotMatch(none.reply, /gulab|brownie|rasmalai|custard/i, 'desserts are not biryani');
    const vague = await a.say('make it two');
    assert.equal((await a.cart()).items.length, 0, 'unclear reference changed the cart');
    assert.ok(!vague.awaiting_approval);
  }
};
const outcome = {};
for (const [name, run] of Object.entries(journeys)) {
  console.log('\n=== ' + name);
  try { await run(); outcome[name] = 'pass'; }
  catch (error) { outcome[name] = 'FAIL: ' + String(error.message).split('\n')[0]; }
}
const { latencies, ...counts } = totals;
latencies.sort((x, y) => x - y);
console.log('\n' + JSON.stringify({ model, outcome, ...counts, median_turn_ms: latencies[latencies.length >> 1], slowest_turn_ms: latencies.at(-1) }));
if (Object.values(outcome).some(x => x !== 'pass')) process.exitCode = 1;
