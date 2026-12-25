// Genie and the weather, over the compiled app, MCP and a disposable database. The provider's reports are made up here.
import assert from 'node:assert/strict';
import test from 'node:test';
import { find, names, stageFor } from './talk.mjs';
import { origins } from '../server/auth/input.ts';
import { skyOf, source as provider } from '../server/weather.ts';

const url = process.env.TEST_DATABASE_URL;
const cities = Object.keys(origins);
const shop = (id, city, name, cuisine, more = {}) => ({ id, name, city, lat: origins[city][0], lng: origins[city][1], description: 'Good food', rating: 4.4, cuisine, is_open: true, open_hours: '10:00-23:00', price_band: 1, ...more });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, veg_type: 'veg', jain_friendly: false, spice_level: 2, allergens: [], prep_minutes: 10, rating: 4.4, ...extra });
const places = cities.flatMap((city, c) => { const r = n => `R${c + 1}0${n}`; return [shop(r(1), city, 'Wok One', 'Chinese'), shop(r(2), city, 'Green Bowl', 'Healthy'), shop(r(3), city, 'Curry House', 'North Indian'), shop(r(4), city, 'Rice Place', 'Biryani'),
  shop(r(5), city, 'Roll Stop', 'Street Food'), shop(r(6), city, 'Thali House', 'North Indian'), shop(r(7), city, 'Shut Hut', 'North Indian', { is_open: false })]; });
const menu = cities.flatMap((_, c) => { const r = n => `R${c + 1}0${n}`, d = n => `D${c + 1}0${String(n).padStart(2, '0')}`; return [
  food(d(1), r(1), 'Veg Hakka Noodles', 160, { rating: 4.2 }), food(d(2), r(1), 'Egg Noodles', 150, { rating: 4.3, veg_type: 'egg', allergens: ['egg'] }), food(d(3), r(2), 'Quinoa Salad', 180, { rating: 4.2 }), food(d(4), r(3), 'Dal Makhani', 190, { rating: 4.2 }), food(d(5), r(3), 'Jeera Rice', 90),
  food(d(6), r(3), 'Butter Chicken', 260, { veg_type: 'nonveg', allergens: ['dairy'] }), food(d(7), r(4), 'Veg Dum Biryani', 200, { rating: 4.8 }), food(d(8), r(5), 'Paneer Kathi Roll', 120, { rating: 4.6 }), food(d(9), r(6), 'Veg Thali', 180, { rating: 4.7 }),
  food(d(10), r(7), 'Millet Khichdi', 100, { rating: 4.9 }), food(d(11), r(6), 'Aloo Paratha', 110, { rating: 4.1, prep_minutes: 45, allergens: ['gluten'] }), food(d(12), r(4), 'Lemon Rice', 110, { rating: 4.1 })]; });
const rainy = ['Veg Hakka Noodles', 'Egg Noodles', 'Dal Makhani'], open = 'warm food for a quiet day';

test('Genie and the weather', { skip: !url }, async t => {
  const now = {}, asked = [];
  let broken = false;
  const service = { read: async city => { asked.push(city); if (broken || !now[city]) return; const [code, temperature, condition] = now[city];
    return { city, sky: skyOf(code, temperature), condition, code, temperature, precipitation: 0, observed_at: '2026-12-25T07:15:00.000Z', fetched_at: '2026-12-25T07:20:00.000Z', valid_until: '2026-12-25T07:35:00.000Z', source: provider }; } };
  const all = value => { for (const city of cities) now[city] = value; };
  const wet = [61, 24.4, 'Light rain'], hot = [0, 38, 'Clear sky'], cool = [3, 12, 'Overcast'], mild = [3, 26, 'Overcast'];
  const stage = await stageFor(url, { restaurants: places, dishes: menu }, 'weather', service);
  t.after(() => stage.close());
  const kind = { rainy, cool: ['Dal Makhani', 'Butter Chicken', 'Aloo Paratha'], hot: ['Quinoa Salad', 'Lemon Rice'] };

  await t.test('in all six cities rain, heat and cool weather bring their food forward, and say whose report it is', async () => {
    for (const [i, city] of cities.entries()) for (const [sky, w] of [['rainy', wet], ['hot', hot], ['cool', cool]].filter((_, j) => i < 1 || j === i % 3)) {
      all(mild); now[city] = w;
      const user = await stage.person({ city, diet: 'nonveg' }), body = await user.say('Something good for this weather');
      assert.equal(body.usage.model_calls, 0);
      assert.ok(kind[sky].includes(names(body)[0]), `${city} ${sky}: ${names(body)}`);
      assert.deepEqual([body.weather.by, body.weather.sky, body.weather.report.city, body.weather.report.source.name], ['provider', sky, city, 'Open-Meteo']);
      assert.ok(body.weather.says.startsWith(`Open-Meteo reports ${w[2].toLowerCase()} and ${Math.round(w[1])} °C in ${city}, so usual `), body.weather.says);
      assert.ok(body.reply.includes(body.weather.says));
      assert.deepEqual([(await user.cart()).items, await user.orders(), body.awaiting_approval], [[], 0, false]);
    }
  });

  await t.test('unasked it moves a dish a little, hides nothing and speaks only about what it moved', async () => {
    all(mild);
    const plain = await (await stage.person()).say(open, find());
    assert.equal(plain.weather, undefined, 'neutral weather is not mentioned');
    all(wet);
    const body = await (await stage.person()).say(open, find());
    assert.match(body.weather.says, /^Open-Meteo reports light rain and 24 °C in Pune, so I gave .*(?:Noodles|Dal Makhani).* a little more weight\.$/);
    assert.ok(body.trace.some(x => x.weather && x.args.exclude_families.includes('biryani')));
    assert.equal(names(body)[0], names(plain)[0], 'half a star better stays ahead');
    const moved = body.options.filter(d => body.weather.dishes.includes(d.id));
    for (const d of moved) { const was = names(plain).indexOf(d.name); assert.ok(rainy.includes(d.name) && (was < 0 || names(body).indexOf(d.name) < was)); }
  });

  await t.test('what is named or asked for comes before the weather', async () => {
    all(wet);
    const user = await stage.person({ budget: 800 });
    for (const [message, args] of [['veg dum biryani', { dish: 'veg dum biryani' }], ['the fastest food', { mode: 'fastest' }], ['kuch halka dikhao', {}]]) assert.equal((await user.say(message, find(args))).weather, undefined, message);
    const named = await user.say('baarish ho rahi hai, veg dum biryani chahiye', find({ dish: 'veg dum biryani' }));
    assert.deepEqual([names(named), named.weather], [['Veg Dum Biryani'], undefined]);
    const healthy = await user.say('something healthy for this weather', find({ category: 'healthy' }), { text: 'Here is a healthy dish.' });
    assert.ok(names(healthy).every(n => ['Quinoa Salad'].includes(n)), 'a kind that was asked for is not left for the weather');
  });

  await t.test('diet, allergens, budget, time and closed kitchens hold for what the weather looks up', async () => {
    all(wet);
    const careful = await (await stage.person({ diet: 'veg', allergens: ['egg'], budget: 170 })).say('baarish ho rahi hai');
    assert.deepEqual(names(careful)[0], 'Veg Hakka Noodles');
    assert.ok(careful.options.every(d => d.veg_type === 'veg' && d.price <= 170 && !d.allergens.includes('egg')), names(careful).join());
    assert.ok(!names(careful).includes('Millet Khichdi'), 'a closed kitchen stays closed');
    const cheap = await (await stage.person()).say('baarish ho rahi hai, 130 tak kuch');
    assert.ok(cheap.options.every(d => d.price <= 130));
    assert.match(cheap.weather.says, /^Aapne kaha baarish ho rahi hai\. Aapki limits mein baarish wala khana nahi mila/);
    all(cool);
    const quick = await (await stage.person()).say('something good for this weather within 30 minutes');
    assert.ok(quick.options.every(d => d.minutes <= 30), 'the paratha takes 45');
  });

  await t.test('what the person says is theirs, wins over the report, and holds for an hour', async () => {
    all(hot);
    const user = await stage.person();
    const body = await user.say('baarish ho rahi hai');
    assert.deepEqual([body.usage.model_calls, body.weather.by, body.weather.sky, body.weather.report], [0, 'person', 'rainy', undefined]);
    assert.match(body.weather.says, /^Aapne kaha baarish ho rahi hai, isliye baarish wala khana pehle hai: /);
    assert.doesNotMatch(body.reply, /Open-Meteo|°C/);
    assert.equal((await user.say('something good for this weather')).weather.by, 'person', 'this weather is the one they spoke of');
    const later = await user.say(open, find());
    assert.equal(later.weather?.by ?? 'person', 'person');
    stage.at('2026-12-25T14:30:00+05:30');
    assert.notEqual((await user.say('something good for this weather')).weather.by, 'person', 'after an hour the report counts again');
    stage.at('2026-12-25T13:00:00+05:30');
    all(wet);
    const dry = await stage.person();
    assert.equal((await dry.say('it is not raining, show me something nice', find())).weather, undefined);
    assert.equal((await dry.say(open, find())).weather, undefined);
  });

  await t.test('without a report nothing is claimed, food is still found, and their own word still counts', async () => {
    broken = true;
    const user = await stage.person(), body = await user.say('something good for this weather');
    assert.ok(body.options.length > 2);
    assert.match(body.weather.says, /^I cannot see the weather in Pune right now, so it changed nothing here\./);
    assert.deepEqual([body.weather.report, body.weather.dishes, body.weather.sky], [undefined, [], undefined]);
    assert.doesNotMatch(body.reply, /Open-Meteo|°C|raining and/);
    assert.ok(rainy.includes(names(await user.say("it's raining"))[0]));
    assert.equal((await (await stage.person()).say(open, find())).weather, undefined);
    broken = false;
    all(mild);
    assert.match((await (await stage.person()).say('something good for this weather')).weather.says, /neither rainy, cool nor hot/);
  });

  await t.test('whole meals follow it too, within their limits', async () => {
    all(wet);
    const user = await stage.person({ budget: 600 }), body = await user.say('a complete meal for this rainy evening');
    assert.equal(body.usage.model_calls, 0);
    const mains = body.meals[0].items.filter(i => i.role !== 'base' && i.role !== 'side').map(i => i.name);
    assert.ok(mains.every(n => rainy.includes(n)), mains.join());
    assert.match(body.weather.says, /^You said it is raining/);
    assert.ok(body.meals.every(m => m.total <= 600 && new Set(m.items.map(i => i.restaurant_id)).size === 1));
    assert.equal((await user.cart()).items.length, 0);
    for (const meal of [body, await (await stage.person({ budget: 150 })).say('a complete meal, it is raining')]) {
      const fit = (meal.meals ?? []).flatMap(m => m.items).filter(i => rainy.includes(i.name));
      assert.equal(/Nothing I found/.test(meal.weather?.says ?? ''), !!meal.meals && !fit.length, 'every dish of a meal counts for what is said');
    }
    const other = await (await stage.person({ budget: 600, diet: 'veg' })).say('a complete meal for this weather');
    assert.equal(other.weather.by, 'provider');
    assert.ok(other.meals.every(m => m.items.every(i => i.veg_type === 'veg')));
  });

  await t.test('after a change of city only the weather there counts, and nobody gets the word of another', async () => {
    all(undefined); now.Pune = wet; now.Delhi = hot;
    const user = await stage.person();
    assert.equal((await user.say("it's raining, what should I eat")).weather.sky, 'rainy');
    await stage.database.db.$client.query(`update profiles set city='Delhi',latitude=28.6139,longitude=77.209 where user_id=(select user_id from conversations order by created_at desc limit 1)`);
    asked.length = 0;
    const there = await user.say('something good for this weather');
    assert.deepEqual([there.city, there.weather.by, there.weather.sky, there.weather.report.city, new Set(asked)], ['Delhi', 'provider', 'hot', 'Delhi', new Set(['Delhi'])]);
    now.Pune = undefined;
    assert.equal((await (await stage.person()).say(open, find())).weather, undefined);
  });

  await t.test('the tools a client sees stay the same eight, without a weather among them', async () => {
    const user = await stage.person();
    const list = await (await fetch(stage.base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer ' + user.token }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })).text();
    assert.equal(JSON.parse(list.replace(/^[\s\S]*?data: /, '')).result.tools.length, 8);
    assert.doesNotMatch(list, /weather|rainy/i);
  });
});
