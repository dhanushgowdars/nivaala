import { existsSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discoveryFilters } from '../server/commerce/input.ts';
import { catalogue } from '../server/commerce/search.ts';
import { official } from '../server/commerce/seed.ts';
import { forNow } from '../web/src/words.ts';

// What the site's search shows for typed words. The rows stand in for one read of the database, which filters by city and by open.
const site = (rows, profile, limits) => {
  const db = { select: () => ({ from: () => ({ innerJoin: () => ({ where: async () => rows.filter(r => r.restaurant.city === profile.city) }) }) }) };
  const service = catalogue(db, { diet: 'nonveg', allergens: [], budget: 5000, ...profile }, limits);
  return async q => { const r = await service.foods(discoveryFilters.parse(q)); return { ...r, names: r.foods.map(f => f.name), places: r.kitchens?.map(k => k.restaurant.name) }; };
};
const kitchen = (id, name, cuisine, more) => ({ id, name, city: 'Pune', lat: 18.52, lng: 73.85, rating: 4, cuisine, is_open: true, ...more });
const [udupi, junction, sweet, shut] = [kitchen('R1', 'Udupi Corner', 'South Indian'), kitchen('R2', 'Dosa Junction', 'North Indian', { rating: 3.2 }), kitchen('R3', 'Sweet House', 'Desserts'), kitchen('R4', 'Night Owl', 'Chinese', { is_open: false })];
let n = 0;
const row = (restaurant, name, more) => ({ restaurant, dish: { id: 'D' + ++n, restaurant_id: restaurant.id, name, veg_type: 'veg', jain_friendly: false, spice_level: 2, allergens: [], price_paise: 10000, prep_minutes: 10, rating: 4, ...more } });
const rows = [row(udupi, 'Mysore Masala Dosa', { rating: 4.9 }), row(udupi, 'Masala Dosa'), row(udupi, 'Masala Dosa (Large)'), row(udupi, 'Lemon Rice', { allergens: ['peanut'], spice_level: 0 }),
  row(junction, 'Butter Chicken', { veg_type: 'nonveg', price_paise: 30000 }), row(junction, 'Aloo Paratha'), row(sweet, 'Rasmalai', { allergens: ['dairy'], spice_level: 0 }), row(shut, 'Hakka Noodles')];

test('a dish is found by its own name, and a kitchen of that name stands apart', async () => {
  const find = site(rows, { city: 'Pune' });
  const dosa = await find({ query: 'dosa' });
  assert.deepEqual([dosa.names, dosa.places, dosa.matched], [['Mysore Masala Dosa', 'Masala Dosa'], ['Dosa Junction'], 'dish']);
  assert.equal(dosa.foods[1].versions, 2, 'versions of one dish stay together');
  // The nearest name first, though the other is rated higher. A chosen order is left alone.
  assert.deepEqual((await find({ query: 'MASALA DOSA' })).names, ['Masala Dosa', 'Mysore Masala Dosa']);
  assert.deepEqual((await find({ query: 'masala dosa', mode: 'highest_rated' })).names, ['Mysore Masala Dosa', 'Masala Dosa']);
  for (const [query, names, places] of [['ras', ['Rasmalai'], []], ['do', ['Mysore Masala Dosa', 'Masala Dosa'], ['Dosa Junction']], ['dosas', ['Mysore Masala Dosa', 'Masala Dosa'], ['Dosa Junction']], ['dosa mas', ['Mysore Masala Dosa', 'Masala Dosa'], []],
    ['spicy dosa', [], []], ['junction', [], ['Dosa Junction']], ['no noodles', [], []], ['pizza', [], []]]) {
    const r = await find({ query });
    assert.deepEqual([r.names, r.places], [names, places], query);
  }
  // A cuisine answers only when no dish has the name, and says that it did.
  for (const query of ['sweet', 'something sweet', 'meetha', 'desserts']) assert.deepEqual([(await find({ query })).names, (await find({ query })).matched], [['Rasmalai'], 'cuisine'], query);
  assert.deepEqual((await find({ query: 'dosa', max_price: 150, min_rating: 3.5 })).places, [], 'filters hold for kitchens too');
});
test('an empty page says which of four things is true', async () => {
  const why = async (q, profile, limits) => (await site(rows, { city: 'Pune', ...profile }, limits)(q)).explanation;
  const filtered = await why({ query: 'ras', cuisine: 'healthy' });
  assert.deepEqual([filtered.reason, filtered.clear, filtered.examples, filtered.found], ['filters', ['cuisine'], ['Rasmalai'], 1]);
  assert.deepEqual((await why({ query: 'ras', cuisine: 'healthy', min_spice: 3, max_price: 150 })).clear, ['cuisine', 'min_spice'], 'a filter that is not in the way stays');
  assert.equal((await why({ query: 'pizza', cuisine: 'healthy' })).reason, 'not_listed');
  // A limit of the person is named and never offered for clearing, with or without a filter in the way as well.
  for (const [q, profile, limits, limit, source] of [[{ query: 'ras', cuisine: 'healthy' }, { allergens: ['dairy'] }, undefined, 'allergen', 'profile'], [{ query: 'ras' }, {}, { allergens: ['dairy'] }, 'allergen', 'request'],
    [{ query: 'butter' }, { diet: 'veg' }, undefined, 'diet', 'profile'], [{ query: 'butter' }, { budget: 200 }, undefined, 'budget', 'profile'], [{ query: 'noodles' }, {}, undefined, 'closed', 'restaurant']]) {
    const said = await why(q, profile, limits);
    assert.deepEqual([said.reason, said.clear, said.limits.map(l => [l.limit, l.source])], ['limits', undefined, [[limit, source]]], q.query);
  }
  assert.equal((await why({ cuisine: 'desserts', min_spice: 3 })).clear.join(), 'min_spice', 'without words the cuisine is the subject');
});

test('the official catalogue answers in the same way in every city', { skip: !existsSync('data/twiggy_genie_v1') }, async () => {
  const data = official(), all = data.dishes.map(dish => ({ dish, restaurant: data.restaurants.find(r => r.id === dish.restaurant_id) }));
  for (const city of new Set(data.restaurants.map(r => r.city))) {
    const find = site(all, { city });
    const called = q => data.restaurants.filter(r => r.city === city && r.is_open && r.name.toLowerCase().includes(q)).map(r => r.name).sort();
    for (const word of ['dosa', 'ras', 'paneer', 'biryani', 'rice']) {
      const r = await find({ query: word });
      const real = new Set(all.filter(x => x.restaurant.city === city && x.restaurant.is_open && x.dish.name.toLowerCase().includes(word)).map(x => x.dish.name.replace(/ \(.*/, '')));
      if (real.size) assert.deepEqual([...r.names].sort(), [...real].sort(), `${word} in ${city}`);
      assert.deepEqual([...r.places].sort(), called(word), `kitchens: ${word} in ${city}`);
    }
    const name = data.restaurants.find(r => r.city === city && r.is_open).name;
    assert.equal((await find({ query: name })).places[0], name);
    assert.deepEqual([(await find({ query: 'sushi' })).names, (await find({ query: 'sushi' })).explanation.reason], [[], 'not_listed']);
  }
});

test('Home begins with food for the hour, then for the weather, then for the taste, and says only what moved', () => {
  const food = (name, cuisine) => ({ name, slug: name.toLowerCase().replaceAll(' ', '-'), versions: 1, kitchens: 1, from: 100, fastest: 20, best: { cuisine } });
  const foods = [['Quinoa Salad', 'Healthy'], ['Butter Chicken', 'North Indian'], ['Kadai Paneer', 'North Indian'], ['Gulab Jamun', 'Desserts'], ['Veg Hakka Noodles', 'Chinese'], ['Pav Bhaji', 'Street Food'], ['Dal Makhani', 'North Indian'], ['Lemon Rice', 'South Indian'],
    ['Idli Sambar', 'South Indian'], ['Rava Upma', 'South Indian'], ['Medu Vada', 'South Indian'], ['Aloo Paratha', 'North Indian'], ['Masala Dosa', 'South Indian'], ['Jeera Rice', 'North Indian'], ['Rogan Josh', 'North Indian'], ['Veg Manchurian', 'Chinese']].map(f => food(...f));
  const top = options => { const r = forNow(foods, options); return { ...r, names: r.foods.map(f => f.name) }; };
  const at = (r, name) => r.names.indexOf(name);
  for (const hour of [2, 9, 13, 17, 21]) {
    const calm = top({ hour });
    assert.deepEqual([calm.weather, calm.taste], [[], []]);
    assert.deepEqual(top({ hour, sky: 'neutral' }).names, calm.names);
    for (const sky of ['rainy', 'cool', 'hot']) {
      const r = top({ hour, sky });
      assert.deepEqual([...r.names].sort(), [...calm.names].sort(), 'nothing is hidden or added');
      for (const name of r.weather) assert.ok(at(r, name) < at(calm, name), `${hour} ${sky} ${name} really moved up`);
    }
  }
  const calm = top({ hour: 13 }), wet = top({ hour: 13, sky: 'rainy' }), cool = top({ hour: 13, sky: 'cool' }), hot = top({ hour: 13, sky: 'hot' });
  assert.ok(at(wet, 'Veg Hakka Noodles') < at(calm, 'Veg Hakka Noodles') && wet.weather.includes('Veg Hakka Noodles'));
  assert.ok(at(cool, 'Rogan Josh') < at(calm, 'Rogan Josh'));
  assert.ok(at(hot, 'Quinoa Salad') < at(calm, 'Quinoa Salad'));
  // Curries suit cool weather and nobody's breakfast.
  assert.equal(at(top({ hour: 9, sky: 'cool' }), 'Butter Chicken') > 5, true);
  assert.ok(!hot.weather.includes('Jeera Rice'), 'plain rice only goes with something else');
  const taste = { enabled: true, cuisines: [{ name: 'Chinese', orders: 3 }], dishes: [{ name: 'Veg Hakka Noodles', orders: 3 }] };
  assert.deepEqual(top({ hour: 21, taste }).taste.includes('Veg Hakka Noodles'), true);
  assert.deepEqual(top({ hour: 21, taste: { ...taste, enabled: false } }).names, top({ hour: 21 }).names, 'memory that is off counts for nothing');
});
