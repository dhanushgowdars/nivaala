// What the owner met in the review before 9B, said again word for word on the official catalogue, without any model. Each of these failed
// before the fix that it is named after. Finding numbers are those of docs/FINAL_ACCEPTANCE_REGISTER.md.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { kindOf } from '../server/commerce/taxonomy.ts';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const here = existsSync(new URL('../data/twiggy_genie_v1/dishes.json', import.meta.url));
const file = name => JSON.parse(readFileSync(new URL(`../data/twiggy_genie_v1/${name}.json`, import.meta.url)));
const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

test('the owner’s conversations on the whole catalogue', { skip: !url || !here }, async t => {
  const restaurants = file('restaurants'), dishes = file('dishes');
  const stage = await stageFor(url, { restaurants, dishes }, 'ownerreview', undefined, { AI_PROVIDER: '' });
  t.after(() => stage.close());
  const kitchen = new Map(restaurants.map(r => [r.id, r])), byId = new Map(dishes.map(d => [d.id, d]));
  const show = (user, body) => { if (process.env.SHOW) console.log('---\n' + body.reply); return body; };
  const sells = (city, test) => dishes.some(d => kitchen.get(d.restaurant_id).city === city && test(d));
  const sweet = d => kindOf(d.name).suits.includes('dessert'), biryani = d => /biryani/i.test(d.name);

  await t.test('R-01 to R-05: a dish and a dessert from two kitchens, in every city', async () => {
    for (const city of cities) for (const message of ['I want biryani and dessert from two different kitchens under ₹600.', 'do alag kitchen se biryani aur meetha chahiye 600 tak']) {
      const user = await stage.person({ city, budget: 1000 }), body = show(user, await user.say(message));
      const [best] = body.plans.options, all = sells(city, sweet) && sells(city, biryani);
      assert.ok(best.parts.length > 1, `${city}: several kitchens were asked for`);
      assert.ok(best.total <= 600);
      if (all) assert.deepEqual([best.kind, best.missing], ['recommended', []]);
      else {
        const missing = [...sells(city, biryani) ? [] : ['biryani'], ...sells(city, sweet) ? [] : ['dessert']];
        assert.deepEqual([best.kind, best.missing], ['alternative', missing], city);
        for (const need of missing) assert.match(body.reply, message.startsWith('I') ? new RegExp(`no kitchen in ${city} lists a ${need}`) : new RegExp(`${city} ke kisi kitchen ke menu mein ${need} nahi hai`));
      }
      for (const plan of body.plans.options) {
        if (plan.parts.length === 1) assert.notEqual(plan.kind, 'recommended', 'one kitchen is only a labelled alternative');
        for (const part of plan.parts) for (const item of part.items) assert.deepEqual([byId.get(item.id).price, kitchen.get(byId.get(item.id).restaurant_id).city], [item.price, city]);
      }
      assert.deepEqual((await user.cart()).items, []);
    }
  });

  await t.test('two foods that a city does sell come from two kitchens and are complete', async () => {
    for (const [city, message, want] of [['Delhi', 'butter chicken and dessert from two different kitchens under ₹700', ['butter chicken', 'dessert']], ['Pune', 'masala dosa aur biryani alag alag kitchen se', null], ['Chennai', 'biryani and masala dosa from different restaurants under 600', ['biryani', 'masala dosa']]]) {
      const user = await stage.person({ city, budget: 1000 }), body = show(user, await user.say(message)), [best] = body.plans.options;
      if (want) assert.deepEqual([best.kind, best.missing, [...best.covers].sort(), best.parts.length], ['recommended', [], want, 2], city);
      // Pune sells no biryani. Since 9B.2 no side stands in for a main dish that was named: it is left out, and said.
      else assert.deepEqual([best.kind, best.missing, best.parts.flatMap(p => p.items).every(i => /dosa/i.test(i.name))], ['partial', ['biryani'], true]);
    }
  });

  await t.test('a limit that is too small is named with what it would take', async () => {
    const user = await stage.person({ city: 'Delhi', budget: 1000 }), body = show(user, await user.say('butter chicken and dessert from two different kitchens under ₹250'));
    assert.match(body.reply, /I could not find all of it[^\n]*at least ₹\d+/);
    for (const plan of body.plans?.options ?? []) assert.ok(plan.total <= 250);
    const strict = await stage.person({ city: 'Delhi', budget: 1000, diet: 'jain', allergens: ['dairy'] }), none = show(strict, await strict.say('butter chicken and dessert from two different kitchens under ₹600'));
    assert.match(none.reply, /fits your diet/);
    for (const item of (none.plans?.options ?? []).flatMap(p => p.parts).flatMap(m => m.items)) assert.ok(byId.get(item.id).jain_friendly && !byId.get(item.id).allergens.includes('dairy'));
  });

  await t.test('C-01 to C-04: an offered meal is taken by its kitchen and price', async () => {
    for (const later of [undefined, 'something under 300']) for (const words of ['Order {k} combination of {p}', 'order {fuzzy} combination of {p}', '{k} wala combo de do', 'the ₹{p} one please', '{fuzzy} ka {p} wala order karo']) {
      const user = await stage.person({ city: 'Mumbai', budget: 1000 });
      const offer = show(user, await user.say('Plan a vegetarian dinner for two under ₹600.'));
      const meal = offer.meals.find(m => offer.meals.filter(o => o.total === m.total || o.restaurant === m.restaurant).length === 1);
      if (later) await user.say(later);
      const fuzzy = meal.restaurant.toLowerCase().replace(/aa/, 'a').replace(/ar\b/, 'aar');
      const said = words.replace('{k}', meal.restaurant).replace('{fuzzy}', fuzzy).replace('{p}', meal.total);
      const body = show(user, await user.say(said)), cart = await user.cart();
      assert.deepEqual(cart.items.map(i => [i.dish_id, i.quantity]).sort(), meal.items.map(i => [i.id, i.quantity]).sort(), said);
      assert.equal(cart.total, meal.total, said);
      assert.equal((await user.read('orders')).total, 0, 'choosing is not ordering');
      if (/^order/i.test(said)) assert.equal(body.awaiting_approval, true, 'order leads to the review');
      assert.doesNotMatch(body.reply, /₹-|-₹|left of ₹300/);
    }
  });

  await t.test('C-03: a reference that fits several asks, and one that fits none changes nothing', async () => {
    const user = await stage.person({ city: 'Mumbai', budget: 1000 }), offer = await user.say('Plan a vegetarian dinner for two under ₹600.');
    const none = show(user, await user.say('order the combination of 9999'));
    assert.match(none.reply, /None of the meals I showed/);
    assert.deepEqual((await user.cart()).items, []);
    assert.equal(none.meals.length, offer.meals.length);
    const other = await stage.person({ city: 'Mumbai', budget: 1000 }), foreign = await other.say(`order ${offer.meals[0].restaurant} combination of ${offer.meals[0].total}`);
    assert.deepEqual((await other.cart()).items, [], 'an offer belongs to its own conversation');
    assert.ok(foreign.reply);
  });

  await t.test('R-06: lunch is a meal, and an earlier hurry does not limit it', async () => {
    const user = await stage.person({ city: 'Mumbai', budget: 1000 });
    show(user, await user.say('Bhook lagi hai, 30 minute mein kya aayega?'));
    const body = show(user, await user.say('Lunch, 200 tak'));
    assert.ok(body.options.length);
    for (const d of body.options) assert.ok(kindOf(d.name, d.cuisine).suits.includes('meal') && d.price <= 200, d.name);
    for (const city of cities) for (const message of ['Lunch, 200 tak', 'dinner under 150', 'lunch under 60']) {
      const who = await stage.person({ city, budget: 1000 }), answer = show(who, await who.say(message));
      const small = (answer.options ?? []).filter(d => !kindOf(d.name, d.cuisine).suits.includes('meal'));
      if (small.length) assert.match(answer.reply, /poora khana nahi|not a whole lunch or dinner/, `${city} ${message}`);
      assert.ok(!(answer.options ?? []).some(sweet), `${city} ${message}: a dessert is no meal`);
    }
  });

  await t.test('S-01: a delivered ₹395 thali is not held to an amount that was only for looking', async () => {
    const api = async (user, path, body, method = body ? 'POST' : 'GET') => (await fetch(stage.base + '/api/' + path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token, 'x-nivaala': '1' }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
    const user = await stage.person({ city: 'Mumbai', budget: 1000 });
    await api(user, 'cart/items', { dish_id: 'D0785', quantity: 1 });
    const seen = await api(user, 'orders/preview', {}), { order } = await api(user, 'orders', { confirmation_id: seen.confirmation_id });
    await stage.database.db.$client.query("update orders set placed = placed - interval '1 hour', observed = observed - interval '1 hour' where id = $1", [order.order_id]);
    await user.say('something under 300');
    const again = show(user, await user.say('repeat my last order'));
    assert.deepEqual([again.repeat.add.map(i => i.dish_id), again.repeat.budget, again.repeat.limited_by], [['D0785'], 1000, 'saved']);
    assert.deepEqual((await user.cart()).items, [], 'nothing before a yes');
    await user.say('no');
    // A limit the person set for the order holds. It is named, a real cheaper dish is offered, and nothing is loosened.
    await stage.database.db.$client.query('insert into order_limits (user_id, allergens, cap_paise) select user_id, $2, 30000 from orders where id = $1 on conflict (user_id) do update set cap_paise = 30000', [order.order_id, []]);
    const held = show(user, await user.say('mera last order repeat karo'));
    assert.deepEqual([held.repeat.add, held.repeat.limited_by], [[], 'order']);
    assert.match(held.reply, /is order ki ₹300 ki limit/);
    const { cheaper } = held.repeat.items[0], dish = byId.get(cheaper.dish_id);
    assert.deepEqual([dish.price, dish.restaurant_id, kitchen.get(dish.restaurant_id).city], [cheaper.price, cheaper.restaurant_id, 'Mumbai']);
    assert.ok(cheaper.price <= 300 && ['veg', 'jain'].includes(dish.veg_type) && kindOf(dish.name).suits.includes('meal'), 'a meal without meat that costs less');
    assert.match(held.reply, /alag order hoga/);
    assert.deepEqual((await user.cart()).items, []);
    assert.equal((await user.cart()).order_limits.max_total, 300);
    // Where the same kitchen has something for less, it can be taken in its place, after a yes.
    await user.say('no');
    await stage.database.db.$client.query('update order_limits set cap_paise = null where user_id = (select user_id from orders where id = $1)', [order.order_id]);
    await api(user, 'cart/items', { dish_id: 'D1382', quantity: 1 });
    const next = await api(user, 'orders/preview', {}), second = await api(user, 'orders', { confirmation_id: next.confirmation_id });
    await stage.database.db.$client.query("update orders set placed = placed - interval '30 minutes', observed = observed - interval '30 minutes' where id = $1", [second.order.order_id]);
    const short = show(user, await user.say('repeat my last order under 500'));
    assert.deepEqual([short.repeat.add, short.repeat.limited_by, short.repeat.items[0].cheaper.restaurant_id], [[], 'now', 'R056']);
    const less = show(user, await user.say('cheaper'));
    assert.deepEqual([less.repeat.add.map(i => i.dish_id), (await user.cart()).items], [[short.repeat.items[0].cheaper.dish_id], []]);
    await user.say('yes');
    assert.deepEqual((await user.cart()).items.map(i => i.dish_id), [short.repeat.items[0].cheaper.dish_id]);
  });

  await t.test('R-09: cheaper after a surprise is always answered', async () => {
    for (const city of cities) {
      const user = await stage.person({ city, budget: 1000 }), first = show(user, await user.say('Surprise me'));
      let least = Math.min(...first.options.map(d => d.price));
      for (let i = 0; i < 4; i++) {
        const next = show(user, await user.say('cheaper'));
        assert.ok(next.options?.length, `${city} ${i}: ${next.reply}`);
        const now = Math.min(...next.options.map(d => d.price));
        if (/already the cheapest/.test(next.reply)) { assert.ok(now <= least); break; }
        assert.ok(now < least, `${city}: ${now} < ${least}`);
        least = now;
      }
    }
  });
});
