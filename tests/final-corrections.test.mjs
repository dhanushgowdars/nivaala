// The owner's last corrections (Stage D): a request from Home is a conversation of its own, one can be deleted, and Surprise me and the
// weather say plainly why. Read and judged by code, so any model call without a script fails a test.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mostly } from '../server/genie/surprise.ts';
import { language } from '../server/genie/understand.ts';
import { skyOf, source as provider } from '../server/weather.ts';
import { find, names, stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const place = (id, name, cuisine, extra = {}) => ({ id, name, city: 'Pune', cuisine, rating: 4.5, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2, ...extra });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.2, prep_minutes: 15, ...extra });
const small = { restaurants: [place('R601', 'Tadka Lane', 'North Indian'), place('R602', 'Wok Box', 'Chinese'), place('R603', 'Dosa Point', 'South Indian'), place('R604', 'Green Bowl', 'Healthy')],
  dishes: [food('D6001', 'R601', 'Dal Makhani', 200, { allergens: ['dairy'] }), food('D6002', 'R601', 'Aloo Paratha', 100, { allergens: ['gluten'] }), food('D6011', 'R602', 'Veg Hakka Noodles', 180), food('D6012', 'R602', 'Chilli Chicken', 750, { veg_type: 'nonveg' }),
    food('D6021', 'R603', 'Masala Dosa', 120), food('D6022', 'R603', 'Idli Sambar', 90), food('D6041', 'R604', 'Quinoa Salad', 190), food('D6042', 'R604', 'Millet Khichdi', 170)] };

test('an English request is answered in English, also a short one', () => {
  assert.deepEqual(['Surprise me', 'surprise me', 'Something for this weather', 'Lunch for this weather', 'A late meal for this weather'].map(language), Array(5).fill('en'));
  assert.deepEqual(['kuch naya khilao', 'surprise karo yaar', 'baarish ho rahi hai'].map(language), Array(3).fill('hi'));
});

test('earlier orders are called mostly something only when most of them were', () => {
  const past = (...orders) => orders.map(items => ({ items: items.map(name => ({ name })) }));
  assert.deepEqual(mostly(past(['Paneer Biryani'], ['Mutton Biryani'], ['Masala Dosa'])), ['biryani']);
  assert.deepEqual(mostly(past(['Paneer Biryani'], ['Masala Dosa'], ['Quinoa Salad'])), []);
  assert.deepEqual(mostly(past(['Paneer Biryani'])), []);
  assert.deepEqual(mostly(), []);
});

test('fresh requests, deletion, surprises and the weather over the real app', { skip: !url }, async t => {
  const now = {}, service = { read: async city => { const w = now[city]; if (!w) return; const [code, temperature, condition] = w;
    return { city, sky: skyOf(code, temperature), condition, code, temperature, precipitation: 0, observed_at: '2026-12-25T07:15:00.000Z', fetched_at: '2026-12-25T07:20:00.000Z', valid_until: '2026-12-25T07:35:00.000Z', source: provider }; } };
  const stage = await stageFor(url, small, 'last', service);
  t.after(() => stage.close());
  const db = (text, values) => stage.database.db.$client.query(text, values).then(r => r.rows);
  const api = async (user, path, body, method = body ? 'POST' : 'GET', headers = {}) => {
    const r = await fetch(stage.base + '/api/' + path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token, ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json().catch(() => undefined) };
  };
  /** The first message of a new conversation, whatever this person said elsewhere. */
  const anew = (user, message) => api(user, 'chat', { turn_id: crypto.randomUUID(), message });
  const delivered = async (user, dish_id) => {
    assert.equal((await api(user, 'cart/items', { dish_id, quantity: 1 })).status, 200);
    const step = (await api(user, 'orders/preview', {})).body, done = (await api(user, 'orders', { confirmation_id: step.confirmation_id })).body;
    await db("update orders set placed = placed - interval '1 hour', observed = observed - interval '1 hour' where id = $1", [done.order.order_id]);
    return done.order.order_id;
  };

  await t.test('a new conversation takes no language, dish or wish from another, and the other goes on as it was', async () => {
    now.Pune = [3, 26, 'Overcast'];
    const user = await stage.person({ budget: 900 });
    const old = await user.say('kuch naya khilao 150 tak');
    assert.equal(old.language, 'hi');
    assert.ok(old.options.every(d => d.price <= 150));
    const fresh = (await anew(user, 'Surprise me')).body;
    assert.notEqual(fresh.conversation_id, old.conversation_id);
    assert.equal(fresh.language, 'en');
    assert.match(fresh.reply, /^You have no delivered orders yet, so here is a mix of different food:/);
    assert.ok(fresh.options.some(d => d.price > 150), 'the amount said there counts there');
    assert.doesNotMatch(fresh.reply, /150|not counted|from before/);
    assert.equal((await anew(user, 'the first one')).body.kind === 'cart', false, 'no list of another conversation is meant');
    assert.deepEqual((await user.cart()).items, []);
    const on = await user.say('pehla wala add karo');
    assert.deepEqual((await user.cart()).items.map(i => i.name), [names(old)[0]], on.reply);
  });

  await t.test('what is saved still holds in a new conversation', async () => {
    const user = await stage.person({ budget: 185, diet: 'veg', allergens: ['gluten', 'dairy'] });
    for (const words of ['Surprise me', 'Lunch for this weather']) {
      const { body } = await anew(user, words);
      assert.ok(body.options.length, body.reply);
      assert.ok(body.options.every(d => d.price <= 185 && !['Dal Makhani', 'Aloo Paratha', 'Chilli Chicken'].includes(d.name)), names(body).join());
    }
  });

  await t.test('only the owner deletes a conversation, for good, and nothing else goes with it', async () => {
    const user = await stage.person({ budget: 900 }), other = await stage.person({ budget: 900 });
    const order = await delivered(user, 'D6011');
    await api(user, 'cart/items', { dish_id: 'D6021', quantity: 2 });
    const first = (await anew(user, 'Surprise me')).body, second = (await anew(user, 'Lunch for this weather')).body;
    const before = await Promise.all(['cart', 'orders', 'profile', 'memory', 'limits'].map(async p => (await api(user, p)).body));
    const path = 'chat/' + first.conversation_id;
    assert.equal((await api(other, path, undefined, 'DELETE')).status, 404);
    assert.equal((await fetch(stage.base + '/api/' + path, { method: 'DELETE', headers: { 'x-nivaala': '1' } })).status, 401);
    assert.equal((await api(user, 'chat/nonsense', undefined, 'DELETE')).status, 404);
    assert.equal((await api(user, path)).status, 200, 'still there after all of that');
    assert.equal((await api(user, path, undefined, 'DELETE')).status, 204);
    assert.equal((await api(user, path)).status, 404);
    assert.equal((await api(user, path, undefined, 'DELETE')).status, 404);
    assert.deepEqual((await api(user, 'chat')).body.conversations.map(c => c.conversation_id), [second.conversation_id]);
    assert.equal((await api(user, 'chat', { conversation_id: first.conversation_id, reply_to: first.turn_id, turn_id: crypto.randomUUID(), message: 'the first one' })).status, 404);
    assert.equal((await api(user, 'chat/' + second.conversation_id)).body.turns.length, 1);
    assert.equal((await db('select 1 from conversations where id = $1', [first.conversation_id])).length, 0, 'without a model call nothing of it stays');
    assert.deepEqual(await Promise.all(['cart', 'orders', 'profile', 'memory', 'limits'].map(async p => (await api(user, p)).body)), before);
    assert.ok(before[1].orders.some(o => o.order_id === order));
  });

  await t.test('a cookie needs the header of the site, and a turn that is running is not cut off', async () => {
    const made = await fetch(stage.base + '/api/auth/guest', { method: 'POST', headers: { 'content-type': 'application/json', 'x-nivaala': '1' }, body: JSON.stringify({ city: 'Pune', diet: 'nonveg', allergens: [], budget: 900 }) });
    const cookie = made.headers.get('set-cookie')?.split(';')[0], json = { 'content-type': 'application/json', cookie, 'x-nivaala': '1' };
    assert.ok(cookie, String(made.status));
    const { conversation_id } = await (await fetch(stage.base + '/api/chat', { method: 'POST', headers: json, body: JSON.stringify({ turn_id: crypto.randomUUID(), message: 'Surprise me' }) })).json();
    const drop = headers => fetch(stage.base + '/api/chat/' + conversation_id, { method: 'DELETE', headers }).then(r => r.status);
    assert.equal(await drop({ cookie }), 403);
    await db("update conversations set lease = gen_random_uuid(), lease_until = now() + interval '1 minute' where id = $1", [conversation_id]);
    assert.equal(await drop(json), 409);
    await db('update conversations set lease = null, lease_until = null where id = $1', [conversation_id]);
    assert.equal(await drop(json), 204);
  });

  await t.test('a deletion gives back no model call, keeps no word, and the empty rows go a day later', async () => {
    const user = await stage.person({ budget: 900 });
    const said = await user.say('please find noodles from the menu that my friend liked', find({ query: 'noodles' }), { text: 'Here they are.' });
    const calls = () => db('select coalesce(sum(model_calls), 0)::int as n from turns').then(r => r[0].n), used = await calls();
    assert.ok(used > 0);
    assert.equal((await api(user, 'chat/' + said.conversation_id, undefined, 'DELETE')).status, 204);
    assert.equal(await calls(), used);
    assert.deepEqual(await db('select message, result, journal from turns where conversation_id = $1', [said.conversation_id]), [{ message: '', result: null, journal: [] }]);
    assert.deepEqual((await api(user, 'chat')).body.conversations, []);
    assert.equal((await api(user, 'chat', { turn_id: said.turn_id, message: 'please find noodles from the menu that my friend liked' })).status, 404, 'and is not answered again');
    await db("update turns set created_at = created_at - interval '25 hours' where conversation_id = $1", [said.conversation_id]);
    const next = (await anew(user, 'Surprise me')).body;
    assert.equal((await api(user, 'chat/' + next.conversation_id, undefined, 'DELETE')).status, 204);
    assert.equal((await db('select 1 from conversations where id = $1', [said.conversation_id])).length, 0);
  });

  await t.test('a surprise says once what is new about it, in the language of the request', async () => {
    now.Pune = [63, 24, 'Rain'];
    const user = await stage.person({ budget: 900 });
    for (const dish of ['D6021', 'D6021', 'D6001']) await delivered(user, dish);
    const { body } = await anew(user, 'Surprise me'), says = body.surprise.says;
    assert.match(body.reply, /^Your last 3 delivered orders were mostly dosa\. Here is something different:/);
    assert.ok(!names(body).some(n => ['Masala Dosa', 'Dal Makhani'].includes(n)));
    assert.match(says, /^You had no .+ in those orders\./);
    assert.equal(says.match(/orders/g).length, 1);
    assert.match(says, /the rainy weather\./);
    assert.match(says, /Each fits your ₹900 limit for an order\.$/);
    const hindi = (await anew(user, 'kuch naya khilao')).body;
    assert.match(hindi.reply, /^Aapke pichle 3 delivered orders mein zyada dosa tha\. Yeh kuch alag hai:/);
    const dosa = await user.free('surprise me with a dosa', find({ dish: 'dosa' }), { text: 'Here is a dosa.' });
    assert.ok(names(dosa).length && names(dosa).every(n => /Dosa/.test(n)), 'what is named comes before what is only new: ' + dosa.reply);
  });

  await t.test('the words of the weather card find food in every weather, and claim only what is so', async () => {
    const said = async (w, words) => { now.Pune = w; const user = await stage.person({ budget: 900 }), { body } = await anew(user, words); assert.equal(body.kind, 'options', body.reply); assert.ok(body.options.length); return body; };
    for (const [w, words, first, report] of [[[63, 24, 'Rain'], /rainy-day food comes first/, ['Veg Hakka Noodles', 'Dal Makhani', 'Millet Khichdi'], 'rain and 24 °C'], [[0, 38, 'Clear sky'], /hot-weather food comes first/, ['Quinoa Salad', 'Idli Sambar'], 'clear sky and 38 °C'],
      [[3, 12, 'Overcast'], /[Uu]sual cool-weather food/, ['Dal Makhani', 'Aloo Paratha', 'Millet Khichdi'], 'overcast and 12 °C']]) {
      const body = await said(w, 'Something for this weather');
      assert.match(body.weather.says, words);
      assert.ok(body.weather.says.includes(`Open-Meteo reports ${report} in Pune`), body.weather.says);
      assert.ok(first.includes(names(body)[0]), names(body).join());
    }
    for (const meal of ['Breakfast', 'Lunch', 'A snack', 'Dinner', 'A late meal']) {
      const body = await said([3, 26, 'Overcast'], meal + ' for this weather');
      assert.deepEqual(body.weather.dishes, []);
      assert.match(body.reply, /That is neither rainy, cool nor hot, so the weather changed nothing here\./);
    }
    const unknown = await said(undefined, 'Lunch for this weather');
    assert.match(unknown.reply, /I cannot see the weather in Pune right now, so it changed nothing here\./);
    assert.doesNotMatch(unknown.reply, /°C|Open-Meteo/);
  });
});
