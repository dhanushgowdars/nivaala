import assert from 'node:assert/strict';
import { test } from 'node:test';
import { find, names, stageFor, use } from './talk.mjs';
import { changes, lettered, picked, relaxed, takesBack, weigh, without } from '../server/genie/tradeoffs.ts';

const url = process.env.TEST_DATABASE_URL;
const place = (id, name, cuisine, extra = {}) => ({ id, name, city: 'Pune', lat: 18.5204, lng: 73.8567, description: 'Good food', rating: 4, cuisine, is_open: true, open_hours: 'Always', price_band: 1, ...extra });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 1, veg_type: 'veg', allergens: [], jain_friendly: false, prep_minutes: 10, rating: 4, ...extra });
const source = {
  restaurants: [place('R601', 'Quick Stove', 'Biryani', { rating: 4.5 }), place('R602', 'Slow Pot', 'Biryani', { rating: 4.2 }), place('R603', 'Low Star', 'Biryani', { rating: 3.4 }), place('R604', 'Milk Bar', 'Biryani', { rating: 4.8 }),
    place('R605', 'Tea Stall', 'Street Food'), place('R606', 'Royal Hall', 'North Indian')],
  dishes: [food('D6001', 'R601', 'Veg Biryani', 260, { prep_minutes: 20 }), food('D6002', 'R602', 'Veg Biryani', 180, { prep_minutes: 48 }), food('D6003', 'R603', 'Veg Biryani', 190, { prep_minutes: 25 }),
    // Fits every limit but lists dairy, so it may never be the way out for someone who avoids it.
    food('D6004', 'R604', 'Veg Biryani', 150, { prep_minutes: 12, allergens: ['dairy'] }), food('D6005', 'R604', 'Chicken Biryani', 160, { prep_minutes: 12, veg_type: 'nonveg' }),
    food('D6006', 'R605', 'Masala Chai', 40, { prep_minutes: 5 }), food('D6007', 'R606', 'Shahi Paneer', 480, { prep_minutes: 40, spice_level: 2 }), food('D6008', 'R605', 'Vada Pav', 60, { prep_minutes: 6, spice_level: 3 })]
};
const avoid = { diet: 'veg', allergens: ['dairy'] };
const wants = 'veg biryani under 200 within 30 minutes, rated above 4';
const asks = find({ dish: 'veg biryani', max_price: 200, max_eta_minutes: 30, min_rating: 4 });
const shape = body => body.tradeoff?.choices.map(c => [c.id, c.dish.id, c.changes.map(x => [x.limit, x.kind, x.by])]);

test('a dish says exactly which limits it breaks and by how much', () => {
  const dish = { id: 'D1', name: 'Dosa', restaurant_id: 'R1', restaurant: 'Hut', price: 250, spice: 1, allergens: [], minutes: 40, restaurant_rating: 3.5 };
  const state = { restrictions: { allergens: [], untracked: [], cap: 19999 }, wishes: { minutes: 30 } };
  assert.deepEqual(changes(dish, { max_price: 199.99, max_eta_minutes: 30, min_rating: 4, min_spice: 3 }, state).map(c => [c.limit, c.kind, c.by, c.scope]),
    [['price', 'order', 50, 'order'], ['time', 'order', 10, undefined], ['rating', 'taste', 0.5, undefined], ['spice', 'taste', 2, undefined]]);
  assert.deepEqual(changes({ ...dish, price: 200 }, { max_price: 199.99 }, state).map(c => c.by), [0], '₹200 is not under ₹200');
  assert.deepEqual(changes({ ...dish, price: 199, minutes: 30 }, { max_eta_minutes: 30 }, state), []);
  assert.deepEqual(relaxed({ dish: 'dosa', diet: 'veg', allergens: ['soy'], max_price: 200, min_spice: 3 }, changes(dish, { max_price: 200, min_spice: 3 }, state)), { dish: 'dosa', diet: 'veg', allergens: ['soy'], max_price: 250, min_spice: 1 });
  assert.deepEqual(without({ dish: 'x', diet: 'veg', allergens: ['soy'], min_rating: 4, max_eta_minutes: 5 }, 'rating', 'time'), { dish: 'x', diet: 'veg', allergens: ['soy'] });
});

test('two limits give way only when no single one is enough', async () => {
  const dish = (id, price, minutes) => ({ id, name: 'Dosa', restaurant: 'Hut', price, minutes, spice: 1, allergens: [] });
  const state = { restrictions: { allergens: [], untracked: [] }, wishes: {} };
  const query = { max_price: 100, max_eta_minutes: 20 };
  const asked = [];
  const probe = async q => { asked.push(q); return { items: [], near: [dish('D2', 150, 35)] }; };
  assert.deepEqual((await weigh([], query, state, probe)).map(c => c.changes.map(x => [x.limit, x.by])), [[['price', 50], ['time', 15]]]);
  assert.deepEqual(asked, [{ max_price: 100 }]);
  assert.deepEqual((await weigh([dish('D3', 110, 20)], query, state, probe)).map(c => c.changes.map(x => x.limit)), [['price']]);
  assert.equal(asked.length, 1, 'price and time alone need no further search');
});

test('only a choice named in full or by its letter counts as one', () => {
  const choices = [{ id: 'A', say: 'Raise the price limit to ₹260' }, { id: 'B', say: 'Accept a kitchen rated 3.8' }];
  for (const [message, id] of [['Raise the price limit to ₹260', 'A'], ['accept a kitchen rated 3.8', 'B'], ['option b', 'B'], ['A', 'A'], ['go with option a please', 'A'], ['option b chahiye', 'B']]) assert.equal(picked(message, choices)?.id, id, message);
  for (const message of ['yes', 'ok', 'haan', 'do it', '1', 'the first one', 'raise it', 'Raise the price limit to ₹900', 'option c', 'a dosa', 'a plate', 'order it']) assert.equal(picked(message, choices), undefined, message);
  assert.equal(lettered('option d'), 'D');
  assert.deepEqual(['No time limit', 'no rush', 'No rating limit', 'any rating', 'no rush, show me jain food', 'no'].map(takesBack), ['time', 'time', 'rating', 'rating', undefined, undefined]);
});

test('Genie shows what each limit costs and moves one only when it is chosen', { skip: !url }, async t => {
  const stage = await stageFor(url, source, 'trade');
  t.after(() => stage.close());
  const limits = async user => (await user.cart()).order_limits;

  await t.test('conflicting limits, one real dish for each way out', async () => {
    const user = await stage.person(avoid);
    const shown = await user.say(wants, asks);
    assert.equal(shown.kind, 'refusal');
    assert.deepEqual(shape(shown), [['A', 'D6001', [['price', 'order', 60]]], ['B', 'D6002', [['time', 'order', 18]]], ['C', 'D6003', [['rating', 'order', 0.6]]]]);
    assert.match(shown.reply, /A\. Raise the price limit to ₹260: Veg Biryani, Quick Stove, ₹260, ₹60 over your ₹200 limit, about 20 minutes\./);
    assert.match(shown.reply, /B\. Allow 48 minutes: Veg Biryani, Slow Pot, ₹180, about 48 minutes, 18 more than your 30\./);
    assert.match(shown.reply, /C\. Accept a kitchen rated 3\.4: Veg Biryani, Low Star, ₹190, about 25 minutes, kitchen rated 3\.4, 0\.6 below the 4 you asked for\./);
    assert.match(shown.reply, /What never changes: veg, no dairy listed and your saved budget of ₹500/);
    assert.deepEqual(shown.tradeoff.fixed, { diet: 'veg', allergens: ['dairy'], budget: 500 });
    assert.doesNotMatch(JSON.stringify(shown.tradeoff), /D6004|D6005/);
    // What fits every limit is still the list below, and only that can be picked by number.
    assert.ok(shown.options.every(d => d.price < 200 && d.minutes <= 30 && !d.allergens.includes('dairy')));
    assert.deepEqual([(await user.cart()).items, await user.orders()], [[], 0]);
    assert.ok(shown.trace.some(s => s.compared) && !shown.trace.some(s => s.tool === 'add_to_cart'));
    const past = await user.read('chat/' + shown.conversation_id);
    assert.deepEqual(past.turns.at(-1).tradeoff, shown.tradeoff, 'a reloaded page shows the same choices');
  });

  await t.test('choosing moves that limit alone, adds nothing and needs no model', async () => {
    for (const [pick, expect] of [['A', { id: 'D6001', cap: 260 }], ['B', { id: 'D6002', cap: 199.99, minutes: 48 }], ['C', { id: 'D6003', cap: 199.99, rating: 3.4 }]]) {
      const user = await stage.person(avoid);
      const shown = await user.say(wants, asks);
      const said = shown.tradeoff.choices.find(c => c.id === pick).say;
      const after = await user.say(pick === 'B' ? 'option b' : said);
      assert.deepEqual([after.kind, after.options[0].id, after.usage.model_calls, after.tradeoff], ['options', expect.id, 0, undefined], after.reply);
      assert.equal((await limits(user)).max_total, expect.cap, 'only the chosen limit moves');
      const search = after.trace.findLast(s => s.tool === 'search_restaurants' && !s.compared).args;
      assert.deepEqual([search.max_price, search.max_eta_minutes, search.min_rating], [expect.cap, expect.minutes ?? 30, expect.rating ?? 4]);
      assert.ok(after.options.every(d => d.veg_type === 'veg' && !d.allergens.includes('dairy')));
      assert.deepEqual([(await user.cart()).items, await user.orders()], [[], 0], 'nothing is added or ordered');
      // The dish is an ordinary offer now: adding it is a second step, and ordering it asks again.
      const added = await user.say('add the first one');
      assert.deepEqual(added.cart.items.map(i => [i.dish_id, i.quantity]), [[expect.id, 1]]);
      const preview = await user.say('order it');
      assert.deepEqual([preview.awaiting_approval, await user.orders()], [true, 0]);
    }
  });

  await t.test('a yes, a number or other words never choose', async () => {
    const user = await stage.person(avoid);
    for (const message of ['yes', 'ok', 'do it']) {
      const shown = await user.say(wants, asks);
      assert.ok(shown.tradeoff);
      const before = await limits(user);
      const reply = await user.free(message, { text: 'Which one would you like?' });
      assert.deepEqual([await limits(user), (await user.cart()).items, await user.orders()], [before, [], 0], `${message}: ${reply.reply}`);
    }
    const shown = await user.say(wants, asks);
    // A number is about the dishes that fit, never about a dish that does not.
    const one = await user.say('add the first one');
    assert.deepEqual(one.cart.items.map(i => i.dish_id), [shown.options[0].id]);
    const none = await stage.person(avoid);
    await none.say(wants, asks);
    assert.match((await none.say('option d')).reply, /I offered A, B and C\. Nothing changed/);
    assert.equal((await none.say('option a')).options[0].id, 'D6001', 'the question is still open after a wrong letter');
  });

  await t.test('a choice that no longer holds changes nothing', async () => {
    const user = await stage.person(avoid);
    await user.say(wants, asks);
    await user.say('no');
    const gone = await user.say('option a');
    assert.match(gone.reply, /no longer open/);
    assert.equal((await limits(user)).max_total, 199.99);

    // The price of the dish changed after it was shown.
    const priced = await stage.person(avoid);
    await priced.say(wants, asks);
    await stage.database.db.execute("update dishes set price_paise = 30000 where id = 'D6001'");
    const late = await priced.say('option a');
    assert.match(late.reply, /Something changed since I offered that/);
    assert.deepEqual([(await limits(priced)).max_total, late.tradeoff.choices[0].dish.price, late.tradeoff.choices[0].changes[0].by], [199.99, 300, 100]);
    assert.equal((await priced.say('option a')).options[0].price, 300, 'the new offer can be chosen');
    await stage.database.db.execute("update dishes set price_paise = 26000 where id = 'D6001'");

    // A dish that became unsuitable is not there any more, and an allergen added elsewhere holds.
    const stricter = await stage.person({ diet: 'veg' });
    const open = await stricter.say('veg biryani under 100', find({ dish: 'veg biryani', max_price: 100 }));
    assert.equal(open.tradeoff.choices[0].dish.id, 'D6004');
    await stage.database.db.execute(`insert into order_limits (user_id, allergens) select user_id, '{dairy}' from conversations where id = '${open.conversation_id}' on conflict (user_id) do update set allergens = '{dairy}'`);
    const now = await stricter.say('option a');
    assert.match(now.reply, /Something changed/);
    assert.deepEqual([now.tradeoff.choices[0].dish.id, now.tradeoff.fixed.allergens, (await limits(stricter)).max_total], ['D6002', ['dairy'], 99.99]);
  });

  await t.test('diet, allergens and the saved budget are never a choice', async () => {
    const milk = await stage.person({ allergens: ['dairy'], diet: 'veg', budget: 170 });
    const none = await milk.say('veg biryani please', find({ dish: 'veg biryani' }));
    assert.deepEqual([none.kind, none.tradeoff], ['refusal', undefined], none.reply);
    const poor = await stage.person({ budget: 400 });
    const over = await poor.say('shahi paneer within 60 minutes', find({ dish: 'shahi paneer', max_eta_minutes: 60 }));
    assert.match(over.reply, /saved budget of ₹400/);
    assert.equal(over.tradeoff, undefined);
    // Said for this order, a diet or an allergen is as fixed as a saved one.
    const said = await stage.person();
    const meat = await said.say('chicken biryani, only vegetarian, under 100', find({ dish: 'chicken biryani', max_price: 100 }));
    assert.equal(meat.tradeoff, undefined, meat.reply);
    const dairy = await said.say('veg biryani under 100 without dairy', find({ dish: 'veg biryani', max_price: 100, allergens: ['dairy'] }));
    assert.deepEqual([dairy.tradeoff.choices.map(c => c.dish.id), dairy.tradeoff.fixed], [['D6002'], { diet: 'veg', allergens: ['dairy'], budget: 500 }]);
    await said.say('option a');
    assert.deepEqual(await limits(said), { allergens: ['dairy'], diet: 'veg', max_total: 180 });
  });

  await t.test('two limits at once, and a spice level', async () => {
    const user = await stage.person();
    const both = await user.say('shahi paneer under 300 within 30 minutes', find({ dish: 'shahi paneer', max_price: 300, max_eta_minutes: 30 }));
    assert.deepEqual(shape(both), [['A', 'D6007', [['price', 'order', 180], ['time', 'order', 10]]]]);
    assert.match(both.reply, /It would take two[\s\S]*A\. Raise the price limit to ₹480 and allow 40 minutes: /);
    const after = await user.say(both.tradeoff.choices[0].say);
    assert.deepEqual([after.options[0].id, (await limits(user)).max_total, (await user.cart()).items], ['D6007', 480, []], after.reply);
    const mild = await stage.person();
    const hot = await mild.say('spicy shahi paneer please', find({ dish: 'shahi paneer', min_spice: 3 }), { text: 'Nothing that spicy.' });
    assert.deepEqual(shape(hot), [['A', 'D6007', [['spice', 'taste', 1]]]], hot.reply);
    assert.equal((await mild.say('option a')).options[0].id, 'D6007');
    assert.equal(await limits(mild), undefined, 'a taste is not stored as a limit');
  });

  await t.test('a cart keeps every line, whatever is chosen', async () => {
    const user = await stage.person(avoid);
    await user.say('masala chai please', find({ dish: 'masala chai' }));
    const had = (await user.say('add the first one')).cart;
    const shown = await user.say(wants, asks);
    assert.equal(shown.cart.version, had.version);
    const after = await user.say('option a');
    assert.deepEqual([after.cart.items.map(i => [i.dish_id, i.quantity]), after.cart.budget], [[['D6006', 1]], 260]);
    // The amount never said what it is for, so that is still asked, and another kitchen still needs its own yes.
    assert.equal((await user.say('add the first one')).asks, 'scope');
    const asked = await user.say('for one dish');
    assert.deepEqual([asked.asks, asked.cart.items.map(i => i.dish_id)], ['replace', ['D6006']]);
    // An open check ends when the message changes anything, as before.
    await user.say('no');
    const preview = await user.say('order it');
    assert.equal(preview.awaiting_approval, true);
    const moved = await user.say('option a');
    assert.deepEqual([moved.awaiting_approval, await user.orders()], [false, 0]);
  });

  await t.test('the model cannot choose, add or claim it', async () => {
    const user = await stage.person(avoid);
    await user.say(wants, asks);
    const eager = await user.free('hmm I am not sure about this', find({ dish: 'veg biryani', max_price: 400, max_eta_minutes: 90 }), use('add_to_cart', { dish_id: 'D6001' }), { text: 'I raised your limit to ₹260 and added Veg Biryani.' });
    assert.deepEqual([(await user.cart()).items, (await limits(user)).max_total], [[], 199.99]);
    assert.doesNotMatch(eager.reply, /raised your limit|and added/);
  });

  await t.test('a time or a rating limit is taken back with a few words', async () => {
    const user = await stage.person(avoid);
    await user.say(wants, asks);
    const free = await user.say('No time limit');
    assert.deepEqual([free.kind, free.options.map(d => d.id), free.usage.model_calls], ['options', ['D6002'], 0]);
    assert.match(free.reply, /no time limit any more/);
    const any = await user.say('No rating limit');
    assert.deepEqual(names(any).length, 2);
    assert.equal((await limits(user)).max_total, 199.99);
  });

  await t.test('in Hinglish, and as a stream', async () => {
    const user = await stage.person(avoid);
    const { body, early } = await user.watch('veg biryani chahiye 200 se kam, 30 minute ke andar', [find({ dish: 'veg biryani', max_price: 200, max_eta_minutes: 30 }), { text: 'Yeh dekho.' }]);
    assert.deepEqual([body.language, early.join('') === body.reply, body.tradeoff], ['hi', true, undefined], 'Low Star fits both');
    const strict = await user.say('veg biryani chahiye 185 se kam, 30 minute ke andar', find({ dish: 'veg biryani', max_price: 185, max_eta_minutes: 30 }));
    assert.match(strict.reply, /Yeh limits yahan ek saath nahi ho sakti[\s\S]*Yeh kabhi nahi badlega/);
    const after = await user.say(strict.tradeoff.choices.find(c => c.changes[0].limit === 'time').say);
    assert.deepEqual([after.language, after.options[0].id], ['hi', 'D6002'], after.reply);
  });
});
