// Smart repeat (8F.1), safety receipts (8F.2) and Surprise-Me (8F.3). Everything here is read and judged by code, so no test
// gives the model a step and any model call fails it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { memoryService } from '../server/genie/memory.ts';
import { record } from '../server/orders/receipt.ts';
import { asksReceipt, part, repeatAsked, takesOffer } from '../server/genie/repeat.ts';
import { surpriseAsked } from '../server/genie/surprise.ts';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const place = (id, name, cuisine, extra = {}) => ({ id, name, city: 'Pune', cuisine, rating: 4.5, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2, ...extra });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.2, prep_minutes: 15, ...extra });
const small = { restaurants: [place('R601', 'Tadka Lane', 'North Indian'), place('R602', 'Wok Box', 'Chinese'), place('R603', 'Dosa Point', 'South Indian'), place('R604', 'Curry House', 'North Indian', { rating: 4 })],
  dishes: [food('D6001', 'R601', 'Dal Makhani', 200, { allergens: ['dairy'] }), food('D6002', 'R601', 'Jeera Rice', 100), food('D6003', 'R601', 'Kadai Paneer', 260, { allergens: ['dairy'] }),
    food('D6011', 'R602', 'Veg Hakka Noodles', 180), food('D6012', 'R602', 'Veg Manchurian', 150), food('D6021', 'R603', 'Masala Dosa', 120), food('D6022', 'R603', 'Idli Sambar', 90),
    food('D6041', 'R604', 'Dal Makhani', 230, { allergens: ['dairy'] }), food('D6042', 'R604', 'Aloo Paratha', 110, { allergens: ['gluten'] })] };

test('words for a repeat, a receipt and a surprise', () => {
  for (const m of ['repeat my last order', 'reorder', 'order the same again', 'same as last time', 'get me my usual', 'order my usual please', 'order it again', 'repeat only the dal from my last order',
    'what I ordered last time, order it again', 'wahi order dobara', 'pichla order phir se mangwa do', 'last wala order repeat karo', 'phir se wahi', 'same order kar do', 'pichli baar wala']) assert.ok(repeatAsked(m), m);
  for (const m of ['order kar do', 'order it', 'where is my last order', 'cancel my last order', 'track my previous order', 'the previous one', 'masala dosa again please', 'add another', 'same kind of food', 'do not repeat my last order'])
    assert.equal(repeatAsked(m), undefined, m);
  for (const m of ['surprise me', 'surprise karo', 'something new', 'something I have never tried', 'kuch naya khilao', 'kuch alag try karna hai', 'try something different']) assert.ok(surpriseAsked(m, true), m);
  for (const m of ['something else', 'kuch aur', 'no surprises', 'masala dosa', 'something different']) assert.ok(!surpriseAsked(m, true), m);
  assert.ok(surpriseAsked('something different', false));
  for (const m of ['show my safety receipt', 'what did you check for my last order', 'receipt dikhao', 'mere order mein kya check hua']) assert.ok(asksReceipt(m), m);
  for (const m of ['is it safe', 'order it', 'what did you check']) assert.ok(!asksReceipt(m), m);
  const lines = [{ dish_id: 'a', name: 'Dal Makhani (Large)' }, { dish_id: 'b', name: 'Jeera Rice' }];
  assert.deepEqual([part('only the dal', lines).dishes, part('without the rice', lines).dishes, part('sirf rice', lines).dishes, part('repeat my last order', lines), part('only the naan', lines).missing], [['a'], ['a'], ['b'], undefined, 'naan']);
  assert.ok(takesOffer('add only the dal', ['Dal Makhani']) && takesOffer('add kar do', []));
  assert.ok(!takesOffer('add gulab jamun', ['Dal Makhani']) && !takesOffer('do not add it', []));
});

test('a group receipt says nothing of what anybody set', () => {
  const current = { total: 300, budget: 900, items: [{ name: 'Dal Makhani', quantity: 1, unit_price: 300, allergens: ['dairy'] }] };
  const made = record({ current, profile: { diet: 'jain', allergens: ['peanut'], budgetPaise: 90000, city: 'Pune' }, limits: { allergens: ['soy'], each: 40000 }, cap: null,
    party: { group: { budgetPaise: 90000 }, people: [{}, {}, {}] }, stage: 1, asked: new Date(0), now: new Date(1000), kitchen: { id: 'R601', name: 'Tadka Lane' } });
  assert.deepEqual([made.diet, made.allergens, made.budget.each, made.group], [undefined, undefined, undefined, { people: 3 }]);
  assert.doesNotMatch(JSON.stringify(made), /peanut|jain|soy/);
});

test('repeat, receipt and surprise end to end', { skip: !url }, async t => {
  const stage = await stageFor(url, small, 'smart');
  t.after(() => stage.close());
  const sql = text => stage.database.db.execute(text);
  const api = async (user, path, body, method = body ? 'POST' : 'GET') => {
    const r = await fetch(stage.base + '/api/' + path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token, 'x-nivaala': '1' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json() };
  };
  /** Places an order by hand and moves it an hour back, so it counts as delivered. */
  const delivered = async (user, lines, { old = true } = {}) => {
    for (const [dish_id, quantity = 1] of lines) assert.equal((await api(user, 'cart/items', { dish_id, quantity })).status, 200);
    let step = (await api(user, 'orders/preview', {})).body, done = (await api(user, 'orders', { confirmation_id: step.confirmation_id })).body;
    if (!done.order) done = (await api(user, 'orders', { confirmation_id: done.confirmation_id })).body;
    if (old) await stage.database.db.$client.query("update orders set placed = placed - interval '1 hour', observed = observed - interval '1 hour' where id = $1", [done.order.order_id]);
    return done.order.order_id;
  };
  const held = async user => (await user.cart()).items.map(i => [i.dish_id, i.quantity]);

  await t.test('a repeat is shown, added only on a yes, and ordered only after its own preview', async () => {
    const user = await stage.person({ budget: 900 });
    assert.match((await user.say('repeat my last order')).reply, /no delivered order of your own/);
    const id = await delivered(user, [['D6001'], ['D6002', 2]]);
    const offer = await user.say('pichla order phir se mangwa do');
    assert.deepEqual([offer.asks, offer.repeat.order_id, offer.repeat.add.length, await held(user)], ['repeat', id, 2, []]);
    assert.deepEqual([(await user.mumble('yes')).asks, await held(user)], ['repeat', []]);
    const added = await user.say('yes');
    assert.deepEqual([added.awaiting_approval, await held(user)], [true, [['D6001', 1], ['D6002', 2]]], 'asked to order, so a preview follows the yes');
    assert.equal((await user.read('orders')).total, 1);
    assert.equal((await api(await stage.person(), `orders/${id}/repeat`)).status, 404, 'nobody else can read it');
    assert.equal((await api(user, `orders/${id}/repeat`)).body.plan.items.length, 2);
  });

  await t.test('components, price changes, limits and replacements are explained and never slipped in', async () => {
    const user = await stage.person({ budget: 900 });
    await delivered(user, [['D6001'], ['D6002']]);
    const only = await user.say('repeat only the dal from my last order');
    assert.deepEqual([only.repeat.chosen, await held(user)], [['D6001'], []]);
    try {
      await sql("update dishes set price_paise = 22000 where id = 'D6001'");
      const moved = await user.say('add it');
      assert.deepEqual([moved.asks, await held(user)], ['repeat', []]);
      assert.match(moved.reply, /changed since[\s\S]*now ₹220, was ₹200/);
      await user.say('add it');
      assert.deepEqual(await held(user), [['D6001', 1]]);
      await api(user, 'cart/items', { operation: 'clear' });
      await sql("update restaurants set is_open = false where id = 'R601'");
      const shut = await user.say('order the same again');
      assert.deepEqual([shut.repeat.add, shut.repeat.items[0].problems, shut.repeat.items[0].replacement.dish_id], [[], ['closed'], 'D6041']);
      assert.match(shut.reply, /another kitchen/);
      await user.say('add with replacements');
      assert.deepEqual(await held(user), [], 'another kitchen is never taken for this one');
    } finally { await sql("update dishes set price_paise = 20000 where id = 'D6001'"); await sql("update restaurants set is_open = true where id = 'R601'"); }
    await user.free('I am allergic to dairy');
    assert.deepEqual((await user.cart()).order_limits.allergens, ['dairy']);
    const avoided = await user.say('repeat my last order');
    assert.deepEqual([avoided.repeat.items[0].problems, avoided.repeat.add.map(i => i.dish_id)], [['allergen'], ['D6002']]);
    await user.say('yes');
    assert.deepEqual(await held(user), [['D6002', 1]]);
  });

  await t.test('another kitchen in the cart, the budget and group orders', async () => {
    const user = await stage.person({ budget: 900 });
    const id = await delivered(user, [['D6001'], ['D6002']]);
    await api(user, 'cart/items', { dish_id: 'D6021' });
    const offer = await user.say('repeat my last order');
    assert.match(offer.reply, /Dosa Point, which adding this would replace/);
    await user.say('no');
    assert.deepEqual(await held(user), [['D6021', 1]]);
    await user.say('repeat my last order');
    await user.say('yes');
    assert.deepEqual((await held(user)).map(l => l[0]), ['D6001', 'D6002']);
    await api(user, 'cart/items', { operation: 'clear' });
    const tight = await user.say('repeat my last order under 250');
    assert.deepEqual([tight.repeat.add, await held(user)], [[], []]);
    assert.match(tight.reply, /over the ₹250 you just named/);
    // Food that several people chose is never offered again, also once the group itself is gone.
    await stage.database.db.$client.query(`update orders set summary = summary || '{"group":{"id":"x","people":2}}' where id = $1`, [id]);
    const none = await user.say('repeat my last order');
    assert.deepEqual([none.repeat, (await api(user, `orders/${id}/repeat`)).status], [undefined, 404]);
    assert.match(none.reply, /Group orders are not repeated/);
  });

  await t.test('a receipt records what was checked, and nothing is made up for an older order', async () => {
    const user = await stage.person({ budget: 5000, allergens: ['gluten'], diet: 'veg' });
    const id = await delivered(user, [['D6001', 11]]);
    const { receipt } = (await api(user, `orders/${id}/receipt`)).body;
    assert.deepEqual([receipt.budget.total, receipt.budget.from, receipt.diet, receipt.allergens, receipt.approvals.length, receipt.prices],
      [2200, 'saved', { applied: 'veg', from: 'saved' }, [{ name: 'gluten', from: 'saved' }], 2, [{ name: 'Dal Makhani', quantity: 11, unit_price: 200 }]]);
    const said = await user.say('show my safety receipt');
    assert.match(said.reply, /approved twice[\s\S]*may differ[\s\S]*simulated/);
    assert.equal(said.receipt.order_id, id);
    assert.equal((await api(await stage.person(), `orders/${id}/receipt`)).status, 404);
    const listed = (await user.read('orders')).orders[0];
    assert.equal('receipt' in listed, false, 'order replies are as before');
    await stage.database.db.$client.query('update orders set receipt = null where id = $1', [id]);
    assert.equal((await api(user, `orders/${id}/receipt`)).body.receipt, null);
    assert.match((await user.say('receipt dikhao')).reply, /record nahi|No checks were recorded/);
  });

  await t.test('a surprise is new, within the limits, and adds nothing', async () => {
    const user = await stage.person({ budget: 900, allergens: ['gluten'] });
    const eaten = await delivered(user, [['D6001']]);
    await delivered(user, [['D6002']]);
    const first = await user.say('surprise me');
    const names = first.options.map(d => d.name);
    assert.ok(names.length > 1 && !names.includes('Dal Makhani') && !names.includes('Jeera Rice') && !names.includes('Aloo Paratha'), names.join());
    assert.match(first.surprise.says, /^You had no .* in those orders\./);
    assert.equal(first.surprise.says.match(/those orders/g).length, 1, 'said once, not for each dish');
    assert.match(first.surprise.says, /Each fits your ₹900 limit for an order\.$/);
    assert.ok(first.options.every(d => d.price <= 900));
    assert.match(first.reply, /last 2 delivered orders/);
    assert.equal(first.language, 'en');
    assert.deepEqual(await held(user), []);
    const more = await user.say('another surprise');
    assert.ok(more.options.every(d => !names.includes(d.name)), 'not the same again');
    const cheaper = await (await stage.person({ budget: 900 })).say('kuch naya khilao');
    assert.ok(cheaper.surprise.dishes.length);
    const other = await stage.person({ budget: 900 });
    const before = await other.say('surprise me');
    const less = await other.say('cheaper');
    if (less.surprise) assert.ok(Math.max(...less.options.map(d => d.price)) < Math.min(...before.options.map(d => d.price)));
    const meal = await user.say('surprise me with a complete meal');
    assert.ok(meal.meals?.length, meal.reply);
    assert.deepEqual(await held(user), []);
    const [{ user_id }] = (await stage.database.db.$client.query('select user_id from orders where id = $1', [eaten])).rows;
    await memoryService(stage.database.db, user_id).enable(false);
    assert.match((await user.say('something I have never tried')).reply, /memory is off/);
  });
});
