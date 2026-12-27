// What a message does in a conversation (9D): a yes to a shown dish, plates that are remembered, another list, a comparison, a look at one
// dish, talk that is no search, and several orders at once. The app of this file has no provider.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { affirms, asksAbout, platesOf, talkOf, wantsOthers, weighs } from '../server/genie/dialogue.ts';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;

test('talk is told from a wish for food', () => {
  for (const [kind, ...all] of [['greeting', 'hello', 'namaste ji'], ['thanks', 'thanks a lot'], ['identity', 'who are you', 'tum kaun ho', 'are you a robot or a human'], ['capability', 'what can you do', 'tum kya kar sakte ho'],
    ['recipe', 'how do I cook biryani', 'dosa kaise banate hain'], ['coupon', 'any promo code'], ['refund', 'i want a refund'], ['contact', 'delivery wale ka number do']]) for (const message of all) assert.equal(talkOf(message, false), kind, message);
  for (const message of ['2 number wala add karo', 'number 2 wala', 'hello, show me biryani', 'thanks, now add the first', 'make it two', 'yes', 'change my order', 'order kar do']) assert.equal(talkOf(message, /biryani/.test(message)), undefined, message);
});
test('a yes adds, and is never a yes to an order or to its opposite', () => {
  for (const message of ['han bhai add kar de', 'sure, put it in my cart', 'theek hai daal do']) assert.equal(affirms(message)?.add, true, message);
  assert.deepEqual(affirms('yes add 3 of them')?.quantity ?? 3, 3);
  for (const message of ['yes, place the order', "no, don't add it", 'haan order kar do', 'nahi mat daalo', 'yes but something cheaper please']) assert.equal(affirms(message), undefined, message);
});
test('plates are counted, and other numbers are not', () => {
  for (const [message, foods, n] of [['do plate biryani order kar de', ['biryani'], 2], ['get me three plates of dosa', ['dosa'], 3], ['biryani order kar do', ['biryani'], undefined], ['dosa under 200', ['dosa'], undefined], ['biryani for 4 people', ['biryani'], undefined], ['show 3 dosa options', ['dosa'], undefined]])
    assert.equal(platesOf(message, foods), n, message);
  assert.equal(wantsOthers('show me something else'), true); assert.equal(wantsOthers('order the same again'), false); assert.equal(wantsOthers('a warm dinner for a quiet day again'), false);
  assert.equal(asksAbout('tell me about the second one'), true); assert.equal(weighs('which of these is better'), true); assert.equal(weighs('add the second one'), false);
});

const place = (id, name, cuisine, rating) => ({ id, name, city: 'Pune', cuisine, rating, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2 });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.2, prep_minutes: 15, ...extra });
const menu = { restaurants: [place('R901', 'Lake Kitchen', 'North Indian', 4.6), place('R902', 'Hill Kitchen', 'South Indian', 4.2), place('R903', 'River Kitchen', 'Chinese', 3.9)],
  dishes: [food('D9001', 'R901', 'Kadai Paneer', 240, { spice_level: 4 }), food('D9002', 'R901', 'Dal Makhani', 180, { spice_level: 1 }), food('D9003', 'R902', 'Masala Dosa', 120, { rating: 4.4 }), food('D9004', 'R903', 'Veg Hakka Noodles', 200),
    food('D9005', 'R902', 'Veg Hakka Noodles', 150, { spice_level: 1 }), food('D9006', 'R901', 'Chilli Paneer', 210, { spice_level: 5 })] };

test('conversations without a model', { skip: !url }, async t => {
  const stage = await stageFor(url, menu, 'dialogue', undefined, { AI_PROVIDER: '', GROQ_API_KEY: '' });
  t.after(() => stage.close());
  const held = async user => (await user.cart()).items.map(i => [i.dish_id, i.quantity]);
  const person = () => stage.person({ budget: 1500 });

  await t.test('two plates stay two until one of the dishes is chosen, and a new wish forgets them', async () => {
    const user = await person(), list = await user.say('do plate noodles order kar de');
    assert.equal(list.options.length, 2, list.reply);
    assert.deepEqual(await held(user), [], 'nothing is added while there are two to choose from');
    await user.say('the second one');
    assert.deepEqual(await held(user), [[list.options[1].id, 2]]);
    const other = await person();
    await other.say('two plates of noodles please');
    const dosa = await other.say('show me dosa');
    await other.say('add the first one');
    assert.deepEqual(await held(other), [[dosa.options[0].id, 1]]);
  });
  await t.test('a yes adds the one dish on the screen, asks which of several, and never orders', async () => {
    const user = await person(), one = await user.say('dosa dikhao');
    assert.equal(one.options.length, 1);
    await user.say('han bhai add kar de');
    assert.deepEqual([await held(user), await user.orders()], [[['D9003', 1]], 0]);
    const many = await person();
    await many.say('show me noodles');
    const which = await many.say('haan add kar do');
    assert.deepEqual([which.asks, await held(many)], ['which', []]);
    const nothing = await (await person()).say('yes add it');
    assert.equal(nothing.options, undefined);
  });
  await t.test('a look at one dish changes nothing, and the yes after it means that dish', async () => {
    const user = await person(), list = await user.say('show me noodles');
    const about = await user.say('tell me about the second one');
    assert.match(about.reply, new RegExp(list.options[1].restaurant));
    assert.deepEqual(await held(user), []);
    await user.say('yes add it');
    assert.deepEqual(await held(user), [[list.options[1].id, 1]]);
  });
  await t.test('"something else" shows other dishes and "cheaper" says cheaper than what', async () => {
    const user = await person(), first = await user.say('surprise me'), next = await user.say('show me something else');
    if (next.options) assert.ok(!next.options.some(d => first.options.some(o => o.id === d.id)));
    assert.doesNotMatch(next.reply, /delivered|past order/i);
    const again = await person(), before = await again.say('show me paneer'), cheap = await again.say('cheaper');
    assert.ok(cheap.options?.every(d => d.price < Math.max(...before.options.map(o => o.price))) ?? /cheaper/.test(cheap.reply), cheap.reply);
  });
  await t.test('a comparison names both sides', async () => {
    const user = await person();
    const body = await user.say('compare noodles');
    assert.equal(body.options.length, 2, body.reply);
    for (const price of ['₹150', '₹200']) assert.ok(body.reply.includes(price), body.reply);
  });
  await t.test('talk and unknown words look nothing up', async () => {
    for (const message of ['who are you', 'what can you do', 'how do I cook biryani', 'blarg the fnord']) {
      const body = await (await person()).say(message);
      assert.equal(body.options, undefined, message);
      assert.doesNotMatch(body.reply, /Here is what I found/);
    }
  });
  await t.test('several live orders are each told by their kitchen', async () => {
    const user = await person();
    for (const dish of ['dosa', 'dal makhani']) { await user.say('show me ' + dish); await user.say('add the first one'); await user.say('checkout'); assert.equal((await user.say('yes')).kind, 'order'); }
    const body = await user.say('where is my order');
    assert.equal(body.orders.length, 2);
    for (const kitchen of ['Lake Kitchen', 'Hill Kitchen']) assert.ok(body.reply.includes(kitchen), body.reply);
    assert.equal(new Set(body.orders.map(o => o.order_id)).size, 2);
  });
});
