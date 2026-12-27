// What was reviewed is what is ordered (stage A, 27 December). On a disposable database with real rows of the catalogue:
// C03 a meal's own limit up to the receipt, C01 and C02 two dishes at the same price, C04 an address in another city on every way to order.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { official } from '../server/commerce/seed.ts';
import { otherCity } from '../server/auth/place.ts';
import { stageFor } from './talk.mjs';

test('an address in a district town is noticed, and a street or a shop with its name is not', () => {
  for (const [address, name] of [['12 Station Road, Mandya, Karnataka 571401', 'Mandya'], ['Vidyanagar, MANDYA', 'Mandya'], ['Gokulam, Mysuru 570002', 'Mysuru'], ['5 Cross, Mysore', 'Mysuru'], ['Hubli, Karnataka', 'Hubballi'], ['Lane 2, Agra', 'Agra']])
    for (const city of ['Delhi', 'Bengaluru', 'Pune']) assert.deepEqual(otherCity(address, city), { name, served: false }, `${address}, ${city}`);
  for (const [address, city] of [['4 Mandya Road, Bengaluru', 'Bengaluru'], ['12 Mysuru Road, Kengeri', 'Bengaluru'], ['Above Udupi Hotel, Indiranagar', 'Bengaluru'], ['Agra Sweets Lane, Karol Bagh', 'Delhi'], ['Near Kota House, Lodhi Road', 'Delhi'], ['Lane 1, Karol Bagh', 'Delhi'], ['Rakhi Nivas, Warangal Highway, Hyderabad', 'Hyderabad']])
    assert.equal(otherCity(address, city), undefined, address);
});

const url = process.env.TEST_DATABASE_URL;
test('checkout keeps the dish, the person, the quantity and the limit', { skip: !url }, async t => {
  // The real rows where the official dataset lies. It is not in the repository, so elsewhere the same pair stands in two made-up kitchens.
  const kitchen = (id, name) => ({ id, name, city: 'Delhi', cuisine: 'North Indian', rating: 4.2, lat: 28.61, lng: 77.2, description: 'x', is_open: true, open_hours: 'Always', price_band: 2 });
  const plate = (id, restaurant_id, name, price, veg_type) => ({ id, restaurant_id, name, price, veg_type, jain_friendly: false, spice_level: 1, allergens: [], prep_minutes: 15, rating: 4.1 });
  const all = existsSync('data/twiggy_genie_v1/restaurants.json') ? official() : { restaurants: [kitchen('R009', 'Test Kitchen'), kitchen('R902', 'Other Kitchen')], dishes: [
    plate('D0221', 'R009', 'Aloo Paratha (Large)', 272, 'veg'), plate('D0214', 'R009', 'Butter Chicken (Combo)', 272, 'nonveg'), plate('D9001', 'R009', 'Dal Tadka (Regular)', 180, 'veg'), plate('D9002', 'R902', 'Paneer Tikka (Regular)', 240, 'veg')] };
  const ids = ['R009', all.restaurants.find(r => r.city === 'Delhi' && r.is_open && r.id !== 'R009').id];
  // Open in this test, whatever the catalogue says about today.
  const rows = { restaurants: all.restaurants.filter(r => ids.includes(r.id)).map(r => ({ ...r, is_open: true })), dishes: all.dishes.filter(d => ids.includes(d.restaurant_id)) };
  const of = id => rows.dishes.find(d => d.id === id), paratha = of('D0221'), butter = of('D0214');
  assert.deepEqual([paratha.name, paratha.price, paratha.veg_type, butter.name, butter.price, butter.veg_type], ['Aloo Paratha (Large)', 272, 'veg', 'Butter Chicken (Combo)', 272, 'nonveg'], 'the pair from the owner’s pictures');
  const stage = await stageFor(url, rows, 'checkout', undefined, { AI_PROVIDER: '' });
  t.after(() => stage.close());
  const db = stage.database.db.$client;
  const json = { 'content-type': 'application/json', 'x-nivaala': '1' };
  const caller = headers => async (path, body, method = body ? 'POST' : 'GET') => { const r = await fetch(stage.base + '/api/' + path, { method, headers: { ...json, ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, body: await r.json() }; };
  let n = 0;
  const account = async (patch = {}) => {
    const r = await fetch(stage.base + '/api/auth/signup', { method: 'POST', headers: json, body: JSON.stringify({ email: `c${++n}.${process.pid}@example.org`, password: 'a long test password', profile: { city: 'Delhi', diet: 'nonveg', allergens: [], budget: 1000, address: 'Lane 1, Karol Bagh', ...patch } }) });
    assert.equal(r.status, 201, await r.clone().text());
    const call = caller({ cookie: r.headers.get('set-cookie').split(';')[0] });
    call.id = (await call('auth/me')).body.id;
    return call;
  };
  const good = async (call, ...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]}: ${JSON.stringify(r.body)}`); return r.body; };
  const lines = (...list) => list.map(([dish, quantity = 1]) => ({ dish_id: dish.id, quantity, expected_price: dish.price }));
  const shape = items => items.map(i => [i.dish_id, i.name, i.quantity, i.unit_price]);
  const meal = (items, more = {}) => ({ operation: 'add_meal', restaurant_id: 'R009', expected_version: 0, items, ...more });

  await t.test('C03: the amount a meal was planned for holds in the cart, at checkout, for the order and on its receipt', async () => {
    const me = await account(), limit = 600, planned = meal(lines([paratha, 2]), { cap: { mode: 'up_to', amount: limit } });
    let { cart } = await good(me, 'cart/items', planned);
    assert.deepEqual([cart.total, cart.budget, cart.remaining, cart.order_limits], [544, limit, 56, { allergens: [], max_total: limit }], 'not the ₹1,000 of the profile');
    // Every way to make it more: another portion, another dish, an exchange and the whole order at once.
    for (const more of [{ operation: 'add', dish_id: paratha.id, quantity: 1 }, { operation: 'set', dish_id: paratha.id, quantity: 3 }, { operation: 'add', dish_id: butter.id, quantity: 1 }, { operation: 'replace', lines: [{ dish_id: butter.id, quantity: 3 }] }]) {
      const no = await me('cart/items', more);
      assert.deepEqual([no.status, no.body.code, no.body.cart.total, no.body.proposal.budget], [409, 'budget_exceeded', 544, limit], more.operation);
    }
    const open = await good(me, 'orders/preview', {});
    assert.deepEqual([open.preview.total, open.preview.budget], [544, limit]);
    const { order } = await good(me, 'orders', { confirmation_id: open.confirmation_id }), { receipt } = await good(me, `orders/${order.order_id}/receipt`);
    assert.deepEqual([receipt.budget.total, receipt.budget.limit, receipt.budget.from], [544, limit, 'order']);
    // It belonged to that order. The next one starts with the profile again.
    ({ cart } = await good(me, 'cart/items', { operation: 'add', dish_id: butter.id, quantity: 1 }));
    assert.deepEqual([cart.budget, cart.order_limits], [1000, undefined]);
  });

  await t.test('C03: it never raises a limit, an undo gives the earlier one back, and nothing sticks when the meal is refused', async () => {
    const me = await account();
    const no = await me('cart/items', meal(lines([paratha, 2]), { cap: { mode: 'up_to', amount: 500 } }));
    assert.deepEqual([no.body.code, (await good(me, 'cart')).cart.budget, (await good(me, 'limits')).order], ['budget_exceeded', 1000, { allergens: [] }]);
    await good(me, 'cart/items', { operation: 'add', dish_id: butter.id, quantity: 3 });
    let { cart } = await good(me, 'cart/items', meal(lines([paratha]), { operation: 'replace_with_meal', expected_version: 1, cap: { mode: 'up_to', amount: 300 } }));
    assert.deepEqual([shape(cart.items), cart.budget], [[[paratha.id, paratha.name, 1, 272]], 300]);
    // Three portions cost ₹816. Under the meal's own limit they could not come back.
    ({ cart } = await good(me, 'cart/items', { operation: 'replace', lines: [{ dish_id: butter.id, quantity: 3 }], expected_version: cart.version, order_limit: null }));
    assert.deepEqual([cart.total, cart.budget, cart.order_limits], [816, 1000, undefined]);
    await good(me, 'limits', { max_total: 900 }, 'PATCH');
    const { cart: { version } } = await good(me, 'cart');
    ({ cart } = await good(me, 'cart/items', meal(lines([paratha]), { operation: 'replace_with_meal', expected_version: version, cap: { mode: 'up_to', amount: 950 } })));
    assert.equal(cart.budget, 900, 'the lower of the two');
    // Lowering the profile afterwards still counts.
    await good(me, 'profile', { budget: 250 }, 'PATCH');
    assert.deepEqual([(await me('orders/preview', {})).body.code], ['budget_exceeded']);
  });

  await t.test('C01, C02: a group order keeps each dish with its person, also beside another dish at the same price', async () => {
    const host = await account({ budget: 5000 }), asha = await account({ diet: 'veg' });
    const { group: { id }, invitation } = await good(host, 'groups', { restaurant_id: 'R009', city: 'Delhi', budget: 3000 });
    await good(asha, 'groups/join', { invitation, name: 'Asha' });
    const add = (...list) => ({ operation: 'add', items: lines(...list) });
    assert.equal((await asha(`groups/${id}/items`, add([butter]))).body.code, 'diet');
    await good(asha, `groups/${id}/items`, add([paratha]));
    await good(host, `groups/${id}/items`, add([butter, 2]));
    const { group: hers } = await good(asha, 'groups/' + id);
    await good(asha, `groups/${id}/ready`, { ready: true, review: hers.mine.review });
    const { group: seen } = await good(host, 'groups/' + id), by = g => g.people.map(p => [p.host, shape(p.items)]).sort();
    const want = [[false, [[paratha.id, paratha.name, 1, 272]]], [true, [[butter.id, butter.name, 2, 272]]]];
    assert.deepEqual(by(seen), want);
    const { group: locked } = await good(host, `groups/${id}/lock`, { expected_version: seen.version, everyone_ready: true });
    assert.deepEqual(by(locked), want);
    // The same money for the other dish is still another order, so it needs a new review.
    assert.equal((await asha(`groups/${id}/items`, add([paratha]))).body.code, 'group_closed');
    const old = await good(host, `groups/${id}/preview`, {}), both = [[butter.id, butter.name, 2, 272], [paratha.id, paratha.name, 1, 272]].sort();
    assert.deepEqual([shape(old.preview.items).sort(), old.preview.total], [both, 816]);
    // Exchanged behind the approval for a third dish that she may eat and that costs the very same.
    const swap = async (from, to) => assert.equal((await db.query('update group_items set dish_id = $3 where person_id in (select id from group_people where group_id = $1) and dish_id = $2', [id, from, to])).rowCount, 1);
    const twin = rows.dishes.find(d => d.restaurant_id === 'R009' && d.veg_type === 'veg' && d.id !== paratha.id);
    await db.query('update dishes set price_paise = 27200 where id = $1', [twin.id]);
    await swap(paratha.id, twin.id);
    const no = await host(`groups/${id}/order`, { confirmation_id: old.confirmation_id });
    assert.deepEqual([no.status, no.body.code], [409, 'changed_snapshot'], 'an approval is for these dishes and not for an amount');
    await swap(twin.id, paratha.id);
    await db.query('update dishes set price_paise = $2 where id = $1', [twin.id, Math.round(twin.price * 100)]);
    const open = await good(host, `groups/${id}/preview`, {}), { order } = await good(host, `groups/${id}/order`, { confirmation_id: open.confirmation_id });
    assert.deepEqual([shape(order.items).sort(), order.total], [both, 816]);
    const { rows: stored } = await db.query('select dish_id, quantity, unit_paise from order_items where order_id = $1 order by dish_id', [order.order_id]);
    assert.deepEqual(stored.map(r => [r.dish_id, r.quantity, r.unit_paise]), [[butter.id, 2, 27200], [paratha.id, 1, 27200]]);
    assert.deepEqual(by((await good(asha, 'groups/' + id)).group), want, 'and she still sees her own dish');
    // The order is a record. A dish that is renamed or costs more later does not change it.
    await db.query("update dishes set name = 'Renamed', price_paise = 99900 where id = $1", [paratha.id]);
    try {
      assert.deepEqual(shape((await good(host, 'orders/' + order.order_id)).order.items).sort(), both);
      assert.deepEqual((await good(host, `orders/${order.order_id}/receipt`)).receipt.prices.map(p => [p.name, p.quantity, p.unit_price]).sort(), both.map(([, name, q, p]) => [name, q, p]).sort());
      assert.deepEqual(shape((await good(host, 'orders')).orders[0].items).sort(), both);
    } finally { await db.query('update dishes set name = $2, price_paise = 27200 where id = $1', [paratha.id, paratha.name]); }
  });

  await t.test('C02: in one’s own cart, a dish exchanged for another at the same price ends the approval', async () => {
    const me = await account();
    await good(me, 'cart/items', { operation: 'add', dish_id: paratha.id, quantity: 1 });
    const old = await good(me, 'orders/preview', {});
    await good(me, 'cart/items', { operation: 'swap', dish_id: paratha.id, replacement_dish_id: butter.id });
    const no = await me('orders', { confirmation_id: old.confirmation_id });
    assert.deepEqual([no.status, (await good(me, 'orders')).orders.length], [409, 0]);
    const open = await good(me, 'orders/preview', {}), { order } = await good(me, 'orders', { confirmation_id: open.confirmation_id });
    assert.deepEqual([shape(open.preview.items), shape(order.items)], [[[butter.id, butter.name, 1, 272]], [[butter.id, butter.name, 1, 272]]]);
  });

  await t.test('C04: Delhi with an address in Mandya or Mysuru is refused when it is saved and on every way to order', async () => {
    for (const [address, name] of [['12 Station Road, Mandya 571401', 'Mandya'], ['Gokulam 3rd Stage, Mysuru', 'Mysuru']]) {
      const refused = await fetch(stage.base + '/api/auth/signup', { method: 'POST', headers: json, body: JSON.stringify({ email: `x${++n}.${process.pid}@example.org`, password: 'a long test password', profile: { city: 'Delhi', diet: 'nonveg', allergens: [], budget: 1000, address } }) });
      const said = await refused.json();
      assert.deepEqual([refused.status, said.code, said.names, said.served], [409, 'address_city', name, false]);
      const me = await account({ budget: 5000 });
      assert.deepEqual([(await me('profile', { address }, 'PATCH')).body.code, (await good(me, 'profile')).address], ['address_city', 'Lane 1, Karol Bagh']);
      // Saved before this rule, as in the owner's pictures. All three ways to order, each with a yes from before.
      await good(me, 'cart/items', { operation: 'add', dish_id: paratha.id, quantity: 1 });
      const other = rows.dishes.find(d => d.restaurant_id === ids[1]);
      const { plan } = await good(me, 'plans', { people: 2, budget: 3000, parts: [{ restaurant_id: 'R009', items: lines([butter]) }, { restaurant_id: ids[1], items: lines([other]) }] });
      const { group } = await good(me, 'groups', { restaurant_id: 'R009', city: 'Delhi', budget: 3000 });
      await good(me, `groups/${group.id}/items`, { operation: 'add', items: lines([butter]) });
      await good(me, `groups/${group.id}/lock`, { expected_version: (await good(me, 'groups/' + group.id)).group.version, everyone_ready: true });
      const ways = [['orders/preview', 'orders'], [`plans/${plan.id}/preview`, `plans/${plan.id}/order`], [`plans/${plan.id}/parts/${plan.parts[0].id}/preview`, `plans/${plan.id}/parts/${plan.parts[0].id}/order`], [`groups/${group.id}/preview`, `groups/${group.id}/order`]];
      const yes = [];
      for (const [preview] of ways) yes.push((await good(me, preview, {})).confirmation_id);
      await db.query('update profiles set address = $2 where user_id = $1', [me.id, address]);
      for (const [i, [preview, order]] of ways.entries()) assert.deepEqual([(await me(preview, {})).body.code, (await me(order, { confirmation_id: yes[i] })).body.code], ['address_city', 'address_city'], preview);
      assert.equal((await good(me, 'orders')).orders.length, 0);
      assert.equal((await good(me, 'profile')).address_names.name, name, 'the page can say why');
    }
  });

  await t.test('C04: an evaluator gives a city and no address, and orders as before', async () => {
    const user = await stage.person({ city: 'Delhi', budget: 500 }), call = caller({ authorization: 'Bearer ' + user.token });
    await good(call, 'cart/items', { operation: 'add', dish_id: butter.id, quantity: 1 });
    const open = await good(call, 'orders/preview', {});
    assert.equal((await good(call, 'orders', { confirmation_id: open.confirmation_id })).order.items[0].dish_id, butter.id);
  });

  await t.test('all kitchens of a plan together: the dishes, the amounts, one time each', async () => {
    const me = await account({ budget: 1000 }), other = rows.dishes.filter(d => d.restaurant_id === ids[1] && d.price < 500)[0];
    const { plan } = await good(me, 'plans', { people: 2, budget: 900, parts: [{ restaurant_id: 'R009', items: lines([paratha]) }, { restaurant_id: ids[1], items: lines([other]) }] });
    const open = await good(me, `plans/${plan.id}/preview`, {});
    assert.deepEqual([open.preview.limit, open.preview.kitchens.map(k => shape(k.items))], [900, [[[paratha.id, paratha.name, 1, 272]], [[other.id, other.name, 1, other.price]]]]);
    const pressed = await Promise.all([1, 2, 3, 4].map(() => me(`plans/${plan.id}/order`, { confirmation_id: open.confirmation_id })));
    assert.deepEqual([...new Set(pressed.map(r => r.body.orders?.map(o => o.order_id).join()))].length, 1);
    const { orders } = await good(me, 'orders');
    assert.deepEqual([orders.length, orders.map(o => shape(o.items)[0]).sort()], [2, [[paratha.id, paratha.name, 1, 272], [other.id, other.name, 1, other.price]].sort()]);
  });
});
