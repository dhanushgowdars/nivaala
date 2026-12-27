// An offered meal on its way into the cart (8E.2): what counts as a yes, exchanges, stale offers, other people and the cart service itself.
// No test here gives the model a step, except where one is named, so any other model call fails it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const names = m => m.items.map(i => i.name);
const place = (id, name, cuisine, extra = {}) => ({ id, name, city: 'Pune', cuisine, rating: 4.5, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2, ...extra });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.2, prep_minutes: 15, ...extra });
const small = { restaurants: [place('R601', 'Tadka Lane', 'North Indian'), place('R602', 'Wok Box', 'Chinese', { rating: 4 }), place('R603', 'Sweet Spot', 'Desserts'), place('R604', 'Far Kitchen', 'North Indian', { city: 'Delhi', lat: 28.61, lng: 77.2 })],
  dishes: [food('D6001', 'R601', 'Dal Makhani', 200, { allergens: ['dairy'] }), food('D6002', 'R601', 'Jeera Rice', 100), food('D6003', 'R601', 'Aloo Paratha', 120, { allergens: ['gluten'] }), food('D6004', 'R601', 'Kadai Paneer', 260, { allergens: ['dairy'], spice_level: 4 }), food('D6005', 'R601', 'Gulab Jamun', 80, { allergens: ['dairy'] }),
    food('D6011', 'R602', 'Veg Hakka Noodles', 180), food('D6012', 'R602', 'Chilli Paneer', 190, { allergens: ['dairy', 'soy'] }), food('D6013', 'R602', 'Veg Manchurian', 150), food('D6021', 'R603', 'Rasmalai', 110, { allergens: ['dairy'] }), food('D6031', 'R604', 'Dal Makhani', 150), food('D6032', 'R604', 'Jeera Rice', 90)] };

test('a meal and the cart', { skip: !url }, async t => {
  const stage = await stageFor(url, small, 'mealcart');
  t.after(() => stage.close());
  const sql = text => stage.database.db.execute(text);
  const held = async user => (await user.cart()).items.map(i => [i.dish_id, i.quantity]);
  const from = (body, id) => body.meals.findIndex(m => m.restaurant_id === id) + 1;

  await t.test('only a clear yes to one meal adds it, all at once, and an order still needs its preview', async () => {
    const user = await stage.person({ budget: 900 });
    const body = await user.say('a complete meal');
    assert.ok(body.meals.length > 1);
    assert.match((await user.say('yes')).reply, /Which meal do you mean, 1 to \d/);
    const seen = await user.say('2');
    assert.deepEqual([seen.meals.length, await held(user)], [1, []], 'a number alone only shows it');
    assert.match((await user.mumble('add meal 1')).reply, /not heard clearly/);
    assert.deepEqual(await held(user), []);
    const added = await user.say('yes');
    assert.deepEqual([added.kind, (await held(user)).length], ['cart', seen.meals[0].items.length]);
    assert.equal((await user.cart()).version, 1, 'one change');
    assert.equal(added.cart.total, seen.meals[0].total);
    const preview = await user.say('order it');
    assert.deepEqual([preview.kind, preview.awaiting_approval, (await user.read('orders')).orders?.length ?? 0], ['preview', true, 0]);
  });
  await t.test('"order meal 1" adds it and stops at the preview', async () => {
    const user = await stage.person({ budget: 900 });
    await user.say('a complete meal');
    const body = await user.say('order meal 1');
    assert.deepEqual([body.kind, body.awaiting_approval, body.order], ['preview', true, undefined]);
  });
  await t.test('a dish of a meal is replaced or removed, within the sum', async () => {
    const user = await stage.person({ budget: 900 });
    const body = await user.say('a combo of dal makhani and rice');
    assert.deepEqual(names(body.meals[0]), ['Dal Makhani', 'Jeera Rice']);
    const other = await user.say('replace the rice with aloo paratha');
    assert.deepEqual([names(other.meals[0]), other.meals[0].total, other.meals[0].left], [['Dal Makhani', 'Aloo Paratha'], 320, 580]);
    assert.match((await user.say('replace aloo paratha with sushi')).reply, /no “sushi”/);
    const sweet = await user.say('replace aloo paratha with gulab jamun');
    assert.deepEqual(names(sweet.meals[0]), ['Dal Makhani', 'Gulab Jamun']);
    const less = await user.say('gulab jamun hata do');
    assert.deepEqual([names(less.meals[0]), less.meals[0].total], [['Dal Makhani'], 200]);
    assert.doesNotMatch(less.reply, /apne aap mein poora/);
    assert.match((await user.say('remove dal makhani')).reply, /only dish/);
    assert.deepEqual(await held(user), []);
    const tight = await stage.person({ budget: 310 });
    await tight.say('a combo of dal makhani and rice');
    assert.match((await tight.say('replace the rice with aloo paratha')).reply, /would cost ₹320, ₹10 over ₹310/);
  });
  await t.test('food of the same kitchen counts in the sum, and another kitchen is asked about first', async () => {
    const user = await stage.person({ budget: 500 });
    await user.say('show me gulab jamun', { calls: [['search_restaurants', { dish: 'gulab jamun' }]] });
    await user.say('add it');
    assert.deepEqual(await held(user), [['D6005', 1]]);
    const body = await user.say('a complete meal');
    const home = body.meals.find(m => m.restaurant_id === 'R601');
    assert.equal(home.left, 500 - 80 - home.total);
    assert.match(body.reply, /ask before a meal from another kitchen/);
    const asked = await user.say(`add meal ${from(body, 'R602')}`);
    assert.deepEqual([asked.asks, await held(user)], ['meal_replace', [['D6005', 1]]]);
    assert.match(asked.reply, /1 × Gulab Jamun from Tadka Lane/);
    await user.say('no');
    assert.deepEqual(await held(user), [['D6005', 1]]);
    await user.say('a complete meal');
    await user.say(`add meal ${from(body, 'R602')}`);
    const done = await user.say('yes');
    assert.deepEqual([done.kind, done.cart.items.every(i => i.restaurant_id === 'R602'), done.cart.version], ['cart', true, 2]);
  });
  await t.test('a price, a closed kitchen and a changed cart are found before anything is added', async () => {
    const user = await stage.person({ budget: 900 });
    await user.say('a combo of dal makhani and rice');
    try {
      await sql("update dishes set price_paise = 23000 where id = 'D6001'");
      const dear = await user.say('add it');
      assert.deepEqual([dear.asks, dear.meals[0].total, await held(user)], ['meal', 330, []]);
      assert.match(dear.reply, /Dal Makhani was ₹200 and is now ₹230/);
      await sql("update restaurants set is_open = false where id = 'R601'");
      const shut = await user.say('yes');
      assert.match(shut.reply, /Dal Makhani and Jeera Rice can no longer be ordered/);
      assert.deepEqual(await held(user), []);
    } finally { await sql("update dishes set price_paise = 20000 where id = 'D6001'"); await sql("update restaurants set is_open = true where id = 'R601'"); }
    // The cart fills up elsewhere between the question and the yes.
    const site = body => fetch(stage.base + '/api/cart/items', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + other.token }, body: JSON.stringify(body) }).then(r => r.json());
    const other = await stage.person({ budget: 900 });
    await site({ dish_id: 'D6021' });
    await other.say('a combo of dal makhani and rice');
    assert.equal((await other.say('add it')).asks, 'meal_replace');
    await site({ dish_id: 'D6021' });
    const again = await other.say('yes');
    assert.deepEqual([again.asks, await held(other)], ['meal_replace', [['D6021', 2]]], 'a yes counts for the cart that was named');
    assert.deepEqual((await other.say('yes')).cart.items.map(i => i.dish_id), ['D6001', 'D6002']);
  });
  await t.test('an allergy said after the offer holds for it, and an old offer is over', async () => {
    const user = await stage.person({ budget: 900 });
    const body = await user.say('a combo of dal makhani and rice');
    assert.equal(body.meals.length, 1);
    const next = await user.say('add it, I am allergic to dairy');
    assert.deepEqual(await held(user), []);
    assert.ok(!next.meals?.some(m => m.items.some(i => i.allergens.includes('dairy'))));
    const late = await stage.person({ budget: 900 });
    await late.say('a complete meal');
    stage.at('2026-12-25T13:16:00+05:30');
    try { assert.match((await late.say('add meal 1')).reply, /offer is over/); } finally { stage.at('2026-12-25T13:00:00+05:30'); }
    assert.deepEqual(await held(late), []);
  });
  await t.test('one person\'s offer is nobody else\'s, and it ends with the city', async () => {
    const a = await stage.person({ budget: 900 }), b = await stage.person({ budget: 900 });
    const offered = await a.say('a complete meal');
    assert.match((await b.say('add meal 1')).reply, /offer is over/);
    assert.deepEqual([await held(a), await held(b)], [[], []]);
    // The move happens on the site. A test token may not change a profile.
    await stage.database.db.$client.query("update profiles set city = 'Delhi', revision = revision + 1 where user_id = (select user_id from conversations where id = $1)", [offered.conversation_id]);
    assert.match((await a.say('add meal 1')).reply, /offer is over/);
    assert.deepEqual(await held(a), []);
    assert.deepEqual((await a.say('a complete meal')).meals.map(m => m.restaurant_id), ['R604']);
  });
  await t.test('the cart service adds a whole meal or nothing, whatever a client sends', async () => {
    const user = await stage.person({ budget: 400, allergens: ['gluten'] });
    const send = async body => { const r = await fetch(stage.base + '/api/cart/items', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
    const meal = (items, extra = {}) => ({ operation: 'add_meal', restaurant_id: 'R601', expected_version: 0, items: items.map(([dish_id, expected_price, quantity = 1]) => ({ dish_id, quantity, expected_price })), ...extra });
    const dal = ['D6001', 200], rice = ['D6002', 100];
    for (const [body, code] of [[meal([dal, ['D6003', 120]]), 'allergen'], [meal([dal, ['D6002', 100, 3]]), 'budget_exceeded'], [meal([dal, ['D6002', 90]]), 'changed_price'], [meal([dal, ['D6011', 180]]), 'restaurant_mismatch'],
      [meal([dal, ['D6999', 10]]), 'unknown_dish'], [meal([dal, rice], { expected_version: 4 }), 'stale_version'], [meal([['D6031', 150]], { restaurant_id: 'R604' }), 'wrong_city'], [meal([dal, rice], { cap: { mode: 'under', amount: 300 } }), 'budget_exceeded']]) {
      const refused = await send(body);
      assert.deepEqual([refused.status, refused.body.code, await held(user)], [409, code, []], code);
    }
    for (const body of [meal([dal, dal]), meal([]), { ...meal([dal]), expected_version: undefined }, { ...meal([dal]), approved: true }]) assert.equal((await send(body)).status, 400);
    // The database fails between two dishes.
    await sql("alter table cart_items add constraint test_meal check (dish_id <> 'D6002') not valid");
    try { assert.equal((await send(meal([dal, rice]))).status, 500); } finally { await sql('alter table cart_items drop constraint test_meal'); }
    assert.deepEqual(await held(user), []);
    // The same request twice at once is one meal.
    const race = await Promise.all([send(meal([dal, rice])), send(meal([dal, rice]))]);
    assert.deepEqual(race.map(r => r.body.code ?? 'done').sort(), ['done', 'stale_version']);
    assert.deepEqual(await held(user), [['D6001', 1], ['D6002', 1]]);
    assert.equal((await send({ ...meal([['D6011', 180]], { restaurant_id: 'R602', expected_version: 1 }) })).body.code, 'restaurant_conflict');
    assert.deepEqual([(await send({ ...meal([['D6011', 180], ['D6013', 150]], { restaurant_id: 'R602', expected_version: 1 }), operation: 'replace_with_meal' })).status, await held(user)], [200, [['D6011', 1], ['D6013', 1]]]);
  });
});
