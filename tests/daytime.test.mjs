import assert from 'node:assert/strict';
import test from 'node:test';
import { localHour, mealAt, mealSaid, suits, timeFor, timePoints, usual } from '../server/genie/daytime.ts';
import { derive, favour, signals, timely } from '../server/genie/memory.ts';
import { find, names, searched, stageFor, use } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const ist = (time, day = '2026-12-25') => new Date(`${day}T${time}+05:30`);

test('the hour is that of the delivery city, whatever clock the server has', () => {
  for (const city of ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']) {
    assert.equal(localHour(city, new Date('2026-12-25T00:00:00Z')), 5, city);
    assert.equal(localHour(city, new Date('2026-12-24T18:30:00Z')), 0, 'midnight is 0 and not 24');
    assert.equal(localHour(city, new Date('2026-06-25T13:29:59Z')), 18, 'no summer time in India');
  }
  assert.equal(localHour('Paris', ist('12:00:00')), undefined, 'an unknown city gets no guess');
  assert.equal(localHour('Pune', new Date(NaN)), undefined);
});

test('every meal starts and ends at its minute', () => {
  for (const [time, meal] of [['04:59:59', 'late'], ['05:00:00', 'breakfast'], ['10:59:59', 'breakfast'], ['11:00:00', 'lunch'], ['15:59:59', 'lunch'], ['16:00:00', 'snacks'], ['18:59:59', 'snacks'],
    ['19:00:00', 'dinner'], ['22:59:59', 'dinner'], ['23:00:00', 'late'], ['00:00:00', 'late']]) assert.equal(mealAt(localHour('Pune', ist(time))), meal, time);
});

test('the food in front of the brackets decides which meal it suits', () => {
  for (const [name, ...meals] of [['Idli Sambar', 'breakfast'], ['Medu Vada (Large)', 'breakfast', 'snacks'], ['Vada Pav', 'snacks'], ['Veg Thali (Special)', 'lunch', 'dinner'], ['Fruit Custard (Thali)'],
    ['Chicken Kathi Roll', 'snacks', 'late'], ['Hyderabadi Chicken Biryani', 'lunch', 'dinner', 'late'], ['Gulab Jamun'], ['Butter Chicken', 'dinner'], ['Aloo Paratha', 'breakfast']])
    assert.deepEqual(['breakfast', 'lunch', 'snacks', 'dinner', 'late'].filter(m => suits({ name }, m)), meals, name);
});

test('the foods looked up for a meal suit it, and a named meal counts more than the clock', () => {
  for (const [meal, dishes] of Object.entries(usual)) for (const name of dishes) assert.ok(suits({ name }, meal), `${meal}: ${name}`);
  const said = { meal: 'lunch', said: true };
  assert.ok(timePoints(said) > timePoints(said, true) && timePoints(said, true) > timePoints({ ...said, said: false }));
});

test('a meal that is named is understood in English and Hinglish', () => {
  for (const [meal, ...messages] of [['breakfast', 'something for breakfast', 'nashta dikhao', 'subah ke liye kuch', 'breakfast me kya hai'], ['lunch', 'a filling lunch', 'dopahar ka khana'],
    ['snacks', 'evening snacks please', 'shaam ke liye kuch', 'chai ke saath kuch'], ['dinner', 'show me dinner for this evening', 'raat ka khana', 'aaj raat kya khaun', 'shaam ka dinner'],
    ['late', 'a late night snack', 'midnight food', 'aadhi raat ko bhook lagi hai'], ['none', 'not breakfast please', 'dinner nahi, kuch aur', 'something after dinner', 'lunch ke baad kuch', 'breakfast or lunch'], [undefined, 'something nice', 'kuch accha dikhao', 'biryani']])
    for (const message of messages) assert.equal(mealSaid(message), meal, message);
});

test('what the person asks for now leaves the clock no say', () => {
  const evening = ist('20:00:00');
  assert.deepEqual(timeFor({}, 'show me something nice', 'Pune', evening), { meal: 'dinner', said: false });
  assert.deepEqual(timeFor({}, 'breakfast please', 'Pune', evening), { meal: 'breakfast', said: true }, 'the named meal and not the hour');
  assert.deepEqual(timeFor({ cuisine: 'south indian', max_price: 200 }, 'south indian under 200', 'Pune', evening), { meal: 'dinner', said: false });
  for (const [query, message] of [[{ dish: 'dosa' }, 'dosa'], [{ query: 'dosa' }, 'dosa'], [{ restaurant: 'South Hut' }, 'from South Hut'], [{ mode: 'lowest_price' }, 'cheapest dinner'], [{ mode: 'fastest' }, 'quick dinner'], [{ mode: 'highest_rated' }, 'best rated'],
    [{}, 'something light for dinner'], [{}, 'kuch meetha'], [{}, 'my stomach is upset'], [{}, 'not dinner']]) assert.equal(timeFor(query, message, 'Pune', evening), undefined, message);
  assert.equal(timeFor({}, 'something nice', 'Paris', evening), undefined);
});

const clock = timePoints({ meal: 'dinner', said: false });
test('time weighs less than habit and quality, and is named only when it moved something', () => {
  const dish = (id, name, cuisine, rating, more = {}) => ({ id, name, cuisine, rating, restaurant_rating: 4.4, restaurant_id: 'R' + id, price: 100, minutes: 20, spice: 2, ...more });
  const noodles = dish('1', 'Hakka Noodles', 'Chinese', 4.6), dosa = dish('2', 'Masala Dosa', 'South Indian', 4.4), idli = dish('3', 'Idli Sambar', 'South Indian', 4.1), best = dish('4', 'Fish Fry', 'Seafood', 4.9);
  const pool = [best, noodles, dosa, idli], morning = d => suits(d, 'breakfast');
  const now = timely(pool, pool, undefined, morning, clock, 5);
  assert.deepEqual([now.dishes.map(d => d.id), now.raised], [['4', '2', '1', '3'], ['2']], 'half a star better stays ahead, and the idli did not move');
  assert.equal(timely(pool, pool, undefined, d => suits(d, 'late') && d.id === '9', clock, 5), undefined);
  assert.equal(timely([dosa, noodles], [dosa, noodles], undefined, morning, clock, 5), undefined, 'already first, so nothing is claimed');
  // Habit alone puts the dosa first. The hour agrees with it and changes nothing, so only habit is named.
  const learned = derive(Array.from({ length: 3 }, () => ({ cuisine: 'South Indian', dishes: [{ name: 'Masala Dosa', spice: 2 }] }))), taste = signals(learned, {}, 'anything good');
  const habit = favour([noodles, dosa], [noodles, dosa], taste, 5);
  assert.equal(habit.dishes[0].id, '2');
  assert.equal(timely(habit.dishes, [noodles, dosa], taste, morning, clock, 5), undefined);
  // The other way round: a strong habit is not overruled by the hour.
  assert.equal(timely(habit.dishes, [noodles, dosa], taste, d => suits(d, 'dinner'), clock, 5), undefined);
});

const shop = (id, name, cuisine, rating = 4.4, more = {}) => ({ id, name, city: 'Pune', lat: 18.5204, lng: 73.8567, description: 'Good food', rating, cuisine, is_open: true, open_hours: '10:00-23:00', price_band: 1, ...more });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, veg_type: 'veg', jain_friendly: false, spice_level: 2, allergens: [], prep_minutes: 10, rating: 4.4, ...extra });
const source = {
  restaurants: [shop('R901', 'Sweet One', 'Desserts'), shop('R902', 'Green Bowl', 'Healthy'), shop('R903', 'Wok One', 'Chinese'), shop('R904', 'Sea Shack', 'Seafood'), shop('R905', 'Fresh Corner', 'Healthy'),
    shop('R906', 'South Hut', 'South Indian', 4.2), shop('R907', 'Thali House', 'North Indian', 4.2), shop('R908', 'Chaat Point', 'Street Food', 4.2), shop('R909', 'Curry House', 'North Indian', 4.2), shop('R910', 'Roll Stop', 'Street Food', 4.2),
    shop('R915', 'Mixed Plate', 'South Indian', 4.2),
    // They suit the morning as much, and must never appear because of it.
    shop('R911', 'Shut Hut', 'South Indian', 4.2, { is_open: false }), shop('R912', 'Nut Hut', 'South Indian', 4.2), shop('R913', 'Meat Hut', 'South Indian', 4.2), shop('R914', 'Gold Hut', 'South Indian', 4.2)],
  dishes: [food('D9101', 'R901', 'Fruit Custard', 100), food('D9102', 'R902', 'Quinoa Salad', 150), food('D9103', 'R903', 'Chilli Paneer', 160), food('D9104', 'R904', 'Veg Moilee', 220), food('D9105', 'R905', 'Sprouts Plate', 120),
    food('D9106', 'R906', 'Idli Sambar', 90), food('D9107', 'R907', 'Veg Thali', 180), food('D9108', 'R908', 'Bhel Puri', 70), food('D9109', 'R909', 'Butter Chicken', 240, { veg_type: 'nonveg' }), food('D9110', 'R910', 'Paneer Kathi Roll', 110),
    food('D9115', 'R915', 'Fruit Bowl', 100, { rating: 4.5 }), food('D9116', 'R915', 'Mini Idli', 95),
    food('D9111', 'R911', 'Rava Idli', 80), food('D9112', 'R912', 'Peanut Upma', 80, { allergens: ['peanut'] }), food('D9113', 'R913', 'Chicken Dosa', 120, { veg_type: 'nonveg' }), food('D9114', 'R914', 'Gold Dosa', 480)]
};
const open = 'warm food for a rainy day';

test('Genie and the time of day', { skip: !url }, async t => {
  const stage = await stageFor(url, source, 'daytime');
  t.after(() => stage.close());
  const veg = { diet: 'veg', allergens: ['peanut'], budget: 300 };

  await t.test('each meal brings its food forward and says so, with the city', async () => {
    for (const [time, dish, says] of [['08:00:00', 'Idli Sambar', /^It is breakfast time in Pune, so I gave Idli Sambar and Mini Idli a little more weight\.$/], ['13:00:00', 'Veg Thali', /^It is lunch time in Pune, so I gave Veg Thali/], ['17:00:00', 'Bhel Puri', /^It is evening snack time in Pune, so I gave .*Bhel Puri/],
      ['20:00:00', 'Veg Thali', /^It is dinner time in Pune, so I gave Veg Thali/], ['23:30:00', 'Paneer Kathi Roll', /^It is late at night in Pune, so I gave Paneer Kathi Roll/]]) {
      stage.at(ist(time));
      const user = await stage.person(veg), before = await user.cart(), body = await user.say(open, find());
      assert.ok(names(body).slice(0, 2).includes(dish), `${time}: ${names(body)}`);
      assert.equal(names(body).length, 5);
      assert.match(body.daytime.says, says);
      assert.ok(body.reply.endsWith(body.daytime.says));
      assert.ok(body.daytime.dishes.every(id => body.options.some(d => d.id === id)));
      assert.equal(body.memory, undefined);
      assert.deepEqual([await user.cart(), await user.orders(), body.awaiting_approval], [before, 0, false]);
    }
  });

  await t.test('the boundary is the minute, on the clock of the city', async () => {
    for (const [at, meal] of [['2026-12-25T05:29:59Z', 'breakfast'], ['2026-12-25T05:30:00Z', 'lunch']]) {
      stage.at(at);
      assert.equal((await (await stage.person(veg)).say(open, find())).daytime.meal, meal, at);
    }
  });

  await t.test('diet, allergens, budget, closed kitchens and limits of the order hold for what the hour looks up', async () => {
    stage.at(ist('08:00:00'));
    const user = await stage.person(veg), body = await user.say(open, find());
    assert.ok(body.trace.some(x => x.timed), 'more dishes were looked up');
    assert.ok(!body.options.some(d => ['D9111', 'D9112', 'D9113', 'D9114'].includes(d.id)), names(body).join());
    const anyone = await (await stage.person({ budget: 500 })).say(open, find());
    assert.ok(anyone.daytime.dishes.some(id => ['D9112', 'D9113', 'D9114'].includes(id)), 'the same dishes are offered to someone whose limits allow them');
    assert.ok(!anyone.options.some(d => d.id === 'D9111'), 'a closed kitchen stays closed');
    const tight = await (await stage.person(veg)).say('show me something nice under 80', find({ max_price: 80 }));
    assert.deepEqual([names(tight), tight.daytime], [['Bhel Puri'], undefined], 'nothing over the limit, and nothing claimed');
  });

  await t.test('a kitchen whose best dish is for another meal still offers the one that fits', async () => {
    stage.at(ist('08:00:00'));
    const body = await (await stage.person(veg)).say('warm breakfast for a rainy day', find());
    assert.deepEqual(names(body).slice(0, 2).sort(), ['Idli Sambar', 'Mini Idli']);
    assert.equal(new Set(body.options.map(d => d.restaurant_id)).size, 5, 'one dish of each kitchen');
  });

  await t.test('it hides nothing: without a fitting dish the list is the usual one', async () => {
    stage.at(ist('08:00:00'));
    const chinese = await (await stage.person(veg)).say('show me chinese food', find({ cuisine: 'chinese' }));
    assert.deepEqual([names(chinese), chinese.daytime], [['Chilli Paneer'], undefined]);
  });

  await t.test('a named dish, cuisine, order or meal wins over the hour', async () => {
    stage.at(ist('08:00:00'));
    const user = await stage.person(veg);
    assert.deepEqual(names(await user.say('bhel puri', find({ dish: 'bhel puri' }))), ['Bhel Puri']);
    for (const [message, args] of [['show me the cheapest food', { mode: 'lowest_price' }], ['something light please', {}]]) assert.equal((await user.say(message, find(args))).daytime, undefined, message);
    const dinner = await user.say('show me dinner for tonight', find());
    assert.equal(dinner.daytime.meal, 'dinner');
    assert.match(dinner.daytime.says, /^As typical dinner food, Veg Thali got a little more weight\.$/);
    assert.ok(!dinner.daytime.dishes.includes('D9106'), 'no idli because of the hour');
  });

  await t.test('in Hinglish, and without a model', async () => {
    stage.at(ist('20:00:00'));
    const user = await stage.person(veg);
    assert.match((await user.say('baarish ke liye garam khana dikhao', find())).daytime.says, /^Pune mein abhi dinner ka time hai, isliye Veg Thali ko thoda zyada weight diya\.$/);
    assert.match((await user.say('subah ke liye kuch dikhao', find())).daytime.says, /ko breakfast ke hisaab se/);
    const plain = await stage.person(veg);
    assert.equal((await plain.say('I am hungry')).asks, 'craving');
    assert.equal((await plain.say('anything good')).daytime.meal, 'dinner');
  });

  await t.test('habit counts more than the hour, and each is explained only for what it did', async () => {
    stage.at(ist('20:00:00'));
    const user = await stage.person(veg);
    const sql = async (text, values) => (await stage.database.db.$client.query(text, values)).rows;
    const post = async (path, body) => (await fetch(stage.base + '/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify(body) })).json();
    for (let i = 0; i < 2; i++) {
      await post('cart/items', { operation: 'add', dish_id: 'D9106', quantity: 1 });
      const { order } = await post('orders', { confirmation_id: (await post('orders/preview', {})).confirmation_id });
      await sql("update orders set placed = placed - interval '95 seconds', observed = observed - interval '95 seconds' where id = $1", [order.order_id]);
    }
    const body = await user.say(open, find());
    assert.equal(names(body)[0], 'Idli Sambar');
    assert.match(body.memory.says, /Idli Sambar/);
    assert.match(body.daytime.says, /dinner time.*Veg Thali/);
    assert.ok(!body.daytime.dishes.includes('D9106'));
    assert.ok(body.reply.endsWith(`${body.memory.says}\n\n${body.daytime.says}`));
    // In the morning habit and the hour agree. The idli leads because of habit alone, so the hour is not named for it.
    stage.at(ist('08:00:00'));
    const morning = await user.say(open + ' now', find());
    assert.deepEqual([names(morning)[0], morning.daytime?.dishes ?? []], ['Idli Sambar', ['D9116']]);
    // The memory switched off or out of order leaves the hour as it was.
    await sql('alter table preference_memory rename to away');
    try { assert.match((await user.say(open + ' again', find())).daytime.says, /breakfast time.*Idli Sambar/); } finally { await sql('alter table away rename to preference_memory'); }
  });

  await t.test('the first one is the first that was shown, and ordering it still takes a preview and a clear yes', async () => {
    stage.at(ist('08:00:00'));
    const user = await stage.person(veg), body = await user.say(open, find());
    const added = await user.say('add the first one');
    assert.deepEqual(added.cart.items.map(i => i.dish_id), [body.options[0].id]);
    assert.equal((await user.say('order it')).awaiting_approval, true);
    assert.equal((await user.say('theek hai')).awaiting_approval, true);
    assert.equal(await user.orders(), 0);
    assert.equal((await user.say('yes')).kind, 'order');
  });

  await t.test('the model is not told, cannot use it to add anything, and a reload keeps the sentence', async () => {
    stage.at(ist('08:00:00'));
    const user = await stage.person(veg), from = stage.sent.length, body = await user.free(open, find(), use('add_to_cart', { dish_id: 'D9106' }));
    assert.deepEqual((await user.cart()).items, []);
    await user.say('hello', { text: 'Hi there!' });
    assert.doesNotMatch(stage.sent.slice(from).join(''), /breakfast time/);
    const { turns } = await user.read('chat/' + body.conversation_id);
    assert.deepEqual(turns[0].daytime, body.daytime);
    assert.equal(searched(body).max_price, undefined, 'the hour adds no limit');
  });
});
