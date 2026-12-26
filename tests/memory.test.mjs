// Phase 8C: what Genie learns from delivered orders, what it may do with it, and what it may not.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aboutMemory, derive, favour, signals } from '../server/genie/memory.ts';
import { find, names, stageFor, use } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const order = (cuisine, ...dishes) => ({ cuisine, dishes: dishes.map(([name, spice]) => ({ name, spice })) });

test('a preference needs at least two orders that agree, and counts orders, not plates', () => {
  assert.deepEqual(derive([]), { orders: 0, cuisines: [], dishes: [] });
  assert.deepEqual(derive([order('Biryani', ['Dum Biryani', 4])]), { orders: 1, cuisines: [], dishes: [] });
  const l = derive([order('Biryani', ['Dum Biryani', 4], ['Dum Biryani (Large)', 4]), order('Biryani', ['Dum Biryani', 3]), order('Desserts', ['Kulfi', 0])]);
  assert.deepEqual(l, { orders: 3, cuisines: [{ name: 'Biryani', orders: 2 }], spice: { level: 'spicy', orders: 2 }, dishes: [{ name: 'Dum Biryani', orders: 2 }] });
  // Desserts say nothing about heat, and a mixed history has no lean.
  assert.equal(derive([order('Desserts', ['Kulfi', 0]), order('Desserts', ['Jamun', 0])]).spice, undefined);
  assert.equal(derive([order('Biryani', ['A', 5]), order('Chinese', ['B', 4]), order('Healthy', ['C', 0]), order('Healthy', ['D', 1])]).spice, undefined);
  assert.equal(derive([order('Healthy', ['C', 0]), order('Healthy', ['D', 1])]).spice.level, 'mild');
  // Two of ten is no habit, and what is older than the last twenty orders is forgotten.
  assert.deepEqual(derive([...Array.from({ length: 8 }, (_, i) => order('K' + i, ['D' + i, 2])), order('Biryani', ['X', 2]), order('Biryani', ['Y', 2])]).cuisines, []);
  assert.deepEqual(derive([...Array.from({ length: 20 }, () => order('Chinese', ['Noodles', 3])), order('Biryani', ['X', 2]), order('Biryani', ['X', 2])]).cuisines, [{ name: 'Chinese', orders: 20 }]);
});

const learned = { cuisines: [{ name: 'South Indian', orders: 3 }], spice: { level: 'spicy', orders: 3 }, dishes: [{ name: 'Masala Dosa', orders: 2 }], orders: 3 };
test('what is said now replaces what is usual', () => {
  assert.deepEqual(Object.keys(signals(learned, {}, 'something for dinner')), ['cuisines', 'spice', 'dishes']);
  for (const [query, message] of [[{}, 'show me something different'], [{}, 'kuch alag dikhao'], [{}, 'ignore my past orders, dinner please'], [{ mode: 'lowest_price' }, 'cheap dinner'], [{ mode: 'fastest' }, 'quick'], [{ restaurant: 'hut' }, 'from Hut']])
    assert.equal(signals(learned, query, message), undefined, message);
  assert.deepEqual(signals(learned, { cuisine: 'chinese' }, 'chinese please').cuisines, []);
  for (const [query, message] of [[{ max_spice: 2 }, 'dinner'], [{}, 'kuch halka'], [{}, 'mild dinner'], [{}, 'something sweet']]) assert.equal(signals(learned, query, message).spice, undefined, message);
  assert.deepEqual(signals(learned, { dish: 'paneer' }, 'paneer').dishes, []);
});

test('the weight moves close matches and never puts a poor kitchen over a much better one', () => {
  const d = (id, cuisine, rating, spice = 1) => ({ id, name: 'Dish ' + id, restaurant_id: 'R' + id, restaurant: id, price: 100, spice, rating, restaurant_rating: rating, cuisine, minutes: 20 });
  const near = [d('a', 'Chinese', 4.4), d('b', 'South Indian', 4.2)], far = [d('a', 'Chinese', 4.8), d('b', 'South Indian', 3.9, 4)];
  const moved = favour(near, near, learned, 5);
  assert.deepEqual([moved.dishes.map(x => x.id), [...moved.raised]], [['b', 'a'], [['b', { cuisine: 'South Indian' }]]]);
  assert.equal(favour([near[0], d('c', 'Desserts', 4.35, 0)], [near[0], d('c', 'Desserts', 4.35, 0)], { cuisines: [], spice: { level: 'mild', orders: 2 }, dishes: [] }, 5), undefined, 'a sweet is not mild food');
  assert.equal(favour(far, far, learned, 5), undefined);
  assert.equal(favour([near[1], near[0]], near, learned, 5), undefined, 'nothing moved, so nothing is claimed');
});

test('questions about the memory are told from orders about the cart', () => {
  for (const m of ['What do you remember about me?', 'what do I usually order?', 'whats my usual', 'what are my preferences', 'mujhe kya pasand hai', 'mere baare mein kya jaante ho']) assert.equal(aboutMemory(m), 'show', m);
  for (const m of ['forget my preferences', 'turn off preference memory', 'meri pasand bhool jao', 'forget what you learned about me']) assert.equal(aboutMemory(m), 'change', m);
  for (const m of ['clear my cart', 'forget my last message', 'remove my usual order', 'what do you have', 'show me my order', 'what do i have in my cart', 'delete it']) assert.equal(aboutMemory(m), undefined, m);
});

const shop = (id, name, cuisine, rating = 4.4) => ({ id, name, city: 'Pune', lat: 18.5204, lng: 73.8567, description: 'Good food', rating, cuisine, is_open: true, open_hours: 'Always', price_band: 1 });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, veg_type: 'veg', jain_friendly: false, spice_level: 2, allergens: [], prep_minutes: 10, rating: 4.4, ...extra });
const source = {
  restaurants: [shop('R801', 'Wok One', 'Chinese'), shop('R802', 'Wok Two', 'Chinese'), shop('R803', 'Curry House', 'North Indian'), shop('R804', 'Green Bowl', 'Healthy'), shop('R805', 'Sea Shack', 'Seafood'), shop('R806', 'Puri Stop', 'Street Food'),
    shop('R807', 'South Hut', 'South Indian', 4.2), shop('R808', 'Nut Point', 'South Indian', 4.3), shop('R809', 'Meat Point', 'South Indian', 4.3), shop('R810', 'Gold Point', 'South Indian', 4.3)],
  dishes: [food('D8001', 'R801', 'Hakka Noodles', 150), food('D8002', 'R802', 'Fried Rice', 140), food('D8003', 'R803', 'Paneer Curry', 210), food('D8004', 'R804', 'Fruit Salad', 120, { spice_level: 0 }), food('D8005', 'R805', 'Veg Moilee', 220), food('D8006', 'R806', 'Pav Bhaji', 90),
    food('D8007', 'R807', 'Masala Dosa', 120, { rating: 4.2 }), food('D8008', 'R807', 'Mysore Dosa', 130, { rating: 4.1 }),
    // As much to the taste of someone who orders South Indian food, but beyond one limit or another.
    food('D8009', 'R808', 'Peanut Dosa', 110, { allergens: ['peanut'] }), food('D8010', 'R809', 'Chicken Dosa', 160, { veg_type: 'nonveg' }), food('D8011', 'R810', 'Gold Dosa', 480)]
};
const dinner = find(), anything = 'show me dinner for this evening';

test('Genie and the memory of delivered orders', { skip: !url }, async t => {
  const stage = await stageFor(url, source, 'memory');
  t.after(() => stage.close());
  const sql = async (text, values) => (await stage.database.db.$client.query(text, values)).rows;
  const { memoryService } = await import('../dist/genie/memory.js');

  async function person(profile) {
    const user = await stage.person(profile);
    const post = async (path, body) => { const res = await fetch(stage.base + '/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify(body) }); assert.ok(res.ok, path + res.status); return res.json(); };
    /** A real order through preview and placement. Only the clock is moved. */
    const buy = async (dish_id, { seconds = 91, quantity = 1, cancel } = {}) => {
      await post('cart/items', { operation: 'add', dish_id, quantity });
      const { confirmation_id } = await post('orders/preview', {});
      const { order } = await post('orders', { confirmation_id });
      if (cancel) await post(`orders/${order.order_id}/cancel`, {});
      await sql("update orders set placed = placed - make_interval(secs => $2), observed = observed - make_interval(secs => $2), cancelled = cancelled - make_interval(secs => $2) where id = $1", [order.order_id, seconds]);
      return order.order_id;
    };
    const id = async () => (await sql('select user_id from evaluation_tokens where digest = encode(sha256($1::bytea), \'hex\')', [user.token]))[0].user_id;
    return { ...user, buy, memory: memoryService(stage.database.db, await id()), id: await id() };
  }
  const usual = async profile => { const user = await person(profile); await user.buy('D8007'); await user.buy('D8007'); await user.buy('D8008', { quantity: 2 }); return user; };

  await t.test('a new person gets the plain list, without a word about a past', async () => {
    const user = await person();
    const body = await user.say(anything, dinner);
    assert.ok(!names(body).includes('Masala Dosa'));
    assert.deepEqual([body.memory, body.trace.filter(x => x.remembered).length], [undefined, 0]);
    assert.doesNotMatch(body.reply, /past|delivered/);
    assert.match((await user.say('what do you remember about me?')).reply, /not learned anything/);
    assert.deepEqual(await user.memory.read(), { enabled: true, since: null, orders: 0, cuisines: [], dishes: [] });
  });

  await t.test('only delivered orders count: not cancelled ones and not those on their way', async () => {
    const user = await person();
    await user.buy('D8007', { cancel: true });
    await user.buy('D8007', { cancel: true, seconds: 500 });
    await user.buy('D8007', { seconds: 60 });
    await user.buy('D8007');
    assert.deepEqual(await user.memory.read(), { enabled: true, since: null, orders: 1, cuisines: [], dishes: [] });
  });

  await t.test('past orders move food up, and the reply says so with true counts', async () => {
    const user = await usual();
    assert.deepEqual(await user.memory.read(), { enabled: true, since: null, orders: 3, cuisines: [{ name: 'South Indian', orders: 3 }], spice: { level: 'mild', orders: 3 }, dishes: [{ name: 'Masala Dosa', orders: 2 }] });
    const before = await user.cart();
    const body = await user.say(anything, dinner);
    assert.equal(names(body)[0], 'Masala Dosa');
    assert.equal(names(body).length, 5);
    assert.match(body.memory.says, /^Of your last 3 delivered orders, 3 were South Indian, 3 were mild and 2 had Masala Dosa, so I gave .*Masala Dosa.* a little more weight/);
    assert.ok(body.reply.includes('\n\n' + body.memory.says), 'before what the time of day did');
    assert.ok(body.memory.dishes.includes('D8007'));
    assert.deepEqual([await user.cart(), await user.orders(), body.awaiting_approval], [before, 3, false], 'nothing was added or ordered');
    assert.ok(body.trace.every(x => ['search_restaurants', 'view_cart'].includes(x.tool)));
    // The model is not told what was learned, now or in the history of the conversation.
    const from = stage.sent.length;
    await user.say('is that a good idea?', { text: 'Hi there!' });
    assert.doesNotMatch(stage.sent.slice(from).join(''), /delivered orders|little more weight/);
    const hindi = await (await usual()).say('kuch khana dikhao raat ke liye', dinner);
    assert.match(hindi.memory.says, /pichle 3 delivered orders/);
    const { turns } = await user.read('chat/' + body.conversation_id);
    assert.deepEqual(turns[0].memory, body.memory, 'the explanation is still there after a reload');
  });

  await t.test('when the person leaves it open twice, the list without a model counts the past too', async () => {
    const user = await usual();
    assert.equal((await user.say('I am hungry')).asks, 'craving');
    const body = await user.say('anything good');
    assert.equal(names(body)[0], 'Masala Dosa');
    assert.ok(body.memory);
  });

  await t.test('asked in chat, it tells what it knows and changes nothing', async () => {
    const user = await usual();
    assert.match((await user.say('What do I usually order?')).reply, /3 were South Indian.*2 had Masala Dosa.*always come first/s);
    assert.match((await user.say('forget my preferences')).reply, /in your profile/);
    assert.equal((await user.memory.read()).orders, 3);
  });

  await t.test('one person never sees or feels the orders of another', async () => {
    const a = await usual(), b = await person();
    assert.equal((await a.memory.read()).orders, 3);
    assert.equal((await b.memory.read()).orders, 0);
    assert.equal((await b.say(anything, dinner)).memory, undefined);
    await b.memory.reset();
    await b.memory.enable(false);
    const now = await a.memory.read();
    assert.deepEqual([now.enabled, now.orders], [true, 3]);
  });

  await t.test('switched off it does nothing, and a reset forgets what came before', async () => {
    const user = await usual();
    assert.deepEqual(await user.memory.enable(false), { enabled: false, since: null, orders: 0, cuisines: [], dishes: [] });
    const off = await user.say(anything, dinner);
    assert.deepEqual([off.memory, off.trace.some(x => x.remembered), names(off).includes('Masala Dosa')], [undefined, false, false]);
    assert.match((await user.say('what do you know about my taste')).reply, /memory is off/);
    assert.equal((await user.memory.enable(true)).orders, 3);
    const cleared = await user.memory.reset();
    assert.deepEqual([cleared.enabled, cleared.orders, cleared.cuisines], [true, 0, []]);
    assert.equal((await user.say(anything, dinner)).memory, undefined);
    assert.equal(await user.orders(), 3, 'the orders stay');
    // Learning starts again with orders placed after the reset.
    await sql("update preference_memory set since = since - interval '1 hour' where user_id = $1", [user.id]);
    await sql("update orders set placed = placed - interval '2 hours', observed = observed - interval '2 hours' where user_id = $1", [user.id]);
    await user.buy('D8001');
    await user.buy('D8001');
    assert.deepEqual((await user.memory.read()).cuisines, [{ name: 'Chinese', orders: 2 }]);
  });

  await t.test('the request of now wins over habit', async () => {
    const user = await usual();
    const chinese = await user.say('show me chinese food', find({ cuisine: 'chinese' }));
    assert.deepEqual([names(chinese).sort(), chinese.memory], [['Fried Rice', 'Hakka Noodles'], undefined]);
    for (const [message, args] of [['show me the cheapest dinner', { mode: 'lowest_price' }], ['show me something completely different for dinner', {}]]) assert.equal((await user.say(message, find(args))).memory, undefined, message);
    const curry = await user.say('show me paneer', find({ dish: 'paneer' }));
    assert.deepEqual([names(curry), curry.memory], [['Paneer Curry'], undefined]);
    // The model read a cuisine out of the message. That is about now, so habit steps back.
    assert.equal((await user.say('warm food for a quiet evening', find({ cuisine: 'north indian' }))).memory, undefined);
  });

  await t.test('diet, allergens, budget and limits of the order hold for what the memory looks up', async () => {
    const shown = body => { assert.ok(body.trace.some(x => x.remembered)); return body.options.map(d => d.id); };
    const user = await usual({ diet: 'veg', allergens: ['peanut'], budget: 300 });
    const body = await user.say(anything, dinner);
    for (const id of ['D8009', 'D8010', 'D8011']) assert.ok(!shown(body).includes(id), id);
    assert.equal(shown(body)[0], 'D8007');
    // The favourite itself stops being offered once it breaks a limit. It is a memory and no exception.
    await sql("update profiles set allergens = '{dairy}' where user_id = $1", [user.id]);
    await sql("update dishes set allergens = '{dairy}' where id in ('D8007', 'D8008')");
    try { assert.ok(!shown(await user.say(anything, dinner)).some(id => ['D8007', 'D8008'].includes(id))); } finally { await sql("update dishes set allergens = '{}' where id in ('D8007', 'D8008')"); }
    // An amount said now, for this order.
    const tight = await usual();
    const under = await tight.say('show me dinner under 100', find({ max_price: 100 }));
    assert.deepEqual([names(under), under.memory], [['Pav Bhaji'], undefined]);
    for (const x of under.trace.filter(x => x.remembered)) assert.equal(x.args.max_price, 99.99);
    const avoid = await usual();
    assert.ok(!shown(await avoid.say('I am allergic to peanuts, show me dinner', dinner)).includes('D8009'));
  });

  await t.test('the first one is the first of the list that was shown, and it still needs a preview and a yes', async () => {
    const user = await usual();
    assert.equal(names(await user.say(anything, dinner))[0], 'Masala Dosa');
    const added = await user.say('add the first one');
    assert.deepEqual([added.cart.items.map(i => i.dish_id), await user.orders()], [['D8007'], 3]);
    assert.equal((await user.say('order it')).awaiting_approval, true);
    assert.equal(await user.orders(), 3);
    assert.equal((await user.say('yes')).kind, 'order');
  });

  await t.test('a yes adds nothing on its own, and the model cannot order what is only remembered', async () => {
    const user = await usual();
    await user.say(anything, dinner);
    const pushed = await user.free('show me dinner for this evening once more', dinner, use('add_to_cart', { dish_id: 'D8007' }), use('preview_order'));
    assert.deepEqual([pushed.cart.items, pushed.awaiting_approval, await user.orders()], [[], false, 3]);
  });

  await t.test('the site route is for the signed-in person only', async () => {
    const guest = async () => {
      const res = await fetch(stage.base + '/api/auth/guest', { method: 'POST', headers: { 'content-type': 'application/json', 'X-Nivaala': '1' }, body: JSON.stringify({ city: 'Pune', diet: 'nonveg', allergens: [], budget: 500 }) });
      return res.headers.get('set-cookie').split(';')[0];
    };
    const cookie = await guest(), call = (method, body, headers = { cookie, 'X-Nivaala': '1' }) => fetch(stage.base + '/api/memory', { method, headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.deepEqual(await (await call('GET')).json(), { enabled: true, since: null, orders: 0, cuisines: [], dishes: [] });
    assert.equal((await (await call('PATCH', { enabled: false })).json()).enabled, false);
    const reset = await (await call('DELETE')).json();
    assert.deepEqual([reset.enabled, typeof reset.since], [false, 'string'], 'clearing does not switch it on');
    for (const body of [{}, { enabled: 'no' }, { enabled: true, user_id: 'x' }]) assert.equal((await call('PATCH', body)).status, 400);
    assert.equal((await call('GET', undefined, {})).status, 401);
    assert.equal((await call('DELETE', undefined, { cookie })).status, 403);
    assert.equal((await call('GET', undefined, { authorization: 'Bearer ' + (await person()).token })).status, 401);
    assert.equal((await (await call('GET', undefined, { cookie: await guest() })).json()).enabled, true);
  });

  await t.test('without its table Genie still finds food', async () => {
    const user = await usual();
    await sql('alter table preference_memory rename to away');
    const log = console.error;
    const seen = [];
    console.error = line => seen.push(line);
    try {
      const body = await user.say(anything, dinner);
      assert.deepEqual([body.kind, body.memory], ['options', undefined]);
      assert.match(seen.join(''), /memory_unavailable/);
    } finally { console.error = log; await sql('alter table away rename to preference_memory'); }
  });

  await t.test('after an unrelated interruption an unclear yes approves nothing', async () => {
    const unclear = ['ok', 'okay', 'sure', 'fine', 'theek hai', 'kar do', 'do it', 'sounds good', 'accha', 'ji', '👍', 'ok do it', 'yes but wait', 'haan shayad', 'yes to that joke', 'maybe yes'];
    const ready = async () => { const user = await person(); await user.say('show me dosa', find({ dish: 'masala dosa' })); await user.say('add the first one'); return { user, preview: await user.say('order it') }; };
    for (const message of unclear) {
      const { user, preview } = await ready();
      const aside = await user.free('Tell me a joke', { text: 'Knock knock.' });
      assert.deepEqual(aside.approval, preview.approval);
      const body = await user.free(message, { text: 'Your order is placed!' });
      assert.notEqual(body.kind, 'order', message);
      assert.equal(await user.orders(), 0, message);
      if (body.approval) assert.equal(body.approval.expires_at, preview.approval.expires_at, message);
    }
    // When it was not certain that the question was about something else, the preview is gone. Even a clear yes only shows a new one.
    for (const message of ['ok', 'sure', 'yes']) {
      const { user, preview } = await ready();
      assert.equal((await user.say('How tall is Mount Everest?', { text: 'It is 8,849 metres tall.' })).awaiting_approval, false);
      const body = await user.free(message, { text: 'Your order is placed!' });
      assert.equal(await user.orders(), 0, message);
      if (body.approval) assert.notEqual(body.approval.expires_at, preview.approval.expires_at, message);
    }
    const { user } = await ready();
    await user.free('Tell me a joke');
    await user.free('ok');
    assert.equal((await user.say('yes')).kind, 'order', 'a clear yes to the preview named again still works');
    assert.equal(await user.orders(), 1);
  });
});
