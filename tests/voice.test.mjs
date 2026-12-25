import assert from 'node:assert/strict';
import test from 'node:test';
import { find, names, stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const shop = (id, name, cuisine) => ({ id, name, city: 'Pune', lat: 18.5204, lng: 73.8567, description: 'Good food', rating: 4.4, cuisine, is_open: true, open_hours: 'Always', price_band: 1 });
const food = (id, restaurant_id, name, price) => ({ id, restaurant_id, name, price, veg_type: 'veg', jain_friendly: false, spice_level: 2, allergens: [], prep_minutes: 10, rating: 4.4 });
const source = { restaurants: [shop('R701', 'South Hut', 'South Indian'), shop('R702', 'Wok One', 'Chinese')], dishes: [food('D7001', 'R701', 'Masala Dosa', 120), food('D7002', 'R702', 'Hakka Noodles', 150), food('D7003', 'R702', 'Gold Noodles', 1100)] };

test('speech that was not heard clearly never agrees to anything', { skip: !url }, async t => {
  const stage = await stageFor(url, source, 'voice');
  t.after(() => stage.close());
  const ready = async (dish = 'masala dosa', name = 'Masala Dosa', profile) => {
    const user = await stage.person(profile);
    assert.ok(names(await user.say(dish, find({ dish }))).includes(name));
    await user.say('add the first one');
    return user;
  };

  await t.test('an unclear yes orders nothing in any wording, and a clear one still does', async () => {
    const user = await ready();
    const first = await user.say('order it');
    for (const yes of ['yes', 'haan', 'haan kar do', 'confirm', 'yes please', 'theek hai', 'ok', 'place the order']) {
      const body = await user.mumble(yes);
      assert.deepEqual([body.kind, body.awaiting_approval, body.approval.expires_at, await user.orders()], ['preview', true, first.approval.expires_at, 0], yes);
    }
    const placed = await user.say('yes');
    assert.deepEqual([placed.kind, await user.orders()], ['order', 1]);
  });

  await t.test('neither of the two approvals above 2,000 rupees can be mumbled', async () => {
    const user = await ready('gold noodles', 'Gold Noodles', { budget: 5000 });
    await user.say('make it two');
    await user.say('order it');
    assert.equal((await user.mumble('yes')).approval.stage, 1);
    assert.equal((await user.say('yes')).approval.stage, 2);
    assert.equal((await user.mumble('yes')).approval.stage, 2);
    assert.equal(await user.orders(), 0);
    assert.equal((await user.say('yes')).kind, 'order');
  });

  await t.test('it does not empty a cart for another kitchen, and the question stays open', async () => {
    const user = await ready();
    await user.say('hakka noodles', find({ dish: 'hakka noodles' }));
    const asked = await user.say('add the first one');
    assert.equal(asked.asks, 'replace');
    for (const yes of ['yes', 'replace it']) {
      const body = await user.mumble(yes);
      assert.deepEqual([body.kind, body.asks, body.cart.items.map(i => i.dish_id)], ['question', 'replace', ['D7001']], yes);
      assert.match(body.reply, /not heard clearly/);
    }
    assert.deepEqual((await user.say('yes')).cart.items.map(i => i.dish_id), ['D7002']);
  });

  await t.test('it does not cancel an order at once', async () => {
    const user = await ready();
    await user.say('order it');
    await user.say('yes');
    const body = await user.mumble('cancel my order');
    assert.deepEqual([body.asks, (await user.read('orders')).orders[0].status], ['cancel', 'PLACED']);
    await user.mumble('yes');
    assert.equal((await user.read('orders')).orders[0].status, 'PLACED');
    assert.equal((await user.say('yes')).kind, 'cancelled');
  });

  await t.test('a yes with a full cart and nothing waiting opens nothing', async () => {
    const user = await ready();
    assert.deepEqual([(await user.mumble('yes')).awaiting_approval, await user.orders()], [false, 0]);
  });

  await t.test('unclear words still find food, and every limit in them holds', async () => {
    const user = await stage.person();
    assert.deepEqual(names(await user.mumble('noodles under 200', find({ dish: 'noodles' }))), ['Hakka Noodles']);
    assert.match((await user.mumble('haan')).reply, /saaf nahi aayi|not heard clearly/);
  });

  await t.test('the field is a plain true or absent', async () => {
    const user = await stage.person();
    for (const unsure of [false, 'yes', 1, null]) {
      const res = await fetch(stage.base + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify({ turn_id: crypto.randomUUID(), message: 'yes', unsure }) });
      assert.equal(res.status, 400, String(unsure));
    }
  });
});
