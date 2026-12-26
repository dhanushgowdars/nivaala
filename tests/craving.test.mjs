// What the person is hungry for, on the real catalogue in all six cities. The model is scripted, and on purpose makes the mistakes
// that were seen in production. These tests judge recommendations. The safety rules have their own tests and run here as a check only.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { kindOf } from '../server/commerce/taxonomy.ts';
import { onlyKind, relation, varied, wants, wantsHeat } from '../server/genie/craving.ts';
import { find, names, searched, stageFor } from './talk.mjs';

test('a list never fills up with one dish from many kitchens, unless the kitchens are the choice (8E.3A)', () => {
  let n = 0;
  const of = (name, kitchen, cuisine = 'Healthy') => ({ id: 'D' + ++n, name, restaurant_id: kitchen, cuisine });
  const khichdi = ['a', 'b', 'c', 'd'].map(k => of('Millet Khichdi', k)), more = [of('Medu Vada', 'e', 'South Indian'), of('Veg Manchurian', 'f', 'Chinese')];
  assert.deepEqual(varied([...khichdi, ...more], 5).map(d => d.name), ['Millet Khichdi', 'Medu Vada', 'Veg Manchurian']);
  assert.deepEqual(varied([of('Masala Dosa', 'g'), of('Masala Dosa (Large)', 'g'), ...khichdi, ...more], 5).filter(d => /Dosa/.test(d.name)).length, 1, 'another size is the same food');
  assert.equal(varied(khichdi, 5).length, 4, 'after the name of a dish its kitchens are the choice');
  assert.equal(varied(khichdi, 5, false, true).length, 1, 'other food joins this list');
});

const url = process.env.TEST_DATABASE_URL;
// The official dataset is not in the repository, so a fresh clone has none.
const here = existsSync(new URL('../data/twiggy_genie_v1/dishes.json', import.meta.url));
const file = name => JSON.parse(readFileSync(new URL(`../data/twiggy_genie_v1/${name}.json`, import.meta.url)));
const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const kind = d => kindOf(d.name, d.cuisine);
const kinds = body => (body.options ?? []).map(d => kind(d).family);
const all = (body, suit) => (body.options ?? []).length > 0 && body.options.every(d => kind(d).suits.includes(suit));

test('a craving is read in English and Hinglish, and a denial is not one', () => {
  for (const [expected, ...messages] of [
    ['filling lunch', 'A filling lunch under ₹300', 'something heavy for lunch'], ['filling', 'pet bhar ke khana hai', 'I am starving', 'bahut bhookh lagi hai', 'not something light', 'bharpet khana'],
    ['light', 'something light', 'kuch halka', 'halka phulka', 'not too heavy please'], ['light dinner', 'a light dinner'], ['dessert', 'Meetha kuch, 150 tak', 'something sweet after dinner', 'kuch meetha ho jaye', 'any desserts?'],
    ['savoury', 'nothing sweet', 'meetha nahi chahiye'], ['snacks', 'an evening snack', 'chai ke saath kuch'], ['', 'biryani', 'show me something nice', 'sweet corn soup']
  ]) for (const message of messages) assert.equal((wants(message) ?? []).join(' '), expected, message);
  for (const m of ['aaj kuch spicy khana hai', 'teekha chahiye', 'something spicy under 300']) assert.ok(wantsHeat(m), m);
  for (const m of ['less spicy', 'zyada teekha nahi', 'not too spicy', 'kam teekha', 'how spicy is it', 'is this spicy']) assert.ok(!wantsHeat(m), m);
  for (const m of ['something else', 'kuch aur', 'aur kuch dikhao', 'show me something different', 'not this', 'yeh nahi']) assert.equal(relation(m), 'different', m);
  for (const m of ['something similar', 'more like this', 'iske jaisa kuch']) assert.equal(relation(m), 'similar', m);
  for (const m of ['more options', 'aur options dikhao', 'dosa']) assert.equal(relation(m), undefined, m);
  for (const m of ['Desserts', 'meetha', 'filling lunch', 'light food']) assert.ok(onlyKind(m), m);
  for (const m of ['light dosa', 'gulab jamun', 'veg biryani']) assert.ok(!onlyKind(m), m);
});

test('recommendations on the whole catalogue', { skip: !url || !here }, async t => {
  const stage = await stageFor(url, { restaurants: file('restaurants'), dishes: file('dishes') }, 'craving');
  t.after(() => stage.close());
  const kitchens = new Map(file('restaurants').map(r => [r.id, r]));
  const there = (city, fits) => new Set(file('dishes').map(d => ({ ...d, cuisine: kitchens.get(d.restaurant_id).cuisine })).filter(d => kitchens.get(d.restaurant_id).city === city && kitchens.get(d.restaurant_id).is_open && fits(d)).map(d => kind(d).family));

  await t.test('a filling lunch is a main dish in every city, whatever the model leaves out or makes up', async () => {
    for (const city of cities) for (const diet of ['veg', 'nonveg']) for (const args of [{ max_price: 300 }, { dish: 'Pav Bhaji', max_price: 300 }]) {
      const body = await (await stage.person({ city, diet, budget: 500 })).say('A filling lunch under ₹300', find(args));
      assert.ok(all(body, 'filling'), `${city} ${diet}: ${names(body)}`);
      assert.ok(body.options.every(d => d.price < 300 && (diet !== 'veg' || d.veg_type === 'veg')));
      // Hyderabad has one filling veg food at this price. Where there is more, more is shown.
      assert.ok(new Set(kinds(body)).size >= Math.min(3, there(city, d => d.price < 300 && (diet !== 'veg' || d.veg_type === 'veg') && kind(d).suits.includes('filling')).size), `${city} ${diet}: ${names(body)}`);
    }
  });

  await t.test('"something else" brings another kind of food and keeps every limit', async () => {
    for (const city of cities) {
      const user = await stage.person({ city, diet: 'veg', allergens: ['peanut'], budget: 500 });
      const first = await user.say('pav bhaji or anything like a street snack under 250', find({ cuisine: 'Street Food', max_price: 250 }), { text: 'Here are some.' });
      const shown = new Set(kinds(first));
      const next = await user.say('Show me something else');
      assert.ok(next.options?.length, `${city}: ${next.reply}`);
      assert.ok(kinds(next).every(f => !shown.has(f)), `${city}: ${names(first)} then ${names(next)}`);
      assert.ok(next.options.every(d => d.price < 250.01 && d.veg_type === 'veg' && !d.allergens.includes('peanut')));
      const third = await user.say('kuch aur dikhao');
      const seen = [...first.options ?? [], ...next.options].map(d => d.id);
      assert.ok((third.options ?? []).every(d => !seen.includes(d.id)), 'never a dish that was shown');
    }
  });

  await t.test('more, similar and different are three things', async () => {
    const user = await stage.person({ city: 'Bengaluru', diet: 'veg' });
    const dosas = await user.say('show me masala dosa', find({ dish: 'masala dosa' }));
    assert.ok(kinds(dosas).every(f => f === 'dosa'));
    const more = await user.say('more options');
    assert.ok(more.kind === 'refusal' || more.options.every(d => /dosa/i.test(d.name) && !dosas.options.some(o => o.id === d.id)), more.reply);
    const alike = await user.say('something similar');
    assert.ok(alike.options.every(d => kind(d).categories.includes('South Indian')), names(alike).join());
    const other = await user.say('something different');
    assert.ok(other.options.length && kinds(other).every(f => f !== 'dosa'), 'no other dosa: ' + names(other));
  });

  await t.test('from light to filling, the new wish replaces the old one and the amount too', async () => {
    for (const city of cities) {
      const user = await stage.person({ city, diet: 'veg', budget: 500 });
      const light = await user.say('something light', find({}));
      assert.ok(all(light, 'light'), `${city}: ${names(light)}`);
      const filling = await user.say('actually something filling under 200', find({ dish: 'snacks', max_price: 200 }));
      const honest = /no match for a filling main dish/.test(filling.reply);
      assert.ok(honest ? all(filling, 'savoury') : all(filling, 'filling'), `${city}: ${filling.reply}`);
      assert.equal(filling.looking.max_price, 199.99);
    }
  });

  await t.test('something sweet is a dessert and never a dish called Desserts', async () => {
    for (const args of [{ dish: 'Desserts', max_price: 150 }, { cuisine: 'Desserts', max_price: 150 }, { dish: 'meetha', max_price: 150 }]) for (const city of ['Bengaluru', 'Delhi', 'Pune']) {
      const body = await (await stage.person({ city, diet: 'veg' })).say('Meetha kuch, 150 tak', find(args));
      assert.ok(all(body, 'dessert'), `${city} ${JSON.stringify(args)}: ${body.reply}`);
      assert.ok(body.options.every(d => d.price <= 150));
    }
    // Three cities have no dessert kitchen at all. That is said, and no curry is offered as a dessert.
    for (const city of ['Mumbai', 'Hyderabad', 'Chennai']) {
      const body = await (await stage.person({ city, diet: 'veg' })).say('Meetha kuch, 150 tak', find({ dish: 'Desserts', max_price: 150 }));
      assert.equal(body.kind, 'refusal', body.reply);
      assert.doesNotMatch(body.reply, /undefined/);
    }
  });

  await t.test('a plain wish for food is a meal of several kinds, not a row of desserts and snacks', async () => {
    for (const city of cities) {
      const body = await (await stage.person({ city, diet: 'veg' })).say('something vegetarian under 250 please', find({ diet: 'veg', max_price: 250 }));
      assert.ok(all(body, 'meal'), `${city}: ${names(body)}`);
      assert.equal(new Set(kinds(body)).size >= Math.min(3, body.options.length), true, `${city}: ${names(body)}`);
    }
  });

  await t.test('seafood means food from the sea, and spicy means spicy', async () => {
    for (const city of ['Mumbai', 'Delhi', 'Hyderabad', 'Chennai']) {
      const body = await (await stage.person({ city, budget: 800 })).say('show me seafood', find({ cuisine: 'Seafood' }));
      assert.ok(body.options.length && !names(body).some(n => /Thali/.test(n)), names(body).join());
      const hot = await (await stage.person({ city })).say('Aaj kuch spicy khana hai', find({}));
      assert.ok(hot.options.length && hot.options.every(d => d.spice >= 3 && !kind(d).suits.includes('dessert')), names(hot).join());
    }
  });

  await t.test('the cheapest is the cheapest of everything that fits', async () => {
    const dishes = file('dishes'), kitchens = new Map(file('restaurants').map(r => [r.id, r]));
    for (const city of cities) {
      const least = Math.min(...dishes.filter(d => kitchens.get(d.restaurant_id).city === city && kitchens.get(d.restaurant_id).is_open && /dosa/i.test(d.name)).map(d => d.price));
      if (!Number.isFinite(least)) continue;
      const body = await (await stage.person({ city })).say('the cheapest dosa', find({ dish: 'dosa' }));
      assert.equal(body.options[0].price, least, city);
      // The model calls the best dosa of one kitchen the cheapest. The search is asked, and the claim goes.
      const user = await stage.person({ city });
      const claimed = await user.say('tell me about a dosa here', find({ dish: 'dosa' }), sent => {
        const { dishes } = JSON.parse(sent.messages.findLast(m => m.role === 'tool').content);
        const cheap = dishes.reduce((a, b) => b.price < a.price ? b : a);
        return { text: `${cheap.name} from ${cheap.restaurant} is ₹${cheap.price}. ${cheap.name} from ${cheap.restaurant} is the cheapest dosa.` };
      });
      const said = /is the cheapest dosa/.test(claimed.reply), prices = claimed.options.map(d => d.price);
      assert.ok(!said || Math.min(...prices) === least, `${city}: ${claimed.reply}`);
    }
  });

  await t.test('diet, allergens and budget hold for every one of these wishes', async () => {
    const wishes = ['a filling dinner', 'kuch meetha', 'something light', 'snack time', 'aaj kuch spicy khana hai', 'something else', 'something similar'];
    for (const city of ['Delhi', 'Mumbai']) {
      const user = await stage.person({ city, diet: 'jain', allergens: ['dairy'], budget: 300 });
      for (const message of wishes) {
        const body = await user.free(message, find({ diet: 'nonveg', max_price: 5000 }));
        assert.ok((body.options ?? []).every(d => d.jain_friendly && d.veg_type === 'veg' && !d.allergens.includes('dairy') && d.price <= 300), `${message}: ${names(body)}`);
      }
      assert.deepEqual([(await user.cart()).items, await user.orders()], [[], 0]);
    }
  });
});
