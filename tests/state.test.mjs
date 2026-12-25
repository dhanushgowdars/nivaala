// Which limit holds where, what a change of city leaves behind, and that nobody sees anything of anybody else. The model is scripted.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lasting } from '../server/genie/restrictions.ts';
import { find, names, stageFor, use } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
// The official dataset is not in the repository, so a fresh clone has none.
const here = existsSync(new URL('../data/twiggy_genie_v1/dishes.json', import.meta.url));
const file = name => JSON.parse(readFileSync(new URL(`../data/twiggy_genie_v1/${name}.json`, import.meta.url)));

test('an amount for a search is told from a limit of the order', () => {
  for (const m of ['dosa under 150', '250 tak kuch dikhao', 'something up to 200', 'meetha kuch, 150 tak']) assert.ok(!lasting(m), m);
  for (const m of ['my budget is 300', 'keep the whole order under 300', '300 total', 'limit 400 kar do', 'mere paas sirf 200 hai', 'I only have ₹250']) assert.ok(lasting(m), m);
});

test('budgets, cities and people', { skip: !url || !here }, async t => {
  const source = { restaurants: file('restaurants'), dishes: file('dishes') };
  const stage = await stageFor(url, source, 'state');
  t.after(() => stage.close());
  const query = (text, values) => stage.database.db.$client.query(text, values).then(r => r.rows);
  const owner = async body => (await query('select user_id from conversations where id = $1', [body.conversation_id]))[0].user_id;
  const move = (id, city) => query('update profiles set city = $2, revision = revision + 1 where user_id = $1', [id, city]);
  const site = async (user, path, body) => (await fetch(`${stage.base}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: body && JSON.stringify(body) })).json();

  await t.test('looking for something cheap leaves the site, the order and a new conversation as they were', async () => {
    const user = await stage.person({ city: 'Delhi', diet: 'veg', budget: 500 });
    const before = (await site(user, 'foods')).total;
    const body = await user.say('Meetha kuch, 150 tak', find({ max_price: 150 }));
    assert.deepEqual([body.looking.max_price, body.cart.order_limits, body.cart.budget], [150, undefined, 500]);
    assert.equal((await site(user, 'foods')).total, before, 'Home and Explore show everything again');
    assert.deepEqual(await query('select budget_paise from profiles where user_id = $1', [await owner(body)]), [{ budget_paise: 50000 }]);
    assert.ok((await user.say('kuch aur dikhao')).options.every(d => d.price <= 150), 'the same conversation keeps it');
    // The newest amount counts, in both directions.
    const wider = await user.say('kuch filling, 250 tak', find({ max_price: 250 }));
    assert.equal(wider.looking.max_price, 250);
    assert.ok(!/limit/.test(wider.reply), wider.reply);
  });

  await t.test('food found under an amount makes it the limit of that order, and it stays until the person moves it', async () => {
    const user = await stage.person({ city: 'Delhi', diet: 'veg', budget: 500 });
    await user.say('something filling up to 200', find({ max_price: 200 }));
    const added = await user.say('add the first one');
    assert.deepEqual([added.cart.items.length, added.cart.order_limits.max_total, added.looking], [1, 200, undefined], added.reply);
    // A larger amount later does not loosen it without a word. The reply says what still holds and how to move it.
    const later = await user.say('250 tak kuch dikhao', find({ max_price: 250 }));
    assert.match(later.reply, /limit abhi ₹200 tak hai.*₹250.*Review budget/);
    assert.ok((later.options ?? []).every(d => d.price <= 200));
    assert.equal((await user.cart()).order_limits.max_total, 200);
    // Too much is refused with every amount, and the cart stays as it is.
    const id = added.cart.items[0].dish_id, total = added.cart.total;
    const refused = await user.free('make it 4', use('add_to_cart', { operation: 'set', dish_id: id, quantity: 4 }));
    assert.deepEqual(refused.over, { total, proposed: total * 4, limit: 200, excess: +(total * 4 - 200).toFixed(2), source: 'order' }, refused.reply);
    assert.match(refused.reply, new RegExp(`Your order stays at ₹${total}`));
    assert.equal((await user.cart()).items[0].quantity, 1);
    // Only the person raises it. The order is checked again under the new limit.
    const raised = await user.say('increase my limit to 450');
    assert.equal((await user.cart()).order_limits.max_total, 450, raised.reply);
    assert.match((await user.say('increase my limit to 900')).reply, /profile budget is ₹500/);
  });

  await t.test('over the saved budget the source is the saved budget', async () => {
    const user = await stage.person({ city: 'Delhi', diet: 'veg', budget: 300 });
    const list = await user.say('show me chole bhature', find({ dish: 'chole bhature' }));
    await user.say('add the first one');
    const over = await user.free('make it 9');
    assert.deepEqual([over.over.source, over.over.limit, over.over.total, (await user.cart()).items[0].quantity], ['saved', 300, list.options[0].price, 1], over.reply);
  });

  await t.test('"under" leaves the amount itself out and "up to" does not', async () => {
    const price = source.dishes.find(d => d.name === 'Chole Bhature' && source.restaurants.some(r => r.id === d.restaurant_id && r.city === 'Delhi' && r.is_open)).price;
    const user = await stage.person({ city: 'Delhi', budget: 500 });
    const upTo = await user.say(`chole bhature up to ${price}`, find({ dish: 'chole bhature', max_price: price }));
    const under = await user.free(`chole bhature under ${price}`, find({ dish: 'chole bhature', max_price: price }));
    assert.deepEqual([upTo.looking.max_price, under.looking.max_price], [price, +(price - .01).toFixed(2)]);
    assert.ok(upTo.options.every(d => d.price <= price) && (under.options ?? []).every(d => d.price < price || under.kind === 'refusal'));
  });

  await t.test('after a change of city nothing of the old one can be picked, compared or confirmed', async () => {
    const user = await stage.person({ city: 'Delhi', diet: 'veg', budget: 500 });
    const old = await user.say('something filling', find({}));
    await user.say('add the first one');
    const preview = await user.say('order it');
    assert.ok(preview.awaiting_approval, preview.reply);
    const lines = (await user.cart()).items.map(i => [i.dish_id, i.quantity]);
    await move(await owner(old), 'Pune');
    const yes = await user.say('yes');
    assert.deepEqual([yes.awaiting_approval, await user.orders(), yes.city], [false, 0, 'Pune'], yes.reply);
    assert.match(yes.reply, /You now order in Pune\. What I showed earlier was for Delhi/);
    assert.deepEqual((await user.cart()).items.map(i => [i.dish_id, i.quantity]), lines, 'the cart is neither emptied nor moved');
    const second = await user.say('add the second one');
    assert.deepEqual([second.kind, (await user.cart()).items.map(i => [i.dish_id, i.quantity])], ['question', lines], second.reply);
    const fresh = await user.say('something filling please', find({}));
    const pune = new Set(source.restaurants.filter(r => r.city === 'Pune').map(r => r.id));
    assert.ok(fresh.options.length && fresh.options.every(d => pune.has(d.restaurant_id)), names(fresh).join());
    assert.doesNotMatch(fresh.reply, /You now order in/, 'said once');
    const { turns } = await user.read('chat/' + old.conversation_id);
    assert.deepEqual([turns[0].city, turns.at(-1).city], ['Delhi', 'Pune'], 'the history stays and says where it was');
  });

  await t.test('an open choice between limits ends with the city it was about', async () => {
    const user = await stage.person({ city: 'Delhi', diet: 'veg', budget: 500 });
    const offered = await user.free('gulab jamun under 60', find({ dish: 'gulab jamun', max_price: 60 }));
    assert.ok(offered.tradeoff, offered.reply);
    await move(await owner(offered), 'Pune');
    const a = await user.say('option a');
    assert.deepEqual([a.options, a.tradeoff], [undefined, undefined], a.reply);
    assert.match(a.reply, /no longer open/);
  });

  await t.test('people who talk at the same time share nothing', async () => {
    const people = await Promise.all([{ city: 'Delhi', diet: 'veg' }, { city: 'Mumbai', diet: 'nonveg' }, { city: 'Pune', diet: 'jain' }, { city: 'Delhi', diet: 'veg' }].map(p => stage.person({ budget: 500, ...p })));
    const fresh = async user => [(await user.read('chat')).conversations, (await user.read('orders')).total, (await user.cart()).items, (await user.cart()).order_limits];
    for (const user of people) assert.deepEqual(await fresh(user), [[], 0, [], undefined], 'everyone starts with nothing');
    const [a, b, c, d] = people;
    const first = await a.free('something filling, my budget is 300, no peanuts', find({ max_price: 300 }), { text: 'Here you go.' });
    await a.say('add the first one');
    for (const other of [b, c, d]) assert.deepEqual(await fresh(other), [[], 0, [], undefined]);
    assert.equal((await fetch(`${stage.base}/api/chat/${first.conversation_id}`, { headers: { authorization: 'Bearer ' + d.token } })).status, 404, 'an id of someone else opens nothing');
    // The same words from someone with the same profile start from nothing: no list, no "first one".
    assert.equal((await d.say('add the first one')).asks, 'craving');
    // Two people change their own carts at once.
    const [x, y] = await Promise.all([a, d].map(u => site(u, 'foods')));
    const own = x.foods.find(f => f.best.restaurant.id !== y.foods[0].best.restaurant.id) ?? x.foods[0];
    await Promise.all([site(d, 'cart/items', { dish_id: y.foods[0].best.dish.id }), site(b, 'cart/items', { dish_id: (await site(b, 'foods')).foods[0].best.dish.id })]);
    assert.ok(own);
    const ids = await Promise.all([a, b, d].map(async u => (await u.cart()).items.map(i => i.dish_id)));
    assert.deepEqual(ids.map(i => i.length), [1, 1, 1]);
    assert.equal(ids[2][0], y.foods[0].best.dish.id);
    assert.deepEqual((await b.cart()).order_limits, undefined);
  });

  await t.test('taste is learned from the own delivered orders only', async () => {
    const [a, b] = [await stage.person({ city: 'Pune' }), await stage.person({ city: 'Pune' })];
    for (let i = 0; i < 2; i++) {
      const list = await a.say('hakka noodles', find({ dish: 'hakka noodles' }));
      await a.say('add the first one');
      await a.say('order it');
      assert.equal((await a.say('yes')).kind, 'order', list.reply);
    }
    const id = (await query('select user_id from orders limit 1'))[0].user_id;
    // Not delivered yet, so nothing is learned.
    assert.match((await a.say('what do you know about me')).reply, /not learned anything/);
    await query("update orders set placed = placed - interval '95 seconds', observed = observed - interval '95 seconds' where user_id = $1", [id]);
    assert.match((await a.say('what do you know about me')).reply, /Noodles/);
    assert.match((await b.say('what do you know about me')).reply, /not learned anything/);
    assert.equal((await b.say('warm food for a rainy day', find({}))).memory, undefined);
  });
});
