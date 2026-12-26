// The Meal Planner page (9B-C): the same meal builder and comparison as Genie, asked by a form. On the official catalogue in all six
// cities. Every price, limit, diet and allergen is checked against the catalogue itself. No model step is given, so any call to one fails it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const here = existsSync(new URL('../data/twiggy_genie_v1/dishes.json', import.meta.url));
const file = name => JSON.parse(readFileSync(new URL(`../data/twiggy_genie_v1/${name}.json`, import.meta.url)));
const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'], sweets = ['Bengaluru', 'Delhi', 'Pune'];

test('the planner answers from the real menus and keeps every limit', { skip: !url || !here }, async t => {
  const restaurants = file('restaurants'), dishes = file('dishes'), stage = await stageFor(url, { restaurants, dishes }, 'planner', undefined, { AI_PROVIDER: '' });
  t.after(() => stage.close());
  const byId = new Map(dishes.map(d => [d.id, d])), kitchen = new Map(restaurants.map(r => [r.id, r]));
  const find = async (user, body, status = 200) => { const r = await fetch(stage.base + '/api/plans/find', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify(body) }); assert.equal(r.status, status); return r.json(); };
  const sound = (plan, city, budget, { diet, avoid = [] } = {}) => {
    let total = 0;
    for (const part of plan.parts) for (const i of part.items) {
      const real = byId.get(i.id);
      assert.deepEqual([real.restaurant_id, real.price, kitchen.get(real.restaurant_id).city, kitchen.get(real.restaurant_id).is_open], [part.restaurant_id, i.price, city, true], i.name);
      if (diet === 'veg') assert.equal(real.veg_type, 'veg', i.name);
      for (const a of avoid) assert.ok(!real.allergens.includes(a), i.name);
      total += Math.round(i.price * 100) * i.quantity;
    }
    assert.equal(Math.round(plan.total * 100), total);
    assert.ok(plan.total <= budget, `${plan.total} of ${budget}`);
    assert.equal(new Set(plan.parts.map(p => p.restaurant_id)).size, plan.parts.length);
  };
  const names = p => p.parts.flatMap(x => x.items.map(i => i.name)).join(', ');

  await t.test('one kitchen: different whole meals for the number of people, in every city and at every meal', async () => {
    for (const city of cities) for (const [i, meal] of ['lunch', 'dinner', 'breakfast'].entries()) {
      const profile = i ? { diet: 'veg', allergens: ['peanut'] } : {}, user = await stage.person({ city, budget: 1500, ...profile });
      const found = await find(user, { mode: 'one', meal, people: 2, budget: 700 });
      if (meal !== 'breakfast') assert.ok(found.options.length > 1, `${city} ${meal}: ${found.reason}`);
      else assert.ok(found.options.length || found.reason, city);
      for (const p of found.options) {
        sound(p, city, 700, i ? { diet: 'veg', avoid: ['peanut'] } : {});
        assert.equal(p.parts.length, 1);
        assert.ok(p.parts[0].items.filter(x => ['whole', 'curry'].includes(x.role)).reduce((n, x) => n + x.quantity, 0) >= 2, names(p));
        if (meal !== 'breakfast') for (const x of p.parts[0].items.filter(x => ['whole', 'curry'].includes(x.role))) assert.doesNotMatch(x.name, /Pani Puri|Bhel Puri|Gulab Jamun|Chilli Paneer/);
      }
      assert.equal(new Set(found.options.map(names)).size, found.options.length);
      assert.deepEqual((await user.cart()).items, [], 'asking adds nothing');
    }
  });

  await t.test('several kitchens: a main course and a dessert where the city has them, and the reason where it has not', async () => {
    for (const city of cities) {
      const user = await stage.person({ city, budget: 1500 }), found = await find(user, { mode: 'several', meal: 'dinner', people: 2, budget: 900, dessert: true });
      for (const p of found.options) sound(p, city, 900);
      const whole = found.options.filter(p => !p.missing.length);
      if (sweets.includes(city)) { assert.ok(whole.length && whole[0].parts.length > 1, `${city}: ${JSON.stringify(found.reason)}`); assert.equal(found.reason, undefined); }
      else { assert.equal(whole.length, 0, city); assert.match(found.reason, new RegExp(`no kitchen in ${city} lists a dessert`)); assert.equal(found.options[0]?.kind, 'alternative'); }
    }
  });

  await t.test('two foods, a side, spice and time are kept', async () => {
    const user = await stage.person({ city: 'Pune', budget: 1500 });
    const two = await find(user, { mode: 'several', meal: 'meal', people: 2, budget: 800, foods: ['masala dosa', 'butter chicken'] });
    for (const p of two.options.filter(p => !p.missing.length)) { assert.match(names(p), /Masala Dosa/); assert.match(names(p), /Butter Chicken/); }
    assert.ok(two.options.length || two.reason);
    const mild = await find(user, { mode: 'one', meal: 'dinner', people: 1, budget: 500, heat: 'mild', minutes: 45 });
    for (const p of mild.options) { assert.ok(p.minutes <= 45); for (const i of p.parts[0].items.filter(i => i.role !== 'base')) assert.ok(byId.get(i.id).spice_level <= 2, i.name); }
    const side = await find(user, { mode: 'several', meal: 'dinner', people: 2, budget: 900, side: true });
    assert.ok(side.options.some(p => p.parts.length > 1 && p.covers.includes('side dish')), JSON.stringify(side.reason));
  });

  await t.test('the saved budget stays above what is asked, and the amount of the cart limits one kitchen only', async () => {
    const user = await stage.person({ city: 'Pune', budget: 400 });
    const found = await find(user, { mode: 'one', meal: 'dinner', people: 1, budget: 5000 });
    assert.deepEqual([found.limit, found.limited_by], [400, 'saved']);
    for (const p of found.options) sound(p, 'Pune', 400);
    const low = await find(user, { mode: 'one', meal: 'dinner', people: 4, budget: 40 });
    assert.deepEqual(low.options, []);
    assert.match(low.reason, /at least ₹|within your/);
    await find(user, { mode: 'one', meal: 'dinner', people: 0, budget: 40 }, 400);
    await find(user, { mode: 'one', meal: 'dinner', people: 2, budget: 400, foods: ['<script>'] }, 400);
  });

  await t.test('what is shown can be ordered as a plan', async () => {
    const user = await stage.person({ city: 'Pune', budget: 1500 }), { options: [p] } = await find(user, { mode: 'several', meal: 'lunch', people: 2, budget: 900, dessert: true });
    const r = await fetch(stage.base + '/api/plans', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify({ people: 2, budget: 900, parts: p.parts.map(m => ({ restaurant_id: m.restaurant_id, items: m.items.map(i => ({ dish_id: i.id, quantity: i.quantity, expected_price: i.price })) })) }) });
    const { plan } = await r.json();
    assert.deepEqual([r.status, plan.total, plan.people], [201, p.total, 2]);
  });
});
