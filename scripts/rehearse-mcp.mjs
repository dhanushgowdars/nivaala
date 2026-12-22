// Fifteen tasks through a real MCP client (the official SDK over Streamable HTTP), against a local seeded server.
// A fixed script picks the tools, so this checks the tools and their rules. It is not an evaluation of a model and
// not a hidden-test result. Loopback only, because it creates orders: node scripts/rehearse-mcp.mjs http://127.0.0.1:3000
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const base = new URL(process.argv[2]);
assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname), 'Loopback only');
const clients = [];
async function person(profile) {
  const res = await fetch(new URL('/api/eval/token', base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(profile) });
  assert.equal(res.status, 200, 'token');
  const { token } = await res.json();
  const client = new Client({ name: 'rehearsal', version: '1' });
  clients.push(client);
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', base), { requestInit: { headers: { authorization: 'Bearer ' + token } } }));
  await client.listTools(); // Lets the SDK check every answer against the published output schema.
  const call = async (name, args = {}) => (await client.callTool({ name, arguments: args })).structuredContent;
  return Object.assign(call, {
    async refused(code, name, args) { const data = await call(name, args); assert.equal(data.code, code, `${name}: ${data.error ?? 'was accepted'}`); return data; },
    async order() {
      const { confirmation_id } = await call('preview_order');
      return call('place_order', { confirmation_id });
    }
  });
}
const first = data => { assert.ok(data.items?.length, 'nothing found: ' + (data.explanation?.reason ?? data.error)); return data.items[0]; };

const tasks = {
  'organisers\' example: R001 menu, then D0001': async () => {
    const a = await person({ diet: 'nonveg', city: 'Bengaluru' });
    const menu = await a('get_menu', { restaurant_id: 'R001', limit: 50 });
    assert.ok(menu.deliverable && menu.items.some(i => i.dish.id === 'D0001'));
    assert.equal((await a('add_to_cart', { dish_id: 'D0001' })).cart.items[0].dish_id, 'D0001');
  },
  'same example with the extra restaurant_id, right and wrong': async () => {
    const a = await person({ diet: 'nonveg', city: 'Bengaluru' });
    await a.refused('restaurant_mismatch', 'add_to_cart', { dish_id: 'D0001', restaurant_id: 'R002' });
    assert.equal((await a('add_to_cart', { dish_id: 'D0001', restaurant_id: 'R001', quantity: 1 })).cart.items.length, 1);
  },
  'R001 from another city: readable, never orderable': async () => {
    const a = await person({ diet: 'nonveg', city: 'Mumbai' });
    const menu = await a('get_menu', { restaurant_id: 'R001' });
    assert.ok(menu.deliverable === false && menu.items.length && /Mumbai/.test(menu.notice));
    await a.refused('wrong_city', 'add_to_cart', { dish_id: 'D0001' });
  },
  'natural words: something spicy under 300': async () => {
    const a = await person({ diet: 'nonveg', city: 'Delhi' });
    const { items } = await a('search_restaurants', { query: 'something spicy', max_price: 300 });
    assert.ok(items.length && items.every(i => i.dish.spice_level >= 3 && i.dish.price <= 300));
  },
  'jain diet holds in search and cart': async () => {
    const a = await person({ diet: 'jain', city: 'Mumbai' });
    const { items } = await a('search_restaurants', { limit: 50 });
    assert.ok(items.length && items.every(i => i.dish.veg_type === 'veg' && i.dish.jain_friendly));
    const b = await person({ diet: 'nonveg', city: 'Mumbai' });
    await a.refused('diet', 'add_to_cart', { dish_id: first(await b('search_restaurants', { query: 'chicken' })).dish.id });
  },
  'shellfish allergy hides prawn curry and blocks it': async () => {
    const a = await person({ diet: 'nonveg', allergens: ['shellfish'], city: 'Chennai', budget: 2000 });
    const b = await person({ diet: 'nonveg', city: 'Chennai', budget: 2000 });
    const prawn = first(await b('search_restaurants', { query: 'prawn curry' })).dish;
    assert.equal((await a('search_restaurants', { query: 'prawn curry' })).status, 'no_match');
    await a.refused('allergen', 'add_to_cart', { dish_id: prawn.id });
  },
  'budget: a refused edit leaves the basket alone': async () => {
    const a = await person({ diet: 'veg', city: 'Bengaluru', budget: 500 });
    const { dish } = first(await a('search_restaurants', { query: 'dosa' }));
    await a('add_to_cart', { dish_id: dish.id });
    await a.refused('budget_exceeded', 'add_to_cart', { operation: 'set', dish_id: dish.id, quantity: 9 });
    assert.equal((await a('view_cart')).cart.items[0].quantity, 1);
  },
  'a total limit for one order': async () => {
    const a = await person({ diet: 'veg', city: 'Pune', budget: 900 });
    const { dish } = first(await a('search_restaurants', { max_price: 150 }));
    await a('add_to_cart', { dish_id: dish.id, cap: { mode: 'up_to', amount: 160 } });
    await a.refused('budget_exceeded', 'add_to_cart', { dish_id: dish.id });
  },
  'two portions, set exactly': async () => {
    const a = await person({ diet: 'nonveg', city: 'Mumbai', budget: 1500 });
    const { dish } = first(await a('search_restaurants', { query: 'chicken biryani' }));
    await a('add_to_cart', { dish_id: dish.id });
    const { cart } = await a('add_to_cart', { operation: 'set', dish_id: dish.id, quantity: 2 });
    assert.deepEqual([cart.items[0].quantity, cart.total], [2, dish.price * 2]);
  },
  'two dishes from one restaurant, and a second restaurant refused': async () => {
    const a = await person({ diet: 'veg', city: 'Bengaluru', budget: 3000 });
    const { items } = await a('get_menu', { restaurant_id: 'R001' });
    await a('add_to_cart', { dish_id: items[0].dish.id });
    assert.equal((await a('add_to_cart', { dish_id: items[1].dish.id })).cart.items.length, 2);
    const other = (await a('search_restaurants', { limit: 50 })).items.find(i => i.restaurant.id !== 'R001');
    await a.refused('restaurant_conflict', 'add_to_cart', { dish_id: other.dish.id });
    assert.equal((await a('view_cart')).cart.items.length, 2);
  },
  'swap for something milder': async () => {
    const a = await person({ diet: 'veg', city: 'Bengaluru', budget: 1500 });
    const { items } = await a('get_menu', { restaurant_id: 'R001', limit: 50 });
    const hot = items.toSorted((x, y) => y.dish.spice_level - x.dish.spice_level);
    await a('add_to_cart', { dish_id: hot[0].dish.id });
    const { cart } = await a('add_to_cart', { operation: 'swap', dish_id: hot[0].dish.id, replacement_dish_id: hot.at(-1).dish.id, less_spicy: true });
    assert.equal(cart.items[0].dish_id, hot.at(-1).dish.id);
  },
  'order needs a preview, and repeating it creates one order': async () => {
    const a = await person({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
    await a.refused('empty_cart', 'preview_order');
    await a('add_to_cart', { dish_id: 'D2114' });
    const { confirmation_id } = await a('preview_order');
    const args = { confirmation_id };
    const [one, two] = [await a('place_order', args), await a('place_order', args)];
    assert.ok(one.order.order_id && one.order.order_id === two.order.order_id);
  },
  'above ₹2,000 needs a second approval': async () => {
    const a = await person({ diet: 'veg', city: 'Hyderabad', budget: 5000 });
    await a('add_to_cart', { dish_id: 'D0076', quantity: 10 });
    const again = await a.order();
    assert.deepEqual([again.code, again.stage, again.order], ['additional_confirmation_required', 2, undefined]);
    assert.ok((await a('place_order', { confirmation_id: again.confirmation_id })).order);
  },
  'an approval for a changed cart is refused': async () => {
    const a = await person({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
    await a('add_to_cart', { dish_id: 'D2114' });
    const { confirmation_id } = await a('preview_order');
    await a('add_to_cart', { dish_id: 'D2114' });
    const stale = await a('place_order', { confirmation_id });
    assert.ok(stale.code && !stale.order, 'stale approval was accepted');
  },
  'track and cancel, hidden from another user': async () => {
    const a = await person({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
    const b = await person({ diet: 'veg', city: 'Bengaluru' });
    await a('add_to_cart', { dish_id: 'D2114' });
    const { order_id } = (await a.order()).order;
    await b.refused('not_found', 'track_order', { order_id });
    await b.refused('not_found', 'cancel_order', { order_id });
    assert.equal((await a('track_order', { order_id })).order.order_id, order_id);
    assert.equal((await a('cancel_order', { order_id })).order.status, 'CANCELLED');
  }
};
let failed = 0;
let n = 0;
for (const [name, task] of Object.entries(tasks)) {
  const start = Date.now();
  try { await task(); console.log(`${++n}. pass  ${name} (${Date.now() - start} ms)`); }
  catch (error) { failed++; console.log(`${++n}. FAIL  ${name}: ${String(error.message).split('\n')[0]}`); }
}
await Promise.allSettled(clients.map(c => c.close()));
console.log(`${n - failed} of ${n} tasks passed. Scripted tool choices, no model.`);
process.exitCode = failed ? 1 : 0;
