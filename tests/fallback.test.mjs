import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import express from 'express';
import pg from 'pg';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { seed } from '../server/commerce/seed.ts';
import { configured } from '../server/genie/provider.mjs';
import { describe, route } from '../server/log.ts';

test('provider settings are checked once and named without their values', () => {
  const groq = { AI_PROVIDER: 'groq', GROQ_API_KEY: 'secret-1' };
  const names = env => { const { list, problems } = configured(env); return [list.map(c => c.provider), problems]; };
  assert.deepEqual(names(groq), [['groq'], []]);
  assert.deepEqual(names({ ...groq, AI_FALLBACK: 'gemini', GEMINI_API_KEY: 'secret-2' }), [['groq', 'gemini'], []]);
  assert.deepEqual(names({ ...groq, AI_FALLBACK: 'gemini' }), [['groq'], ['AI_FALLBACK:incomplete']]);
  assert.deepEqual(names({ ...groq, AI_FALLBACK: 'groq' }), [['groq'], ['AI_FALLBACK:same_as_primary']]);
  assert.deepEqual(names({ AI_PROVIDER: 'nobody' }), [[], ['AI_PROVIDER:unsupported']]);
  assert.deepEqual(names({ AI_PROVIDER: 'groq' }), [[], ['AI_PROVIDER:incomplete']]);
  assert.deepEqual(names({}), [[], ['AI_PROVIDER:missing']]);
});

test('error logs say what kind of failure and where, never what it said', () => {
  const error = Object.assign(new Error('Failed query: insert into profiles, address 12 Hidden Street, Bearer abc123'), { cause: Object.assign(new Error('Hidden Street'), { code: '23505' }) });
  const text = JSON.stringify(describe(error));
  assert.doesNotMatch(text, /Hidden|Bearer|abc123|insert/);
  assert.equal(describe(error).code, '23505');
  assert.equal(describe(Object.assign(new Error('x'), { code: 'token abc' })).code, undefined);
  for (const odd of [undefined, null, 'text with a secret', 7]) assert.equal(describe(odd).error, 'unknown');
  assert.equal(route('/api/orders/0b7e7b1c-4c64-4a43-9b0a-111111111111/cancel?token=abc'), '/api/orders/:id/cancel');
});

const url = process.env.TEST_DATABASE_URL;
test('Fallback between providers over HTTP, MCP and PostgreSQL', { skip: !url }, async t => {
  if (new URL(url).hostname !== '127.0.0.1' || new URL(url).search) throw Error('Loopback only');
  const name = 'fallback_test_' + process.pid;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query('create database ' + name);
  const target = new URL(url);
  target.pathname = '/' + name;
  process.env.DATABASE_URL = target.href;
  const { database } = await import('../dist/db/client.js');
  const { app } = await import('../dist/app.js');
  const { chatRoutes } = await import('../dist/routes/chat.js');
  const { db } = database;
  const servers = [];
  t.after(async () => {
    for (const s of servers) { s.closeAllConnections(); s.close(); }
    await database.close();
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  });
  await migrate(db, { migrationsFolder: 'db/migrations' });
  const food = (id, name, price, extra = {}) => ({ id, restaurant_id: 'R601', name, price, spice_level: 2, veg_type: 'veg', allergens: [], jain_friendly: false, prep_minutes: 10, rating: 4, ...extra });
  await seed(db, { restaurants: [{ id: 'R601', name: 'Dosa Hut', city: 'Pune', lat: 18.52, lng: 73.86, description: 'Good', rating: 4, cuisine: 'South Indian', is_open: true, open_hours: 'Always', price_band: 1 }],
    dishes: [food('D6001', 'Masala Dosa', 120), food('D6002', 'Peanut Dosa', 90, { allergens: ['peanut'] }), food('D6003', 'Chicken Dosa', 150, { veg_type: 'nonveg' })] });

  const env = { AI_PROVIDER: 'groq', GROQ_API_KEY: 'fixture', AI_FALLBACK: 'gemini', GEMINI_API_KEY: 'fixture', GENIE_STATE_KEY: randomBytes(32).toString('base64'), AI_DAILY_CALLS: '100000', AI_FALLBACK_DAILY_CALLS: '100000' };
  // Each step names the provider that must be asked, so an unexpected switch fails the test.
  let steps = [];
  const bodies = [];
  const send = async (to, options) => {
    const who = String(to).includes('groq') ? 'groq' : 'gemini';
    const step = steps.shift();
    assert.ok(step, 'unexpected call to ' + who);
    assert.equal(who, step[0]);
    const body = JSON.parse(options.body);
    bodies.push({ who, body });
    const answer = typeof step[1] === 'function' ? step[1](body) : step[1];
    if (answer instanceof Error) throw answer;
    if (typeof answer === 'number') return new Response(null, { status: answer, headers: step[2] ? { 'retry-after': step[2] } : {} });
    const message = answer.text !== undefined ? { content: answer.text } : { content: null, tool_calls: [{ id: 'c' + bodies.length, type: 'function', function: { name: answer.tool, arguments: JSON.stringify(answer.args ?? {}) } }] };
    return Response.json({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  };
  async function serve(settings) {
    const web = express();
    web.use('/api/chat', chatRoutes(db, { env: settings, send, clock: () => new Date('2026-12-25T13:00:00+05:30') }));
    web.use(app);
    const server = web.listen(0, '127.0.0.1');
    servers.push(server);
    await once(server, 'listening');
    return 'http://127.0.0.1:' + server.address().port;
  }
  async function person(base, patch = {}) {
    const json = { 'content-type': 'application/json' };
    const res = await fetch(base + '/api/eval/token', { method: 'POST', headers: json, body: JSON.stringify({ city: 'Pune', diet: 'veg', allergens: ['peanut'], budget: 500, ...patch }) });
    const headers = { ...json, authorization: 'Bearer ' + (await res.json()).token };
    let last;
    const me = {
      get: async path => (await fetch(base + '/api/' + path, { headers })).json(),
      cart: async () => (await me.get('cart')).cart.items.map(i => [i.dish_id, i.quantity]),
      orders: async () => (await me.get('orders')).total,
      async say(message, ...script) {
        steps = script;
        const res = await fetch(base + '/api/chat', { method: 'POST', headers, body: JSON.stringify({ turn_id: crypto.randomUUID(), message, ...(last ? { conversation_id: last.conversation_id, reply_to: last.turn_id } : {}) }) });
        const body = await res.json();
        assert.equal(res.status, 200, JSON.stringify(body));
        assert.equal(steps.length, 0, 'unused steps: ' + body.reply);
        return last = body;
      }
    };
    return me;
  }
  const dosa = { tool: 'search_restaurants', args: { dish: 'dosa' } };
  const add = (dish_id = 'D6001') => ({ tool: 'add_to_cart', args: { dish_id } });

  await t.test('every kind of outage moves to the second provider once, without saved diet or allergies', async () => {
    for (const failure of [503, 401, 404, Object.assign(new Error('x'), { name: 'TimeoutError' }), new TypeError('refused')]) {
      const user = await person(await serve(env));
      const shown = await user.say('show me dosas, call +91 98765 43210 or a@b.co', ['groq', failure], ['gemini', dosa]);
      assert.deepEqual(shown.options.map(d => d.id), ['D6001'], 'the server still applies the saved diet and allergies');
      assert.equal(shown.usage.provider, 'gemini');
      assert.equal(shown.usage.switched.from, 'groq');
      const [first, second] = bodies.slice(-2).map(b => JSON.stringify(b.body));
      assert.match(first, /peanut/);
      assert.doesNotMatch(second.split('Current state')[1].split('"role":"user"')[0], /"diet"|"allergies"|"allergens"|peanut/);
      for (const text of [first, second]) assert.doesNotMatch(text, /98765|a@b\.co|Synthetic|address/);
    }
  });

  await t.test('quota refusals are remembered, and both providers down ends calmly', async () => {
    const user = await person(await serve(env));
    await user.say('is that a good idea?', ['groq', 429, '900'], ['gemini', { text: 'Hello' }]);
    // The first provider is not asked again while it is resting.
    await user.say('is that a good idea?', ['gemini', { text: 'Hello' }]);
    const base = await serve(env);
    const other = await person(base);
    const down = await other.say('is that a good idea?', ['groq', 503], ['gemini', 503], ['gemini', 503]);
    assert.equal(down.kind, 'unavailable');
    assert.match(down.reply, /Nothing was ordered/);
    const busy = await other.say('is that a good idea?', ['groq', 429, '900'], ['gemini', 429, '900']);
    assert.match(busy.reply, /busy/);
    assert.equal(await other.orders(), 0);
  });

  await t.test('with one provider its pause is kept, food is still found, and a turn never asks more than allowed', async () => {
    const { AI_FALLBACK: _, ...alone } = env;
    const user = await person(await serve(alone));
    // As on 25 December in production: refused for a moment, then a badly written answer. Both are different, so there is one more try.
    const hinglish = await user.say('150 tak dosa dikhao', ['groq', 429, '0.05'], ['groq', { text: '' }], ['groq', dosa]);
    assert.deepEqual([hinglish.options.map(d => d.id), hinglish.usage.failures, hinglish.usage.model_calls], [['D6001'], ['http_429', 'empty'], 3]);
    // A long pause: no request at all, and the code looks the food up within every limit.
    await user.say('is that a good idea?', ['groq', 429, '900']);
    const direct = await user.say('150 tak dosa dikhao');
    assert.deepEqual([direct.kind, direct.options.map(d => d.id), direct.usage.model_calls], ['options', ['D6001'], 0]);
    assert.equal(direct.usage.unaided, true, 'never taken for an answer of the model');
    assert.match(direct.reply, /Assistant abhi busy hai, isliye yeh seedha menu se hai/);
    // What is not a plain wish for food is not guessed at, and a request to add adds nothing by itself.
    assert.equal((await user.say('is that a good idea?')).kind, 'unavailable');
    const adds = await user.say('add something from another kitchen');
    assert.deepEqual([await user.cart(), adds.usage.model_calls], [[], 0]);
    // By hand and by simple words everything works.
    await user.say('150 tak dosa dikhao');
    await user.say('add the first one');
    assert.equal((await user.say('order it')).awaiting_approval, true);
    assert.equal((await user.say('yes')).kind, 'order');

    // A date is as good as seconds.
    const dated = await person(await serve(alone));
    await dated.say('is that a good idea?', ['groq', 429, new Date(Date.now() + 600_000).toUTCString()]);
    assert.equal((await dated.say('is that a good idea?')).usage.model_calls, 0);
    // The same failure twice ends the turn, and all retries of a turn together are two.
    const twice = await person(await serve(alone));
    assert.equal((await twice.say('is that a good idea?', ['groq', 503], ['groq', 503])).usage.model_calls, 2);
    const many = await twice.say('add masala dosa from Dosa Hut and tell me why it is good', ['groq', 503], ['groq', dosa], ['groq', add()], ['groq', { text: '' }], ['groq', 503]);
    assert.deepEqual([many.usage.model_calls, await twice.cart()], [5, [['D6001', 1]]]);
    // A check with a fixed number of requests: the last one must answer, and a retry is never one more.
    const three = await person(await serve({ ...alone, AI_TURN_CALLS: '3' }));
    const capped = await three.say('add masala dosa from Dosa Hut and tell me why it is good', ['groq', dosa], ['groq', add()], ['groq', body => { assert.equal(body.tool_choice, 'none'); return { text: '' }; }]);
    assert.deepEqual([capped.usage.model_calls, await three.cart()], [3, [['D6001', 1]]], 'added once, however the turn ended');
    const one = await person(await serve({ ...alone, AI_TURN_CALLS: '1' }));
    assert.equal((await one.say('show me dosas', ['groq', 503])).usage.model_calls, 1);
  });

  await t.test('a switch in the middle of a turn never repeats a cart change', async () => {
    const user = await person(await serve(env));
    const done = await user.say('add masala dosa from Dosa Hut and tell me why it is good', ['groq', dosa], ['groq', add()], ['groq', 503],
      ['gemini', body => {
        assert.ok(body.messages.every(m => m.role !== 'tool' && !m.tool_calls), 'no record from the other provider');
        assert.match(body.messages.at(-1).content, /already obtained[\s\S]*D6001/);
        return add();
      }],
      ['gemini', body => { assert.equal(JSON.parse(body.messages.at(-1).content).code, 'already_done'); return { text: 'Added it for you.' }; }]);
    assert.deepEqual(await user.cart(), [['D6001', 1]]);
    assert.equal(done.usage.switched.reason, 'http_503');
  });

  await t.test('the second provider has the same limits: allergens, diet, budget and consent', async () => {
    const user = await person(await serve(env), { budget: 200 });
    for (const [id, code] of [['D6002', /allergen/], ['D6003', /diet/]])
      await user.say('add dosa and explain', ['groq', 503], ['gemini', { tool: 'get_menu', args: { restaurant_id: 'R601' } }], ['gemini', add(id)],
        ['gemini', body => { assert.match(body.messages.at(-1).content, code); return { text: 'I could not add it.' }; }]);
    assert.deepEqual(await user.cart(), []);
    await user.say('add dosa and explain', ['groq', 503], ['gemini', { tool: 'place_order', args: {} }], ['gemini', { text: 'Your order is placed.' }]);
    assert.equal(await user.orders(), 0);
    await user.say('show dosas', ['groq', 503], ['gemini', dosa]);
    await user.say('add the first one');
    assert.match((await user.say('make it two')).reply, /over your ₹200 limit/);
    const preview = await user.say('checkout');
    assert.equal(preview.awaiting_approval, true);
    // An outage while a preview waits cannot approve it. A yes needs no provider at all.
    const vague = await user.say('looks good');
    assert.deepEqual([vague.awaiting_approval, vague.approval.expires_at], [true, preview.approval.expires_at]);
    assert.equal(await user.orders(), 0);
    assert.equal((await user.say('yes')).kind, 'order');
    assert.equal(await user.orders(), 1);
    await user.say('yes', ['groq', 503], ['gemini', { text: 'Okay.' }]);
    assert.equal(await user.orders(), 1);
  });

  await t.test('each provider has its own daily allowance', async () => {
    await db.execute(sql`update turns set created_at = now() - interval '2 days'`);
    const user = await person(await serve({ ...env, AI_DAILY_CALLS: '1', AI_FALLBACK_DAILY_CALLS: '2' }));
    await user.say('is that a good idea?', ['groq', { text: 'Hello' }]);
    const second = await user.say('is that a good idea?', ['gemini', { text: 'Hello' }]);
    assert.deepEqual(second.usage.switched, { from: 'groq', reason: 'daily_limit' });
    await user.say('is that a good idea?', ['gemini', { text: 'Hello' }]);
    assert.match((await user.say('is that a good idea?')).reply, /limit for today/);
    const { rows } = await db.execute(sql`select sum((provider_calls->>'groq')::int)::int groq, sum((provider_calls->>'gemini')::int)::int gemini, sum(model_calls)::int total from turns where created_at > now() - interval '1 day'`);
    assert.deepEqual(rows[0], { groq: 1, gemini: 2, total: 3 });
  });

  await t.test('wrong settings turn off the assistant only', async () => {
    const lines = [];
    const log = t.mock.method(console, 'error', text => lines.push(String(text)));
    for (const bad of [{ AI_PROVIDER: 'nobody' }, { GROQ_API_KEY: '', AI_FALLBACK: '' }, { AI_PROVIDER: '', AI_FALLBACK: '' }]) {
      const user = await person(await serve({ ...env, ...bad, ...(bad.AI_PROVIDER === 'nobody' ? { AI_FALLBACK: '' } : {}) }));
      const reply = await user.say('is that a good idea?');
      assert.equal(reply.kind, 'unavailable');
      assert.deepEqual(await user.cart(), []);
      assert.ok((await user.get('restaurants/R601/menu')).total >= 1, 'the store keeps working');
    }
    await serve({ ...env, GENIE_STATE_KEY: 'too short', AI_DAILY_CALLS: 'many' });
    log.mock.restore();
    assert.match(lines.join('\n'), /AI_PROVIDER:unsupported[\s\S]*AI_PROVIDER:incomplete[\s\S]*GENIE_STATE_KEY:invalid[\s\S]*AI_DAILY_CALLS:invalid/);
    assert.doesNotMatch(lines.join('\n'), /fixture|too short|nobody/);
  });
});
