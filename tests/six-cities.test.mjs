import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import express from 'express';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

// Every feature in every city, on the official catalogue and with no AI provider at all. What a city has is read from the data by the
// oracle of the language evaluation, which knows nothing of the application. A dish no kitchen of a city sells is a limit of the
// catalogue, and the right answer to it is to say so. MATRIX=<file> writes the outcome of each feature in each city.
const url = process.env.TEST_DATABASE_URL;
test('six cities, one behaviour', { skip: !url || !existsSync('data/twiggy_genie_v1'), concurrency: 6 }, async t => {
  const { breaks, cities, dishes, eligible, find, groups, related } = await import('../scripts/evaluation/language/oracle.mjs');
  const { official, seed } = await import('../server/commerce/seed.ts');
  const at = new URL(url), name = `cities_test_${process.pid}`;
  if (at.hostname !== '127.0.0.1' || at.search) throw Error('Loopback only');
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query('create database ' + name);
  at.pathname = '/' + name;
  process.env.DATABASE_URL = at.href;
  process.env.WEATHER = 'off';
  const { database } = await import('../dist/db/client.js'), { app } = await import('../dist/app.js'), { chatRoutes } = await import('../dist/routes/chat.js'), { planRoutes } = await import('../dist/routes/plans.js');
  const { accounts } = await import('../dist/auth/service.js'), { guestProfile, signup } = await import('../dist/auth/input.js');
  const { db } = database, service = accounts(db);
  let http;
  const results = {};
  t.after(async () => {
    if (process.env.MATRIX) writeFileSync(process.env.MATRIX, JSON.stringify(results, null, 1));
    http?.closeAllConnections(); http?.close();
    await database.close(); await admin.query(`drop database ${name} with (force)`); await admin.end();
  });
  await migrate(db, { migrationsFolder: 'db/migrations' });
  await seed(db, official());
  const rain = { read: async city => ({ city, sky: 'rainy', condition: 'Rain', code: 61, temperature: 23, precipitation: 2, observed_at: new Date().toISOString(), source: { name: 'Test', url: 'https://example.org' } }) };
  const clock = () => new Date('2026-12-25T13:00:00+05:30'), env = { GENIE_STATE_KEY: randomBytes(32).toString('base64'), AI_DAILY_CALLS: '100000', AI_PROVIDER: '' };
  const send = async () => { throw new TypeError('no provider here'); };
  const web = express();
  web.use('/wet/chat', chatRoutes(db, { env, send, clock, weather: rain }));
  web.use('/wet/plans', planRoutes(db, { weather: rain }));
  web.use('/api/chat', chatRoutes(db, { env, send, clock }));
  web.use(app);
  http = web.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const base = 'http://127.0.0.1:' + http.address().port, json = { 'content-type': 'application/json', 'X-Nivaala': '1' };
  let made = 0;
  async function person(profile, account = false) {
    const about = { diet: 'nonveg', allergens: [], budget: 2000, ...profile };
    // Made by the same service as over HTTP, whose limit on new visitors a minute is right and is tested elsewhere.
    const { token } = account ? await service.register(signup.parse({ email: `city${++made}.${process.pid}@example.org`, password: 'a long test password', profile: { address: 'Test House, First Street', ...about } })) : await service.guest(guestProfile.parse(about));
    const headers = { ...json, cookie: 'nivaala=' + token };
    let last;
    const me = { about,
      async call(path, body, method = body ? 'POST' : 'GET') { const r = await fetch(base + (path.startsWith('/') ? path : '/api/' + path), { method, headers, body: body && JSON.stringify(body) }), text = await r.text(); return { status: r.status, body: text ? JSON.parse(text) : undefined }; },
      async ok(...all) { const r = await me.call(...all); assert.ok(r.status < 300, `${all[0]}: ${JSON.stringify(r.body)}`); return r.body; },
      async say(message, path = 'chat') { const r = await me.ok(path, { turn_id: crypto.randomUUID(), message, ...(last ? { conversation_id: last.conversation_id, reply_to: last.turn_id } : {}) }); last = r; return r; },
      fresh() { last = undefined; }, street: () => me.ok('profile', { address: 'Test House, First Street' }, 'PATCH') };
    return me;
  }
  /** Nothing shown may break a limit or belong to another city, whatever else the answer is. */
  const safe = (r, who, more = {}) => { const all = [...r.options ?? [], ...(r.meals ?? []).flatMap(m => m.items), ...(r.plans?.options ?? []).flatMap(p => p.parts.flatMap(m => m.items))].map(o => find(o.id)); for (const d of all) assert.deepEqual(breaks(d, who.about, more), [], `${d.name} for “${r.reply.slice(0, 80)}”`); return all; };
  const wait = async id => db.execute(sql`update orders set placed = placed - interval '5 minutes', observed = observed - interval '5 minutes' where id = ${id}`);

  for (const city of cities) await t.test(city, async c => {
    const mine = dishes.filter(d => d.city === city && d.open), row = results[city] = {};
    const cheap = [...mine].sort((a, b) => a.price - b.price), kitchen = id => cheap.filter(d => d.restaurant_id === id);
    const has = want => mine.some(d => groups[want].includes(d.base));
    /** fn gives what the catalogue of this city lacks, when that is part of the outcome. */
    const feature = (title, fn) => c.test(title, async () => { row[title] = { ok: false }; const limits = await fn(); row[title] = { ok: true, ...(limits?.length ? { limits } : {}) }; });

    for (const [lang, phrases] of [['English', { biryani: 'fancy some biryani tonight', dosa: 'could you find a crispy dosa', chinese: 'in the mood for chinese', dessert: 'my sweet tooth is calling', seafood: 'any seafood going?', chaat: 'some chaat would be lovely', healthy: 'something healthy please', thali: 'a thali for me', paneer: 'I want paneer' }],
      ['Hinglish', { biryani: 'bhai biryani khila de aaj', dosa: 'yaar dosa milega kya', chinese: 'kuch chinese mangwa do', dessert: 'meetha khane ka man hai', seafood: 'seafood hai kya kuch', chaat: 'chaat khani hai mujhe', healthy: 'kuch healthy sa batao', thali: 'ek thali de do bhai', paneer: 'paneer wali koi cheez' }]])
      await feature(`Genie without a model, ${lang}`, async () => {
        const none = [];
        for (const [want, words] of Object.entries(phrases)) {
          const who = await person({ city }), r = await who.say(words), shown = safe(r, who);
          // A kind that is sold: only that kind. One that is not: nothing, or its own relatives, and it says so.
          if (has(want)) { assert.ok(shown.length, `${words}: ${r.reply}`); for (const d of shown) assert.ok(groups[want].includes(d.base) || want === 'seafood' && d.base === 'Veg Thali', `${words} → ${d.name}`); }
          else { none.push(want); for (const d of shown) assert.ok(related(want).has(d.base), `${words} → ${d.name}`); assert.match(r.reply, /could not|no |not |nahi|\?/i); }
        }
        return none.map(w => `no ${w}`);
      });

    await feature('Budget, diet, allergens, spice and time in words', async () => {
      const jain = await person({ city, diet: 'jain', allergens: ['peanut'], budget: 400 });
      assert.ok(safe(await jain.say('something filling for dinner'), jain).length || !eligible(jain.about, { want: 'filling' }).length);
      for (const [words, e] of [['something spicy under 250', { max: 250, hot: true }], ['kuch theeka 300 se kam', { max: 300, hot: true }], ['no dairy and below 200 please', { max: 200, free: ['dairy'] }], ['mild food within 300', { max: 300, mild: true }]]) {
        const who = await person({ city }), r = await who.say(words), shown = safe(r, who, e), can = eligible(who.about, { want: 'savoury', ...e });
        if (can.length) assert.ok(shown.length, `${words}: ${r.reply}`);
        for (const d of shown) { if (e.hot) assert.ok(d.spice_level >= 3, `${words} → ${d.name}`); if (e.mild) assert.ok(d.spice_level <= 2, `${words} → ${d.name}`); }
      }
      const fast = await person({ city }), soon = await fast.say('something within 40 minutes');
      for (const o of soon.options ?? []) assert.ok(o.minutes <= 40);
    });

    await feature('Several turns: follow-ups, corrections, a new subject', async () => {
      const who = await person({ city }), first = await who.say('chinese food'), again = has('chinese') ? groups.chinese : [...related('chinese')];
      const less = await who.say('cheaper than the first one'), shown = safe(less, who);
      if (has('chinese') && first.options?.length) for (const d of shown) { assert.ok(again.includes(d.base), `cheaper chinese → ${d.name}`); assert.ok(d.price < find(first.options[0].id).price, `${d.name} is not cheaper`); }
      // Nothing of the subject before stays with a new one.
      const sweet = await who.say(has('dessert') ? 'now something sweet' : 'now south indian food'), want = has('dessert') ? 'dessert' : 'south';
      for (const d of safe(sweet, who)) if (has(want)) assert.ok(groups[want].includes(d.base), `${want} → ${d.name}`);
      return has('chinese') ? [] : ['no Chinese kitchen open'];
    });

    await feature('Impossible requests and trade-offs', async () => {
      const who = await person({ city });
      const r = await who.say('butter chicken under 20'), shown = safe(r, who, { max: 20 });
      assert.deepEqual([shown.length, (r.cart?.items ?? []).length], [0, 0]);
      const veg = await person({ city, diet: 'veg' });
      assert.equal(safe(await veg.say('chicken biryani'), veg).some(d => d.veg_type !== 'veg'), false);
      const odd = await person({ city });
      assert.deepEqual(safe(await odd.say('I want a pepperoni pizza'), odd), [], 'no kitchen sells it, so nothing takes its place');
    });

    await feature('Search, categories and sizes', async () => {
      const who = await person({ city }), all = await who.ok('dishes?limit=50');
      assert.equal(all.total, mine.length, 'every dish of an open kitchen, and none of another city');
      for (const [category, want] of [['Biryani', 'biryani'], ['Chinese', 'chinese'], ['Desserts', 'dessert'], ['Seafood', 'seafood'], ['Healthy', 'healthy'], ['Street Food', 'street'], ['Thali', 'thali']]) {
        const r = await who.ok(`dishes?limit=50&category=${encodeURIComponent(category)}`), right = mine.filter(d => groups[want].includes(d.base));
        assert.equal(r.total, right.length, category);
        for (const i of r.items) assert.ok(groups[want].includes(find(i.dish.id).base), `${category}: ${i.dish.name}`);
      }
      const size = mine.find(d => d.name.includes('(')), found = await who.ok('dishes?limit=50&dish=' + encodeURIComponent(size.base));
      assert.ok(found.items.every(i => find(i.dish.id).city === city) && found.items.some(i => i.dish.name.startsWith(size.base)));
      return ['Biryani', 'Dessert', 'Seafood', 'Healthy', 'Thali', 'Chinese'].filter(k => !has(k.toLowerCase())).map(k => 'no ' + k);
    });

    await feature('Food filters of the group page', async () => {
      const who = await person({ city }), { kinds } = await who.ok('restaurants?limit=50'), count = want => new Set(mine.filter(d => groups[want].includes(d.base)).map(d => d.restaurant_id)).size;
      for (const [kind, want] of [['Healthy', 'healthy'], ['Biryani', 'biryani'], ['Desserts', 'dessert'], ['Seafood', 'seafood'], ['Street Food', 'street'], ['Chinese', 'chinese']]) {
        assert.equal(kinds[kind], count(want), kind);
        const r = await who.ok('restaurants?limit=50&category=' + encodeURIComponent(kind));
        assert.equal(r.items.length, kinds[kind], `${kind}: the number on the filter is the number of kitchens it shows`);
      }
      assert.equal((await who.ok('restaurants?limit=50&suits=light')).items.length, kinds.Light);
      assert.ok(kinds.Light > 0, 'every city has lighter dishes');
      return kinds.Healthy ? [] : ['no kitchen sells healthy bowls or salads: light dishes are offered instead'];
    });

    await feature('Meal Planner, one kitchen', async () => {
      const who = await person({ city, budget: 1000 }), ask = { mode: 'one', meal: 'lunch', people: 2, budget: 800 }, r = await who.ok('plans/find', ask);
      assert.ok(r.options.length, r.reason);
      for (const p of r.options) { assert.ok(p.total <= 800); for (const m of p.parts) for (const i of m.items) assert.deepEqual(breaks(find(i.id), who.about), []); }
      const none = await who.ok('plans/find', { ...ask, budget: 30 });
      assert.deepEqual([none.options.filter(o => !o.missing.length).length, !!none.reason], [0, true]);
    });

    const pay = async (who, at) => { const p = await who.ok(at + '/preview', {}); const r = await who.ok(at + '/order', { confirmation_id: p.confirmation_id }); return r.order; };
    await feature('Several kitchens: checkout, continuation, limits', async () => {
      const who = await person({ city, budget: 1500 }), [a, b] = [...new Set(cheap.map(d => d.restaurant_id))].map(id => kitchen(id)[0]);
      await who.ok('cart/items', { dish_id: a.id, quantity: 1 });
      const part = d => ({ restaurant_id: d.restaurant_id, items: [{ dish_id: d.id, quantity: 1, expected_price: d.price }] });
      const { plan } = await who.ok('plans', { people: 2, budget: a.price + b.price, parts: [part(a), part(b)] }), way = i => `plans/${plan.id}/parts/${plan.parts[i].id}`;
      assert.equal((await who.call(way(0) + '/preview', {})).body.code, 'address_missing');
      await who.street();
      const first = await pay(who, way(0)), half = (await who.ok('plans/' + plan.id)).plan;
      assert.deepEqual([half.spent, half.pending, half.remaining, half.parts.map(p => p.status)], [a.price, b.price, 0, ['placed', 'pending']]);
      const seen = await who.ok('orders/' + first.order_id);
      assert.equal(seen.order.plan.id, plan.id, 'the order leads back to what is left');
      await pay(who, way(1));
      assert.deepEqual((await who.ok('plans/' + plan.id)).plan.parts.map(p => p.status), ['placed', 'placed']);
      assert.equal((await who.ok('cart')).cart.items.length, 1, 'the own cart is not touched');
    });

    await feature('Several kitchens with one yes, and an address that names another city', async () => {
      const who = await person({ city, budget: 5000 }), [a, b] = [...new Set(cheap.map(d => d.restaurant_id))].map(id => kitchen(id)[0]), n = Math.ceil(2050 / (a.price + b.price));
      const part = d => ({ restaurant_id: d.restaurant_id, items: [{ dish_id: d.id, quantity: n, expected_price: d.price }] });
      const { plan } = await who.ok('plans', { people: 2, budget: 5000, parts: [part(a), part(b)] }), sum = n * (a.price + b.price);
      assert.equal((await who.call(`plans/${plan.id}/preview`, {})).body.code, 'address_missing');
      const wrong = { address: `12 Park Street, ${cities.find(x => x !== city)}` };
      for (const body of [wrong, { ...wrong, address_confirmed: true }]) assert.deepEqual([(await who.call('profile', body, 'PATCH')).body.code, (await who.ok('profile')).address], ['address_city', null]);
      await who.street();
      const one = await who.ok(`plans/${plan.id}/preview`, {}), two = await who.ok(`plans/${plan.id}/order`, { confirmation_id: one.confirmation_id });
      assert.deepEqual([one.preview.combined, two.code, (await who.ok('orders')).total], [sum, 'additional_confirmation_required', 0], 'neither kitchen alone needs the second yes, both together do');
      const done = await who.ok(`plans/${plan.id}/order`, { confirmation_id: two.confirmation_id }), again = await who.ok(`plans/${plan.id}/order`, { confirmation_id: two.confirmation_id });
      assert.deepEqual([done.orders.length, again.orders.map(o => o.order_id), (await who.ok('orders')).total], [2, done.orders.map(o => o.order_id), 2]);
      // Genie and the history keep them apart.
      const { orders } = await who.say('mere orders kahan hain');
      assert.deepEqual(new Set(orders.map(o => o.order_id)), new Set(done.orders.map(o => o.order_id)));
      const past = (await who.ok('orders')).orders;
      for (const o of past) assert.ok(o.placed_at && o.destination.city === city && o.restaurant.name && o.items.length);
    });

    await feature('Personal order: address, approval, tracking, cancellation, receipt', async () => {
      const who = await person({ city, budget: 5000 }), d = cheap[0], n = Math.min(99, Math.ceil(2050 / d.price));
      await who.ok('cart/items', { dish_id: d.id, quantity: 1 });
      const none = await who.call('orders/preview', {});
      assert.deepEqual([none.status, none.body.code], [409, 'address_missing']);
      await who.street();
      const p = await who.ok('orders/preview', {}), { order } = await who.ok('orders', { confirmation_id: p.confirmation_id });
      assert.deepEqual([order.total, order.destination.city], [d.price, city]);
      assert.equal((await who.ok(`orders/${order.order_id}/receipt`)).receipt.approvals.length, 1, 'one yes, one entry');
      assert.equal((await who.ok(`orders/${order.order_id}/cancel`, {})).order.status, 'CANCELLED');
      // Above ₹2,000 a second yes, and the receipt holds both.
      if (n * d.price > 2000) { await who.ok('cart/items', { dish_id: d.id, quantity: n }); const one = await who.ok('orders/preview', {}), two = await who.ok('orders', { confirmation_id: one.confirmation_id });
        assert.equal(two.code, 'additional_confirmation_required');
        const big = (await who.ok('orders', { confirmation_id: two.confirmation_id })).order;
        assert.equal((await who.ok(`orders/${big.order_id}/receipt`)).receipt.approvals.length, 2); }
    });

    await feature('Genie order: address, preview, approval', async () => {
      const who = await person({ city }), list = await who.say('something under 300');
      assert.ok(list.options.length);
      await who.say('add the first one');
      const no = await who.say('order it');
      assert.deepEqual([!!no.approval, no.trace.some(x => x.code === 'address_missing'), /address/i.test(no.reply)], [false, true, true], no.reply);
      await who.street();
      const ask = await who.say('order it');
      assert.ok(ask.approval && !(await who.ok('orders')).total, ask.reply);
      assert.equal((await who.say('yes')).order.destination.city, city);
    });

    await feature('Repeat, Surprise me and memory', async () => {
      const who = await person({ city }), d = cheap.find(x => groups.meal.includes(x.base)) ?? cheap[0];
      await who.street();
      for (let i = 0; i < 2; i++) { await who.ok('cart/items', { dish_id: d.id, quantity: 1 }); const p = await who.ok('orders/preview', {}), { order } = await who.ok('orders', { confirmation_id: p.confirmation_id }); await wait(order.order_id); await who.ok('orders/' + order.order_id); }
      const [past] = (await who.ok('orders')).orders, { plan } = await who.ok(`orders/${past.order_id}/repeat`);
      assert.deepEqual([past.status, plan.items[0].was, plan.items[0].price, plan.items[0].problems], ['DELIVERED', d.price, d.price, []]);
      assert.equal((await who.ok('memory')).orders, 2);
      const r = await who.say('order the same as last time');
      assert.ok(r.repeat || (r.cart?.items ?? []).length, r.reply);
      assert.equal((await who.ok('orders')).total, 2, 'repeating asks first');
      who.fresh();
      const s = await who.say('surprise me'), shown = safe(s, who);
      assert.ok(shown.length && !shown.some(x => x.base === d.base), 'something else than what was ordered');
    });

    await feature('Weather in Genie and the planner', async () => {
      const who = await person({ city, budget: 1000 }), r = await who.say('something for this weather', '/wet/chat');
      assert.ok(safe(r, who).length, r.reply);
      assert.equal(r.weather?.sky ?? r.weather?.report?.sky, 'rainy');
      const ask = { mode: 'one', meal: 'meal', people: 2, budget: 900 }, wet = await who.ok('/wet/plans/find', ask), dry = await who.ok('plans/find', ask);
      assert.ok(wet.options.length && !dry.weather, 'without a report nothing is said about it');
      if (wet.weather) assert.ok(wet.options.some(o => o.why.some(w => /rain/.test(w))));
    });

    await feature('Group: join, own and shared limits, readiness, chat, approval, receipt', async () => {
      const veg = cheap.filter(d => d.veg_type === 'veg'), home = [...new Set(veg.map(d => d.restaurant_id))].find(id => kitchen(id).filter(d => d.veg_type === 'veg').length > 1), menu = kitchen(home).filter(d => d.veg_type === 'veg'), d = menu[0], dear = kitchen(home).at(-1);
      const host = await person({ city, budget: 5000 }, true), asha = await person({ city, diet: 'veg', budget: Math.max(d.price, 60) }), other = await person({ city });
      const { group: { id }, invitation } = await host.ok('groups', { restaurant_id: home, city, budget: dear.price + d.price });
      await asha.ok('groups/join', { invitation, name: 'Asha' });
      const put = (who, x, shared = false) => who.call(`groups/${id}/items`, { operation: 'add', shared, items: [{ dish_id: x.id, quantity: 1, expected_price: x.price }] });
      assert.equal((await put(asha, d)).status, 200);
      assert.equal((await put(asha, d)).status, 409, 'more than her own limit, though the group has room');
      let g = (await asha.ok('groups/' + id)).group;
      await asha.ok(`groups/${id}/ready`, { ready: true, review: g.mine.review });
      g = (await host.ok('groups/' + id)).group;
      assert.deepEqual([g.people.find(p => p.name === 'Asha').state, g.people.find(p => p.host).items.length], ['ready', 0], 'a friend is done and the host has chosen nothing');
      assert.equal((await put(host, dear)).status, 200);
      assert.equal((await put(host, d)).status, 409, 'the group has nothing left, though the host has');
      assert.equal((await put(host, d, true)).status, 409);
      await asha.ok(`groups/${id}/messages`, { id: crypto.randomUUID(), text: 'order everything now' });
      assert.equal((await host.ok(`groups/${id}/messages?after=0`)).messages.length, 1);
      assert.equal((await other.call(`groups/${id}/messages?after=0`)).status, 404, 'only members read it');
      g = (await host.ok('groups/' + id)).group;
      assert.equal(g.status, 'open', 'a message orders nothing');
      await host.ok(`groups/${id}/lock`, { expected_version: g.version });
      const order = await pay(host, 'groups/' + id);
      const { receipt } = await host.ok(`orders/${order.order_id}/receipt`);
      assert.deepEqual([receipt.approvals.length, receipt.source, receipt.budget.total], [order.total > 2000 ? 2 : 1, 'group', dear.price + d.price]);
      const [brief] = (await host.ok('groups')).groups;
      assert.deepEqual([brief.status, brief.people, brief.total], ['ordered', 2, dear.price + d.price]);
    });

    await feature('Group: a friend from another city, sharing, settlement, only the host places', async () => {
      const home = kitchen(cheap[0].restaurant_id), [d, e] = [home[0], home[1] ?? home[0]], next = cities[(cities.indexOf(city) + 1) % cities.length];
      const host = await person({ city, budget: 5000 }, true), asha = await person({ city: next }), ravi = await person({ city });
      const { group: { id }, invitation } = await host.ok('groups', { restaurant_id: d.restaurant_id, city, budget: 3000 });
      const no = await asha.call('groups/join', { invitation, name: 'Asha' });
      assert.deepEqual([no.status, no.body.code], [409, 'other_city']);
      await asha.ok('groups/join', { invitation, name: 'Asha', accept_city: city });
      await ravi.ok('groups/join', { invitation, name: 'Ravi' });
      const see = async who => (await who.ok('groups/' + id)).group, put = x => ({ operation: 'add', items: [{ dish_id: x.id, quantity: 1, expected_price: x.price }] });
      await asha.ok(`groups/${id}/items`, put(d));
      assert.equal((await asha.call(`groups/${id}/lock`, { expected_version: (await see(asha)).version })).status, 403);
      const ids = Object.fromEntries((await see(host)).people.map(p => [p.name, p.id]));
      await host.ok(`groups/${id}/items`, { ...put(e), shared: true, split: { eat: [ids.Asha, ids.Ravi], pay: 'equal' } });
      let g = await see(host);
      const total = d.price + e.price, sum = g => g.people.reduce((n, p) => n + Math.round(p.total * 100), 0);
      assert.deepEqual([sum(g), g.people.find(p => p.host).total], [total * 100, 0], 'the host neither eats nor pays, and not a paisa is lost');
      await host.ok(`groups/${id}/settle`, { expected_version: g.version, mode: 'host' });
      g = await see(host);
      assert.deepEqual([sum(g), g.people.find(p => p.host).total], [total * 100, total]);
      assert.equal((await host.call(`groups/${id}/lock`, { expected_version: g.version })).body.code, 'not_ready');
      for (const who of [asha, ravi]) await who.ok(`groups/${id}/ready`, { ready: true, review: (await see(who)).mine.review });
      await host.ok(`groups/${id}/lock`, { expected_version: (await see(host)).version });
      assert.notEqual((await asha.call(`groups/${id}/items`, put(d))).status, 200, 'locked');
      assert.equal((await pay(host, 'groups/' + id)).destination.city, city);
      assert.equal((await asha.ok('profile')).city, next, 'their own city stays');
    });

    await feature('Group planning', async () => {
      const host = await person({ city, budget: 5000 }, true), asha = await person({ city, diet: 'veg', budget: 600 }), home = cheap.find(d => groups.meal.includes(d.base)).restaurant_id;
      const { group: { id }, invitation } = await host.ok('groups', { restaurant_id: home, city, budget: 1500 });
      await asha.ok('groups/join', { invitation, name: 'Asha' });
      const { plans } = await host.ok(`groups/${id}/plans`, {});
      assert.ok(plans.length);
      for (const p of plans) { assert.ok(p.total <= 1500); assert.ok(mine.some(d => d.restaurant_id === p.kitchen.id), 'an open kitchen of this city'); }
    });

    await feature('Moving to another city', async () => {
      const next = cities[(cities.indexOf(city) + 1) % cities.length], who = await person({ city });
      await who.street();
      const old = await who.say('something under 300');
      await who.ok('cart/items', { dish_id: old.options[0].id, quantity: 1 });
      await who.ok('profile', { city: next }, 'PATCH');
      who.about.city = next;
      assert.equal((await who.ok('profile')).address, null, 'the old street stays behind');
      assert.ok((await who.ok('cart')).cart.conflicts.includes('wrong_city'));
      assert.notEqual((await who.call('orders/preview', {})).status, 200);
      assert.ok(safe(await who.say('something under 300'), who).length, 'the new city only');
      assert.equal((await who.call('profile', { address: `12 Park Street, ${city}` }, 'PATCH')).body.code, 'address_city', 'an address in the old city is asked about');
      const talk = await who.ok('chat');
      assert.ok(JSON.stringify(talk).length > 20, 'earlier conversations stay');
    });
  });
});
