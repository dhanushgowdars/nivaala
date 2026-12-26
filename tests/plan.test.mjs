// A meal from one kitchen compared with several (8G): the request, the comparison, and what reaches the cart. No test here gives the
// model a step, so any model call fails it. The official catalogue is in plan-cities.test.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, needs, planAsked, planSaid } from '../server/genie/plan.ts';
import { foodsSaid } from '../server/genie/meals.ts';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;

test('a puri is food behind the name of one, and "whole" otherwise', () => {
  assert.deepEqual(foodsSaid('masala dosa and pani puri'), ['masala dosa', 'pani puri']);
  assert.deepEqual(foodsSaid('puri thali aur bhel puri'), ['thali', 'bhel puri']);
});

test('requests for several kitchens are told from ordinary ones', () => {
  for (const [message, expected] of [
    ['dinner for two with dessert', { people: 2, sweet: 'yes' }], ['biryani and masala dosa from different restaurants', { apart: true, foods: ['biryani', 'masala dosa'] }],
    ['a complete meal from two kitchens', { apart: true }], ['alag alag kitchen se biryani aur gulab jamun', { apart: true }], ['do alag kitchen se biryani aur gulab jamun', { apart: true }]
  ]) {
    const got = planAsked(message);
    for (const [key, value] of Object.entries(expected)) assert.deepEqual(got?.[key], value, `${message}: ${key}`);
  }
  for (const message of ['biryani for two', 'a complete meal', 'dinner for two with dessert from one kitchen', 'not from different restaurants please', 'masala dosa', 'show dosas from a different restaurant', 'the same dosa at a separate place', 'can i order from two restaurants?'])
    assert.equal(planAsked(message), undefined, message);
  assert.deepEqual([planSaid('add kitchen 1'), planSaid('add kitchen 2 of plan 3'), planSaid('next kitchen'), planSaid('add the second kitchen'), planSaid('kitchen 1 add kar do')],
    [{ act: 'add', part: 1 }, { act: 'add', part: 2, plan: 3 }, { act: 'next' }, { act: 'add', part: 2 }, { act: 'add', part: 1 }]);
  for (const message of ['add meal 1', 'add 1', 'do not add kitchen 1', 'kitchen 1', 'what is in your kitchen']) assert.equal(planSaid(message), undefined, message);
});

const plate = (restaurant_id, id, name, price, extra = {}) => ({ id, name, price, restaurant_id, restaurant: restaurant_id, cuisine: 'North Indian', spice: 2, veg_type: 'veg', jain_friendly: false, allergens: [], minutes: 30, rating: 4, restaurant_rating: 4, ...extra });
const curry = [plate('R1', 'D1', 'Dal Makhani', 200), plate('R1', 'D2', 'Jeera Rice', 100)], both = [...curry.map(d => ({ ...d, restaurant_id: 'R3', restaurant: 'R3', id: d.id + 'b', price: d.price + 40 })), plate('R3', 'D9', 'Gulab Jamun', 90)];
const sweets = [plate('R2', 'D5', 'Gulab Jamun', 80, { cuisine: 'Desserts' })];
const ask = planAsked('dinner for one with dessert');

test('one kitchen is kept when it does as well, and several are used only for something', () => {
  assert.deepEqual(needs(ask).map(n => n.name), ['main course', 'dessert']);
  const only = compare([curry, sweets], ask, { limit: 1000 });
  assert.deepEqual([only[0].parts.length, only[0].total, only[0].missing], [2, 380, []]);
  assert.deepEqual([only[1].kind, only[1].parts.length, only[1].missing], ['one', 1, ['dessert']]);
  const one = compare([curry, sweets, both], ask, { limit: 1000 })[0];
  assert.deepEqual([one.parts.length, one.parts[0].restaurant_id, one.total], [1, 'R3', 470], 'a kitchen with all of it wins over a cheaper pair');
  assert.equal(compare([curry, sweets, both], ask, { limit: 1000 }).find(p => p.kind === 'cheaper').total, 380);
  // The limit is for all kitchens together.
  for (const limit of [320, 379, 380]) for (const plan of compare([curry, sweets], ask, { limit })) assert.ok(plan.total <= limit, `${limit}: ${plan.total}`);
  assert.deepEqual(compare([curry, sweets], ask, { limit: 320 })[0].missing, ['dessert']);
  assert.deepEqual(compare([[], []], ask, { limit: 1000 }), []);
});

test('a plan on a small catalogue: nothing added without a yes, each kitchen on its own, one budget', { skip: !url }, async t => {
  const place = (id, name, cuisine) => ({ id, name, city: 'Pune', cuisine, rating: 4.5, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2 });
  const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.2, prep_minutes: 15, ...extra });
  const stage = await stageFor(url, { restaurants: [place('R701', 'Tadka Lane', 'North Indian'), place('R702', 'Meetha Ghar', 'Desserts')],
    dishes: [food('D7001', 'R701', 'Dal Makhani', 200), food('D7002', 'R701', 'Jeera Rice', 100), food('D7011', 'R702', 'Gulab Jamun', 80), food('D7012', 'R702', 'Kaju Katli', 120, { allergens: ['tree_nut'] })] }, 'plan');
  t.after(() => stage.close());
  const api = async (user, path, body, method = 'POST') => (await fetch(stage.base + '/api/' + path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify(body) })).json();
  const held = async user => (await user.cart()).items.map(i => i.dish_id).sort();
  const order = async user => { let step = await api(user, 'orders/preview', {}), done = await api(user, 'orders', { confirmation_id: step.confirmation_id }); return done.order; };

  const user = await stage.person({ budget: 500 });
  const offer = await user.say('dinner with dessert');
  const [best] = offer.plans.options;
  assert.deepEqual([best.parts.map(p => p.restaurant), best.total, best.left, await held(user)], [['Tadka Lane', 'Meetha Ghar'], 380, 120, []]);
  assert.match(offer.reply, /a plan and not an order[\s\S]*2 separate orders[\s\S]*Nothing is added or ordered yet/);
  assert.ok((await user.say('add kitchen 1')).cart);
  assert.deepEqual(await held(user), ['D7001', 'D7002']);
  assert.equal((await user.read('orders')).total, 0, 'adding is not ordering');
  // The second kitchen never replaces the first without a question.
  const early = await user.say('add kitchen 2');
  assert.deepEqual([early.asks, await held(user)], ['meal_replace', ['D7001', 'D7002']]);
  await user.say('no');
  await order(user);
  try {
    await stage.database.db.$client.query("update dishes set price_paise = 9000 where id = 'D7011'");
    const moved = await user.say('next kitchen');
    assert.match(moved.reply, /now ₹90, was ₹80/);
    assert.deepEqual(await held(user), []);
    // What is already ordered counts: 300 spent, so 210 more is over 500.
    await stage.database.db.$client.query("update dishes set price_paise = 21000 where id = 'D7011'");
    assert.match((await user.say('next kitchen')).reply, /₹300 is already ordered, over ₹500/);
    assert.deepEqual(await held(user), []);
  } finally { await stage.database.db.$client.query("update dishes set price_paise = 8000 where id = 'D7011'"); }

  const second = await stage.person({ budget: 500 });
  await second.say('dinner with dessert');
  await second.say('add kitchen 1');
  await order(second);
  assert.match((await second.say('next kitchen')).reply, /kitchen 2 of 2/);
  assert.deepEqual(await held(second), ['D7011']);
  assert.equal((await second.say('add kitchen 1')).cart.items.length, 1, 'an ordered kitchen is not added again');

  // A closed kitchen ends the plan. Somebody else has none to use.
  const third = await stage.person({ budget: 500 });
  await third.say('dinner with dessert');
  try {
    await stage.database.db.$client.query("update restaurants set is_open = false where id = 'R702'");
    assert.match((await third.say('add kitchen 2')).reply, /can no longer be had/);
    assert.deepEqual(await held(third), []);
  } finally { await stage.database.db.$client.query("update restaurants set is_open = true where id = 'R702'"); }
});
