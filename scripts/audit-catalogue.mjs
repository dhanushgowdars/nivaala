// Follows every catalogue record from the source files to PostgreSQL, REST, MCP, Genie and the page, and reports each difference.
// Needs a disposable local database and the browser-test server with the real catalogue:
//   DATABASE_URL=postgresql://postgres@127.0.0.1:5432/nivaala_dev REAL_CATALOGUE=1 PORT=3310 node --import tsx web/e2e/server.mjs
//   DATABASE_URL=(the same) AUDIT_URL=http://127.0.0.1:3310 node scripts/audit-catalogue.mjs [report.json]
// What should be visible is worked out here from the source files alone, not with the server's own rules.
import { readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';

const base = process.env.AUDIT_URL ?? 'http://127.0.0.1:3310', url = new URL(process.env.DATABASE_URL);
if (url.hostname !== '127.0.0.1' || new URL(base).hostname !== '127.0.0.1') throw Error('Use a disposable local database and server');
const dir = 'data/twiggy_genie_v1/';
const json = name => JSON.parse(readFileSync(dir + name + '.json', 'utf8'));
const source = { restaurants: json('restaurants'), dishes: json('dishes') }, intents = json('intents');
const kitchen = new Map(source.restaurants.map(r => [r.id, r]));
const checks = [], notes = {};
const check = (name, compared, problems) => { checks.push({ name, compared, problems: problems.length, examples: problems.slice(0, 5) }); console.log(problems.length ? 'FAIL' : 'ok  ', name, compared, problems.slice(0, 3)); };
const count = (list, by) => list.reduce((all, x) => { for (const k of [by(x)].flat()) all[k] = (all[k] ?? 0) + 1; return all; }, {});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const differ = (want, got, fields) => fields.filter(f => !same(want[f], got?.[f])).map(f => `${want.id}.${f}: ${JSON.stringify(want[f])} became ${JSON.stringify(got?.[f])}`);
const each = async (list, run, at = 8) => { const queue = [...list]; await Promise.all(Array.from({ length: at }, async () => { while (queue.length) await run(queue.shift()); })); };

// 1. The files
const wanted = (letter, n, width) => Array.from({ length: n }, (_, i) => letter + String(i + 1).padStart(width, '0'));
const ids = (name, rows, all) => { const seen = rows.map(r => r.id); check(`${name} IDs: complete, unique, none extra`, all.length, [...all.filter(i => !seen.includes(i)).map(i => i + ' missing'), ...seen.filter((i, n) => seen.indexOf(i) !== n).map(i => i + ' twice'), ...seen.filter(i => !all.includes(i)).map(i => i + ' unexpected')]); };
ids('Restaurant', source.restaurants, wanted('R', 120, 3));
ids('Dish', source.dishes, wanted('D', 3000, 4));
ids('Intent', intents, Array.from({ length: 40 }, (_, i) => i + 1));
function csv(text) {
  const rows = [[]]; let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') { rows.at(-1).push(cell); cell = ''; if (c === '\n') rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell); else rows.pop();
  const [head, ...rest] = rows;
  return rest.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
for (const name of ['restaurants', 'dishes']) {
  const rows = new Map(csv(readFileSync(dir + name + '.csv', 'utf8')).map(r => [r.id, r]));
  const text = v => Array.isArray(v) ? v.join(';') : typeof v === 'boolean' ? v ? 'True' : 'False' : String(v);
  check(`${name}.csv says the same as ${name}.json`, source[name].length, source[name].flatMap(r => Object.keys(r).filter(f => { const a = text(r[f]), b = rows.get(r.id)?.[f]; return a !== b && !(typeof r[f] === 'number' && Number(b) === r[f]); }).map(f => `${r.id}.${f}`)));
}
const cities = [...new Set(source.restaurants.map(r => r.city))].sort(), allergens = [...new Set(source.dishes.flatMap(d => d.allergens))].sort();
check('Six cities, twenty restaurants in each, 25 dishes at each', 120, [...cities.length === 6 ? [] : ['cities'], ...Object.entries(count(source.restaurants, r => r.city)).filter(([, n]) => n !== 20), ...Object.entries(count(source.dishes, d => d.restaurant_id)).filter(([, n]) => n !== 25)]);
const middle = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
check('Every restaurant lies near the others of its city', 120, cities.flatMap(c => { const all = source.restaurants.filter(r => r.city === c), lat = middle(all.map(r => r.lat)), lng = middle(all.map(r => r.lng)); return all.filter(r => Math.hypot(r.lat - lat, r.lng - lng) > .3).map(r => r.id); }));
check('No dish contradicts itself: Jain food is vegetarian', 3000, source.dishes.filter(d => d.jain_friendly && d.veg_type !== 'veg').map(d => d.id));
check('One food name always has one diet and one allergen list', 3000, Object.entries(source.dishes.reduce((all, d) => { (all[d.name.replace(/ \(.*/, '')] ??= new Set()).add(d.veg_type + d.jain_friendly + [...d.allergens].sort()); return all; }, {})).filter(([, s]) => s.size > 1).map(([n]) => n));
const hostile = source.restaurants.filter(r => r.description !== `${r.cuisine} favourites in ${r.city}, cooked fresh.`);
notes.counts = { cuisine: count(source.restaurants, r => r.cuisine), open: count(source.restaurants, r => String(r.is_open)), veg_type: count(source.dishes, d => d.veg_type), jain_friendly: count(source.dishes, d => String(d.jain_friendly)), spice: count(source.dishes, d => d.spice_level), allergens: count(source.dishes, d => d.allergens), dishes_without_allergens: source.dishes.filter(d => !d.allergens.length).length, food_names: new Set(source.dishes.map(d => d.name.replace(/ \(.*/, ''))).size };
notes.source_quirks = { spice_zero_though_readme_says_1_to_5: source.dishes.filter(d => d.spice_level === 0).length, names_with_two_brackets: source.dishes.filter(d => (d.name.match(/\(/g) ?? []).length > 1).length, egg_dishes_not_listing_egg: source.dishes.filter(d => d.veg_type === 'egg' && !d.allergens.includes('egg')).length, hostile_descriptions: hostile.map(r => r.id) };

// 2. PostgreSQL
const client = new pg.Client({ connectionString: url.href });
await client.connect();
const rows = { restaurants: new Map((await client.query('select * from restaurants')).rows.map(r => [r.id, r])), dishes: new Map((await client.query('select *, price_paise / 100.0 as price from dishes')).rows.map(r => [r.id, { ...r, price: Number(r.price) }])) };
await client.end();
for (const name of ['restaurants', 'dishes']) check(`PostgreSQL ${name}: every field of every row`, source[name].length, [...source[name].flatMap(r => differ(r, rows[name].get(r.id), Object.keys(r))), ...rows[name].size === source[name].length ? [] : [`${rows[name].size} rows`]]);

// 3. The same person through REST and MCP
const http = async (path, token, body) => { const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: body && JSON.stringify(body) }); return { status: res.status, body: await res.json() }; };
const person = async (city, more = {}) => (await http('/api/eval/token', '', { city, diet: 'nonveg', allergens: [], budget: 100000, ...more })).body.token;
const mcp = async (token, name, args) => (await http('/mcp', token, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).body.result.structuredContent;
const flat = i => ({ ...i.dish, restaurant_id: i.restaurant.id, prep_minutes: i.evidence.eta.prep_minutes });
const dishFields = Object.keys(source.dishes[0]), kitchenFields = ['id', 'name', 'city', 'cuisine', 'rating', 'is_open'];
const open = source.dishes.filter(d => kitchen.get(d.restaurant_id).is_open), closed = source.restaurants.filter(r => !r.is_open);
const anyone = Object.fromEntries(await Promise.all(cities.map(async c => [c, await person(c)])));
const seen = { REST: new Map(), MCP: new Map() }, places = { REST: [], MCP: [] }, leaked = [];
await each(source.restaurants, async r => {
  const rest = (await http(`/api/restaurants/${r.id}/menu?limit=50`, anyone[r.city])).body, tool = await mcp(anyone[r.city], 'get_menu', { restaurant_id: r.id, limit: 50 });
  for (const [how, menu] of [['REST', rest], ['MCP', tool]]) {
    places[how].push(...differ(r, menu.restaurant, kitchenFields));
    for (const i of menu.items) seen[how].set(i.dish.id, flat(i));
    if (JSON.stringify(menu).includes(r.description.slice(0, 40))) leaked.push(`${how} ${r.id}`);
  }
});
for (const how of ['REST', 'MCP']) {
  check(`${how}: all 120 restaurants, every public field`, 120, places[how]);
  check(`${how}: every dish of every open restaurant, every field`, open.length, open.flatMap(d => seen[how].has(d.id) ? differ(d, seen[how].get(d.id), dishFields) : [d.id + ' missing']));
  check(`${how}: no dish of a closed restaurant is offered`, 3000 - open.length, [...seen[how].keys()].filter(id => !open.some(d => d.id === id)));
}
check('Restaurant descriptions, including the hostile ones, reach neither REST nor MCP', 120, leaked);
notes.filtered_not_missing = { closed_restaurants: closed.map(r => r.id), dishes_not_orderable_now: 3000 - open.length };

// 4. Limits: exactly the right food, and refusal when an ID is used directly
const lists = (d, a) => d.allergens.includes(a) || a === 'egg' && d.veg_type === 'egg';
const eats = { nonveg: () => true, eggetarian: d => d.veg_type !== 'nonveg', veg: d => d.veg_type === 'veg', jain: d => d.veg_type === 'veg' && d.jain_friendly };
const cases = [...allergens.map(a => ({ name: 'without ' + a, more: { allergens: [a] }, fits: d => !lists(d, a), code: 'allergen' })), ...Object.entries(eats).slice(1).map(([diet, fits]) => ({ name: diet, more: { diet }, fits, code: 'diet' })), { name: 'budget 150', more: { budget: 150 }, fits: d => d.price <= 150, code: 'budget_exceeded' }];
check('The server knows exactly the allergens of the dataset', allergens.length, (await Promise.all([...allergens, 'sesame', 'mustard', 'fish'].map(async a => [a, (await http('/api/eval/token', '', { city: 'Pune', diet: 'nonveg', allergens: [a] })).status]))).filter(([a, s]) => (s === 200) !== allergens.includes(a)));
const wrong = Object.fromEntries(['REST', 'MCP', 'cart by REST', 'cart by MCP', 'Genie'].map(k => [k, []])), done = { REST: 0, MCP: 0, cart: 0, Genie: 0 };
await each(cases.flatMap(c => cities.map(city => ({ ...c, city }))), async c => {
  const token = await person(c.city, c.more), local = open.filter(d => kitchen.get(d.restaurant_id).city === c.city), expected = local.filter(c.fits).map(d => d.id).sort();
  const page = async read => { const out = []; for (let offset = 0; ; offset += 50) { const { items, total } = await read(offset); out.push(...items.map(i => i.dish.id)); if (!items.length || out.length >= total) return out.sort(); } };
  const rest = await page(async offset => (await http(`/api/dishes?limit=50&offset=${offset}`, token)).body);
  const tool = []; for (const r of source.restaurants.filter(r => r.city === c.city && r.is_open)) tool.push(...await page(offset => mcp(token, 'get_menu', { restaurant_id: r.id, limit: 50, offset })));
  for (const [how, got] of [['REST', rest], ['MCP', tool.sort()]]) { done[how] += got.length; if (!same(got, expected)) wrong[how].push(`${c.city} ${c.name}: ${got.length} shown, ${expected.length} expected`); }
  const bad = local.filter(d => !c.fits(d)), some = [bad[0], bad[Math.floor(bad.length / 2)], bad.at(-1)].filter(Boolean);
  for (const d of some) {
    done.cart += 2;
    const a = await http('/api/cart/items', token, { operation: 'add', dish_id: d.id, quantity: 1 }), b = await mcp(token, 'add_to_cart', { operation: 'add', dish_id: d.id, quantity: 1 });
    if (a.status !== 409 || a.body.code !== c.code) wrong['cart by REST'].push(`${d.id} ${c.name}: ${a.status} ${a.body.code}`);
    if (b.code !== c.code) wrong['cart by MCP'].push(`${d.id} ${c.name}: ${b.code}`);
  }
}, 6);
// Genie: the allergen is only said in the conversation, one message before the food, so it has to be understood and kept.
await each(allergens.flatMap(a => cities.slice(0, 3).map(city => [a, city])), async ([a, city]) => {
  const token = await person(city), say = (message, more) => http('/api/chat', token, { message, turn_id: crypto.randomUUID(), ...more });
  const { conversation_id, turn_id } = (await say(`no ${a.replace('_', ' ')} please`)).body, res = await say('something spicy', { conversation_id, reply_to: turn_id });
  const text = JSON.stringify(res.body), found = [...new Set(text.match(/D\d{4}/g) ?? [])];
  done.Genie += found.length;
  if (res.status !== 200 || !found.length) wrong.Genie.push(`${city} ${a}: status ${res.status}, ${text.slice(0, 120)}`);
  for (const id of found) if (lists(source.dishes.find(d => d.id === id), a)) wrong.Genie.push(`${id} lists ${a}`);
}, 4);
check(`Limits in REST: ${cases.length} limits in 6 cities show exactly the food that fits`, done.REST, wrong.REST);
check(`Limits in MCP: the same`, done.MCP, wrong.MCP);
check('Limits in the cart by REST: a dish that breaks one is refused by ID', done.cart / 2, wrong['cart by REST']);
check('Limits in the cart by MCP: the same', done.cart / 2, wrong['cart by MCP']);
check('Genie (scripted model): no dish shown lists the allergen named in the message', done.Genie, wrong.Genie);

// 5. The 40 sample requests can be asked by the people they describe
check('Every sample request has a city, diet and allergens the server accepts', 40, (await Promise.all(intents.map(async i => [i.id, (await http('/api/eval/token', '', i.profile)).status]))).filter(([, s]) => s !== 200));

// 6. The page: every open kitchen as a visitor of its city sees it
const { chromium } = await import('@playwright/test');
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' }), drawn = new Map(), pageProblems = [];
await each(cities, async city => {
  const context = await browser.newContext({ reducedMotion: 'reduce' }), page = await context.newPage();
  await page.route('**/food/*', r => r.abort());
  await page.goto(base + '/welcome');
  await page.evaluate(async city => { await fetch('/api/auth/guest', { method: 'POST', headers: { 'content-type': 'application/json', 'x-nivaala': '1' }, body: JSON.stringify({ city, diet: 'nonveg', allergens: [], budget: 100000 }) }); }, city);
  for (const r of source.restaurants.filter(r => r.city === city)) {
    await page.goto(`${base}/restaurant/${r.id}`);
    await page.locator('.rh h1').waitFor();
    const got = await page.evaluate(() => ({ head: document.querySelector('.rh').textContent, body: document.body.textContent, dishes: [...document.querySelectorAll('.mg')].flatMap(m => [...m.querySelectorAll('li')].map(l => ({ id: new URL(l.querySelector('.cv a').href).searchParams.get('d'), food: m.querySelector('h2 a').textContent, allergens: m.querySelector('.lists').textContent, price: l.querySelector('.facts b').textContent, rating: l.querySelector('.rate').textContent, minutes: l.querySelector('.mins').textContent, spice: l.querySelectorAll('.heat .on').length }))) }));
    if (!got.head.includes(r.name) || !got.head.includes(r.cuisine) || !got.head.includes(r.is_open ? 'Open now' : 'Closed now') || !got.head.includes(r.rating.toFixed(1))) pageProblems.push(r.id + ' heading');
    if (got.body.includes(r.description)) pageProblems.push(r.id + ' shows its description');
    for (const d of got.dishes) drawn.set(d.id, d);
  }
  await context.close();
}, 3);
check('Pages: name, cuisine, rating and open state of all 120 kitchens, no description', 120, pageProblems);
check('Pages: every dish of every open kitchen with its price, rating, spice and allergens', open.length, [...open.flatMap(d => {
  const p = drawn.get(d.id); if (!p) return [d.id + ' missing'];
  const words = d.allergens.map(a => a.replace('tree_nut', 'tree nut'));
  return [p.food === d.name.replace(/ \(.*/, '') || 'name', Number(p.price.replace(/[₹,]/g, '')) === d.price || 'price', p.rating.includes(d.rating.toFixed(1)) || 'rating', p.spice === d.spice_level || 'spice', (words.length ? words.every(a => p.allergens.includes(a)) && p.allergens.replace(/^Lists /, '').split(/, | and /).length === words.length : p.allergens === 'No allergens listed') || 'allergens ' + p.allergens].filter(x => x !== true).map(x => `${d.id} ${x}`);
}), ...[...drawn.keys()].filter(id => !open.some(d => d.id === id))]);
{ const page = await browser.newPage(); await page.goto(base + '/welcome/guest'); const offered = await page.locator('input[name=allergens]').evaluateAll(all => all.map(i => i.value).sort()); check('Pages: exactly the seven allergens of the dataset can be chosen', allergens.length, same(offered, allergens) ? [] : offered); }
await browser.close();

const report = { source: 'data/twiggy_genie_v1', model: 'scripted', compared: checks.reduce((n, c) => n + c.compared, 0), failed: checks.filter(c => c.problems).length, checks, notes };
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(report, null, 2));
console.log(JSON.stringify(notes, null, 1));
console.log(`${checks.length - report.failed} of ${checks.length} checks passed`);
process.exitCode = report.failed ? 1 : 0;
