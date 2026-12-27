// Giving one portion of the cart for other food, and what a turn asks of a provider whose tokens run out. Taken from the owner's own test with the
// genuine model on 27 December: its fifth message offered an addition, and three of its six requests were refused.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { untilRoom } from '../server/genie/controller.ts';
import { exchangeOf, wishFor } from '../server/genie/exchange.ts';
import { find, names, stageFor, use } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const place = (id, name, cuisine, extra = {}) => ({ id, name, city: 'Pune', cuisine, rating: 4.5, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2, ...extra });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.2, prep_minutes: 15, ...extra });
const small = { restaurants: [place('R651', 'Dosa Point', 'South Indian'), place('R652', 'Wok Box', 'Chinese')],
  dishes: [food('D6501', 'R651', 'Masala Dosa', 180), food('D6502', 'R651', 'Mysore Masala Dosa', 180, { spice_level: 5, rating: 4.9 }), food('D6503', 'R651', 'Idli Sambar', 170), food('D6504', 'R651', 'Medu Vada', 175, { spice_level: 4, rating: 4.8 }),
    food('D6505', 'R651', 'Rava Upma', 180, { allergens: ['peanut'], rating: 4.9 }), food('D6506', 'R651', 'Chicken Biryani', 260, { veg_type: 'nonveg' }), food('D6511', 'R652', 'Veg Hakka Noodles', 150)] };

test('which dish leaves, how many of it and for what', () => {
  const dosa = { dish_id: 'A', name: 'Masala Dosa (Special)', quantity: 2 }, other = { dish_id: 'B', name: 'Mysore Masala Dosa', quantity: 1 }, idli = { dish_id: 'C', name: 'Idli Sambar', quantity: 3 };
  const read = (message, items = [dosa]) => { const x = exchangeOf(message, items, 'A'); return x && [x.lines.map(l => l.dish_id).join(), x.count, x.want]; };
  assert.deepEqual(read('Replace one of the dosas with something equally affordable but different.'), ['A', 1, 'something equally affordable but different']);
  for (const words of ['swap 1 dosa for idli', 'Please exchange one masala dosa for idli', 'idli instead of one dosa', 'ek dosa ki jagah idli', 'ek dosa hata ke idli', 'replace one of them with idli', 'replace a dosa with idli'])
    assert.deepEqual(read(words), ['A', 1, 'idli'], words);
  for (const words of ['replace both dosas with idli', 'replace the dosas with idli', 'dono dosa ki jagah idli', 'replace 2 dosas with idli']) assert.deepEqual(read(words)?.slice(0, 2), ['A', 2], words);
  assert.deepEqual(read('replace the dosa with idli'), ['A', undefined, 'idli'], 'one or both is not said');
  assert.deepEqual(read('replace 5 dosas with idli'), ['A', undefined, 'idli'], 'more than there are');
  assert.deepEqual(read('replace one of the dosas with vada', [dosa, other, idli]), ['A,B', 1, 'vada']);
  assert.deepEqual(read('replace one mysore masala dosa with vada', [dosa, other]), ['B', 1, 'vada']);
  assert.deepEqual(read('replace one masala dosa with vada', [dosa, other])?.slice(0, 2), ['A', 1], 'a name written in full');
  for (const words of ['change the dosa to 3', 'replace one pizza with idli', 'add one more dosa', 'show me something different', 'replace it with something cheaper', 'remove one dosa', 'one dosa and one idli']) assert.equal(read(words), undefined, words);
  assert.deepEqual([wishFor('something equally affordable but different'), wishFor('something cheaper'), wishFor('something less spicy'), wishFor('something at the same price'), wishFor('something else'), wishFor('')],
    [{ price: 'same' }, { price: 'less' }, { heat: 'less' }, { price: 'same' }, {}, {}]);
  assert.equal(wishFor('something my grandmother makes'), undefined, 'the rest is for a model');
});

test('a request that cannot fit is known before it is sent', () => {
  // The recorded headers: 2,615 of 8,000 tokens were left before a request of 2,886, and 89 before one of about 3,270.
  const pace = (left, ratio = 4) => ({ left, most: 8000, at: 0, ratio });
  const first = untilRoom(pace(2615), 2886 * 4, 27), second = untilRoom(pace(89), 3270 * 4, 28);
  assert.ok(first > 4000 && first < 6500, String(first));
  assert.ok(second > 25_000, String(second));
  assert.equal(untilRoom(pace(5159), 2700 * 4, 0), 0);
  assert.equal(untilRoom(pace(89), 2886 * 4, 60_000), 0, 'a minute later everything is there again');
  assert.equal(untilRoom(undefined, 99_999), 0, 'nothing is held back for a provider that says nothing');
  assert.equal(untilRoom({ left: 8000, most: 8000, at: 0 }, 9_999_999, 0), 0, 'larger than the whole allowance is for the provider to refuse');
});

test('one portion is exchanged over the real app', { skip: !url }, async t => {
  const stage = await stageFor(url, small, 'exchange');
  t.after(() => stage.close());
  const lines = async user => (await user.cart()).items.map(i => [i.dish_id, i.quantity]).sort();
  /** Two mild dosas in the cart, chosen under the limits of the owner's own conversation. */
  const ready = async (profile = {}) => {
    const user = await stage.person({ budget: 1000, ...profile });
    await user.say('a mild vegetarian dosa under 300, no peanuts', find({ dish: 'dosa', max_spice: 2 }));
    await user.say('add two of these');
    const cart = await user.cart();
    if (!cart.items.length) await user.say('for one dish');
    assert.deepEqual(await lines(user), [['D6501', 2]]);
    return user;
  };
  const asks = 'Replace one of the dosas with something equally affordable but different.';

  await t.test('the offer names both dishes and numbers, keeps every limit and the mild taste, and changes nothing', async () => {
    const user = await ready(), body = await user.say(asks);
    assert.deepEqual(names(body), ['Idli Sambar'], 'no peanut, no meat, not dearer, not hotter than what was asked for');
    assert.match(body.reply, /Shall I replace 1 × Masala Dosa with 1 × Idli Sambar \(₹170\)\? The other 1 × Masala Dosa stays\. Nothing has changed yet\./);
    assert.doesNotMatch(body.reply, /add it/i);
    assert.deepEqual([body.exchange, body.usage.model_calls], [{ dish_id: 'D6501', name: 'Masala Dosa', quantity: 1, left: 1 }, 0]);
    assert.deepEqual(await lines(user), [['D6501', 2]]);
    const done = await user.say('yes');
    assert.deepEqual([done.kind, done.awaiting_approval, await lines(user)], ['cart', false, [['D6501', 1], ['D6503', 1]]], done.reply);
    assert.deepEqual(done.trace.filter(x => x.tool === 'add_to_cart').map(x => [x.args.operation, x.args.quantity]), [['swap', 1]], 'one change, so never half of it');
    assert.equal(done.cart.total, 350);
  });

  await t.test('a no leaves the cart alone, and later words are not taken for the old offer', async () => {
    const user = await ready();
    await user.say(asks);
    await user.say('no');
    assert.deepEqual(await lines(user), [['D6501', 2]]);
  });

  await t.test('other words for the taste count, and a closer look stays an exchange', async () => {
    const user = await ready();
    const hot = await user.say('replace one dosa with something spicier');
    assert.deepEqual(names(hot).sort(), ['Medu Vada'], hot.reply);
    const less = await user.say('cheaper');
    assert.deepEqual([names(less), less.exchange?.quantity, less.exchange?.left], [['Medu Vada'], 1, 1], less.reply);
    assert.match(less.reply, /Shall I replace 1 × Masala Dosa with 1 × Medu Vada/);
    assert.deepEqual(await lines(user), [['D6501', 2]]);
  });

  await t.test('one or both is asked, and so is which of two dosas', async () => {
    const user = await ready(), body = await user.say('replace the dosa with something different');
    assert.deepEqual([body.asks, await lines(user)], ['exchange', [['D6501', 2]]]);
    assert.match(body.reply, /You have 2 × Masala Dosa\. Shall I replace one or both\?/);
    const one = await user.say('just one');
    assert.deepEqual([one.exchange.quantity, one.exchange.left], [1, 1], one.reply);
    const again = await user.say('replace the dosa with something different');
    assert.equal(again.asks, 'exchange');
    const both = await user.say('both');
    assert.deepEqual([both.exchange.quantity, both.exchange.left], [2, 0], both.reply);
    const two = await stage.person({ budget: 1000 });
    // Added on another page, so the conversation has not seen them.
    for (const dish_id of ['D6501', 'D6502']) assert.equal((await fetch(stage.base + '/api/cart/items', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + two.token }, body: JSON.stringify({ dish_id, quantity: 1 }) })).status, 200);
    const which = await two.say('replace one of the dosas with idli');
    assert.deepEqual([which.asks, which.cart.items.length], ['exchange', 2], which.reply);
    const picked = await two.say('the second one');
    assert.deepEqual([picked.exchange?.dish_id, picked.exchange?.left], [which.cart.items[1].dish_id, 0], picked.reply);
    await two.say('yes');
    assert.deepEqual(await lines(two), [[which.cart.items[0].dish_id, 1], ['D6503', 1]].sort());
  });

  await t.test('a named dish comes from the same kitchen, or the reply says that it cannot', async () => {
    const user = await ready(), idli = await user.say('swap one dosa for idli');
    assert.deepEqual([names(idli), idli.exchange?.left], [['Idli Sambar'], 1], idli.reply);
    const none = await user.say('replace one dosa with noodles');
    assert.equal(none.kind, 'refusal');
    assert.match(none.reply, /Dosa Point has no noodles within your limits, and one order comes from one kitchen\. Masala Dosa stays as it is\./i);
    assert.deepEqual(await lines(user), [['D6501', 2]]);
  });

  const odd = 'replace one of the dosas with something my grandmother makes';
  await t.test('a model can neither add beside the dosa, nor take both, nor change it in two steps', async () => {
    for (const [how, ...script] of [
      ['a search for more dosas', find({ dish: 'dosa', exclude_dishes: ['D6501'] })],
      ['an addition', find({ dish: 'idli' })],
      ['a swap of everything', use('get_menu', { restaurant_id: 'R651' }), use('add_to_cart', { operation: 'swap', dish_id: 'D6501', replacement_dish_id: 'D6503' })]]) {
      const user = await ready(), body = await user.free(odd, ...script), cart = await lines(user);
      if (body.kind === 'cart') assert.deepEqual(cart, [['D6501', 1], ['D6503', 1]], how);
      else { assert.deepEqual(cart, [['D6501', 2]], how); assert.deepEqual([body.exchange?.quantity, body.exchange?.left], [1, 1], `${how}: ${body.reply}`); assert.doesNotMatch(body.reply, /Shall I add it/); }
      if (body.exchange) assert.ok(body.options.every(d => d.spice <= 2), `${how}: the mild taste was kept: ${names(body)}`);
    }
  });

  await t.test('the count of tokens says what is known and what is not', async () => {
  const user = await stage.person(), refused = new Response(null, { status: 429, headers: { 'retry-after': '0.05', 'x-ratelimit-limit-tokens': '8000000', 'x-ratelimit-remaining-tokens': '0' } });
  const body = await user.say('is that a good idea?', refused, { text: 'Tell me what you would like to eat.' });
  assert.deepEqual([body.usage.input, body.usage.output, body.usage.known, body.usage.uncounted, body.usage.failures], [null, null, { input: 10, output: 5 }, 1, ['http_429']]);
  const second = await user.say('is that a good idea?', new Response(null, { status: 429, headers: { 'retry-after': '0.05' } }), new Response(null, { status: 429, headers: { 'retry-after': '0.05' } }));
  assert.equal(second.usage.model_calls, 2, 'a second refusal ends the asking');
  });

  await t.test('a refusing provider: nothing is sent that cannot fit, and the exchange is still offered', async () => {
    const answer = (calls, left, most = 8000) => new Response(JSON.stringify({ choices: [{ message: { content: null, tool_calls: calls.map(([name, args], i) => ({ id: 'c' + i, type: 'function', function: { name, arguments: JSON.stringify(args) } })) } }], usage: { prompt_tokens: 2506, completion_tokens: 140 } }),
      { headers: { 'content-type': 'application/json', 'x-ratelimit-limit-tokens': String(most), 'x-ratelimit-remaining-tokens': String(left) } });
    const user = await ready(), before = stage.sent.length, start = Date.now();
    const body = await user.say(odd, answer([['view_cart', {}]], 89));
    assert.equal(stage.sent.length - before, 1, 'the second request had no room and stayed here');
    assert.ok(Date.now() - start < 3000, 'and nobody waited for it');
    assert.deepEqual([body.usage.model_calls, body.usage.failures, body.usage.held, body.usage.known], [1, [], 1, { input: 2506, output: 140 }]);
    assert.deepEqual(await lines(user), [['D6501', 2]]);
    assert.doesNotMatch(body.reply, /Shall I add it/);
  });
});
