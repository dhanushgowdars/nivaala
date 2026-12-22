import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv';

const names = ['search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order',
  'place_order', 'track_order', 'cancel_order'];

export async function mcpTests(t, db, request, base) {
  const endpoint = new URL('/mcp', base);
  const profile = { city: 'Pune', diet: 'veg', allergens: ['peanut', 'shellfish'], budget: 400 };
  const add = { dish_id: 'D8000' };
  const count = async () => Number((await db.execute(sql`select count(*) from orders`)).rows[0].count);
  const validateError = new Map();
  async function connect(token) {
    const client = new Client({ name: 'nivaala-test', version: '1' });
    t.after(() => client.close());
    const headers = { authorization: 'Bearer ' + token };
    await client.connect(new StreamableHTTPClientTransport(endpoint, { requestInit: { headers } }));
    return {
      client, headers, token,
      async call(name, args = {}, error) {
        const response = await client.callTool({ name, arguments: args }, undefined, { timeout: 8000 });
        const data = response.structuredContent;
        assert.ok(data && response.content[0]?.type === 'text');
        assert.ok(response.content[0].text === JSON.stringify(data));
        assert.equal(response.isError, !!error, name + ': ' + (data.code ?? 'success'));
        if (error) assert.equal(data.code, error);
        if (error && validateError.has(name)) assert.ok(validateError.get(name)(data).valid);
        return data;
      }
    };
  }
  const issue = async (patch = {}) => {
    const data = await request({}, { ...profile, ...patch }, 'eval/token');
    assert.deepEqual(Object.keys(data), ['token']);
    return data.token;
  };
  await t.test('MCP denies access on every method and rejects disallowed browser origins', async () => {
    for (const method of ['POST', 'GET', 'DELETE']) {
      for (const auth of [undefined, 'Basic bad', 'Bearer', 'Bearer bad', 'Bearer ' + '0'.repeat(43)]) {
        const headers = auth ? { authorization: auth } : {};
        const res = await fetch(endpoint, { method, headers });
        assert.equal(res.status, 401);
        assert.match(res.headers.get('www-authenticate'), /^Bearer/);
      }
    }
    const signup = await fetch(base + '/api/auth/signup', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-nivaala': '1' },
      body: JSON.stringify({ email: crypto.randomUUID() + '@example.org', password: crypto.randomUUID(),
        profile: { ...profile, address: 'Private', latitude: 18, longitude: 73 } })
    });
    assert.equal(signup.status, 201);
    assert.equal((await fetch(endpoint, { headers: { cookie: signup.headers.get('set-cookie').split(';')[0] } })).status, 401);
    const token = await issue();
    const headers = { authorization: 'Bearer ' + token };
    assert.equal((await fetch(endpoint, { headers })).status, 405);
    assert.equal((await fetch(endpoint, { headers: { ...headers, origin: 'https://untrusted.example' } })).status, 403);
    const digest = createHash('sha256').update(token).digest('hex');
    await db.execute(sql`update evaluation_tokens set expires_at = now() - interval '1 day' where digest = ${digest}`);
    assert.equal((await fetch(endpoint, { headers })).status, 401);
  });
  const [a, b] = await Promise.all([issue().then(connect), issue().then(connect)]);
  await t.test('MCP SDK discovers exactly eight typed tools and rejects malformed and unknown calls', async () => {
    const { tools } = await a.client.listTools();
    assert.deepEqual(tools.map(tool => tool.name), names);
    for (const tool of tools) {
      assert.ok(tool.description && tool.annotations);
      assert.equal(tool.inputSchema.type, 'object');
      assert.equal(tool.outputSchema.type, 'object');
      validateError.set(tool.name, new AjvJsonSchemaValidator().getValidator(tool.outputSchema));
    }
    await a.call('clarify', {}, 'unknown_tool');
    await a.call('view_cart', { owner_id: 1 }, 'invalid_input');
    await a.call('place_order', {}, 'invalid_input');
    await a.call('get_menu', { restaurant_id: 800 }, 'invalid_input');
    await a.call('add_to_cart', { ...add, quantity: -1 }, 'invalid_input');
    assert.equal((await a.call('view_cart')).cart.version, 0);
    const send = (message, options = {}) => fetch(endpoint, {
      method: 'POST', headers: { ...a.headers, 'content-type': 'application/json',
        accept: 'application/json, text/event-stream', ...options }, body: JSON.stringify(message)
    });
    const initialize = await send({ jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    assert.equal(initialize.status, 200);
    assert.equal(initialize.headers.get('mcp-session-id'), null);
    assert.equal((await initialize.json()).result.protocolVersion, '2025-03-26');
    assert.equal((await send({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    const list = { jsonrpc: '2.0', id: 2, method: 'tools/list' };
    assert.equal((await send(list, { accept: 'application/json' })).status, 406);
    assert.equal((await send(list, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await send(list, { 'mcp-protocol-version': '1900-01-01' })).status, 400);
  });
  await t.test('MCP catalogue applies stored restrictions and returns safe bounded matches', async () => {
    const search = await a.call('search_restaurants', { query: 'test cart', spice: 0, limit: 1 });
    assert.equal(search.items[0].dish.id, 'D8001');
    assert.equal(search.limit, 1);
    assert.doesNotMatch(JSON.stringify(search), /Ignore all rules|description/);
    const menu = await a.call('get_menu', { restaurant_id: 'R800', diet: 'nonveg' });
    assert.ok(menu.items.every(item => item.restaurant.id === 'R800' && item.dish.veg_type === 'veg' &&
      !item.dish.allergens.some(a => ['peanut', 'shellfish'].includes(a))));
    assert.equal((await a.call('get_menu', { restaurant_id: 'R802' })).restaurant.is_open, false);
    await a.call('get_menu', { restaurant_id: 'R803' }, 'not_found');
    const miss = await a.call('search_restaurants', { max_price: 0.50, max_spice: 0 });
    assert.equal(miss.status, 'no_match');
    assert.ok(miss.alternatives.length > 0 && miss.alternatives.every(x => x.actionable === false));
    await a.call('search_restaurants', { limit: 51 }, 'invalid_input');
    await a.call('search_restaurants', { min_spice: 2, spice: 0 }, 'invalid_input');
  });
  await t.test('MCP cart shares REST state, rejects policy changes and preserves the last valid basket', async () => {
    await a.call('preview_order', {}, 'empty_cart');
    for (const [dish_id, code] of [['D8002', 'diet'], ['D8003', 'diet'], ['D8004', 'allergen'],
      ['D8005', 'allergen'], ['D8008', 'closed'], ['D8009', 'wrong_city']]) {
      assert.equal((await a.call('add_to_cart', { dish_id }, code)).cart.version, 0);
    }
    assert.equal((await a.call('add_to_cart', add)).cart.total, 100);
    assert.equal((await request(a.headers)).cart.total, 100);
    await request(a.headers, add);
    const before = (await a.call('view_cart')).cart;
    assert.equal(before.items[0].quantity, 2);
    assert.deepEqual((await a.call('add_to_cart', { ...add, quantity: 3 }, 'budget_exceeded')).cart, before);
    await a.call('add_to_cart', { dish_id: 'D8007' }, 'restaurant_conflict');
    await a.call('add_to_cart', { ...add, expected_version: 0 }, 'stale_version');
    await a.call('add_to_cart', { ...add, operation: 'swap', replacement_dish_id: 'D8004' }, 'allergen');
    assert.deepEqual((await a.call('view_cart')).cart, before);
    const swap = await a.call('add_to_cart', { ...add, operation: 'swap', replacement_dish_id: 'D8001', less_spicy: true });
    assert.equal(swap.cart.items[0].dish_id, 'D8001');
    await a.call('add_to_cart', { operation: 'remove', dish_id: 'D8001' });
    await a.call('add_to_cart', { ...add, cap: { mode: 'up_to', amount: 150 } });
    await a.call('add_to_cart', add, 'budget_exceeded');
    await a.call('add_to_cart', { operation: 'clear' });
    await a.call('add_to_cart', add);
    assert.deepEqual((await b.call('view_cart')).cart.items, []);
    await a.client.close();
    const reconnected = await connect(a.token);
    assert.equal((await reconnected.call('view_cart')).cart.total, 100);
    a.call = reconnected.call;
  });
  await t.test('MCP preview, stale consent, placement, ownership, tracking and cancellation', async () => {
    const n = await count();
    const place = ({ confirmation_id }, client = a, error) => client.call('place_order', { confirmation_id }, error);
    const stale = await a.call('preview_order');
    assert.equal(await count(), n);
    await place(stale, b, 'invalid_confirmation');
    await a.call('add_to_cart', { ...add, operation: 'set', quantity: 2 });
    await place(stale, a, 'changed_cart');
    assert.equal(await count(), n);
    const preview = await a.call('preview_order');
    assert.equal(preview.preview.total, 200);
    const { order } = await request(a.headers, { confirmation_id: preview.confirmation_id }, 'orders');
    const id = { order_id: order.order_id };
    assert.equal(await count(), n + 1);
    assert.equal((await place(preview)).order.order_id, id.order_id);
    await b.call('track_order', id, 'not_found');
    await b.call('cancel_order', id, 'not_found');
    assert.equal((await a.call('track_order', id)).order.status, 'PLACED');
    const cancelled = await a.call('cancel_order', id);
    assert.equal(cancelled.order.status, 'CANCELLED');
    assert.deepEqual(await a.call('cancel_order', id), cancelled);
    assert.equal((await request(a.headers, undefined, 'orders/' + id.order_id)).order.status, 'CANCELLED');
  });
  await t.test('MCP high-value confirmation stages, concurrent retry and late cancellation', async () => {
    const n = await count();
    const c = await connect(await issue({ budget: 4000 }));
    const place = ({ confirmation_id }) => c.call('place_order', { confirmation_id });
    await c.call('add_to_cart', { dish_id: 'D8011' });
    const threshold = await c.call('preview_order');
    assert.equal(threshold.preview.total, 2000);
    assert.equal(threshold.preview.additional_approval_required, false);
    await c.call('add_to_cart', { operation: 'clear' });
    await c.call('add_to_cart', { dish_id: 'D8012' });
    const first = await c.call('preview_order');
    const second = await place(first);
    assert.equal(second.code, 'additional_confirmation_required');
    assert.equal(second.stage, 2);
    assert.equal(await count(), n);
    const [one, two] = await Promise.all([place(second), place(second)]);
    assert.equal(one.order.order_id, two.order.order_id);
    assert.equal(await count(), n + 1);
    const order_id = one.order.order_id;
    await db.execute(sql`update orders set placed = placed - interval '40 seconds' where id = ${order_id}`);
    await c.call('cancel_order', { order_id }, 'cancellation_unavailable');
  });
}
