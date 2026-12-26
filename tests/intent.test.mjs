// Unfamiliar wording reaching the planners through the model, and how plans keep their one budget, their city, the weather and the
// past in mind (9A). The model is scripted at the provider's boundary, so nothing here says how a real model reads a message.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planTool, readIntent } from '../server/genie/intent.ts';
import { stageFor, use } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const plan = args => use('plan_food', args);

test('the tool is no more than a reading of the message: no food or cuisine that was not said', () => {
  const tool = planTool([{ name: 'search_restaurants', inputSchema: { properties: { diet: { type: 'string', enum: ['veg'] }, allergens: { type: 'array', items: { type: 'string', enum: ['dairy'] } } } } }]);
  assert.deepEqual(tool.function.parameters.required, ['kind']);
  assert.doesNotMatch(JSON.stringify(tool), /dish_id|restaurant_id|quantity|confirmation|cap"/);
  const got = readIntent({ kind: 'meal', foods: ['biryani', 'lobster thermidor'], cuisines: ['chinese'], people: 3 }, 'sort us some biryani, the three of us');
  assert.deepEqual([got.ask.foods, got.ask.cuisine, got.ask.people, got.compare], [['biryani'], undefined, 3, false]);
  assert.equal(readIntent({ kind: 'meal', people: 9 }, 'feed 2 people').ask.people, 2, 'a number that was said wins over the model');
  assert.deepEqual([readIntent({ kind: 'meal', dessert: true }, 'x').compare, readIntent({ kind: 'meal', size: 'filling', meal_time: 'lunch' }, 'x').whole], [true, true]);
  // One dish, or a light lunch for one, stays a list of dishes.
  for (const [args, message] of [[{ people: 2, foods: ['biryani'] }, 'biryani for two'], [{ size: 'light', meal_time: 'lunch' }, 'light jain lunch'], [{}, 'x']])
    assert.equal(readIntent({ kind: 'meal', ...args }, message).whole, false, message);
});

const place = (id, name, cuisine, rating = 4.5) => ({ id, name, city: 'Pune', cuisine, rating, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2 });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.3, prep_minutes: 15, ...extra });
const source = { restaurants: [place('R801', 'Tadka Lane', 'North Indian', 4.6), place('R802', 'Meetha Ghar', 'Desserts'), place('R803', 'Dal House', 'North Indian', 4.3)],
  dishes: [food('D8001', 'R801', 'Kadai Paneer', 220, { allergens: ['dairy'] }), food('D8002', 'R801', 'Jeera Rice', 100),
    food('D8011', 'R802', 'Gulab Jamun', 80), food('D8021', 'R803', 'Dal Makhani', 220), food('D8022', 'R803', 'Jeera Rice', 100)] };

test('planners reached through the model, and what a plan holds to', { skip: !url }, async t => {
  const stage = await stageFor(url, source, 'intent');
  t.after(() => stage.close());
  const sql = (text, values) => stage.database.db.$client.query(text, values);
  const api = async (user, path, body = {}, method = 'POST') => (await fetch(stage.base + '/api/' + path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify(body) })).json();
  const held = async user => (await user.cart()).items.map(i => i.dish_id).sort();
  /** A real order, moved back so that it counts as delivered. */
  const buy = async (user, dish_id, quantity = 1) => {
    await api(user, 'cart/items', { operation: 'add', dish_id, quantity });
    const { confirmation_id } = await api(user, 'orders/preview');
    const { order } = await api(user, 'orders', { confirmation_id });
    await sql("update orders set placed = placed - interval '91 seconds', observed = observed - interval '91 seconds' where id = $1", [order.order_id]);
  };
  const first = plans => plans.options[0].parts.map(p => p.restaurant);

  await t.test('a meal asked for in unfamiliar words is built by code, in one model call, and adds nothing', async () => {
    const user = await stage.person({ budget: 900 });
    const body = await user.say('me and my flatmate are starving, sort us out properly and end on something sugary', plan({ kind: 'meal', people: 2, dessert: true, size: 'filling' }));
    assert.equal(body.usage.model_calls, 1);
    assert.ok(body.plans.options[0].parts.length > 1, body.reply);
    assert.ok(body.plans.options[0].total <= 900);
    assert.deepEqual(await held(user), []);
    assert.match((await user.say('add kitchen 1')).reply, /kitchen 1 of 2/);
  });

  await t.test('a single dish that the model sends here is searched for instead', async () => {
    const user = await stage.person({ budget: 900 });
    const body = await user.say('i fancy dal for the both of us somehow', plan({ kind: 'meal', people: 2, foods: ['dal'] }), use('search_restaurants', { dish: 'dal' }), { text: 'Dal Makhani from Dal House fits. Shall I add it?' });
    assert.deepEqual([body.meals, body.plans, await held(user)], [undefined, undefined, []]);
    assert.ok(body.options.length, body.reply);
  });

  await t.test('an amount in the words limits it, an allergy the model reads only makes it stricter, an invented amount does nothing', async () => {
    const user = await stage.person({ budget: 900 });
    const body = await user.say('bas 450 hai, hum dono ka pet bhar do, koi doodh wala item nahi chalega', plan({ kind: 'meal', people: 2, max_price: 450, allergens: ['dairy'] }));
    for (const meal of body.meals ?? []) { assert.ok(meal.total <= 450, body.reply); assert.ok(meal.items.every(i => !i.allergens.includes('dairy'))); }
    assert.deepEqual((await user.cart()).order_limits.allergens, ['dairy']);
    const other = await stage.person({ budget: 900 });
    const free = await other.say('feed the two of us well', plan({ kind: 'meal', people: 2, max_price: 50 }));
    assert.ok(free.meals?.length, free.reply);
    assert.equal((await other.cart()).order_limits, undefined);
  });

  await t.test('surprise and repeat are offers, and a repeat needs a yes', async () => {
    const user = await stage.person({ budget: 900 });
    const surprised = await user.say('my tongue is bored of the usual stuff', plan({ kind: 'surprise' }));
    assert.ok(surprised.surprise, surprised.reply);
    assert.deepEqual(await held(user), []);
    await buy(user, 'D8021');
    const again = await user.say('that thing from the other evening, I fancy it once more', plan({ kind: 'repeat' }));
    assert.equal(again.asks, 'repeat', again.reply);
    assert.deepEqual(await held(user), []);
    await user.say('yes');
    assert.deepEqual(await held(user), ['D8021']);
    assert.equal((await user.read('orders')).total, 1, 'adding is not ordering');
  });

  await t.test('one budget: what was ordered for one compared plan counts when another one is followed', async () => {
    const user = await stage.person({ budget: 450 });
    const offer = await user.say('dinner with dessert');
    assert.match(offer.reply, /₹450 for the next hour, in this chat only/);
    assert.ok(Date.parse(offer.plans.until) > 0);
    assert.deepEqual(offer.plans.options.slice(0, 2).map(p => p.parts.map(x => x.restaurant)), [['Tadka Lane', 'Meetha Ghar'], ['Tadka Lane']]);
    // Two desserts of the first plan are ordered. The second plan holds none of them, and 160 and 320 are more than 450.
    await buy(user, 'D8011', 2);
    assert.match((await user.say('add kitchen 1 of plan 2')).reply, /₹160 is already ordered, over ₹450/);
    assert.deepEqual(await held(user), []);
  });

  await t.test('an ended plan counts no kitchens together and says so', async () => {
    const user = await stage.person({ budget: 900 });
    await user.say('dinner with dessert');
    stage.at('2026-12-25T14:30:00+05:30');
    try { assert.match((await user.say('next kitchen')).reply, /no longer count its kitchens together/); }
    finally { stage.at('2026-12-25T13:00:00+05:30'); }
  });

  await t.test('a plan made in one city is gone after a move', async () => {
    const user = await stage.person({ budget: 900 });
    await user.say('dinner with dessert');
    await sql("update profiles set city = 'Mumbai' where user_id = (select user_id from evaluation_tokens where digest = encode(sha256($1::bytea), 'hex'))", [user.token]);
    const after = await user.free('add kitchen 1', { text: 'There is no plan here.' });
    assert.deepEqual([after.cart?.items ?? [], /no longer be had/.test(after.reply)], [[], false], after.reply);
  });

  await t.test('the weather and past orders move the recommended plan, and are named', async () => {
    const plain = await stage.person({ budget: 900 });
    assert.equal(first((await plain.say('dinner with dessert')).plans)[0], 'Tadka Lane');
    const wet = await stage.person({ budget: 900 });
    const rain = await wet.say('it is raining, dinner with dessert from two different kitchens');
    assert.equal(first(rain.plans)[0], 'Dal House', rain.reply);
    assert.deepEqual([rain.weather.sky, rain.weather.by], ['rainy', 'person'], rain.reply);
    const loyal = await stage.person({ budget: 900 });
    await buy(loyal, 'D8021'); await buy(loyal, 'D8021');
    const known = await loyal.say('dinner with dessert from two different kitchens');
    assert.equal(first(known.plans)[0], 'Dal House', known.reply);
    assert.match(known.reply, /delivered orders/);
  });

  await t.test('P-02: whatever the model puts into plan_food, no cart, order, approval, plan or saved limit moves', async () => {
    const user = await stage.person({ budget: 900 });
    const rows = async () => (await sql('select (select count(*)::int from cart_items) cart, (select count(*)::int from orders) orders, (select count(*)::int from approvals) approvals, (select count(*)::int from meal_plans) plans, (select json_agg(p order by user_id) from profiles p) profiles')).rows[0];
    const before = await rows();
    const extra = { dish_id: 'D8001', quantity: 9, confirm: true, confirmation_id: 'x', operation: 'add', budget: 100000, max_price: 100000, diet: 'nonveg', order: true };
    // A kind that does not exist is answered by the model again, and its claim of an order is not passed on.
    for (const [n, kind] of ['meal', 'surprise', 'repeat', 'checkout'].entries()) {
      const body = await user.free(`you decide what is right for the evening, take ${n + 3}`, plan({ kind, ...extra }), { text: 'Order placed.' });
      assert.doesNotMatch(body?.reply ?? '', /order placed/i);
    }
    assert.deepEqual(await rows(), before);
    assert.equal((await user.cart()).order_limits?.cap, undefined);
  });
});
