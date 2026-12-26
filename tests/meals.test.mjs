// Whole meals from one kitchen (8E.2): the request, the combinations, and what happens to the cart. No test here gives the model a step,
// so any model call fails it. The big part runs on the official catalogue in all six cities.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { kindOf, rolesOf } from '../server/commerce/taxonomy.ts';
import { choose, combine, exchange, mealAnswer, mealAsked, partOf, perPerson, reasons, scaled, signature } from '../server/genie/meals.ts';
import { replies } from '../server/genie/replies.ts';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
// The official dataset is not in the repository, so a fresh clone has none.
const here = existsSync(new URL('../data/twiggy_genie_v1/dishes.json', import.meta.url));
const file = name => JSON.parse(readFileSync(new URL(`../data/twiggy_genie_v1/${name}.json`, import.meta.url)));
const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const sum = items => +items.reduce((all, i) => all + i.price * i.quantity, 0).toFixed(2);
const names = m => m.items.map(i => i.name);

test('a request for a whole meal is told from one for a dish', () => {
  for (const [message, expected] of [
    ['A complete meal under ₹500', { people: 1, suits: ['meal'] }], ['dinner for four', { people: 4, suits: ['dinner'] }], ['a filling lunch', { people: 1, suits: ['filling', 'lunch'], loose: true }],
    ['do logo ke liye khana', { people: 2, suits: ['meal'] }], ['4 logon ke liye dinner, 1500 tak', { people: 4, suits: ['dinner'] }], ['poora khana chahiye', { people: 1, suits: ['meal'] }],
    ['full meal with a dessert', { people: 1, suits: ['meal'], sweet: 'yes' }], ['a full meal without dessert', { people: 1, suits: ['meal'], sweet: 'no' }], ['dinner for two with dessert', { people: 2, suits: ['dinner'], sweet: 'yes' }],
    ['north indian dinner combo for two', { people: 2, suits: ['dinner'], cuisine: 'north indian' }], ['butter chicken combo', { people: 1, suits: ['meal'], foods: ['butter chicken'] }],
    ['get me a combo of rogan josh and rice', { people: 1, suits: ['meal'], foods: ['rogan josh', 'rice'] }], ['main course with a side', { people: 1, suits: ['meal'], side: 'yes' }],
    ['complete meal, not too spicy', { people: 1, suits: ['meal'], heat: 'mild' }], ['spicy dinner for two', { people: 2, suits: ['dinner'], heat: 'hot' }], ['a light dinner for two', { people: 2, suits: ['light', 'dinner'] }],
    ['family dinner for 4 under 1200', { people: 4, suits: ['dinner'] }]
  ]) assert.deepEqual(mealAsked(message), expected, message);
  for (const message of ['biryani for two', 'add masala dosa for two', 'Butter Chicken (Combo)', 'something filling', 'I want lunch', 'desserts for two', 'is this a complete meal?', 'not a combo please', 'table for two', 'snacks for four'])
    assert.equal(mealAsked(message), undefined, message);
  assert.ok(perPerson('dinner for 4 under 300 per person') && !perPerson('dinner for a person'));
});

const plate = (id, name, price, extra = {}) => ({ id, name, price, restaurant_id: 'R1', restaurant: 'Tadka', cuisine: 'North Indian', spice: 2, veg_type: 'veg', jain_friendly: false, allergens: [], minutes: 30, rating: 4, restaurant_rating: 4, ...extra });
const menu = [plate('D1', 'Dal Makhani', 200), plate('D2', 'Jeera Rice', 100), plate('D3', 'Aloo Paratha', 120, { minutes: 45 }), plate('D4', 'Kadai Paneer', 240, { spice: 4 }), plate('D5', 'Gulab Jamun', 80), plate('D6', 'Jeera Rice (Large)', 160)];

test('dishes are joined by what they are eaten with, and nothing is added without a reason', () => {
  const made = (words, limit = 1000) => combine(menu, mealAsked(words), { limit });
  const plain = made('a complete meal');
  assert.ok(plain.length);
  for (const m of plain) {
    assert.equal(m.total, sum(m.items));
    assert.equal(m.minutes, Math.max(...m.items.map(i => i.minutes)), 'the slowest dish decides');
    assert.ok(m.items.length <= 2 && !m.items.some(i => i.role === 'sweet'), 'no dessert and no third dish that nobody asked for');
    if (m.items[0].role === 'curry') assert.equal(m.items[1]?.role, 'base', 'a curry is never offered alone');
  }
  assert.ok(made('full meal with a dessert').some(m => names(m).includes('Gulab Jamun')));
  assert.deepEqual(made('a complete meal', 99), []);
  assert.ok(made('complete meal, not too spicy').every(m => !names(m).includes('Kadai Paneer')));
  assert.ok(made('butter chicken combo').length === 0 && made('dal makhani combo').every(m => names(m).includes('Dal Makhani')));
  const four = made('dinner for four', 3000);
  assert.ok(four.every(m => m.items.filter(i => ['whole', 'curry'].includes(i.role)).reduce((n, i) => n + i.quantity, 0) === 4));
  assert.ok(four.some(m => m.items.filter(i => i.role === 'curry').length === 2), 'two different mains for a table');
  // A menu of any size stays a bounded amount of work.
  const huge = Array.from({ length: 400 }, (_, i) => plate('D' + (100 + i), ['Dal Makhani', 'Jeera Rice', 'Kadai Paneer', 'Aloo Paratha', 'Chole Bhature'][i % 5] + ` (Size ${i})`, 100 + i));
  assert.ok(combine(huge, mealAsked('dinner for four'), { limit: 9000 }).length < 2000);
});

test('one dish is exchanged for another of its place, and a meal is counted again for more people', () => {
  const ask = mealAsked('a complete meal'), [meal] = choose(combine(menu, ask, { limit: 400 }), ask, { limit: 400 });
  const rice = { ...meal, items: [{ ...menu[0], role: 'curry', quantity: 1 }, { ...menu[1], role: 'base', quantity: 1 }], total: 300, minutes: 30 };
  assert.deepEqual([...new Set(exchange(rice, 1, menu, ask, { limit: 400 }, []).map(m => m.items[1].name))], ['Aloo Paratha'], 'another size of the same food is no replacement');
  assert.equal(exchange(rice, 1, menu, ask, { limit: 400 }, [], 'gulab jamun')[0].items[1].role, 'sweet');
  assert.deepEqual(exchange(rice, 1, menu, ask, { limit: 400 }, ['aloo paratha']), []);
  assert.deepEqual([partOf(rice, 'jeera rice'), partOf(rice, 'dal'), partOf(rice, 'main'), partOf(rice, 'dosa')], [1, 0, 0, undefined]);
  assert.deepEqual([scaled(rice, 3).total, scaled(rice, 3).items.map(i => i.quantity)], [900, [3, 3]]);
  const says = (message, list = [rice, rice]) => mealAnswer(message, list);
  for (const [message, expected] of [['add meal 2', { act: 'add', n: 2 }], ['add the first one', { act: 'add', n: 1 }], ['meal 1 add kar do', { act: 'add', n: 1 }], ['doosra wala dikhao', { act: 'pick', n: 2 }], ['2', { act: 'pick', n: 2 }],
    ['Remove Jeera Rice (Large) from meal 1', { act: 'remove', n: 1, part: 'jeera rice large' }], ['rice hata do', { act: 'remove', part: 'rice' }], ['Replace Jeera Rice in meal 2', { act: 'replace', n: 2, part: 'jeera rice' }],
    ['replace the rice with aloo paratha', { act: 'replace', part: 'rice', wish: 'aloo paratha' }], ['rice ki jagah paratha daal do', { act: 'replace', part: 'rice', wish: 'paratha' }], ['meal 1 mein Jeera Rice badal do', { act: 'replace', n: 1, part: 'jeera rice' }],
    ['another combination', { act: 'another' }], ['koi aur combination dikhao', { act: 'another' }], ['cheaper', { act: 'cheaper' }], ['add a masala dosa', undefined], ["don't add it", undefined], ['what is the weather', undefined], ['remove it from my cart', undefined]])
    assert.deepEqual(says(message), expected, message);
});

test('meals on the whole catalogue', { skip: !url || !here }, async t => {
  const restaurants = file('restaurants'), dishes = file('dishes');
  const stage = await stageFor(url, { restaurants, dishes }, 'meals');
  t.after(() => stage.close());
  const real = new Map(dishes.map(d => [d.id, d])), kitchens = new Map(restaurants.map(r => [r.id, r]));
  /** Everything an offer claims is checked against the catalogue itself. */
  function check(body, { city, diet = 'nonveg', allergens = [] }, limit, about) {
    assert.equal(body.usage.model_calls, 0);
    for (const m of body.meals) {
      const kitchen = kitchens.get(m.restaurant_id);
      assert.ok(kitchen.is_open && kitchen.city === city, about);
      for (const i of m.items) {
        const d = real.get(i.id);
        assert.deepEqual([d.restaurant_id, d.name, d.price], [m.restaurant_id, i.name, i.price], about);
        assert.ok(!d.allergens.some(a => allergens.includes(a)), about);
        assert.ok(diet === 'nonveg' || d.veg_type === 'veg' && (diet !== 'jain' || d.jain_friendly), about);
        assert.ok(body.reply.includes(i.name), about);
      }
      assert.equal(new Set(m.items.map(i => i.id)).size, m.items.length);
      assert.equal(m.total, sum(m.items), about);
      assert.ok(m.total <= limit, `${about}: ${m.total}`);
      assert.equal(m.left, +(limit - m.total).toFixed(2), about);
      assert.equal(m.minutes, Math.max(...m.items.map(i => i.minutes)), about);
      assert.ok(m.why.every(w => w && body.reply.includes(w)) && body.reply.includes(`total ₹${m.total}`), about);
      const main = m.items.filter(i => ['whole', 'curry'].includes(i.role));
      assert.ok(main.length && (main[0].role !== 'curry' || m.items.some(i => i.role === 'base')), `${about}: ${names(m)}`);
    }
    assert.equal(new Set(body.meals.map(signature)).size, body.meals.length);
  }

  await t.test('every city and diet gets whole meals from one open kitchen each, within every limit', async () => {
    for (const city of cities) for (const profile of [{ city }, { city, diet: 'veg', allergens: ['peanut'] }]) {
      const user = await stage.person({ budget: 700, ...profile });
      const body = await user.say('A complete meal under ₹600');
      check(body, profile, 600, city);
      assert.ok(body.meals.length > 1, `${city}: a choice`);
      assert.ok(new Set(body.meals.map(m => m.restaurant_id)).size > 1);
      assert.deepEqual((await user.cart()).items, [], 'an offer adds nothing');
      assert.ok(body.trace.length <= 9, 'one search and the menus of a few kitchens');
      const next = await user.say('another combination');
      if (next.meals.every(m => !body.meals.some(o => signature(o) === signature(m)))) check(next, profile, 600, city);
      else assert.match(next.reply, /no other combination/);
    }
  });
  await t.test('lunch, dinner for several people and allergens in every city', async () => {
    for (const city of cities) {
      const profile = { city, diet: 'veg', allergens: ['dairy'] }, user = await stage.person({ ...profile, budget: 2500 });
      const four = await user.say('dinner for four');
      if (four.meals) {
        check(four, profile, 2500, city);
        for (const m of four.meals) {
          assert.equal(m.items.filter(i => ['whole', 'curry'].includes(i.role)).reduce((n, i) => n + i.quantity, 0), 4);
          assert.ok(m.items.filter(i => ['whole', 'curry'].includes(i.role)).every(i => kindOf(i.name, m.cuisine).suits.includes('dinner')));
        }
        assert.match(four.reply, /do not list portion sizes/);
        assert.doesNotMatch(four.reply, /serves|enough for|calori|protein|nutrit/i);
      } else assert.equal(four.kind, 'refusal');
      const hungry = await stage.person({ city, budget: 800 });
      const lunch = await hungry.say('a filling lunch');
      check(lunch, { city }, 800, city);
      assert.ok(lunch.meals.every(m => m.items.filter(i => ['whole', 'curry'].includes(i.role)).every(i => ['filling', 'lunch'].every(s => kindOf(i.name, m.cuisine).suits.includes(s)))));
    }
  });
  await t.test('an amount per person is counted for everyone, and a sum that cannot be met is said', async () => {
    const user = await stage.person({ city: 'Pune', budget: 2000 });
    const body = await user.say('dinner for 4 under ₹300 per person');
    check(body, { city: 'Pune' }, 1200, 'per person');
    const poor = await stage.person({ city: 'Hyderabad', budget: 300 });
    const no = await poor.say('dinner for four');
    assert.equal(no.kind, 'refusal');
    assert.match(no.reply, /lowest total I found is ₹\d+, ₹\d+ over ₹300/);
    assert.deepEqual((await poor.cart()).items, []);
  });
  await t.test('no kitchen sells a main and a dessert together, and that is said', async () => {
    const body = await (await stage.person({ city: 'Delhi', budget: 900 })).say('full meal with a dessert');
    // Since 9B.2 meals without the dessert are not listed beside plans that have it.
    assert.equal(body.meals, undefined);
    assert.ok(body.plans.options.filter(p => !p.missing.length).length > 0 && body.plans.options.filter(p => !p.missing.length).every(p => p.parts.length > 1 && p.parts.some(m => m.items.some(i => rolesOf(i.name).includes('sweet')))));
    assert.match(body.reply, /no single kitchen I checked had main course and dessert together/);
  });
});

test('a reason says what sets a meal apart, once, and never what the list shows already (8E.3A)', () => {
  const item = (name, role, more = {}) => ({ id: name, name, role, quantity: 1, price: 100, spice: 2, cuisine: 'South Indian', ...more });
  const meal = (id, total, minutes, rating, ...items) => ({ restaurant_id: id, restaurant: id, total, minutes, rating, items });
  const a = meal('a', 100, 10, 4.9, item('Masala Dosa', 'whole')), b = meal('b', 200, 30, 4.1, item('Rava Upma', 'whole'), item('Medu Vada', 'side')), c = meal('c', 300, 40, 4, item('Dal Makhani', 'curry'), item('Jeera Rice', 'base'));
  const say = replies('en'), ask = { people: 1, suits: ['breakfast'] }, all = [a, b, c], why = m => say.meal.whys(reasons(m, all, ask));
  assert.equal(why(a)[0], 'the lowest total, the quickest and the best rated kitchen of these');
  assert.ok(why(c).includes('Jeera Rice goes with the Dal Makhani'));
  assert.ok(!why(a).concat(why(c)).some(w => /on the side|makes it more/.test(w)));
  assert.deepEqual(why(b), ['usual food for breakfast'], 'dal is none, so this sets it apart');
  assert.deepEqual(say.meal.whys(reasons(b, all, { people: 1, suits: [] })), [], 'nothing to say, so nothing is said');
  const same = [a, { ...a, restaurant_id: 'd' }];
  assert.deepEqual(say.meal.whys(reasons(a, same, { people: 1, suits: [] })), [], 'equal meals claim nothing over each other');
  assert.deepEqual(say.meal.whys(reasons(a, [a], { people: 1, suits: [] })), ['usually eaten on its own'], 'why a whole meal is one dish');
  assert.equal(replies('hi').meal.whys(reasons(a, all, ask))[0], 'inmein sabse kam total, sabse jaldi aur sabse acchi rating wala kitchen');
});
