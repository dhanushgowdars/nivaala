// Phase 7.4A. What has to hold before the public release: an address and its city, the open token endpoint, and the cleanup.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import express from 'express';
import pg from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { otherCity } from '../server/auth/place.ts';
import { client, pace } from '../server/middleware/pace.ts';
import { seed } from '../server/commerce/seed.ts';

test('the address check sees through spelling, and never claims more than a name', () => {
  for (const address of ['4 Street, DELHI', '4 Street, New-Delhi', '4 Street, Délhi', '4 Street, Del\u200bhi', 'Delhi']) assert.equal(otherCity(address, 'Pune')?.name, 'Delhi', address);
  for (const address of ['4 Delhi Road', '4 Street, Pune, near the Delhi bus stop', '4 Street', '110001', 'Delhi House, Delhi Gate']) assert.equal(otherCity(address, 'Pune'), undefined, address);
});

test('the bucket allows a burst, refills evenly and says how long to wait', () => {
  let now = 0;
  const p = pace(60, () => now);
  for (let i = 0; i < 60; i++) assert.equal(p.take('a'), 0);
  assert.equal(p.take('a'), 1);
  assert.equal(p.take('b'), 0, 'another client is not affected');
  now = 1000;
  assert.deepEqual([p.take('a'), p.take('a')], [0, 1]);
  now = 3_600_000;
  for (let i = 0; i < 60; i++) p.take('a');
  assert.equal(p.take('a'), 1, 'waiting longer saves nothing up');
  assert.equal(client('::ffff:10.1.2.3'), '10.1.2.3');
  assert.equal(client('2001:db8:1:2:aaaa::1'), client('2001:0db8:1:2:bbbb:1:2:3'), 'one /64 is one client');
  assert.notEqual(client('2001:db8:1:2::1'), client('2001:db8:1:3::1'));
  assert.equal(client('::1'), '0:0:0:0');
});

test('a wrong database address stops the start without being printed', async () => {
  const { createDatabase } = await import('../server/db/client.ts');
  for (const bad of ['not a url hunter2', 'postgresql://someone:hunt#er2@db.example.org/x', 'https://hunter2@example.org', 'postgresql:///hunter2'])
    assert.throws(() => createDatabase(bad), error => !/hunt/.test(error.stack + JSON.stringify({ ...error })) && error.message === 'Invalid DATABASE_URL', bad);
});

const url = process.env.TEST_DATABASE_URL;
const kitchen = { id: 'R701', name: 'Dosa Hut', city: 'Pune', lat: 18.52, lng: 73.86, description: 'x', rating: 4, cuisine: 'South Indian', is_open: true, open_hours: 'Always', price_band: 1 };
const food = { id: 'D7001', restaurant_id: 'R701', name: 'Masala Dosa', price: 100, spice_level: 1, veg_type: 'veg', allergens: [], jain_friendly: true, prep_minutes: 10, rating: 4 };

test('address, token endpoint and cleanup over HTTP', { skip: !url }, async t => {
  if (new URL(url).hostname !== '127.0.0.1' || new URL(url).search) throw Error('Loopback only');
  const name = 'release_test_' + process.pid, admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query('create database ' + name);
  const link = new URL(url);
  link.pathname = '/' + name;
  const { createDatabase } = await import('../server/db/client.ts');
  const { accountRoutes } = await import('../server/routes/accounts.ts');
  const { orderRoutes } = await import('../server/routes/orders.ts');
  const { cartRoutes } = await import('../server/routes/cart.ts');
  const { mcpRoutes } = await import('../server/mcp/http.ts');
  const { accounts } = await import('../server/auth/service.ts');
  const { orderService } = await import('../server/orders/service.ts');
  const { remove, review } = await import('../server/auth/cleanup.ts');
  const database = createDatabase(link.href), { db } = database, servers = [];
  const sql = async (text, values) => (await db.$client.query(text, values)).rows;
  t.after(async () => { for (const s of servers) { s.closeAllConnections(); s.close(); } await database.close(); await admin.query(`drop database ${name} with (force)`); await admin.end(); });
  assert.equal(await database.check(), false, 'not ready before the migrations');
  await migrate(db, { migrationsFolder: 'db/migrations' });
  assert.equal(await database.check(), true);
  await seed(db, { restaurants: [kitchen], dishes: [food] });

  /** The real routes with their own limits. `hops` is what the app sets on Render. */
  async function serve(env = {}, hops = 0) {
    Object.assign(process.env, env);
    const web = express();
    if (hops) web.set('trust proxy', hops);
    web.use('/api', accountRoutes(db));
    web.use('/api/cart', cartRoutes(db));
    web.use('/api/orders', orderRoutes(db));
    web.use('/mcp', mcpRoutes(db));
    for (const key of Object.keys(env)) delete process.env[key];
    const http = web.listen(0, '127.0.0.1');
    servers.push(http);
    await once(http, 'listening');
    return async (path, body, { cookie = '', method = body ? 'POST' : 'GET', ...headers } = {}) => {
      const res = await fetch(`http://127.0.0.1:${http.address().port}/${path}`, { method, headers: { cookie, 'content-type': 'application/json', 'X-Nivaala': '1', ...headers }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) });
      const text = await res.text();
      return { status: res.status, body: text.startsWith('{') ? JSON.parse(text) : text, headers: res.headers, cookie: res.headers.get('set-cookie')?.split(';')[0] };
    };
  }
  const call = await serve();
  const plain = { city: 'Pune', diet: 'nonveg', allergens: [], budget: 5000 };
  const login = () => ({ email: randomUUID() + '@example.org', password: 'a long test password' });
  const visit = async () => (await call('api/auth/guest', plain)).cookie;
  const place = async cookie => { const { body } = await call('api/profile', undefined, { cookie }); return [body.city, body.address, body.address_names?.name]; };

  await t.test('an address that names another city is not saved, whatever the person confirms', async () => {
    const who = login(), wrong = { ...plain, address: '4 Street, Mumbai' };
    const refused = await call('api/auth/signup', { ...who, profile: wrong });
    assert.deepEqual([refused.status, refused.body.code, refused.body.names, refused.body.served], [409, 'address_city', 'Mumbai', true]);
    assert.equal((await sql('select count(*)::int n from users where email=$1', [who.email]))[0].n, 0, 'no account is made');
    // A yes does not move a street into another city (9D). Older pages may still send it.
    assert.equal((await call('api/auth/signup', { ...who, profile: { ...wrong, address_confirmed: true } })).body.code, 'address_city');
    const { cookie } = await call('api/auth/signup', { ...who, profile: { ...wrong, address: '4 Street' } });
    for (const change of [{ address: '5 Street, Mumbai' }, { address: '5 Street, Mumbai', address_confirmed: true }, { city: 'Delhi', address: '4 Street, Mumbai', address_confirmed: true }, { address: 'Vijayanagar, Mysuru', address_confirmed: true }])
      assert.equal((await call('api/profile', change, { cookie, method: 'PATCH' })).status, 409, JSON.stringify(change));
    assert.deepEqual(await place(cookie), ['Pune', '4 Street', undefined]);
    assert.equal((await call('api/profile', { city: 'Mumbai', address: '4 Street, Mumbai' }, { cookie, method: 'PATCH' })).status, 200);
    assert.equal((await call('api/profile', { city: 'Pune' }, { cookie, method: 'PATCH' })).status, 200);
    assert.deepEqual(await place(cookie), ['Pune', null, undefined], 'a move leaves the old street behind');
    for (const address of ['8 Mumbai Highway', '1 Street, Mumbai side, Poona', '4 Street 411001']) assert.equal((await call('api/profile', { address }, { cookie, method: 'PATCH' })).status, 200, address);
    for (const bad of [false, 'yes', null]) assert.equal((await call('api/profile', { address: '1 Delhi', address_confirmed: bad }, { cookie, method: 'PATCH' })).status, 400);
  });

  await t.test('checkout refuses an unconfirmed one on every path, also when it is older than this rule', async () => {
    const cookie = await visit(), { id } = (await call('api/auth/me', undefined, { cookie })).body;
    await call('api/cart/items', { dish_id: 'D7001', quantity: 1 }, { cookie });
    // Without a street there is nowhere to deliver to. A city name or a scrap of text is none.
    for (const address of [null, 'Pune', 'x', '411004', 'Pune, India']) {
      if (address) assert.equal((await call('api/profile', { address }, { cookie, method: 'PATCH' })).status, 200);
      const none = await call('api/orders/preview', {}, { cookie });
      assert.deepEqual([none.status, none.body.code, none.body.confirmation_id], [409, 'address_missing', undefined], String(address));
    }
    assert.equal((await call('api/profile', { address: '4 MG Road' }, { cookie, method: 'PATCH' })).status, 200);
    const preview = (await call('api/orders/preview', {}, { cookie })).body;
    assert.equal(preview.code, 'preview');
    // Taking it away again ends the approval that was given for it.
    await sql('update profiles set address=null where user_id=$1', [id]);
    assert.equal((await call('api/orders', { confirmation_id: preview.confirmation_id }, { cookie })).body.code, 'address_missing');
    await sql('update profiles set address=$2 where user_id=$1', [id, '4 Street, Delhi']);
    assert.deepEqual(await place(cookie), ['Pune', '4 Street, Delhi', 'Delhi']);
    const again = await call('api/orders/preview', {}, { cookie }), placed = await call('api/orders', { confirmation_id: preview.confirmation_id }, { cookie });
    assert.deepEqual([again.status, again.body.code, placed.status, placed.body.code], [409, 'address_city', 409, 'address_city']);
    assert.doesNotMatch(JSON.stringify([again.body, placed.body]), /4 Street|Delhi/, 'a program is not told the address');
    const { token } = await accounts(db).delegate(id);
    const mcp = await call('mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'preview_order', arguments: {} } }, { authorization: 'Bearer ' + token, accept: 'application/json, text/event-stream' });
    assert.match(JSON.stringify(mcp.body), /address_city/);
    // The contract with assistants from outside has no street in it. Genie works for somebody on the site and needs one.
    const outside = (await call('api/keys', { label: 'Outside' }, { cookie })).body.token, ask = key => call('mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'preview_order', arguments: {} } }, { authorization: 'Bearer ' + key, accept: 'application/json, text/event-stream' });
    await sql('update profiles set address=null where user_id=$1', [id]);
    if (outside) assert.match(JSON.stringify((await ask(outside)).body), /confirmation_id/);
    assert.match(JSON.stringify((await ask(token)).body), /address_missing/);
    await sql('update profiles set address=$2 where user_id=$1', [id, '4 Street, Delhi']);
    assert.equal((await call('api/profile', { address_confirmed: true }, { authorization: 'Bearer ' + token, method: 'PATCH' })).status, 401, 'a key cannot say yes for the person');
    assert.equal((await call('api/profile', { budget: 4000 }, { cookie, method: 'PATCH' })).status, 200, 'other changes are not blocked');
    assert.equal((await sql('select count(*)::int n from orders'))[0].n, 0);
    assert.equal((await call('api/profile', { address_confirmed: true }, { cookie, method: 'PATCH' })).body.address_names.name, 'Delhi', 'nor can the person');
    assert.equal((await call('api/orders/preview', {}, { cookie })).body.code, 'address_city');
    assert.equal((await call('api/profile', { address: '4 Street' }, { cookie, method: 'PATCH' })).status, 200, 'another address can');
    const next = (await call('api/orders/preview', {}, { cookie })).body;
    assert.equal((await call('api/orders', { confirmation_id: next.confirmation_id }, { cookie })).body.order.destination.city, 'Pune');
  });

  await t.test('the token endpoint keeps its contract and refuses only a flood', async () => {
    const open = await serve({ EVAL_TOKENS_PER_MINUTE: 'many' });
    // All 40 sample intents at once, three times over.
    const all = await Promise.all(Array.from({ length: 120 }, () => open('api/eval/token', { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 })));
    assert.deepEqual([...new Set(all.map(r => r.status + ' ' + Object.keys(r.body)))], ['200 token']);
    assert.equal(new Set(all.map(r => r.body.token)).size, 120);
    const tight = await serve({ EVAL_TOKENS_PER_MINUTE: '3', EVAL_TOKENS_PER_MINUTE_TOTAL: '5' }, 1);
    const from = (ip, body = plain) => tight('api/eval/token', body, { 'x-forwarded-for': ip });
    // Only the last entry counts. The ones before it are the caller's own words.
    for (let i = 0; i < 3; i++) assert.equal((await from(`9.9.9.${i}, 1.1.1.1`)).status, 200);
    const slow = await from('8.8.8.8, 1.1.1.1');
    assert.deepEqual([slow.status, slow.body.code, slow.headers.get('retry-after')], [429, 'rate_limited', String(slow.body.retry_after)]);
    assert.ok(slow.body.retry_after >= 1 && slow.body.retry_after <= 20);
    assert.deepEqual([(await from('2.2.2.2')).status, (await from('2.2.2.2')).status, (await from('3.3.3.3')).status], [200, 200, 429], 'the limit for everybody');
    const big = await open('api/eval/token', JSON.stringify({ ...plain, allergens: Array(9000).fill('egg') }));
    assert.equal(big.status, 413);
  });

  await t.test('the number of evaluation users in a day is bounded', async () => {
    const [{ n }] = await sql('select count(*)::int n from users where evaluation_until > now()');
    const last = await serve({ EVAL_USERS_PER_DAY: String(n + 1) });
    assert.equal((await last('api/eval/token', plain)).status, 200);
    const full = await last('api/eval/token', plain);
    assert.deepEqual([full.status, full.body.code, full.body.retry_after], [429, 'rate_limited', 3600]);
    assert.equal((await sql('select count(*)::int n from users where evaluation_until > now()'))[0].n, n + 1);
    assert.equal((await last('api/auth/guest', plain)).status, 201, 'visitors are not affected');
  });

  await t.test('the limits log neither tokens nor addresses', async () => {
    const lines = [], warn = console.warn;
    console.warn = line => lines.push(line);
    try { const one = await serve({ EVAL_TOKENS_PER_MINUTE: '1' }, 1); for (let i = 0; i < 4; i++) await one('api/eval/token', plain, { 'x-forwarded-for': '7.7.7.7, 1.2.3.4' }); } finally { console.warn = warn; }
    assert.equal(lines.length, 1, 'one line a minute');
    const { request_id, ...line } = JSON.parse(lines[0]);
    assert.deepEqual(line, { level: 'warn', event: 'evaluation_limited', scope: 'client', forwarded: 2 });
  });

  await t.test('cleanup takes spent evaluation users and nobody else', async () => {
    const service = accounts(db);
    const made = async days => { const token = await service.evaluate(plain, 1e6), { id } = await service.bearer('Bearer ' + token);
      await sql(`update users set evaluation_until=now()-make_interval(days=>$2) where id=$1`, [id, days]); await sql(`update evaluation_tokens set expires_at=now()-make_interval(days=>$2) where user_id=$1`, [id, days]); return { id, token }; };
    const order = async (id, days) => { await sql(`insert into carts(user_id,version) values($1,1) on conflict do nothing`, [id]);
      const [{ id: made }] = await sql(`insert into orders(user_id,digest,version,total_paise,summary,placed,observed) values($1,$2,1,100,'{}',now()-make_interval(days=>$3),now()-make_interval(days=>$3)) returning id`, [id, randomUUID(), days]);
      await sql(`insert into order_items values($1,'D7001',1,100,'{}')`, [made]); return made; };
    const talk = async (id, days, busy = false) => { const [{ id: c }] = await sql(`insert into conversations(user_id,state,lease,lease_until) values($1,'{}',$2,$3) returning id`, [id, busy ? randomUUID() : null, busy ? new Date(Date.now() + 60_000) : null]);
      if (!busy) await sql(`insert into turns(user_id,id,conversation_id,message,journal,created_at) values($1,$2,$3,'hi','[]',now()-make_interval(days=>$4))`, [id, randomUUID(), c, days]); };
    const before = await review(db);
    assert.equal(before.removable, 0);

    const old = await made(8), eaten = await made(9), young = await made(6), fresh = await made(-1);
    const oldOrder = await order(eaten.id, 9);
    await talk(eaten.id, 9);
    // Each of these is old enough and kept for one reason.
    const [ordering, talking, busy, signed, keyed, valid] = [await made(8), await made(8), await made(8), await made(8), await made(8), await made(8)];
    await order(ordering.id, 0); await talk(talking.id, 0); await talk(busy.id, 0, true);
    await sql(`insert into sessions values($1,$2,now()-interval '1 day')`, [randomUUID(), signed.id]);
    await sql(`insert into access_tokens(digest,user_id,label,expires_at) values($1,$2,'x',now())`, [randomUUID(), keyed.id]);
    await sql(`update evaluation_tokens set expires_at=now()+interval '1 hour' where user_id=$1`, [valid.id]);
    const customer = (await call('api/auth/signup', { ...login(), profile: { ...plain, address: '1 Street' } })), buyer = customer.body.id;
    const customersOrder = await order(buyer, 30);
    const guest = await visit(), { id: guestId } = (await call('api/auth/me', undefined, { cookie: guest })).body;
    // An evaluation user from before the marker existed cannot be told from a guest, so it stays.
    const [{ id: unmarked }] = await sql('insert into users default values returning id');
    await assert.rejects(sql(`update users set evaluation_until=now()-interval '30 days' where id=$1`, [buyer]), { constraint: 'evaluation_has_no_account' });

    const seen = await review(db);
    assert.deepEqual([seen.removable, seen.their_orders, seen.their_conversations], [2, 1, 1]);
    assert.deepEqual(await review(db), seen, 'counting changes nothing');
    await assert.rejects(remove(db, 1), /at least 2 days/);
    await assert.rejects(review(db, 2.5), /at least 2 days/);

    // Somebody holds one of the two: it is left alone, and nothing waits for it.
    const hold = await db.$client.connect();
    await hold.query('begin');
    await hold.query('select 1 from users where id=$1 for key share', [old.id]);
    assert.equal(await remove(db), 1);
    await hold.query('commit');
    hold.release();
    // Two cleanups at once share the rest.
    assert.equal((await Promise.all([remove(db), remove(db)])).reduce((a, b) => a + b), 1);
    assert.equal(await remove(db), 0);

    const left = new Set((await sql('select id from users')).map(r => r.id));
    for (const gone of [old, eaten]) assert.ok(!left.has(gone.id));
    for (const [who, id] of Object.entries({ young: young.id, fresh: fresh.id, ordering: ordering.id, talking: talking.id, busy: busy.id, signed: signed.id, keyed: keyed.id, valid: valid.id, buyer, guestId, unmarked })) assert.ok(left.has(id), who);
    const orders = (await sql('select id from orders')).map(r => r.id);
    assert.ok(!orders.includes(oldOrder) && orders.includes(customersOrder));
    for (const [table, key] of [['profiles', 'user_id'], ['carts', 'user_id'], ['conversations', 'user_id'], ['turns', 'user_id'], ['evaluation_tokens', 'user_id']])
      assert.equal((await sql(`select count(*)::int n from ${table} x where not exists(select 1 from users u where u.id=x.${key})`))[0].n, 0, table);
    assert.equal((await call('api/profile', undefined, { cookie: customer.cookie })).status, 200);
    assert.ok(await service.bearer('Bearer ' + fresh.token));
    assert.equal((await orderService(db, buyer).list_orders({ limit: 5, offset: 0 })).total, 1);
  });

  await t.test('more than one batch, and a failure in the middle, leave whole users', async () => {
    await sql(`insert into users(evaluation_until) select now()-interval '20 days' from generate_series(1,450)`);
    await sql(`insert into profiles(user_id,city,latitude,longitude,diet,allergens,budget_paise) select id,'Pune',18,73,'veg','{}',100 from users where evaluation_until < now()-interval '19 days'`);
    const count = async () => (await sql(`select count(*)::int n from users where evaluation_until < now()-interval '19 days'`))[0].n;
    await sql(`create function stop() returns trigger language plpgsql as $$ begin raise exception 'stop'; end $$`);
    await sql('create trigger stop before delete on profiles for each row execute function stop()');
    await assert.rejects(remove(db));
    assert.equal(await count(), 450, 'rolled back');
    await sql('drop trigger stop on profiles');
    assert.equal(await remove(db), 450);
    assert.equal(await count(), 0);
  });
});
