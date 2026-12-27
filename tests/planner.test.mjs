// The Meal Planner page (9B-C): the same meal builder and comparison as Genie, asked by a form. On the official catalogue in all six
// cities. Every price, limit, diet and allergen is checked against the catalogue itself. No model step is given, so any call to one fails it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { stageFor } from './talk.mjs';

// The app asks a live service for the weather. Rain in one city today must not decide a test.
const network = globalThis.fetch;
globalThis.fetch = (to, options) => new URL(to?.url ?? to).hostname === '127.0.0.1' ? network(to, options) : Promise.reject(new TypeError('no weather in tests'));
const url = process.env.TEST_DATABASE_URL;
const here = existsSync(new URL('../data/twiggy_genie_v1/dishes.json', import.meta.url));
const file = name => JSON.parse(readFileSync(new URL(`../data/twiggy_genie_v1/${name}.json`, import.meta.url)));
const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'], sweets = ['Bengaluru', 'Delhi', 'Pune'];

test('the planner answers from the real menus and keeps every limit', { skip: !url || !here }, async t => {
  const restaurants = file('restaurants'), dishes = file('dishes'), stage = await stageFor(url, { restaurants, dishes }, 'planner', undefined, { AI_PROVIDER: '' });
  t.after(() => stage.close());
  const byId = new Map(dishes.map(d => [d.id, d])), kitchen = new Map(restaurants.map(r => [r.id, r]));
  const find = async (user, body, status = 200) => { const r = await fetch(stage.base + '/api/plans/find', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify(body) }); assert.equal(r.status, status); return r.json(); };
  const sound = (plan, city, budget, { diet, avoid = [] } = {}) => {
    let total = 0;
    for (const part of plan.parts) for (const i of part.items) {
      const real = byId.get(i.id);
      assert.deepEqual([real.restaurant_id, real.price, kitchen.get(real.restaurant_id).city, kitchen.get(real.restaurant_id).is_open], [part.restaurant_id, i.price, city, true], i.name);
      if (diet === 'veg') assert.equal(real.veg_type, 'veg', i.name);
      for (const a of avoid) assert.ok(!real.allergens.includes(a), i.name);
      total += Math.round(i.price * 100) * i.quantity;
    }
    assert.equal(Math.round(plan.total * 100), total);
    assert.ok(plan.total <= budget, `${plan.total} of ${budget}`);
    assert.equal(new Set(plan.parts.map(p => p.restaurant_id)).size, plan.parts.length);
  };
  const mains = p => p.parts.flatMap(x => x.items).filter(i => ['whole', 'curry'].includes(i.role)).reduce((n, i) => n + i.quantity, 0);
  const names = p => p.parts.flatMap(x => x.items.map(i => i.name)).join(', ');

  await t.test('one kitchen: different whole meals for the number of people, in every city and at every meal', async () => {
    for (const city of cities) for (const [i, meal] of ['lunch', 'dinner', 'breakfast'].entries()) {
      const profile = i ? { diet: 'veg', allergens: ['peanut'] } : {}, user = await stage.person({ city, budget: 1500, ...profile });
      const found = await find(user, { mode: 'one', meal, people: 2, budget: 700 });
      if (meal !== 'breakfast') assert.ok(found.options.length > 1, `${city} ${meal}: ${found.reason}`);
      else assert.ok(found.options.length || found.reason, city);
      for (const p of found.options) {
        sound(p, city, 700, i ? { diet: 'veg', avoid: ['peanut'] } : {});
        assert.equal(p.parts.length, 1);
        assert.ok(p.parts[0].items.filter(x => ['whole', 'curry'].includes(x.role)).reduce((n, x) => n + x.quantity, 0) >= 2, names(p));
        if (meal !== 'breakfast') for (const x of p.parts[0].items.filter(x => ['whole', 'curry'].includes(x.role))) assert.doesNotMatch(x.name, /Pani Puri|Bhel Puri|Gulab Jamun|Chilli Paneer/);
      }
      assert.equal(new Set(found.options.map(p => p.parts[0].restaurant + names(p))).size, found.options.length);
      assert.deepEqual((await user.cart()).items, [], 'asking adds nothing');
    }
  });

  await t.test('the first plan says why it stands first, only with what is true of it, and no other plan claims it', async () => {
    let said = 0;
    for (const city of cities) for (const mode of ['one', 'several', 'both']) {
      const user = await stage.person({ city, budget: 1500 }), { options } = await find(user, { mode, meal: 'dinner', people: 2, budget: 900 }), [first, ...others] = options;
      for (const p of others) assert.deepEqual(p.why, [], names(p));
      if (!others.length || first.missing.length) { assert.deepEqual(first?.why ?? [], []); continue; }
      assert.ok(first.why.length, city + mode);
      said++;
      for (const w of first.why) {
        const rated = /^its dishes are rated highest of these plans, (\d\.\d) on average$/.exec(w);
        if (rated) { assert.equal(Number(rated[1]), first.rated); assert.ok(others.every(p => (p.rated ?? 0) < first.rated)); }
        else if (/^one kitchen has all/.test(w)) assert.ok(first.parts.length === 1 && others.some(p => p.parts.length > 1));
        else if (/fewest kitchens/.test(w)) assert.ok(others.every(p => p.parts.length >= first.parts.length) && others.some(p => p.parts.length > first.parts.length));
        else assert.equal(w, 'the best balance of rating, price and delivery time of these plans');
      }
    }
    assert.ok(said >= 12, String(said));
  });

  await t.test('several kitchens: a main course and a dessert where the city has them, and the reason where it has not', async () => {
    for (const city of cities) {
      const user = await stage.person({ city, budget: 1500 }), found = await find(user, { mode: 'several', meal: 'dinner', people: 2, budget: 900, dessert: true });
      for (const p of found.options) sound(p, city, 900);
      const whole = found.options.filter(p => !p.missing.length);
      if (sweets.includes(city)) { assert.ok(whole.length && whole[0].parts.length > 1, `${city}: ${JSON.stringify(found.reason)}`); assert.equal(found.reason, undefined); }
      else { assert.equal(whole.length, 0, city); assert.match(found.reason, new RegExp(`no kitchen in ${city} lists a dessert`)); assert.ok(found.options.length && found.options.every(p => p.kind === 'partial' && !p.complete && p.missing.join() === 'dessert' && mains(p) === 2 && !p.parts.some(m => m.items.some(i => i.role === 'side'))), city); }
    }
  });

  await t.test('9B.2: the three requests of the owner', async () => {
    const mumbai = await stage.person({ city: 'Mumbai', budget: 1500 }), lunch = { meal: 'lunch', people: 2, budget: 600, cuisines: ['North Indian', 'South Indian'], dessert: true };
    for (const match of ['either', 'both']) for (const mode of ['one', 'several', 'both']) {
      const found = await find(mumbai, { ...lunch, mode, match });
      assert.ok(found.options.length <= 2 && found.options.every(p => !p.complete && p.missing.includes('dessert') && p.kind === 'partial'), JSON.stringify(found.options.map(names)));
      for (const p of found.options) { sound(p, 'Mumbai', 600); assert.equal(mains(p), 2, names(p)); assert.doesNotMatch(names(p), /Pani Puri/); assert.equal(p.versus ?? p.cheapest ?? p.soonest, undefined, 'an incomplete plan is not compared'); }
      assert.match(found.reason, /no kitchen in Mumbai lists a dessert/);
      assert.equal(/North Indian main dish/.test(found.reason), match === 'both');
      // What can be changed is offered, each checked to give a complete plan, and nothing is changed by itself.
      assert.ok(found.changes.length > 0);
      for (const c of found.changes) { const next = await find(mumbai, { ...lunch, mode, match, ...c.set }); assert.ok(next.options[0].complete, c.say); assert.equal(Math.min(...next.options.map(p => p.total)), c.from, c.say); }
    }
    const pune = await stage.person({ city: 'Pune', budget: 1500 }), dinner = { meal: 'dinner', people: 2, budget: 900, dessert: true };
    const one = await find(pune, { ...dinner, mode: 'one' });
    assert.match(one.reason, /can be had in Pune, but no single kitchen has a main course and a dessert within ₹900/);
    assert.ok(one.options.length && one.options.every(p => !p.complete && mains(p) === 2 && p.cheapest === undefined));
    assert.ok(one.changes.some(c => c.set.mode === 'both'));
    for (const mode of ['several', 'both']) {
      const more = await find(pune, { ...dinner, mode });
      assert.ok(more.options.length > 1 && more.options.every(p => p.complete && mains(p) === 2 && p.parts.length === 2));
      for (const p of more.options) { sound(p, 'Pune', 900); assert.deepEqual(p.parts.flatMap(m => m.items).filter(i => i.role === 'side'), [], 'nothing that was not asked for'); }
      const [first, ...rest] = more.options, cheap = more.options.filter(p => p.cheapest);
      for (const p of rest) assert.deepEqual(p.versus, { rupees: +(p.total - first.total).toFixed(2), minutes: p.minutes - first.minutes });
      assert.ok(cheap.length <= 1 && cheap.every(p => more.options.every(o => o === p || o.total > p.total)));
      assert.equal(more.reason, undefined);
      if (mode === 'both') assert.match(more.note, /No single kitchen in Pune/);
    }
  });

  await t.test('9B.2: a reason is true, and a complete plan is complete, for varied requests in every city', async () => {
    const north = /butter chicken|dal makhani|paneer butter|chole bhature|aloo paratha|rajma|naan|roti|thali/i;
    for (const city of cities) for (const [n, body] of [
      { meal: 'lunch', people: 3, budget: 1200, cuisines: ['North Indian', 'South Indian'], match: 'both' }, { meal: 'dinner', people: 2, budget: 700, cuisines: ['Chinese', 'North Indian'] },
      { meal: 'dinner', people: 4, budget: 1500, foods: ['biryani'], side: true }, { meal: 'lunch', people: 2, budget: 900, foods: ['pani puri'], dessert: true }, { meal: 'dinner', people: 1, budget: 350, heat: 'mild', minutes: 35 }].entries()) {
      const user = await stage.person({ city, budget: 1500, ...(n % 2 ? { diet: 'veg', allergens: ['peanut'] } : {}) }), found = await find(user, { mode: 'both', ...body });
      const here_ = dishes.filter(d => kitchen.get(d.restaurant_id).city === city), at = `${city} ${JSON.stringify(body)} ${found.reason}`;
      assert.ok(found.options.length || found.reason, at);
      for (const p of found.options) {
        sound(p, city, body.budget, n % 2 ? { diet: 'veg', avoid: ['peanut'] } : {});
        assert.equal(mains(p), body.people, at + names(p));
        assert.equal(p.complete, !p.missing.length);
        if (p.complete && body.side) assert.ok(p.parts.some(m => m.items.some(i => i.role === 'side')), names(p));
        if (p.complete && body.dessert) assert.ok(p.parts.some(m => m.items.some(i => i.role === 'sweet')), names(p));
        if (p.complete && body.foods) for (const f of body.foods) assert.match(names(p), new RegExp(f, 'i'));
        if (body.minutes) assert.ok(p.minutes <= body.minutes);
      }
      assert.equal(new Set(found.options.map(p => p.complete)).size < 2, true, 'complete and incomplete plans are not mixed');
      if (/lists a North Indian main dish/.test(found.reason ?? '')) assert.deepEqual(here_.filter(d => north.test(d.name) && kitchen.get(d.restaurant_id).cuisine === 'North Indian').map(d => d.name), [], at);
      if (/lists a dessert/.test(found.reason ?? '')) assert.deepEqual(here_.filter(d => /gulab|rasmalai|halwa|kheer|jalebi|chikki|kulfi/i.test(d.name)).map(d => d.name), [], at);
      if (/lists a biryani/.test(found.reason ?? '')) assert.deepEqual(here_.filter(d => /biryani/i.test(d.name)).map(d => d.name), [], at);
      if (/lists a pani puri/.test(found.reason ?? '')) assert.deepEqual(here_.filter(d => /pani puri/i.test(d.name)).map(d => d.name), [], at);
    }
  });

  await t.test('two foods, a side, spice and time are kept', async () => {
    const user = await stage.person({ city: 'Pune', budget: 1500 });
    const two = await find(user, { mode: 'several', meal: 'meal', people: 2, budget: 800, foods: ['masala dosa', 'butter chicken'] });
    for (const p of two.options.filter(p => !p.missing.length)) { assert.match(names(p), /Masala Dosa/); assert.match(names(p), /Butter Chicken/); }
    assert.ok(two.options.length || two.reason);
    const mild = await find(user, { mode: 'one', meal: 'dinner', people: 1, budget: 500, heat: 'mild', minutes: 45 });
    for (const p of mild.options) { assert.ok(p.minutes <= 45); for (const i of p.parts[0].items.filter(i => i.role !== 'base')) assert.ok(byId.get(i.id).spice_level <= 2, i.name); }
    const side = await find(user, { mode: 'several', meal: 'dinner', people: 2, budget: 900, side: true });
    assert.ok(side.options.some(p => p.parts.length > 1 && p.covers.includes('side dish')), JSON.stringify(side.reason));
  });

  await t.test('the saved budget stays above what is asked, and the amount of the cart limits one kitchen only', async () => {
    const user = await stage.person({ city: 'Pune', budget: 400 });
    const found = await find(user, { mode: 'one', meal: 'dinner', people: 1, budget: 5000 });
    assert.deepEqual([found.limit, found.limited_by], [400, 'saved']);
    for (const p of found.options) sound(p, 'Pune', 400);
    const low = await find(user, { mode: 'one', meal: 'dinner', people: 4, budget: 40 });
    assert.deepEqual(low.options, []);
    assert.match(low.reason, /at least ₹|within your/);
    await find(user, { mode: 'one', meal: 'dinner', people: 0, budget: 40 }, 400);
    await find(user, { mode: 'one', meal: 'dinner', people: 2, budget: 400, foods: ['<script>'] }, 400);
  });

  await t.test('what is shown can be ordered as a plan', async () => {
    const user = await stage.person({ city: 'Pune', budget: 1500 }), { options: [p] } = await find(user, { mode: 'several', meal: 'lunch', people: 2, budget: 900, dessert: true });
    const r = await fetch(stage.base + '/api/plans', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify({ people: 2, budget: 900, parts: p.parts.map(m => ({ restaurant_id: m.restaurant_id, items: m.items.map(i => ({ dish_id: i.id, quantity: i.quantity, expected_price: i.price })) })) }) });
    const { plan } = await r.json();
    assert.deepEqual([r.status, plan.total, plan.people], [201, p.total, 2]);
  });
});
