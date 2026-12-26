// Genie without a language model (8E.3A): what the code reads by itself, what it says about that, and what it leaves alone.
// The app of this file has no provider at all, so nothing here says anything about a model.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainWish } from '../server/genie/unaided.ts';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;

test('a plain wish is read by its food, its kind and its taste, and other talk is not', () => {
  const read = message => { const w = plainWish(message, / \d/.test(message)); return w && [w.foods.join('+') || w.unknown || '', w.args]; };
  for (const [message, foods, args] of [
    ['mujhe masala dosa khana hai', 'masala dosa', {}], ['idli vs dosa', 'idli+dosa', {}], ['compare paneer dishes near me', 'paneer', {}], ['top rated biryani please', 'biryani', { mode: 'highest_rated' }],
    ['any good chinese below 250?', '', { cuisine: 'chinese' }], ['street food, zyada teekha nahi', '', { cuisine: 'street food', max_spice: 2 }], ['kuch teekha dikhao', '', { min_spice: 3 }], ['sushi chahiye', 'sushi', {}], ['what should I eat', '', {}],
    ['paneer without dairy', 'paneer', {}], ['something without paneer', '', {}], ['dal makhani with jeera rice', 'dal makhani+jeera rice', {}]]) assert.deepEqual(read(message), [foods, args], message);
  for (const message of ['hi', 'thanks', 'is that a good idea?', 'are you a robot?', 'tum kaun ho', 'where is my food', 'why is it so expensive', 'can you help me']) assert.equal(read(message), undefined, message);
  assert.deepEqual([plainWish('under 200', true).refines, plainWish('something under 200', true).refines], [true, false]);
});

const place = (id, name, cuisine, rating) => ({ id, name, city: 'Pune', cuisine, rating, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2 });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.2, prep_minutes: 15, ...extra });
const menu = { restaurants: [place('R801', 'Lake Kitchen', 'North Indian', 4.6), place('R802', 'Hill Kitchen', 'South Indian', 4.2), place('R803', 'River Kitchen', 'Chinese', 3.9)],
  dishes: [food('D8001', 'R801', 'Kadai Paneer', 240, { allergens: ['dairy'], spice_level: 4 }), food('D8002', 'R801', 'Dal Makhani', 180, { allergens: ['dairy'], spice_level: 1 }), food('D8003', 'R802', 'Masala Dosa', 120, { rating: 4.4 }), food('D8004', 'R802', 'Idli Sambar', 90, { spice_level: 1, prep_minutes: 8 }),
    food('D8005', 'R803', 'Schezwan Fried Rice', 200, { spice_level: 4, allergens: ['soy'] }), food('D8006', 'R803', 'Chilli Paneer', 210, { spice_level: 5, allergens: ['dairy', 'soy'] })] };

test('without a model', { skip: !url }, async t => {
  const stage = await stageFor(url, menu, 'unaided', undefined, { AI_PROVIDER: '', GROQ_API_KEY: '' });
  t.after(() => stage.close());
  const ids = body => (body.options ?? []).map(d => d.id).sort();
  const held = async user => (await user.cart()).items.map(i => [i.dish_id, i.quantity]);

  await t.test('food is found by dish, kind, taste, price, rating and exclusion, and every such reply says that no assistant took part', async () => {
    for (const [message, expected] of [['paneer dikhao', ['D8001', 'D8006']], ['any good south indian?', ['D8003', 'D8004']], ['something spicy under 210', ['D8005']], ['cheapest thing you have', undefined], ["I can't have dairy, what should I eat", undefined], ['masala dosa ya idli', ['D8003', 'D8004']]]) {
      const body = await (await stage.person()).say(message);
      assert.equal(body.kind, 'options', message + ': ' + body.reply);
      if (expected) assert.deepEqual(ids(body), expected, message);
      if (/dairy/.test(message)) assert.ok(body.options.every(d => !d.allergens.includes('dairy')));
      if (/cheapest/.test(message)) assert.equal(body.options[0].id, 'D8004');
      assert.match(body.reply, /unavailable right now, so this comes straight from the menus|abhi available nahi hai, isliye yeh seedha menu se hai/);
      assert.deepEqual([body.usage.unaided, body.usage.model_calls], [true, 0], 'never counted as an answer of a model');
    }
  });
  await t.test('a limit after a list narrows that list, and a question about it is answered from its facts', async () => {
    const user = await stage.person();
    await user.say('show me paneer');
    assert.deepEqual(ids(await user.say('under 220')), ['D8006']);
    const other = await stage.person();
    await other.say('show me south indian food');
    const best = await other.say('which of these is fastest?');
    assert.equal(best.options[0].id, 'D8004', best.reply);
  });
  await t.test('food no menu has is refused by name, and nothing unrelated takes its place', async () => {
    const body = await (await stage.person()).say('do you have pizza');
    assert.match(body.reply, /could not find “pizza” on any menu in Pune/);
    // A pizza is like nothing here (9C). A paratha is like a roti.
    assert.equal(body.options, undefined);
    assert.match(body.reply, /Would you like .* instead\?/);
  });
  await t.test('what is not understood is said, with what still works, and nothing is guessed', async () => {
    for (const message of ['is that a good idea?', 'explain that again please']) {
      const body = await (await stage.person()).say(message);
      assert.deepEqual([body.kind, body.options], ['unavailable', undefined], message);
      assert.match(body.reply, /I am not sure what you mean, so I have not guessed\. You can name a dish, a taste or a budget/);
      assert.equal(body.usage.unaided, undefined);
    }
  });
  await t.test('what to avoid is noted without a model, and what cannot be checked is said', async () => {
    const user = await stage.person(), noted = await user.say('I am allergic to dairy');
    assert.match(noted.reply, /From now on I leave out dishes that list dairy\. What else would you like\?/);
    assert.ok((await user.say('show me something')).options.every(d => !d.allergens.includes('dairy')));
    const kiwi = await user.say('I am allergic to kiwi');
    assert.match(kiwi.reply, /cannot check for kiwi[\s\S]*What else would you like/);
    assert.doesNotMatch(kiwi.reply, /unavailable/);
  });
  await t.test('ordering by plain words works to the end, with the same preview and approval', async () => {
    const user = await stage.person();
    await user.say('show me south indian food');
    const added = await user.say('please add the masala dosa');
    assert.match(added.reply, /I went by your exact words/);
    assert.deepEqual(await held(user), [['D8003', 1]]);
    await user.say('make it two');
    assert.deepEqual(await held(user), [['D8003', 2]]);
    const preview = await user.say('order');
    assert.deepEqual([preview.awaiting_approval, await user.orders()], [true, 0]);
    const placed = await user.say('yes');
    assert.deepEqual([placed.kind, await user.orders()], ['order', 1]);
    assert.match((await user.say('where is my order')).reply, /is (?:placed|accepted)/);
  });
  await t.test('a request that names no listed dish adds nothing', async () => {
    const user = await stage.person();
    await user.say('show me paneer');
    const both = await user.say('add the paneer');
    assert.deepEqual(await held(user), [], 'two dishes have that word');
    assert.ok(both.options?.length > 1, both.reply);
    await user.say("don't add the kadai paneer");
    assert.deepEqual(await held(user), []);
  });
});
