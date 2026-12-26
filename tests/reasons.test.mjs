import assert from 'node:assert/strict';
import { test } from 'node:test';
import { find, names, searched, stageFor, use } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const place = (id, name, cuisine, extra = {}) => ({ id, name, city: 'Pune', lat: 18.52, lng: 73.86, description: 'Good food', rating: 4, cuisine, is_open: true, open_hours: 'Always', price_band: 1, ...extra });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 1, veg_type: 'veg', allergens: [], jain_friendly: false, prep_minutes: 10, rating: 4, ...extra });
const jain = { jain_friendly: true };
const egg = { veg_type: 'egg', allergens: ['egg', 'soy'] };
const source = {
  restaurants: [place('R501', 'Green Bowl', 'Healthy', { rating: 2.5 }), place('R502', 'Idli Hut', 'South Indian', { rating: 5 }), place('R503', 'Tandoor', 'North Indian'), place('R504', 'Wok Bar', 'Chinese'),
    place('R505', 'Late Wok', 'Chinese', { is_open: false }), place('R506', 'Chaat Stop', 'Street Food', { rating: 3 }), place('R507', 'Far Table', 'Biryani', { lat: 18.62 }),
    place('R511', 'Hill Kitchen', 'Healthy', { city: 'Delhi', lat: 28.61, lng: 77.21 })],
  dishes: [food('D5001', 'R501', 'Millet Khichdi', 218, jain), food('D5002', 'R502', 'Idli Sambar', 90, { ...jain, prep_minutes: 15 }), food('D5003', 'R503', 'Jeera Aloo', 320, { ...jain, prep_minutes: 55 }),
    food('D5004', 'R506', 'Bhel Puri', 80, { ...jain, prep_minutes: 5, spice_level: 3 }), food('D5005', 'R504', 'Egg Fried Rice', 180, egg), food('D5006', 'R504', 'Schezwan Fried Rice', 190, { allergens: ['soy'], spice_level: 4 }),
    food('D5007', 'R505', 'Kung Pao Potato', 150), food('D5008', 'R507', 'Chicken Biryani', 320, { veg_type: 'nonveg', prep_minutes: 40 }), food('D5009', 'R503', 'Chicken Biryani (Small)', 210, { veg_type: 'nonveg', prep_minutes: 50 }),
    food('D5010', 'R506', 'Rose Milk', 60, { allergens: ['dairy'] }), food('D5011', 'R503', 'Shahi Thali', 900), food('D5111', 'R511', 'Dal Bowl', 150, jain)]
};

test('limits, refusals and alternatives rest on the user and the menu', { skip: !url }, async t => {
  const stage = await stageFor(url, source, 'reason');
  t.after(() => stage.close());
  const invented = { cuisine: 'Healthy', diet: 'jain', max_eta_minutes: 45, max_price: 250, min_rating: 3 };

  await t.test('limits nobody gave do not leave food out', async () => {
    const user = await stage.person({ diet: 'jain' });
    const shown = await user.say('get me a light jain lunch', find(invented));
    // What the model had in mind comes first. Nothing else is hidden by it.
    assert.deepEqual(names(shown), ['Millet Khichdi', 'Idli Sambar'], 'everything light, and nothing that is not');
    assert.doesNotMatch(shown.reply, /₹250|45 minutes|rated/);
    for (const key of ['max_price', 'max_eta_minutes', 'min_rating']) assert.equal(searched(shown)[key], undefined, key);
    const other = await stage.person();
    const rice = await other.say('chicken biryani for two', find({ dish: 'chicken biryani', max_price: 250, max_eta_minutes: 45, cuisine: 'Healthy' }));
    assert.deepEqual(names(rice).sort(), ['Chicken Biryani', 'Chicken Biryani (Small)']);
    // A cuisine only the model thought of is not reported as missing.
    const none = await stage.person({ diet: 'jain' });
    const plain = await none.say('jain food please', find({ cuisine: 'Seafood', diet: 'jain' }));
    assert.ok(plain.options.length >= 3);
    assert.doesNotMatch(plain.reply, /Seafood|could not find/);
  });

  await t.test('limits the user gave hold, also when the model forgets or loosens them', async () => {
    const user = await stage.person({ diet: 'jain' });
    const both = await user.say('jain food under 100 that arrives within 30 minutes', find({ diet: 'jain', max_price: 100, max_eta_minutes: 30 }));
    assert.deepEqual(names(both), ['Idli Sambar', 'Bhel Puri']);
    assert.match(both.reply, /under ₹100[^\n]*within 30 minutes/);
    assert.deepEqual(names(await user.say('show me something spicy', find({ min_spice: 3 }))), ['Bhel Puri'], 'kept in the next message');
    const lazy = await stage.person({ diet: 'jain' });
    assert.deepEqual(names(await lazy.say('jain food within 30 minutes', find({ diet: 'jain' }))).includes('Jeera Aloo'), false);
    assert.equal(searched(await lazy.say('jain food within 20 minutes', find({ max_eta_minutes: 60 }))).max_eta_minutes, 20);
    // A person may change or drop their own time limit. The model may not.
    assert.equal(searched(await lazy.say('ok, up to 70 minutes is fine, show jain food', find({ max_eta_minutes: 70 }), { text: 'Here you go.' })).max_eta_minutes, 70);
    assert.equal(searched(await lazy.say('show me jain food', find({ max_eta_minutes: 90 }))).max_eta_minutes, 70);
    assert.equal(searched(await lazy.say('no rush, show me jain food', find({}))).max_eta_minutes, undefined);
    const stars = await stage.person({ diet: 'jain' });
    assert.deepEqual(names(await stars.say('jain food rated above 4', find({ min_rating: 4 }), { text: 'Here you go.' })).sort(), ['Idli Sambar', 'Jeera Aloo']);
    const each = await stage.person({ diet: 'jain' });
    const plate = await each.say('jain food under 220 a plate', find({ max_price: 220 }));
    assert.deepEqual([names(plate).includes('Jeera Aloo'), names(plate).includes('Millet Khichdi')], [false, true]);
    const saved = await stage.person({ diet: 'veg', budget: 100 });
    assert.ok((await saved.say('show me veg food', find({ max_price: 5000 }))).options.every(d => d.price <= 100), 'the saved budget always holds');
  });

  await t.test('quick, cheap and highly rated change the order, not the choice', async () => {
    for (const [message, first, args] of [['something quick, jain', 'Bhel Puri', { max_eta_minutes: 20 }], ['kuch sasta jain khana dikhao', 'Idli Sambar', { max_price: 100 }],
      ['the best rated jain food', 'Idli Sambar', { min_rating: 4.5 }], ['I am starving, whatever reaches me first', 'Bhel Puri', { max_eta_minutes: 15, mode: 'fastest' }]]) {
      const user = await stage.person({ diet: 'jain' });
      const shown = await user.say(message, find(args), ...(message.startsWith('the best') ? [{ text: 'These are rated well.' }] : []));
      assert.equal(names(shown)[0], first, message);
      assert.ok(shown.options.length >= 3, message);
    }
  });

  await t.test('a named dish that a limit hides is explained, whatever the model searched for', async () => {
    const user = await stage.person({ allergens: ['egg'] });
    const swapped = await user.say('egg fried rice please', find({ dish: 'fried rice', allergens: ['egg'], exclude_dish: 'egg' }));
    assert.match(swapped.reply, /can't offer “egg fried rice”: it lists egg, which your saved profile avoids/);
    assert.deepEqual(names(swapped), ['Schezwan Fried Rice']);
    assert.doesNotMatch(swapped.reply, /\bsafe\b|egg-free/i);
    // An alternative is offered, never added in place of the dish that was asked for.
    const eager = await stage.person({ allergens: ['egg'] });
    const kept = await eager.free('order egg fried rice', find({ dish: 'fried rice' }), body => use('add_to_cart', { dish_id: JSON.parse(body.messages.at(-1).content).dishes[0].id }));
    assert.deepEqual([(await eager.cart()).items, names(kept)], [[], ['Schezwan Fried Rice']]);
    assert.match(kept.reply, /can't offer “egg fried rice”/);
    const diet = await stage.person({ diet: 'veg' });
    assert.match((await diet.say('I want chicken biryani', find({ dish: 'biryani' }))).reply, /saved veg diet/);
    const poor = await stage.person({ budget: 200 });
    assert.match((await poor.say('shahi thali please', find({ cuisine: 'North Indian' }))).reply, /more than the order limit in your profile, ₹200/);
    const shut = await stage.person();
    assert.match((await shut.say('kung pao potato please', find({ cuisine: 'Chinese' }))).reply, /closed now/);
    // The words are looked up, not guessed at: a dish that fits is shown, and no reason is made up for an unknown one.
    const fine = await stage.person();
    assert.deepEqual(names(await fine.say('schezwan fried rice please', find({ dish: 'fried rice' }))), ['Schezwan Fried Rice']);
    const unknown = await fine.say('dragon fried rice please', find({ dish: 'fried rice' }));
    assert.doesNotMatch(unknown.reply, /can't offer/);
  });

  await t.test('a refusal comes with real alternatives, or says there are none', async () => {
    const user = await stage.person({ allergens: ['egg'] });
    const refused = await user.say('egg curry please', { text: 'Sorry, egg curry contains egg, which is an allergy in your profile, so I can’t add it to your order.' });
    assert.equal(refused.kind, 'refusal');
    assert.match(refused.reply, /could not find “egg curry” on any menu in Pune/);
    // Nothing here is like an egg curry, so nothing else is put in its place (9C). They are asked what else they want.
    assert.equal(refused.options, undefined);
    assert.match(refused.reply, /did not pick something unrelated\. Would you like .* instead\?/);
    assert.deepEqual((await user.cart()).items, []);
    const strict = await stage.person({ allergens: ['soy', 'dairy'], budget: 50 });
    const nothing = await strict.free('show me noodles', find({ dish: 'noodles' }), { text: 'No noodles.' });
    assert.match(nothing.reply, /Nothing (?:else|like it) .*fits/);
    assert.equal(nothing.options, undefined);
    // Real differences in price and time.
    const near = await stage.person();
    assert.match((await near.say('chicken biryani under 200', find({ dish: 'chicken biryani', max_price: 200 }))).reply, /Chicken Biryani \(Small\)[^\n]*₹210, ₹10 (?:over|more)/);
    const late = await stage.person();
    assert.match((await late.say('chicken biryani within 45 minutes', find({ dish: 'chicken biryani', max_eta_minutes: 45 }))).reply, /about \d+ minutes, \d+ more than/);
    const chat = await stage.person();
    assert.equal((await chat.say('what is the weather', { text: 'Sorry, I can only help with food.' })).kind, 'answer', 'other subjects are not looked up');
  });

  await t.test('the city the profile already has costs no extra model call', async () => {
    const user = await stage.person({ diet: 'jain' });
    assert.equal((await user.say('show me jain food', find({ city: 'Pune' }))).usage.model_calls, 1);
    assert.match((await user.say('show me dal bowl in Delhi', find({ city: 'Delhi', dish: 'dal bowl' }), { text: 'I cannot order in Delhi.' })).reply, /only order in Pune/);
  });

  await t.test('a refused call with empty fields is read, once, and a broken one is asked for again', async () => {
    const user = await stage.person({ diet: 'jain' });
    const call = { name: 'search_restaurants', arguments: { diet: 'jain', exclude_dish: null, exclude_dishes: null } };
    const read = await user.say('show me jain food', { refused: { failed_generation: JSON.stringify(call) } });
    assert.deepEqual([read.kind, read.usage.model_calls], ['options', 1]);
    for (const failed_generation of [undefined, 'search(', { reason: 'not valid', attempted_arguments: '{}' }, JSON.stringify({ name: 'place_order', arguments: {} }), JSON.stringify({ ...call, arguments: { max_price: 'cheap' } })])
      assert.equal((await user.say('show me jain food again', { refused: { failed_generation } }, find({ diet: 'jain' }))).usage.model_calls, 2);
    const lost = await user.say('show me jain dinner', new TypeError('fetch failed'), new TypeError('fetch failed'));
    // Without the model the code reads this plain wish, says so and keeps the diet (8E.3A).
    assert.deepEqual([lost.kind, lost.usage.unaided, lost.options.every(d => d.jain_friendly)], ['options', true, true]);
    assert.match(lost.reply, /comes straight from the menus/);
    const fresh = await stage.person();
    assert.match((await fresh.say('show me dosas', new TypeError('fetch failed'), new TypeError('fetch failed'))).reply, /could not find “dosa” on any menu in Pune/);
    assert.deepEqual([await user.orders(), (await user.cart()).items], [0, []]);
  });
});
