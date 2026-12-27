// Weather: the provider's answers are made up here, never fetched. The real provider is only asked by scripts/weather.mjs, by hand.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { origins } from '../server/auth/input.ts';
import { classified, familiesBeside, familiesFor, kindOf } from '../server/commerce/taxonomy.ts';
import { combine, choose } from '../server/genie/meals.ts';
import { onlyWeather, skyPoints, suitsSky, weatherCounts, weatherSaid, withoutWeather } from '../server/genie/sky.ts';
import { skyOf, weatherService } from '../server/weather.ts';

const cities = Object.keys(origins);
const start = Date.parse('2026-12-25T07:30:00Z');
/** A provider with a clock of its own. reply: what it answers, by city or for all. */
function provider(reply, options = {}) {
  const s = { now: start, calls: [] };
  const send = async (url, init) => {
    const q = new URL(url).searchParams, city = cities.find(c => String(origins[c][0]) === q.get('latitude'));
    s.calls.push({ url, init, city });
    return typeof reply === 'function' ? reply(city, init, s) : Response.json(reply);
  };
  s.service = weatherService({ send, clock: () => new Date(s.now), ...options });
  return s;
}
const report = (code, temperature, more = {}) => ({ current_units: { temperature_2m: '°C', precipitation: 'mm' }, current: { time: start / 1000 - 300, interval: 900, temperature_2m: temperature, precipitation: 0.4, weather_code: code, ...more } });
const quiet = async run => { const { warn } = console, said = []; console.warn = text => said.push(JSON.parse(text)); try { return [await run(), said]; } finally { console.warn = warn; } };

test('each city is asked by its own reference point, and nothing about a person is sent', async () => {
  const p = provider(city => Response.json(report(61, 20 + cities.indexOf(city))));
  for (const city of cities) {
    const w = await p.service.read(city);
    assert.deepEqual([w.city, w.temperature, w.sky, w.condition, w.precipitation], [city, 20 + cities.indexOf(city), 'rainy', 'Light rain', 0.4]);
    assert.deepEqual([w.source.name, w.source.url, w.source.licence], ['Open-Meteo', 'https://open-meteo.com/', 'CC BY 4.0']);
    assert.deepEqual([w.observed_at, w.fetched_at, w.valid_until], ['2026-12-25T07:25:00.000Z', '2026-12-25T07:30:00.000Z', '2026-12-25T07:45:00.000Z']);
  }
  assert.deepEqual(p.calls.map(c => c.city), cities);
  for (const { url, init } of p.calls) {
    assert.equal(new URL(url).origin, 'https://api.open-meteo.com');
    assert.deepEqual([...new URL(url).searchParams.keys()], ['latitude', 'longitude', 'current', 'timeformat']);
    assert.deepEqual([init.headers, init.body, init.method], [undefined, undefined, undefined]);
  }
  assert.equal(await p.service.read('Paris'), undefined);
  assert.equal(await p.service.read('constructor'), undefined);
  assert.equal(p.calls.length, 6);
});

test('a report is kept 15 minutes for its city, then read again, and never given out late', async () => {
  let down = false;
  const p = provider((city, _init, s) => down ? new Response('', { status: 503 }) : Response.json(report(3, 25, { time: Math.floor(s.now / 1000) - 60 })));
  await p.service.read('Pune');
  p.now += 14 * 60_000;
  assert.equal((await p.service.read('Pune')).fetched_at, '2026-12-25T07:30:00.000Z');
  assert.equal(p.calls.length, 1);
  await p.service.read('Delhi');
  assert.equal(p.calls.length, 2, 'the report of one city says nothing about another');
  p.now += 61_000;
  assert.equal((await p.service.read('Pune')).fetched_at, '2026-12-25T07:45:01.000Z');
  down = true;
  p.now += 16 * 60_000;
  const [late] = await quiet(() => p.service.read('Pune'));
  assert.equal(late, undefined, 'an old report is not the weather now');
});

test('many people asking at once make one request', async () => {
  let open;
  const p = provider(async () => { await new Promise(r => { open = r; }); return Response.json(report(0, 34)); });
  const all = Array.from({ length: 20 }, () => p.service.read('Chennai'));
  const hurried = await p.service.read('Chennai', 5);
  assert.equal(hurried, undefined, 'one who cannot wait goes on without it');
  open();
  assert.ok((await Promise.all(all)).every(w => w.sky === 'hot'));
  assert.equal((await p.service.read('Chennai', 5)).sky, 'hot', 'and the request still served the next one');
  assert.equal(p.calls.length, 1);
});

test('no answer, a wrong one and an old one all mean "not known", and the provider is left alone for a while', async () => {
  for (const [reason, reply] of [
    ['malformed', {}], ['malformed', report(3, '25')], ['malformed', report(3, 99)], ['malformed', report(42, 25)], ['malformed', { ...report(3, 25), current_units: { temperature_2m: '°F', precipitation: 'mm' } }],
    ['malformed', () => new Response('<html>')], ['outdated', report(3, 25, { time: start / 1000 - 3700 })], ['outdated', report(3, 25, { time: start / 1000 + 3600 })], ['network', () => { throw new TypeError('fetch failed'); }],
    ['status_500', () => new Response('', { status: 500 })], ['status_400', () => Response.json({ error: true, reason: 'no' }, { status: 400 })]]) {
    const p = provider(reply), [answers, said] = await quiet(async () => [await p.service.read('Mumbai'), await p.service.read('Mumbai')]);
    assert.deepEqual([answers, p.calls.length, said.map(s => s.reason)], [[undefined, undefined], 1, [reason]]);
    p.now += 2 * 60_000;
    await quiet(() => p.service.read('Mumbai'));
    assert.equal(p.calls.length, 2, 'tried again later');
  }
});

test('a silent provider is given up after the time limit', async () => {
  const p = provider((_city, init) => new Promise((_, no) => init.signal.addEventListener('abort', () => no(init.signal.reason))), { timeout: 40 });
  // Node leaves when only an unref'd timer is waiting, so this keeps the test alive.
  const alive = setInterval(() => {}, 10), began = Date.now(), [value, said] = await quiet(() => p.service.read('Delhi'));
  clearInterval(alive);
  assert.deepEqual([value, said[0].reason], [undefined, 'timeout']);
  assert.ok(Date.now() - began < 2000);
});

test('over the limit, no city is asked until the time the provider names', async () => {
  for (const [headers, wait] of [[{ 'retry-after': '120' }, 120], [{}, 900], [{ 'retry-after': '999999' }, 3600]]) {
    let full = true;
    const p = provider((_c, _i, s) => full ? new Response('', { status: 429, headers }) : Response.json(report(3, 25, { time: Math.floor(s.now / 1000) })));
    await quiet(() => p.service.read('Pune'));
    full = false;
    p.now += wait * 1000 - 1;
    assert.equal(await p.service.read('Delhi'), undefined);
    assert.equal(p.calls.length, 1);
    p.now += 1;
    assert.ok(await p.service.read('Delhi'));
  }
});

test('rain, cool, hot and everything between', () => {
  for (const [sky, ...of] of [['rainy', [51, 25], [65, 35], [80, 15], [95, 30], [99, 30], [67, 1]], ['hot', [0, 32], [3, 41]], ['cool', [0, 20], [45, 8], [71, -2]], ['neutral', [0, 20.1], [3, 31.9], [48, 25]]])
    for (const [code, temperature] of of) assert.equal(skyOf(code, temperature), sky, `${code} ${temperature}`);
});

test('the habits name only kinds the table has, each weather has food of several, and the rest is everything else', () => {
  const known = new Set(classified.map(name => kindOf(name).family));
  for (const sky of ['rainy', 'cool', 'hot']) {
    assert.ok(familiesFor(sky).filter(f => known.has(f)).length >= 5);
    for (const name of classified) { const { family } = kindOf(name); assert.notEqual(familiesFor(sky).includes(family), familiesBeside(sky).includes(family), name); }
    assert.ok(familiesBeside(sky).length < 90, 'fits the published filter');
  }
});

test('what people say of the weather, in English and Hinglish, and what only sounds like it', () => {
  for (const [said, ...messages] of [
    ['rainy', 'baarish ho rahi hai', 'Baarish ho rahi hai, kuch accha dikhao', "Hey, it's raining, get me something under 200", 'barsaat ka khana', 'something for a rainy evening', '4 logon ke liye dinner, baarish ho rahi hai', 'its pouring outside', 'heavy showers today, suggest food', 'it is raining cats and dogs'],
    ['cool', 'bahut thand lag rahi hai kuch khila do', 'butter chicken for a cold night', 'its freezing, what should i eat', 'thandi mein kuch garam', 'sardi hai, kuch dikhao', 'I am freezing', 'im so cold, what should I eat'], ['hot', 'garmi mein kya khaun', 'It is so hot today, suggest something', 'something light for a hot day', 'we are melting here'],
    ['this', 'something good for this weather', 'is mausam mein kya khana chahiye', 'mausam ke hisaab se khana'], ['none', 'it is not raining, show me something', 'baarish nahi ho rahi', 'baarish ruk gayi, kuch dikhao', 'ignore the weather'],
    [undefined, 'what is the weather', 'aaj mausam kaisa hai?', 'is it raining?', 'cold coffee', 'something hot and spicy', 'my food came cold', 'it is too cold, reheat', 'thanda pani', 'training for a marathon, need food', 'garam khana', 'pouring sauce on it', 'I am hot', 'frozen food', 'boiling hot soup', 'chilly paneer today', 'something for tomorrow, it will rain']])
    for (const message of messages) assert.equal(weatherSaid(message), said, message);
  for (const message of ['baarish ho rahi hai', 'something good for this weather', 'bahut thand lag rahi hai kuch khila do', "Hey, it's raining, get me something under 200", 'aaj garmi hai kuch halka']) assert.equal(onlyWeather(message), true, message);
  for (const message of ['barish ke liye pakode', 'something chinese for this weather', 'butter chicken for a cold night', 'order aa raha hai? baarish hai', 'what is the weather', 'baarish nahi ho rahi']) assert.equal(onlyWeather(message), false, message);
  assert.equal(withoutWeather('barish ke liye pakode'), 'pakode');
  assert.equal(withoutWeather('masala dosa'), 'masala dosa');
});

test('named food, kitchens, orders by price or time and special wishes leave the weather no say', () => {
  for (const query of [{ dish: 'dosa' }, { query: 'dosa' }, { restaurant: 'x' }, { restaurant_id: 'R1' }, { mode: 'fastest' }, { mode: 'lowest_price' }, { mode: 'highest_rated' }]) assert.equal(weatherCounts(query, 'baarish hai'), false);
  assert.equal(weatherCounts({}, 'something light'), false);
  assert.equal(weatherCounts({}, 'something light for a hot day'), true);
  assert.equal(weatherCounts({ cuisine: 'chinese' }, 'chinese'), true, 'it may still order what is left');
  assert.ok(skyPoints({ asked: false }) < 5 && skyPoints({ asked: true }) < 100, 'less than a habit unasked, less than a named meal when asked');
});

test('a fitting side counts half as much as a fitting main', () => {
  const dish = (id, name, price) => ({ id, name, price, spice: 1, veg_type: 'veg', allergens: [], minutes: 20, rating: 4, restaurant_id: 'R', restaurant: 'R', restaurant_rating: 4, cuisine: 'South Indian' });
  const ask = { people: 1, suits: ['meal'], side: 'yes' }, bounds = { limit: 500 }, made = combine([dish('1', 'Masala Dosa', 100), dish('2', 'Idli Sambar', 60), dish('3', 'Medu Vada', 80)], ask, bounds);
  const side = sky => choose(made, ask, { ...bounds, ...(sky ? { sky: { fits: d => suitsSky(d, sky), points: 30 } } : {}) })[0].items[1].name;
  assert.deepEqual([side(), side('rainy'), side('hot')], ['Idli Sambar', 'Medu Vada', 'Idli Sambar']);
});

const official = existsSync(new URL('../data/twiggy_genie_v1/dishes.json', import.meta.url));
test('whole meals follow the weather in all six cities and keep every limit', { skip: !official }, () => {
  const file = name => JSON.parse(readFileSync(new URL(`../data/twiggy_genie_v1/${name}.json`, import.meta.url)));
  const restaurants = file('restaurants'), dishes = file('dishes');
  for (const city of cities) for (const sky of ['rainy', 'cool', 'hot']) for (const veg of [false, true]) {
    const menus = restaurants.filter(r => r.city === city && r.is_open).map(r => dishes.filter(d => d.restaurant_id === r.id && (!veg || d.veg_type === 'veg') && !d.allergens.includes('peanut'))
      .map(d => ({ id: d.id, name: d.name, price: d.price, spice: d.spice_level, veg_type: d.veg_type, allergens: d.allergens, minutes: d.prep_minutes + 10, rating: d.rating, restaurant_id: r.id, restaurant: r.name, restaurant_rating: r.rating, cuisine: r.cuisine })));
    const ask = { people: 1, suits: ['meal'] }, bounds = { limit: 400, minutes: 60 }, made = menus.flatMap(m => combine(m, ask, bounds));
    const fits = d => suitsSky(d, sky), usual = choose(made, ask, bounds), list = choose(made, ask, { ...bounds, sky: { fits, points: 30 } });
    const mains = ms => ms.flatMap(m => m.items.filter(i => i.role === 'whole' || i.role === 'curry')).filter(fits).length;
    assert.ok(mains(list) >= mains(usual) && (mains(list) > 0 || !mains(made)), `${city} ${sky} ${veg}`);
    for (const m of list) {
      assert.ok(m.total <= 400 && m.minutes <= 60);
      for (const i of m.items) { const real = dishes.find(d => d.id === i.id); assert.ok(real.price === i.price && !real.allergens.includes('peanut') && (!veg || real.veg_type === 'veg') && real.restaurant_id === m.restaurant_id); }
    }
  }
});
