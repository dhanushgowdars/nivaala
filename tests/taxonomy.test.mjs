// What kind of food each dish is, on the whole dataset and in all six cities. No database and no model.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { filters, validate } from '../server/commerce/input.ts';
import { compatible, explain, foodName, recommend } from '../server/commerce/search.ts';
import { categories, classified, kindOf } from '../server/commerce/taxonomy.ts';

const file = name => JSON.parse(readFileSync(new URL(`../data/twiggy_genie_v1/${name}.json`, import.meta.url)));
// The official dataset is not in the repository, so a fresh clone has none.
const here = existsSync(new URL('../data/twiggy_genie_v1/dishes.json', import.meta.url));
const raw = here ? { restaurants: file('restaurants'), dishes: file('dishes') } : { restaurants: [], dishes: [] };
const data = here ? validate(raw) : raw;
const places = new Map(data.restaurants.map(r => [r.id, r]));
const all = data.dishes.map(dish => ({ restaurant: places.get(dish.restaurant_id), dish }));
const open = all.filter(x => x.restaurant.is_open);
const cities = [...new Set(data.restaurants.map(r => r.city))];
const kind = ({ dish, restaurant }) => kindOf(dish.name, restaurant.cuisine);
const find = (city, query, profile = {}, distinct = false) => recommend(open, filters.parse({ limit: 50, ...query }), { city, diet: 'nonveg', allergens: [], budget: 1000, ...profile }, distinct).items;

test('every dish of the dataset is classified by name, and nothing in the table is invented', { skip: !here }, () => {
  assert.deepEqual([all.length, places.size, cities.length], [3000, 120, 6]);
  assert.deepEqual([...new Set(all.map(x => foodName(x.dish.name).toLowerCase()))].sort(), [...classified].sort());
  for (const row of all) {
    const k = kind(row);
    assert.ok(k.categories.length && k.categories.every(c => categories.includes(c)), row.dish.name);
    assert.ok(k.suits.includes('dessert') !== k.suits.includes('savoury'), row.dish.name);
    assert.ok(!(k.suits.includes('filling') && k.suits.includes('light')), row.dish.name);
    assert.ok(!(k.suits.includes('dessert') && k.suits.includes('meal')), row.dish.name);
    assert.deepEqual(kindOf(foodName(row.dish.name) + ' (Coastal) (Large)', row.restaurant.cuisine), k, 'a size never changes the kind');
  }
});

test('a category means the dish in every city, and a cuisine still means the kitchen', { skip: !here }, () => {
  for (const city of cities) {
    const seafood = find(city, { category: 'seafood' }), kitchens = find(city, { cuisine: 'seafood' });
    assert.ok(seafood.every(i => /Crab|Fish|Prawn/.test(i.dish.name)), city);
    if (kitchens.length) assert.ok(kitchens.some(i => /Thali/.test(i.dish.name)), city + ': the cuisine filter is as it was');
    const street = new Set(find(city, { category: 'street food' }).map(i => foodName(i.dish.name)));
    for (const never of ['Kung Pao Chicken', 'Egg Fried Rice', 'Schezwan Fried Rice', 'Chilli Paneer']) assert.ok(!street.has(never), `${city}: ${never}`);
    if (find(city, { category: 'chinese', dish: 'noodles' }).length) assert.ok(find(city, { category: 'street food', dish: 'noodles' }).length, city);
  }
});

test('filling and light are what they say in every city, for every diet', { skip: !here }, () => {
  for (const city of cities) for (const diet of ['nonveg', 'eggetarian', 'veg', 'jain']) {
    const filling = find(city, { suits: 'filling,lunch', max_price: 300 }, { diet });
    assert.ok(filling.every(i => !/Pav|Puri|Dabeli|Salad|Chaat|Jamun|Brownie|Chikki|Custard|Rasmalai|Idli|Upma/.test(i.dish.name)), `${city} ${diet}`);
    if (diet !== 'jain') assert.ok(filling.length, `${city} ${diet}: something filling exists`);
    assert.ok(find(city, { suits: 'dessert' }, { diet }).every(i => i.restaurant.cuisine === 'Desserts'));
  }
});

test('leaving a family out leaves every version of it out', { skip: !here }, () => {
  for (const city of cities) {
    const rest = find(city, { exclude_families: 'dosa,biryani' }, {}, true);
    assert.ok(rest.length && rest.every(i => !/Dosa|Biryani/.test(i.dish.name)), city);
  }
});

test('a search for a kind of food that is not there says so, and never offers a dessert for a meal', { skip: !here }, () => {
  const city = cities.find(c => !data.restaurants.some(r => r.city === c && r.cuisine === 'Desserts'));
  assert.ok(city);
  const profile = { city, diet: 'nonveg', allergens: [], budget: 1000 };
  const rows = all.filter(x => x.restaurant.city === city);
  assert.equal(explain(rows, filters.parse({ category: 'desserts' }), profile).explanation.reason, 'not_listed');
  const poor = explain(all.filter(x => x.restaurant.city === 'Delhi'), filters.parse({ suits: 'filling', max_price: 60 }), { ...profile, city: 'Delhi' });
  assert.equal(poor.explanation.reason, 'limits');
  assert.ok(poor.suggestions.every(s => !kindOf(s.item.dish.name).suits.includes('dessert')));
});

test('spice, ratings, price, diet and allergens reach a search exactly as the dataset has them', { skip: !here }, () => {
  const source = new Map(raw.dishes.map(d => [d.id, d])), kitchens = new Map(raw.restaurants.map(r => [r.id, r]));
  assert.deepEqual([...new Set(raw.dishes.map(d => d.spice_level))].sort(), [0, 1, 2, 3, 4, 5]);
  for (const city of cities) for (const { dish, restaurant } of find(city, {})) {
    const d = source.get(dish.id);
    assert.deepEqual([dish.name, dish.price, dish.spice_level, dish.rating, dish.veg_type, dish.jain_friendly, dish.allergens], [d.name, d.price, d.spice_level, d.rating, d.veg_type, d.jain_friendly, d.allergens]);
    assert.equal(restaurant.rating, kitchens.get(restaurant.id).rating);
  }
});

test('spicy never means a dessert, and each rating filter uses its own rating', { skip: !here }, () => {
  for (const city of cities) {
    assert.ok(find(city, { min_spice: 3 }).every(i => i.dish.spice_level >= 3 && i.restaurant.cuisine !== 'Desserts'));
    for (const least of [3.5, 4, 4.5, 4.7, 4.9]) {
      const expected = open.some(x => x.restaurant.city === city && x.restaurant.rating >= least);
      const found = find(city, { min_rating: least });
      assert.ok(found.every(i => i.restaurant.rating >= least));
      assert.equal(!!found.length, expected, `${city} ${least}: nothing is made up when no kitchen has it`);
    }
    assert.ok(find(city, { min_dish_rating: 4.7 }).every(i => i.dish.rating >= 4.7));
  }
  assert.ok(open.every(x => x.restaurant.rating < 4.9), 'no kitchen reaches 4.9, so that filter must be able to be empty');
});

test('the diet and allergen rules hold inside every category and meal', { skip: !here }, () => {
  for (const city of cities) for (const category of categories) for (const i of find(city, { category }, { diet: 'veg', allergens: ['dairy'] }))
    assert.ok(compatible(i.dish, 'veg', ['dairy']), i.dish.name);
});
