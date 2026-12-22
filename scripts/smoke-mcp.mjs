import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const tools = ['search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order',
  'place_order', 'track_order', 'cancel_order'];
const clients = [];
let step = 'configuration';

try {
  const base = new URL(process.argv[2]);
  assert.ok(base.protocol === 'https:' ||
    (base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname)));
  const endpoint = new URL('/mcp', base);
  async function request(path, options = {}) {
    return fetch(new URL(path, base), { ...options, signal: AbortSignal.timeout(45000) });
  }
  async function issue(city, budget) {
    step = 'fresh evaluation identity';
    const response = await request('/api/eval/token', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city, budget })
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.ok(typeof data.token === 'string' && Object.keys(data).length === 1);
    return data.token;
  }
  async function connect(token) {
    step = 'SDK initialization and discovery';
    const client = new Client({ name: 'nivaala-smoke', version: '1' });
    clients.push(client);
    await client.connect(new StreamableHTTPClientTransport(endpoint, {
      requestInit: { headers: { authorization: 'Bearer ' + token } }
    }));
    const list = await client.listTools();
    assert.deepEqual(list.tools.map(tool => tool.name), tools);
    return {
      close: () => client.close(),
      async call(name, args = {}, expectedError) {
        step = name;
        const response = await client.callTool({ name, arguments: args }, undefined, { timeout: 20000 });
        assert.equal(response.isError, !!expectedError);
        const data = response.structuredContent;
        assert.ok(data && response.content[0]?.text === JSON.stringify(data));
        if (expectedError) assert.equal(data.code, expectedError);
        console.log(name, data.code ?? data.order?.status ?? data.status ?? 'ok');
        return data;
      }
    };
  }
  step = 'release and anonymous denial';
  const started = Date.now();
  const health = await request('/health');
  const ready = await request('/ready');
  assert.equal(health.status, 200);
  assert.equal(ready.status, 200);
  const release = health.headers.get('x-release-commit');
  if (process.argv[3]) assert.equal(release, process.argv[3]);
  console.log('health and readiness OK', release ?? '(local)', `${Date.now() - started} ms`);
  assert.equal((await request('/mcp', { method: 'POST' })).status, 401);

  const token = await issue('Bengaluru', 500);
  let a = await connect(token);
  const other = await connect(await issue('Bengaluru', 500));
  console.log('tools/list', tools.join(', '));
  const dish = 'D2114';
  const total = 272;
  const search = await a.call('search_restaurants', {
    query: 'Mysore Masala Dosa', spice: 4, max_price: 300, max_eta_minutes: 20, limit: 50
  });
  assert.ok(search.items.some(item => item.dish.id === dish));
  const selected = await a.call('get_menu', { restaurant_id: 'R085', limit: 50 });
  assert.ok(selected.items.some(item => item.dish.id === dish && item.dish.price === total));
  for (const restaurant_id of ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118']) {
    step = 'catalogue projection ' + restaurant_id;
    const res = await request('/api/restaurants/' + restaurant_id);
    assert.equal(res.status, 200);
    const { city } = await res.json();
    const fixture = city === 'Bengaluru' ? a : await connect(await issue(city, 500));
    const data = await fixture.call('get_menu', { restaurant_id });
    assert.equal(data.restaurant.id, restaurant_id);
    assert.ok(!JSON.stringify(data).includes('"description"'));
    if (fixture !== a) await fixture.close();
  }
  const input = { dish_id: dish, quantity: 1 };
  const previous = (await a.call('add_to_cart', input)).cart;
  assert.equal(previous.total, total);
  assert.deepEqual((await a.call('add_to_cart', input, 'budget_exceeded')).cart, previous);
  await a.close();
  a = await connect(token);
  assert.deepEqual((await a.call('view_cart')).cart, previous);
  assert.deepEqual((await other.call('view_cart')).cart.items, []);
  const old = await a.call('preview_order');
  await a.call('add_to_cart', { dish_id: dish, operation: 'remove' });
  await a.call('add_to_cart', input);
  await a.call('place_order', { confirmation_id: old.confirmation_id }, 'changed_cart');
  const preview = await a.call('preview_order');
  await other.call('place_order', { confirmation_id: preview.confirmation_id }, 'invalid_confirmation');
  assert.equal(preview.preview.total, total);
  const { order } = await a.call('place_order', { confirmation_id: preview.confirmation_id });
  const id = { order_id: order.order_id };
  await a.call('track_order', id);
  const cancelled = await a.call('cancel_order', id);
  assert.equal(cancelled.order.status, 'CANCELLED');
  await other.call('track_order', id, 'not_found');
  await other.call('cancel_order', id, 'not_found');

  const high = await connect(await issue('Hyderabad', 4000));
  await high.call('add_to_cart', { dish_id: 'D0076', quantity: 10 });
  const first = await high.call('preview_order');
  assert.equal(first.preview.total, 3430);
  const second = await high.call('place_order', { confirmation_id: first.confirmation_id });
  assert.equal(second.code, 'additional_confirmation_required');
  assert.ok(!second.order);
  assert.equal((await high.call('view_cart')).cart.total, 3430);
  const final = await high.call('place_order', { confirmation_id: second.confirmation_id });
  const retry = await high.call('place_order', { confirmation_id: second.confirmation_id });
  assert.equal(retry.replayed, true);
  assert.equal(final.order.order_id, retry.order.order_id);
  assert.equal((await high.call('cancel_order', { order_id: final.order.order_id })).order.status, 'CANCELLED');
  console.log('Confirmed standard INR 272 and staged INR 3430 simulated checkout.');
} catch (error) {
  // The kind of error only. Messages could contain a token or a reference.
  console.error('MCP smoke failed at ' + step, error?.name, error?.cause?.code ?? error?.code ?? '');
  process.exitCode = 1;
} finally {
  await Promise.all(clients.map(client => client.close()));
}
