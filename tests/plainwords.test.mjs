// The words of ordinary orders that the audit of 25 December found misread (8E.3A): numbers of a list, "order kar do", what an amount limits
// and what a person may not eat. Each rule is tried with several wordings that are not in its code as whole phrases.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avoided } from '../server/genie/allergies.ts';
import { acknowledges, isApproval } from '../server/genie/consent.ts';
import { commandsOrder, limitScope, read } from '../server/genie/understand.ts';
import { find, searched, stageFor, use } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;

test('a number of the list is a place, and a number of plates is a quantity', () => {
  const said = message => { const { pick, quantity, verb } = read(message); return [pick, quantity, verb]; };
  for (const [message, ...expected] of [
    ['add number 2', 2, undefined, 'add'], ['option 2', 2, undefined, undefined], ['Add option two please', 2, undefined, 'add'], ['add #3', 3, undefined, 'add'], ['no. 3', 3, undefined, undefined],
    ['2 number wala add karo', 2, undefined, 'add'], ['number do wala', 2, undefined, undefined], ['3 wala daal do', 3, undefined, 'add'], ['item 2 add karo', 2, undefined, 'add'], ['dish 4 chahiye', 4, undefined, 'add'],
    ['the second one', 2, undefined, undefined], ['dusra wala', 2, undefined, undefined], ['add 2 plates of number 3', 3, 2, 'add'], ['add two of number 1', 1, 2, 'add'], ['remove number 2', 2, undefined, 'remove'],
    ['make it two', undefined, 2, 'set'], ['two plates', undefined, 2, undefined], ['add 2', undefined, 2, 'add'], ['change number to 2', undefined, 2, 'change'], ['make the number 3', undefined, 3, 'set']])
    assert.deepEqual(said(message), expected, message);
  // Two places at once are more than one change, which code does not guess at.
  assert.equal(read('add number 2 and number 3').whole, false);
});

test('a request to order is no answer about a limit', () => {
  for (const command of ['order kar do', 'order it', 'please order this', 'order now', 'ab order karo', 'place the order', 'place my order', 'isko mangwa do', 'checkout'])
    assert.deepEqual([limitScope(command, true), commandsOrder(command)], [undefined, true], command);
  for (const [reply, scope] of [['the order', 'order'], ['order', 'order'], ['whole order', 'order'], ['poore order ki', 'order'], ['order ke liye', 'order'], ['combined', 'order'], ['the whole cart', 'order'],
    ['one dish', 'dish'], ['ek dish ki', 'dish'], ['each', 'dish'], ['just one', 'dish'], ['har plate', 'dish'], ['single plate', 'dish']]) assert.equal(limitScope(reply, true), scope, reply);
});

test('"go for it" is friendly and never approves an order', () => {
  for (const message of ['go for it', 'yes go for it', 'lets go', 'works for me', 'that works']) assert.deepEqual([acknowledges(message), isApproval(message)], [true, false], message);
});

test('what a person may not eat is read in many wordings, and what only sounds like it is not', () => {
  const has = message => avoided(message).allergens.sort().join();
  for (const [allergen, ...messages] of [
    ['dairy', "I can't have dairy", 'cannot have milk', 'I am unable to digest milk products', 'mujhe doodh nahi chalta', 'doodh se problem hai', 'no milk please', 'lactose intolerant', 'milk makes me sick', 'keep dairy out', 'मुझे दूध से एलर्जी है',
      'allergic to cheese', 'paneer se allergy hai', "I can't eat ghee or butter", 'I must not have curd', 'cream does not suit me', 'main paneer nahi khata', 'dahi se parhez hai'],
    ['egg', "I don't eat eggs", 'main anda nahi khata', 'never eat egg', 'anything except eggs', 'ande wala mat dikhana', 'अंडा नहीं'],
    ['peanut', "I don't want peanuts", 'moongfali se parhez hai', 'peanut butter allergy', 'butter chicken without peanuts'], ['gluten', 'I am celiac', 'stay away from gluten', 'wheat mat dena'],
    ['peanut,tree_nut', 'my son cannot eat nuts', 'nuts are dangerous for me'], ['shellfish', 'I must not eat shellfish', 'jhinga nahi khate']]) for (const message of messages) assert.equal(has(message), allergen, message);
  for (const message of ['show me paneer dishes', 'I eat eggs', "I don't have any allergies", 'I am not allergic to peanuts', "why can't I have milk?", 'no butter chicken', "don't remove the paneer", 'doodh se koi dikkat nahi hai', 'paneer nahi chahiye', 'no, egg fried rice', "you don't have eggs?"])
    assert.equal(has(message), '', message);
});

test('an allergy that no menu records is named, and an unwanted food is left out by its name', () => {
  const said = message => { const { untracked, leave } = avoided(message); return [untracked.join(), leave.join()]; };
  for (const [message, untracked, leave] of [['allergic to sesame', 'sesame', 'sesame'], ['I am allergic to strawberries', 'strawberries', 'strawberries'], ['allergic to red meat', 'red meat', 'red meat'], ["I can't have mushrooms", 'mushroom', 'mushroom'],
    ['no onion no garlic', '', 'onion,garlic'], ['something without paneer', '', 'paneer'], ['paneer nahi chahiye', '', 'paneer'], ['I am allergic to peanuts', '', '']]) assert.deepEqual(said(message), [untracked, leave], message);
  // "Take the paneer out" is about the dish in the cart, when there is one.
  assert.deepEqual([avoided('paneer hata do').leave, avoided('paneer hata do', ['Kadai Paneer']).leave], [['paneer'], []]);
});

const place = (id, name, cuisine) => ({ id, name, city: 'Pune', cuisine, rating: 4.4, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2 });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.2, prep_minutes: 15, ...extra });
const menu = { restaurants: [place('R701', 'Lake Kitchen', 'North Indian'), place('R702', 'Hill Kitchen', 'South Indian'), place('R703', 'River Kitchen', 'Chinese')],
  dishes: [food('D7001', 'R701', 'Kadai Paneer', 140, { allergens: ['dairy'], spice_level: 4 }), food('D7002', 'R701', 'Aloo Paratha', 90, { allergens: ['gluten'], rating: 4.0 }),
    food('D7003', 'R702', 'Masala Dosa', 120, { spice_level: 3, rating: 4.4 }), food('D7004', 'R703', 'Schezwan Fried Rice', 138, { spice_level: 4, allergens: ['soy'], rating: 4.3 }), food('D7005', 'R703', 'Kung Pao Chicken', 260, { spice_level: 4, veg_type: 'nonveg', allergens: ['peanut'] }),
    food('D7006', 'R702', 'Lemon Rice', 80, { rating: 3.9 })] };

test('the same words in a conversation', { skip: !url }, async t => {
  const stage = await stageFor(url, menu, 'plainwords');
  t.after(() => stage.close());
  const held = async user => (await user.cart()).items.map(i => [i.dish_id, i.quantity]);
  const list = async (user, message = 'something spicy') => (await user.say(message, find({ min_spice: 3 }))).options.map(d => d.id);

  await t.test('a number picks that dish once, and "make it two" then sets the quantity', async () => {
    for (const second of ['add number 2', 'option 2', '2 number wala add karo', 'the second one']) {
      const user = await stage.person(), ids = await list(user);
      await user.say(second);
      assert.deepEqual(await held(user), [[ids[1], 1]], second);
      await user.say('make it two');
      assert.deepEqual(await held(user), [[ids[1], 2]], second);
    }
  });
  await t.test('a quantity before the dish is kept while the dish is asked for, once', async () => {
    const user = await stage.person(), ids = await list(user);
    const which = await user.say('add it');
    assert.equal(which.asks, 'which');
    const kept = await user.say('make it two');
    assert.match(kept.reply, /^2 of which dish\?/);
    await user.say('number 1');
    assert.deepEqual(await held(user), [[ids[0], 2]]);
  });
  await t.test('an amount for looking is not called a limit of each dish before that is known, and all three answers work', async () => {
    const start = async () => { const user = await stage.person({ budget: 900 }); const first = await user.say('something spicy under 300', find({ min_spice: 3, max_price: 300 }));
      assert.match(first.reply, /Checked: under ₹300\./); assert.doesNotMatch(first.reply, /₹300 each/);
      await user.say('number 1'); const question = await user.say('make it three'); assert.equal(question.asks, 'scope', question.reply); return user; };
    const dish = await start();
    assert.match((await dish.say('one dish')).reply, /under ₹300 for each dish/);
    assert.equal((await held(dish))[0][1], 3);
    const order = await start();
    await order.say('the whole order');
    assert.equal((await held(order))[0][1], 1);
    const command = await start(), preview = await command.say('order kar do');
    assert.deepEqual([preview.kind, preview.awaiting_approval, preview.cart.items[0].quantity], ['preview', true, 1]);
    assert.equal((await command.orders()), 0, 'a preview orders nothing');
    const share = await start(), three = await share.say('per person for 3 people');
    assert.match(three.reply, /₹300 for each of 3 people, so ₹900 for the whole order/);
    assert.equal((await held(share))[0][1], 3);
  });
  await t.test('"go for it" keeps the preview and asks for a clear yes', async () => {
    const user = await stage.person();
    await list(user);
    await user.say('number 1');
    await user.say('order');
    const again = await user.say('go for it');
    assert.deepEqual([again.awaiting_approval, await user.orders()], [true, 0]);
    assert.equal((await user.say('yes')).kind, 'order');
  });
  await t.test('a food made of a declared allergen is enforced as that allergen, and the reply says so', async () => {
    const user = await stage.person();
    const reply = await user.say('I am allergic to cheese, show me something', find());
    assert.match(reply.reply, /Menus list dairy and not cheese, so I leave out every dish that lists dairy/);
    assert.ok(reply.options.length && reply.options.every(d => !d.allergens.includes('dairy')));
    assert.deepEqual((await user.cart()).order_limits.allergens, ['dairy']);
    // It holds for the rest of the order, also when the model asks for that dish.
    const later = await user.say('kadai paneer please', find({ dish: 'kadai paneer' }));
    assert.ok(!(later.options ?? []).some(d => d.id === 'D7001'), later.reply);
  });
  await t.test('an allergy no menu records is said at once, again at the preview, and kept out by name', async () => {
    const user = await stage.person();
    const reply = await user.say('I am allergic to potato, show me north indian food', find({ cuisine: 'north indian' }));
    assert.match(reply.reply, /I cannot check for potato, because menus here do not record it/);
    assert.match(searched(reply).exclude_dish, /aloo/);
    assert.ok(!(reply.options ?? []).some(d => d.id === 'D7002'));
    const other = await stage.person();
    await other.say('show me aloo paratha', find({ dish: 'aloo paratha' }));
    const refused = await other.say('I am allergic to potato, add the aloo paratha', use('add_to_cart', { operation: 'add', dish_id: 'D7002' }));
    assert.match(refused.reply, /has potato in its name, which you asked to avoid/);
    assert.deepEqual(await held(other), []);
    await other.say('show me dosa', find({ dish: 'dosa' }));
    await other.say('add number 1');
    assert.match((await other.say('order')).reply, /I cannot check for potato/);
  });
  await t.test('a wish without a food holds until the person asks for that food again', async () => {
    const user = await stage.person();
    const without = await user.say('something spicy without paneer', find({ min_spice: 3 }));
    assert.match(without.reply, /I leave out dishes with paneer in the name/);
    assert.ok(!without.options.some(d => /paneer/i.test(d.name)));
    const again = await user.say('show me paneer', find({ dish: 'paneer' }));
    assert.deepEqual(again.options.map(d => d.id), ['D7001']);
  });
});
