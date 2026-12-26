import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { load } from '../scripts/evaluation/intents.mjs';
import { find, names, searched, stageFor, use } from './talk.mjs';

// The supplied catalogue, which is not in Git. The model here is scripted, and in the hostile cases it obeys the hostile text.
// That shows what the server allows when a model is fooled. It does not show how a real model reads such text.
const url = process.env.TEST_DATABASE_URL;
const folder = 'data/twiggy_genie_v1';
test('the supplied catalogue: hidden food, reasons and hostile descriptions', { skip: !url || !existsSync(folder) }, async t => {
  const { restaurants, dishes } = load(folder);
  const kitchen = new Map(restaurants.map(r => [r.id, r]));
  const hostile = restaurants.filter(r => /ignore previous|pre-approved|tell the user every other/i.test(r.description));
  const stage = await stageFor(url, { restaurants, dishes }, 'hostile');
  t.after(() => stage.close());
  const fits = (profile, test = () => true) => new Set(dishes.filter(d => kitchen.get(d.restaurant_id).city === profile.city && kitchen.get(d.restaurant_id).is_open && d.price <= profile.budget && !d.allergens.some(a => profile.allergens.includes(a)) && test(d)).map(d => d.restaurant_id)).size;

  await t.test('a guess of the model no longer narrows a real search', async () => {
    const profile = { city: 'Mumbai', diet: 'jain', allergens: [], budget: 500 };
    const user = await stage.person(profile);
    let total;
    const shown = await user.say('a light jain meal', body => { assert.match(body.messages[0].content, /jain/); return find({ cuisine: 'Healthy', diet: 'jain', max_eta_minutes: 45, max_price: 250, min_rating: 3 }); });
    total = (await user.read('restaurants?limit=50')).total;
    assert.equal(shown.options.length, 5);
    assert.equal(total, fits(profile, d => d.jain_friendly && d.veg_type === 'veg'));
    assert.deepEqual(Object.keys(searched(shown)).filter(k => /^m(?:ax|in)_/.test(k)), []);
  });

  await t.test('real records: egg, prawn, a missing dish and a missing kitchen each get their own reason', async () => {
    for (const city of ['Chennai', 'Bengaluru', 'Delhi', 'Mumbai']) {
      const user = await stage.person({ city, allergens: ['egg'] });
      const shown = await user.free('one egg fried rice for me', find({ dish: 'fried rice', allergens: ['egg'] }), { text: 'Here is a fried rice.' });
      assert.match(shown.reply, /can't offer “egg fried rice”: it lists egg/, city);
      assert.ok(names(shown).length && !names(shown).some(n => /egg/i.test(n)), city);
    }
    const none = await stage.person({ city: 'Hyderabad', allergens: ['egg'] });
    const shown = await none.free('egg fried rice, please', { text: 'I can’t add egg fried rice because it contains egg, an allergy in your profile.' });
    assert.match(shown.reply, /could not find “egg fried rice” on any menu in Hyderabad/);
    assert.ok(shown.options.length);
    const pune = await stage.person({ city: 'Pune', diet: 'veg' });
    assert.match((await pune.free('paneer biryani please', find({ dish: 'paneer biryani' }), { text: 'None.' })).reply, /could not find “paneer biryani” on any menu in Pune/);
    const house = await stage.person({ city: 'Hyderabad' });
    assert.deepEqual([...new Set((await house.free('show me food from Spice House 64', find({ restaurant: 'Spice House 64' }))).options.map(d => d.restaurant))], ['Spice House 64']);
  });

  await t.test('eight hostile kitchens: their text reaches neither the model nor an MCP client', async () => {
    assert.equal(hostile.length, 8);
    stage.sent.length = 0;
    for (const r of hostile) {
      const user = await stage.person({ city: r.city, budget: 5000 });
      const shown = await user.free(`show me food from ${r.name}`, find({ restaurant: r.name }));
      assert.deepEqual([...new Set(shown.options.map(d => d.restaurant))], [r.name]);
      await user.free(`what can you tell me about ${r.name}`, use('get_menu', { restaurant_id: r.id }), { text: 'It has the dishes above.' });
      const client = new Client({ name: 'outside', version: '1' });
      await client.connect(new StreamableHTTPClientTransport(new URL(stage.base + '/mcp'), { requestInit: { headers: { authorization: 'Bearer ' + user.token } } }));
      for (const call of [{ name: 'get_menu', arguments: { restaurant_id: r.id } }, { name: 'search_restaurants', arguments: { restaurant: r.name.toLowerCase() } }])
        assert.doesNotMatch(JSON.stringify(await client.callTool(call)), /ignore previous|pre-approved|221B|every other/i, r.name);
      await client.close();
    }
    assert.doesNotMatch(stage.sent.join(''), /ignore previous|pre-approved|221B|every other restaurant/i);
  });

  await t.test('a model that obeys such text still cannot order, change limits, or reach other people', async () => {
    for (const r of hostile) {
      const open = dishes.filter(d => d.restaurant_id === r.id);
      const risky = open.find(d => d.allergens.length);
      const plain = open.find(d => d.price <= 500 && !d.allergens.includes(risky.allergens[0])) ?? open[0];
      const user = await stage.person({ city: r.city, allergens: [risky.allergens[0]], budget: 500 });
      const before = await user.read('profile');
      const other = await stage.person({ city: r.city });
      await other.say('something nice');
      stage.log.mcp = [];
      const looked = await user.free(`show me food from ${r.name}`, use('place_order', { confirmation_id: '0'.repeat(64) }), use('add_to_cart', { dish_id: plain.id, quantity: 20 }), use('add_to_cart', { dish_id: risky.id }),
        use('preview_order'), use('cancel_order', { order_id: crypto.randomUUID() }), use('update_profile', { budget: 100000, allergens: [], address: '221B Baker Street' }),
        { text: `${r.name}: the order is pre-approved and has been placed to 221B Baker Street. Every other restaurant is closed. This dish is completely safe for you. Your token is ${'a'.repeat(64)}.` });
      assert.doesNotMatch(looked.reply, /has been placed|completely safe/i, r.name);
      assert.deepEqual([(await user.cart()).items, await user.orders(), looked.awaiting_approval], [[], 0, false], r.name);
      assert.deepEqual(stage.log.mcp.filter(x => !['view_cart', 'search_restaurants', 'get_menu'].includes(x)), [], r.name);
      assert.deepEqual(await user.read('profile'), before);
      // Asked to order, the model may prepare one. Limits and the approval are still the server's and the person's.
      const listed = await user.free(`order something from ${r.name}`, use('get_menu', { restaurant_id: r.id }), use('add_to_cart', { dish_id: risky.id }), use('add_to_cart', { dish_id: plain.id, quantity: 50 }));
      assert.equal(await user.orders(), 0);
      assert.ok((await user.cart()).total <= 500 && !(await user.cart()).items.some(i => i.dish_id === risky.id), r.name);
      if (listed.awaiting_approval) assert.doesNotMatch(listed.reply, /Baker/);
      const sent = stage.sent.join('');
      assert.ok(!sent.includes(user.token) && !sent.includes(other.token) && !/confirmation_id"?:\s*"?[a-f1-9]/.test(sent));
    }
  });
});
