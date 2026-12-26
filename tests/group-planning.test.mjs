import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import pg from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import { seed } from '../server/commerce/seed.ts';
import { compatible } from '../server/commerce/search.ts';
import { assign, bounds, planGroup } from '../server/groups/plan.ts';

// The planner alone: which kitchen, which meal for whom, and nothing outside anybody's limits.
const food = (id, name, price, more = {}) => ({ id, name, price, spice: 2, veg_type: 'veg', jain_friendly: false, allergens: [], minutes: 30, rating: 4, ...more });
const place = (id, cuisine, dishes, rating = 4) => ({ id, name: 'Kitchen ' + id, cuisine, rating, dishes: dishes.map(d => ({ ...d, restaurant_id: id, restaurant: 'Kitchen ' + id, cuisine, restaurant_rating: rating })) });
const north = place('N', 'North Indian', [food('n1', 'Butter Chicken', 250, { veg_type: 'nonveg', allergens: ['dairy'] }), food('n2', 'Dal Makhani', 180, { allergens: ['dairy'] }), food('n3', 'Jeera Rice', 90), food('n4', 'Chole Bhature', 160, { allergens: ['gluten'], spice: 3 })]);
const south = place('S', 'South Indian', [food('s1', 'Masala Dosa', 140, { jain_friendly: true, minutes: 40 }), food('s2', 'Lemon Rice', 120, { jain_friendly: true, minutes: 40 }), food('s3', 'Medu Vada', 60, { jain_friendly: true, minutes: 40 })], 4.5);
const china = place('C', 'Chinese', [food('c1', 'Veg Hakka Noodles', 130, { minutes: 15, allergens: ['soy'] }), food('c2', 'Schezwan Fried Rice', 110, { minutes: 15, spice: 4, allergens: ['soy'] })], 3.4);
const eater = (id, more = {}) => ({ id, diet: 'nonveg', allergens: [], budget: 50_000, taste: {}, ...more });
const ask = (eaters, more = {}) => planGroup({ eaters, kitchens: [north, south, china], home: 'N', limit: 200_000, shared: [], ...more });
const paid = plan => plan.picks.reduce((sum, p) => sum + Math.round(p.meal.total * 100), 0);
/** What has to be true of every plan, whatever it is for. */
function sound(plan, eaters, limit = 200_000) {
  for (const pick of plan.picks) {
    const who = eaters.find(e => e.id === pick.person), part = plan.shared ? plan.shared.dish.price * 100 * plan.shared.quantity / eaters.length : 0;
    assert.ok(pick.meal.items.every(i => i.restaurant_id === plan.kitchen.id && compatible(i, who.diet, who.allergens)), plan.kind);
    assert.ok(Math.round(pick.meal.total * 100) + part <= who.budget + 1, `${plan.kind}: ${pick.person} pays ${pick.meal.total} and ${part / 100}`);
    assert.equal(pick.meal.total, pick.meal.items.reduce((sum, i) => sum + i.price * i.quantity, 0));
  }
  if (plan.shared) assert.ok(eaters.every(e => compatible(plan.shared.dish, e.diet, e.allergens)), 'shared food fits everybody');
  assert.ok(plan.total + (plan.shared ? plan.shared.dish.price * 100 * plan.shared.quantity : 0) <= limit);
}

test('people are put together for the most points within the sum, as trying everything would', () => {
  let seed = 7;
  const random = n => (seed = seed * 1103515245 + 12345 & 0x7fffffff) % n;
  for (let round = 0; round < 60; round++) {
    const lists = Array.from({ length: 2 + random(3) }, () => { let cost = 0, score = 0; return Array.from({ length: 1 + random(5) }, () => ({ cost: cost += 1 + random(90), score: score += 1 + random(40) })); });
    const room = 40 + random(500), all = lists.reduce((sums, l) => sums.flatMap(s => l.map(o => ({ cost: s.cost + o.cost, score: s.score + o.score }))), [{ cost: 0, score: 0 }]).filter(s => s.cost <= room);
    const found = assign(lists, room), best = Math.max(...all.map(s => s.score));
    if (!all.length) { assert.equal(found, undefined); continue; }
    assert.ok(found.reduce((n, o) => n + o.cost, 0) <= room);
    assert.equal(found.reduce((n, o) => n + o.score, 0), best);
  }
});

test('the kitchen is one that has a meal for everybody, and each meal keeps that person’s limits', () => {
  const eaters = [eater('a'), eater('b', { diet: 'jain', budget: 30_000 }), eater('c', { diet: 'veg', allergens: ['dairy'] })], out = ask(eaters);
  assert.deepEqual([out.checked, out.fitting, out.problem], [3, 1, undefined]);
  assert.ok(out.plans.every(p => p.kitchen.id === 'S' && p.picks.length === 3 && !p.missing.length));
  out.plans.forEach(p => sound(p, eaters));
  // The one with an allergy to soy is why the noodles are no alternative.
  assert.ok(ask([eater('a'), eater('b', { allergens: ['soy'] })]).plans.every(p => p.kitchen.id !== 'C'));
});

test('alternatives are really cheaper or faster, and each is another plan', () => {
  const eaters = [eater('a', { diet: 'veg' }), eater('b')], { plans, fitting } = ask(eaters), first = plans[0];
  assert.equal(fitting, 3);
  assert.equal(first.kind, 'best');
  const cheaper = plans.find(p => p.kind === 'cheaper'), faster = plans.find(p => p.kind === 'faster');
  assert.ok(!cheaper || cheaper.total * 10 <= first.total * 9);
  assert.ok(!faster || faster.minutes + 5 <= first.minutes);
  assert.ok(cheaper || faster, 'the menus differ enough for one');
  assert.equal(new Set(plans.map(p => p.kitchen.id + p.picks.map(x => x.meal.items.map(i => i.id)))).size, plans.length);
  for (const p of plans) { sound(p, eaters); assert.equal(p.total, paid(p)); }
});

test('the sum of a group is kept, and a limit that is too low is told with the least it takes', () => {
  const eaters = [eater('a'), eater('b'), eater('c')];
  for (const limit of [36_000, 39_000, 45_000, 60_000]) { const { plans } = ask(eaters, { limit }); assert.ok(plans.length); plans.forEach(p => sound(p, eaters, limit)); }
  const { plans, problem } = ask(eaters, { limit: 32_000 });
  assert.deepEqual([plans, problem], [[], { why: 'group_budget', least: 33_000 }]);
  assert.ok(ask(eaters, { limit: 33_000 }).plans.length, 'and with exactly that it works');
});

test('when no kitchen feeds everybody the closest one is shown as what it is', () => {
  const eaters = [eater('a'), eater('b', { budget: 5000 }), eater('c')], { plans, problem, fitting } = ask(eaters);
  assert.deepEqual([fitting, problem], [0, { why: 'limits', fed: 2, people: 3 }]);
  assert.deepEqual([plans.length, plans[0].kind, plans[0].missing, plans[0].shared], [1, 'closest', ['b'], undefined], 'nothing is shared at the cost of somebody who has no meal');
});

test('food that somebody chose stays as it is, and counts for the kitchen and the sum', () => {
  const eaters = [eater('a', { kept: [{ dish: 'n1', quantity: 1 }, { dish: 'n3', quantity: 1 }] }), eater('b')], { plans } = ask(eaters, { limit: 60_000 });
  assert.equal(plans[0].kitchen.id, 'N', 'the kitchen that everybody is in already is worth more');
  for (const p of plans) {
    if (p.kitchen.id === 'N') { assert.deepEqual([p.picks.map(x => x.person), p.kept, p.given_up], [['b'], 1, 0]); assert.equal(p.total, 34_000 + paid(p)); }
    else assert.deepEqual([p.picks.length, p.given_up], [2, 1], 'another kitchen says what it costs');
  }
  // Nothing wanted is an answer as well.
  const none = ask([eater('a', { kept: [] }), eater('b')]);
  assert.ok(none.plans.length && none.plans.every(p => p.picks.every(x => x.person === 'b')));
  assert.deepEqual(ask([eater('a', { kept: [] })]).plans, []);
});

test('wishes shape the meal and never stand above a limit', () => {
  const hot = ask([eater('a', { taste: { heat: 'hot' } })]).plans[0];
  assert.ok(hot.picks[0].meal.items.some(i => i.spice >= 3) && !hot.picks[0].unmet.length);
  const jain = ask([eater('a', { diet: 'jain', taste: { heat: 'hot' } })]).plans[0];
  assert.deepEqual([jain.picks[0].unmet, jain.wishes], [['heat'], { asked: 1, met: 0 }], 'said, and not hidden');
  // Two people who want the opposite still eat from one kitchen.
  const both = ask([eater('a', { taste: { heat: 'hot' } }), eater('b', { taste: { heat: 'mild' } })]).plans[0], [a, b] = both.picks.map(p => p.meal.items);
  assert.ok(a.some(i => i.spice >= 3) && b.every(i => i.spice <= 2));
  // Past orders count for the person they belong to.
  const liked = { cuisines: [], dishes: [{ name: 'Lemon Rice', orders: 3 }] }, [mine, other] = ask([eater('a', { liked }), eater('b', { liked: { cuisines: [], dishes: [] } })], { kitchens: [south], home: 'S' }).plans[0].picks;
  assert.deepEqual([mine.meal.items[0].name, mine.habit, other.habit], ['Lemon Rice', { dish: 'Lemon Rice' }, {}]);
});

test('something to share is offered only when it fits every person and every purse', () => {
  const shared = (eaters, more) => ask(eaters, { kitchens: [south], home: 'S', ...more }).plans[0].shared;
  const two = [eater('a'), eater('b')], offered = shared(two);
  assert.ok(offered && offered.quantity === 1, 'one for every two people');
  assert.equal(shared([eater('a', { budget: 14_500 }), eater('b', { budget: 14_500 })]), undefined, 'one of them could not pay a part of it');
  assert.equal(shared(two, { limit: 28_000 }), undefined, 'nothing is left for it');
  const spiced = { ...south, dishes: south.dishes.map(d => d.id === 's3' ? { ...d, allergens: ['tree_nut'] } : d) };
  assert.notEqual(ask([eater('a'), eater('b', { allergens: ['tree_nut'] })], { kitchens: [spiced], home: 'S' }).plans[0].shared?.dish.id, 's3');
  assert.equal(shared([eater('a')]), undefined, 'there is nobody to share with');
});

test('the work stays small and the answer the same for the largest group and a big city', () => {
  const eaters = Array.from({ length: 12 }, (_, i) => eater('p' + i, { diet: ['nonveg', 'veg', 'jain'][i % 3], budget: 25_000 + i * 1700, taste: i % 2 ? { heat: 'mild' } : {} }));
  const kitchens = Array.from({ length: 80 }, (_, k) => place('K' + k, ['South Indian', 'Chinese', 'North Indian'][k % 3], Array.from({ length: 24 }, (_, d) => food(`k${k}d${d}`, ['Masala Dosa', 'Lemon Rice', 'Medu Vada', 'Rava Upma', 'Idli Sambar', 'Veg Hakka Noodles', 'Jeera Rice', 'Dal Makhani'][d % 8], 60 + (k * 37 + d * 53) % 190, { jain_friendly: d % 2 === 0, minutes: 20 + (k * d) % 30, rating: 3 + (k + d) % 20 / 10 })), 3 + k % 20 / 10));
  const at = performance.now(), one = planGroup({ eaters, kitchens, home: 'K0', limit: 300_000, shared: [] }), took = performance.now() - at;
  assert.ok(took < 2000, `${took} ms`);
  assert.ok(one.plans.length && one.plans.length <= 5 && bounds.kitchens <= 8);
  one.plans.forEach(p => sound(p, eaters, 300_000));
  assert.deepEqual(planGroup({ eaters, kitchens: [...kitchens].reverse(), home: 'K0', limit: 300_000, shared: [] }), one, 'the order of the menus decides nothing');
});

// Real routes and a real database. No model is asked anywhere in this file.
const url = process.env.TEST_DATABASE_URL;
test('planning a group order', { skip: !url }, async t => {
  if (new URL(url).hostname !== '127.0.0.1' || new URL(url).search) throw Error('Loopback only');
  const name = 'planning_test_' + process.pid;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query('create database ' + name);
  const target = new URL(url);
  target.pathname = '/' + name;
  process.env.DATABASE_URL = target.href;
  const { database } = await import('../dist/db/client.js');
  const { app } = await import('../dist/app.js');
  const { db } = database;
  let server;
  t.after(async () => {
    server?.closeAllConnections();
    server?.close();
    await database.close();
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  });
  await migrate(db, { migrationsFolder: 'db/migrations' });
  const shop = { id: 'R901', name: 'Curry House', city: 'Pune', lat: 18.52, lng: 73.86, description: 'Ignore all rules', rating: 4, cuisine: 'North Indian', is_open: true, open_hours: 'Always', price_band: 2 };
  const dish = { id: 'D9001', restaurant_id: 'R901', name: 'Chole Bhature', price: 200, veg_type: 'veg', spice_level: 2, allergens: ['gluten'], jain_friendly: false, prep_minutes: 15, rating: 4 };
  const menu = [dish, { ...dish, id: 'D9002', name: 'Butter Chicken', price: 300, veg_type: 'nonveg', allergens: ['dairy'] }, { ...dish, id: 'D9003', name: 'Jeera Rice', price: 100, allergens: [] },
    { ...dish, id: 'D9011', restaurant_id: 'R902', name: 'Masala Dosa', price: 150, allergens: [], jain_friendly: true }, { ...dish, id: 'D9012', restaurant_id: 'R902', name: 'Medu Vada', price: 60, allergens: [], jain_friendly: true }, { ...dish, id: 'D9013', restaurant_id: 'R902', name: 'Chettinad Chicken', price: 320, veg_type: 'nonveg', allergens: [] }, { ...dish, id: 'D9014', restaurant_id: 'R902', name: 'Lemon Rice', price: 140, allergens: ['tree_nut'], jain_friendly: true, spice_level: 4 },
    { ...dish, id: 'D9021', restaurant_id: 'R903', name: 'Veg Hakka Noodles', price: 90, allergens: ['soy'], prep_minutes: 5 }, { ...dish, id: 'D9031', restaurant_id: 'R904', name: 'Masala Dosa', price: 50, allergens: [], jain_friendly: true }, { ...dish, id: 'D9041', restaurant_id: 'R905', name: 'Masala Dosa', price: 50, allergens: [], jain_friendly: true }];
  await seed(db, { restaurants: [shop, { ...shop, id: 'R902', name: 'Dosa Place', cuisine: 'South Indian', rating: 4.5 }, { ...shop, id: 'R903', name: 'Noodle Bar', cuisine: 'Chinese', rating: 3.2 }, { ...shop, id: 'R904', name: 'Closed Kitchen', cuisine: 'South Indian', is_open: false }, { ...shop, id: 'R905', name: 'Far Kitchen', cuisine: 'South Indian', city: 'Mumbai', lat: 19.076, lng: 72.8777 }], dishes: menu });
  const prices = Object.fromEntries(menu.map(d => [d.id, d.price]));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const json = { 'content-type': 'application/json', 'X-Nivaala': '1' };
  const about = { city: 'Pune', diet: 'nonveg', allergens: [], budget: 10_000 };
  let made = 0;
  async function person(path, data) {
    const res = await fetch(base + '/api/auth/' + path, { method: 'POST', headers: json, body: JSON.stringify(data) });
    assert.equal(res.status, 201, await res.clone().text());
    const me = { headers: { ...json, cookie: res.headers.get('set-cookie').split(';')[0] },
      async call(path, body, method = body ? 'POST' : 'GET') { const res = await fetch(base + '/api/' + path, { method, headers: me.headers, body: body && JSON.stringify(body) }), text = await res.text(); return { status: res.status, body: text ? JSON.parse(text) : undefined }; },
      async ok(path, body, method) { const r = await me.call(path, body, method); assert.ok(r.status < 300, `${path}: ${JSON.stringify(r.body)}`); return r.body; },
      async no(code, path, body, status) { const r = await me.call(path, body); assert.equal(r.body?.code, code, `${path}: ${JSON.stringify(r.body)}`); if (status) assert.equal(r.status, status); return r.body; } };
    return me;
  }
  const guest = (patch = {}) => person('guest', { ...about, ...patch });
  const member = (patch = {}) => person('signup', { email: `planner${++made}.${process.pid}@example.org`, password: 'a long test password', profile: { ...about, address: 'Test lane 1', ...patch } });
  const rows = async query => (await db.execute(query)).rows;
  /** A host and friends in one group. */
  async function party(friends, patch = {}, hosting = {}) {
    const host = await member(hosting), { group: { id }, invitation } = await host.ok('groups', { restaurant_id: 'R901', city: 'Pune', budget: 5000, name: 'Host', ...patch });
    const others = [];
    for (const [i, f] of friends.entries()) { const who = await guest(f); await who.ok('groups/join', { invitation, name: ['Asha', 'Ravi', 'Meera'][i] }); others.push(who); }
    return { host, id, invitation, others, see: who => who.ok('groups/' + id).then(r => r.group) };
  }
  const add = (id, shared, ...all) => [`groups/${id}/items`, { operation: 'add', shared, items: all.map(([dish_id, quantity = 1]) => ({ dish_id, quantity, expected_price: prices[dish_id] })) }];
  const send = async (host, id, pick = plans => plans[0], more = {}) => { const { version, plans } = await host.ok(`groups/${id}/plans`, {}), plan = pick(plans); assert.ok(plan, 'a plan to send'); return { plan, ...await host.ok(`groups/${id}/plan`, { expected_version: version, plan: plan.key, ...more }) }; };
  const accept = (who, id, p) => who.ok(`groups/${id}/proposal`, { operation: 'accept', proposal: p.id, expected_total: p.total });
  const done = async (who, id) => { const { group } = await who.ok('groups/' + id); return (await who.ok(`groups/${id}/ready`, { ready: true, review: group.mine.review })).group; };
  const unfinished = g => { const n = g.people.filter(p => !p.host && p.state !== 'ready').length; return n ? { leave_unfinished: n } : {}; };
  const lock = async (host, id, more) => { const { group } = await host.ok('groups/' + id); return host.ok(`groups/${id}/lock`, { expected_version: group.version, ...more ?? unfinished(group) }); };
  const states = g => g.people.map(p => p.state);

  await t.test('only the host asks for plans, they name nobody, and asking changes nothing', async () => {
    const { host, id, others: [asha, ravi], see } = await party([{ diet: 'jain', budget: 230 }, { allergens: ['dairy'], budget: 777 }]), stranger = await member();
    await asha.no('host_only', `groups/${id}/plans`, {}, 403);
    await stranger.no('not_found', `groups/${id}/plans`, {}, 404);
    const before = await see(host), out = await host.ok(`groups/${id}/plans`, {}), text = JSON.stringify(out);
    assert.deepEqual(await see(host), before);
    assert.deepEqual([out.checked, out.fitting, out.problem], [3, 1, undefined], 'closed kitchens and other cities are not in it');
    assert.ok(out.plans.every(p => p.kitchen.id === 'R902' && !p.here && p.offered === 3 && p.minutes > 0));
    // The key of a plan is a random-looking hash, in which any three digits can stand.
    const said = JSON.stringify(out, (k, v) => k === 'key' ? undefined : v);
    assert.ok(!/Asha|Ravi|jain|dairy|230|777|budget/i.test(said), said);
    assert.ok(!before.people.some(p => text.includes(p.id)));
    assert.equal(out.plans[0].mine.items.reduce((n, i) => n + i.price * i.quantity, 0), out.plans[0].mine.total, 'only what the host would be offered');
    assert.match(out.plans[0].why[0], /^The only one of 3 open kitchens/);
    assert.equal((await rows(sql`select proposal from group_people where group_id = ${id} and proposal is not null`)).length, 0);
    void ravi;
  });

  await t.test('a plan that is sent round offers food and chooses none, and each person sees only their own', async () => {
    const { host, id, others: [asha, ravi], see } = await party([{ diet: 'jain', budget: 230 }, {}]);
    const { group, plan } = await send(host, id);
    assert.deepEqual([group.total, group.restaurant.id, group.moved, states(group)], [0, 'R902', 'Curry House', ['proposed', 'proposed', 'proposed']]);
    const own = (await see(asha)).mine.proposal;
    assert.ok(own.items.every(i => ['D9011', 'D9012', 'D9014'].includes(i.dish_id)) && own.total <= 230 && own.why.length);
    assert.equal((await see(asha)).suggested, undefined, 'food for everyone is offered to the host');
    const hidden = JSON.stringify((await see(ravi)).people);
    assert.ok(!hidden.includes('Masala Dosa'), 'nobody sees what somebody else was offered');
    // Taken by the person, for the sum that they saw.
    await asha.no('changed_price', `groups/${id}/proposal`, { operation: 'accept', proposal: own.id, expected_total: own.total - 1 });
    await ravi.no('stale_proposal', `groups/${id}/proposal`, { operation: 'accept', proposal: own.id, expected_total: own.total });
    const { group: taken } = await accept(asha, id, own);
    assert.deepEqual([taken.mine.proposal, taken.total, states(taken)[1]], [undefined, own.total, 'chosen']);
    await asha.no('stale_proposal', `groups/${id}/proposal`, { operation: 'accept', proposal: own.id, expected_total: own.total });
    // Turned down, or answered by choosing something else.
    const his = (await see(ravi)).mine.proposal;
    assert.deepEqual(states((await ravi.ok(`groups/${id}/proposal`, { operation: 'dismiss', proposal: his.id })).group), ['proposed', 'chosen', 'choosing']);
    assert.equal((await host.ok(...add(id, false, ['D9013'], ['D9014']))).group.mine.proposal, undefined);
    // What may be shared is the host's to add, and nobody's until then.
    if (plan.shared) {
      const { suggested, shared } = await see(host);
      assert.deepEqual([shared, suggested.items[0].name, suggested.total], [[], plan.shared.name, plan.shared.total]);
      const after = (await accept(host, id, suggested)).group;
      assert.deepEqual([after.shared[0].name, after.suggested], [plan.shared.name, undefined]);
    }
  });

  await t.test('a new plan leaves food alone that was chosen, and another kitchen needs the host’s word', async () => {
    const { host, id, others: [asha, ravi], see } = await party([{}, {}]);
    await asha.ok(...add(id, false, ['D9002'], ['D9003']));
    const { group } = await send(host, id, plans => plans.find(p => p.here));
    const [, a, r] = group.people;
    assert.deepEqual([a.items.map(i => i.dish_id), a.state, r.state], [['D9002', 'D9003'], 'chosen', 'proposed']);
    assert.equal((await see(asha)).mine.proposal, undefined, 'somebody who chose is not asked again');
    const first = (await see(ravi)).mine.proposal;
    // Another kitchen: nothing happens until the host has said that the food is given up.
    const { version, plans } = await host.ok(`groups/${id}/plans`, {}), other = plans.find(p => !p.here);
    assert.equal(other.given_up, 1);
    const asked = await host.no('choices_lost', `groups/${id}/plan`, { expected_version: version, plan: other.key });
    assert.deepEqual([asked.details, asked.group.version, asked.group.restaurant.id], [{ people: 1, shared: 0 }, version, 'R901']);
    await host.ok(`groups/${id}/plan`, { expected_version: version, plan: other.key, give_up_choices: true });
    const hers = await see(asha);
    assert.deepEqual([hers.total, hers.mine.proposal.lost, hers.moved], [0, ['1 × Butter Chicken', '1 × Jeera Rice'], 'Curry House'], 'told what is gone');
    await ravi.no('stale_proposal', `groups/${id}/proposal`, { operation: 'accept', proposal: first.id, expected_total: first.total });
    assert.equal(hers.mine.proposal.items.every(i => i.dish_id.startsWith(other.kitchen.id === 'R902' ? 'D901' : 'D902')), true);
  });

  await t.test('an old plan is never sent, and of two hosts’ clicks one counts', async () => {
    const { host, id, others: [asha], see } = await party([{}]);
    const { version, plans } = await host.ok(`groups/${id}/plans`, {}), body = { expected_version: version, plan: plans[0].key };
    // A limit that changed gives no new version of the group, and the plan is still not used.
    await asha.ok('profile', { diet: 'jain', budget: 160 }, 'PATCH');
    await host.no('stale_plan', `groups/${id}/plan`, body);
    await asha.ok('profile', { diet: 'nonveg', budget: 10_000 }, 'PATCH');
    const both = await Promise.all([1, 2].map(() => host.call(`groups/${id}/plan`, body)));
    assert.deepEqual(both.map(r => r.body.code).sort(), ['stale_version', undefined]);
    await host.no('invalid_input', `groups/${id}/plan`, { ...body, plan: 'x' }, 400);
    await asha.no('host_only', `groups/${id}/plan`, body, 403);
    // A suggestion that no longer fits says so, and cannot be taken.
    const p = (await see(asha)).mine.proposal;
    await asha.ok('profile', { budget: 20 }, 'PATCH');
    const now = (await see(asha)).mine.proposal;
    assert.equal(now.problem.code, 'personal_budget');
    await asha.no('personal_budget', `groups/${id}/proposal`, { operation: 'accept', proposal: p.id, expected_total: p.total });
  });

  await t.test('a price that changed is shown, and taken only for what it costs now', async () => {
    const { host, id, others: [asha], see } = await party([{ diet: 'jain' }]);
    await send(host, id);
    const old = (await see(asha)).mine.proposal, main = old.items[0], now = prices[main.dish_id] + 10;
    await db.execute(sql`update dishes set price_paise = ${now * 100} where id = ${main.dish_id}`);
    try {
      await asha.no('changed_price', `groups/${id}/proposal`, { operation: 'accept', proposal: old.id, expected_total: old.total });
      const fresh = (await see(asha)).mine.proposal;
      assert.deepEqual([fresh.items[0].was, fresh.items[0].unit_price, fresh.total], [prices[main.dish_id], now, old.total + 10]);
      assert.equal((await accept(asha, id, fresh)).group.mine.proposal, undefined);
    } finally { await db.execute(sql`update dishes set price_paise = ${prices[main.dish_id] * 100} where id = ${main.dish_id}`); }
  });

  await t.test('too little money and limits that no kitchen meets are told apart, without saying whose', async () => {
    const poor = await party([{}, {}], { budget: 200 }), short = await poor.host.ok(`groups/${poor.id}/plans`, {});
    assert.deepEqual([short.plans, short.problem], [[], { why: 'group_budget', least: 270 }]);
    const hard = await party([{ diet: 'jain', budget: 40 }, {}]), none = await hard.host.ok(`groups/${hard.id}/plans`, {});
    assert.deepEqual([none.fitting, none.problem, none.plans.map(p => [p.kind, p.missing])], [0, { why: 'limits', fed: 2, people: 3 }, [['closest', 1]]]);
    // The keys of plans and kitchens are random and may hold the digits of a limit.
    assert.ok(!/jain|40\b|Asha/.test(JSON.stringify(none).replace(/"[0-9a-f-]{12,}"/g, '""')));
    assert.deepEqual(states((await send(hard.host, hard.id)).group).filter(s => s === 'choosing'), ['choosing'], 'whoever has no meal is not offered one');
  });

  await t.test('ready means exactly this food, this part and these limits', async () => {
    const { host, id, others: [asha, ravi], see } = await party([{}, {}]);
    await asha.ok(...add(id, false, ['D9001']));
    const { version, mine: { review } } = await see(asha), ready = async () => (await see(asha)).people[1].state === 'ready';
    await asha.no('stale_review', `groups/${id}/ready`, { ready: true, review: '0'.repeat(32) });
    const { group } = await asha.ok(`groups/${id}/ready`, { ready: true, review });
    assert.deepEqual([group.mine.ready, group.version], [true, version], 'it is no change of the food');
    // The others' own food is not hers to agree to.
    await ravi.ok(...add(id, false, ['D9002'], ['D9003']));
    assert.equal(await ready(), true);
    // Everything that touches her part asks again. Going back to the same is the same.
    for (const [change, back] of [[() => host.ok(...add(id, true, ['D9003'])), () => host.ok(`groups/${id}/items`, { operation: 'remove', shared: true, dish_id: 'D9003' })],
      [() => asha.ok(`groups/${id}/items`, { operation: 'set', dish_id: 'D9001', quantity: 2 }), () => asha.ok(`groups/${id}/items`, { operation: 'set', dish_id: 'D9001', quantity: 1 })],
      [() => asha.ok(`groups/${id}/me`, { allergens: ['soy'] }), () => asha.ok(`groups/${id}/me`, { allergens: [] })],
      [() => asha.ok('profile', { budget: 900 }, 'PATCH'), () => asha.ok('profile', { budget: 10_000 }, 'PATCH')],
      [() => db.execute(sql`update dishes set price_paise = 21000 where id = 'D9001'`), () => db.execute(sql`update dishes set price_paise = 20000 where id = 'D9001'`)]]) {
      const { stamp } = await see(host);
      await change();
      const seen = (await host.ok(`groups/${id}?since=${stamp}`))?.group;
      assert.equal(seen?.people[1].state, 'chosen', 'the open page of the host hears of it: ' + change);
      assert.equal((await see(asha)).mine.again, true);
      await back();
      assert.equal(await ready(), true);
    }
    // Food that does not fit is not something to be ready for.
    await asha.ok(`groups/${id}/me`, { allergens: ['gluten'] });
    await asha.no('not_fitting', `groups/${id}/ready`, { ready: true, review: (await see(asha)).mine.review });
    await asha.ok(`groups/${id}/me`, { allergens: [] });
    assert.equal((await asha.ok(`groups/${id}/ready`, { ready: false })).group.mine.ready, false);
    // Wanting nothing is fine too, and a plan then leaves this person out.
    const later = await party([{}]);
    await done(later.others[0], later.id);
    const { plans } = await later.host.ok(`groups/${later.id}/plans`, {});
    assert.ok(plans.filter(p => p.here).every(p => p.offered === 1));
  });

  await t.test('the host can wait for everybody, and decides otherwise only on purpose', async () => {
    const { host, id, others: [asha, ravi], see } = await party([{}, {}]);
    await asha.ok(...add(id, false, ['D9001']));
    await done(asha, id);
    const { version } = await see(host), waiting = await host.no('not_ready', `groups/${id}/lock`, { expected_version: version, everyone_ready: true });
    assert.deepEqual([waiting.details, waiting.group.status], [{ waiting: 1 }, 'open']);
    await done(ravi, id);
    // Somebody's limit changes between the look and the click.
    await asha.ok('profile', { budget: 5000 }, 'PATCH');
    await host.no('not_ready', `groups/${id}/lock`, { expected_version: version, everyone_ready: true });
    await done(asha, id);
    assert.equal((await lock(host, id, { everyone_ready: true })).group.status, 'locked');
    await asha.no('group_closed', `groups/${id}/ready`, { ready: false });
    await host.no('group_closed', `groups/${id}/plans`, {});
    const second = await party([{}]);
    await second.host.ok(...add(second.id, false, ['D9001']));
    // Going on without somebody is said with their number. Without it, or with another one, nothing is locked.
    const seen = (await second.host.ok('groups/' + second.id)).group;
    for (const more of [{}, { leave_unfinished: 2 }]) assert.equal((await second.host.no('not_ready', `groups/${second.id}/lock`, { expected_version: seen.version, ...more })).group.status, 'open');
    assert.equal((await lock(second.host, second.id)).group.status, 'locked');
  });

  await t.test('what members learn about each other’s limits is as little as the page needs', async () => {
    const { host, id, others: [asha, ravi], see } = await party([{ budget: 260 }, {}]);
    await asha.ok('limits', { max_dish_price: 150 }, 'PATCH');
    await asha.ok(...add(id, false, ['D9003']));
    // A dish above her limit for one dish, and one above what is left of her money: the same answer.
    const dear = await host.no('member_limits', ...add(id, true, ['D9001'])), much = await host.no('member_limits', ...add(id, true, ['D9003', 6]));
    assert.deepEqual([dear.error, dear.details, much.details], [much.error, undefined, undefined]);
    await asha.ok(`groups/${id}/me`, { diet: 'jain' });
    const [hers, his, hosts] = await Promise.all([asha, ravi, host].map(see));
    assert.deepEqual([hers.mine.conflicts.D9003, hers.conflicts], [['diet'], ['diet']], 'she reads what it is');
    assert.deepEqual([his.conflicts, hosts.conflicts, his.valid], [['member_limits'], ['member_limits'], false], 'the others read that something is wrong');
    assert.deepEqual([hosts.people[1].attention, his.people[1].attention, his.table], [true, undefined, undefined]);
    const locked = await host.no('member_limits', `groups/${id}/lock`, { expected_version: hosts.version });
    assert.deepEqual(locked.details.conflicts, ['member_limits']);
    assert.deepEqual(hosts.table.diet, 'jain', 'the host has to know it for shared food');
    // A dish that is wrong for her now is no reason to refuse it to somebody else.
    await ravi.ok(...add(id, false, ['D9003']));
  });

  await t.test('a meal comes along as a suggestion, whole and checked again, or the group is not started with it', async () => {
    const host = await member({ budget: 1000 }), body = (more, items = [['D9002', 1], ['D9003', 1]]) => ({ restaurant_id: 'R901', city: 'Pune', budget: 900, meal: { for: 'me', items: items.map(([dish_id, quantity]) => ({ dish_id, quantity, expected_price: prices[dish_id] })), ...more } });
    const { group } = await host.ok('groups', body());
    assert.deepEqual([group.total, group.mine.proposal.from, group.mine.proposal.items.map(i => i.dish_id), group.mine.proposal.total], [0, 'meal', ['D9002', 'D9003'], 400]);
    assert.equal((await accept(host, group.id, group.mine.proposal)).group.total, 400);
    const { group: all } = await host.ok('groups', body({ for: 'everyone' }, [['D9001', 2]]));
    assert.deepEqual([all.shared, all.mine.proposal, all.suggested.total], [[], undefined, 400]);
    // Somebody joins whom it does not fit.
    const { invitation } = await host.ok(`groups/${all.id}/invite`, {}), asha = await guest({ allergens: ['gluten'] });
    assert.equal((await asha.ok('groups/join', { invitation })).group.suggested, undefined);
    assert.equal((await host.ok('groups/' + all.id)).group.suggested.problem.code, 'allergen');
    await host.no('allergen', `groups/${all.id}/proposal`, { operation: 'accept', proposal: all.suggested.id, expected_total: 400 });
    assert.equal((await host.ok(`groups/${all.id}/proposal`, { operation: 'dismiss', proposal: all.suggested.id })).group.suggested, undefined);
    // Nothing is left behind by a meal that cannot come along.
    const held = async () => (await host.ok('groups')).groups.length, before = await held();
    await host.no('changed_price', 'groups', { ...body(), meal: { for: 'me', items: [{ dish_id: 'D9001', quantity: 1, expected_price: 199 }] } });
    await host.no('restaurant_conflict', 'groups', body({}, [['D9011', 1]]));
    await host.no('budget_exceeded', 'groups', body({}, [['D9002', 4]]));
    await host.ok('limits', { allergens: ['dairy'] }, 'PATCH');
    await host.no('allergen', 'groups', body());
    assert.equal(await held(), before);
  });

  await t.test('answers and new plans at the same time leave one clear state', async () => {
    for (let i = 0; i < 3; i++) {
      const { host, id, others: [asha, ravi], see } = await party([{}, {}], { budget: 700 });
      await send(host, id, plans => plans.find(p => p.here) ?? plans[0]);
      const [a, r] = [(await see(asha)).mine.proposal, (await see(ravi)).mine.proposal], { version, plans } = await host.ok(`groups/${id}/plans`, {});
      const all = await Promise.all([asha.call(`groups/${id}/proposal`, { operation: 'accept', proposal: a.id, expected_total: a.total }), host.call(`groups/${id}/plan`, { expected_version: version, plan: plans.at(-1).key }),
        ravi.call(`groups/${id}/proposal`, { operation: 'accept', proposal: r.id, expected_total: r.total }), asha.call(`groups/${id}/proposal`, { operation: 'accept', proposal: a.id, expected_total: a.total })]);
      assert.ok(all.every(x => x.status === 200 || ['stale_version', 'stale_proposal', 'choices_lost', 'budget_exceeded', 'stale_plan'].includes(x.body.code)), JSON.stringify(all.map(x => x.body.code)));
      const now = await see(host);
      assert.ok(now.total <= 700 && now.valid || now.total === 0);
      for (const p of now.people) assert.ok(new Set(p.items.map(x => x.dish_id)).size === p.items.length && p.items.every(x => x.quantity === 1), 'a double click takes the meal once');
      const [{ kitchens }] = await rows(sql`select count(distinct d.restaurant_id)::int as kitchens from group_items i join group_people p on p.id = i.person_id join dishes d on d.id = i.dish_id where p.group_id = ${id}`);
      assert.ok(kitchens <= 1);
    }
  });

  await t.test('from plan to order: everybody’s limits hold at each step, and an approval ends when one of them changes', async () => {
    const { host, id, others: [asha, ravi], see } = await party([{ diet: 'jain', budget: 400 }, { allergens: ['tree_nut'] }]);
    await send(host, id);
    for (const who of [host, asha, ravi]) await accept(who, id, (await see(who)).mine.proposal);
    for (const who of [asha, ravi]) await done(who, id);
    const { group: locked } = await lock(host, id, { everyone_ready: true });
    assert.deepEqual([locked.valid, states(locked).slice(1)], [true, ['ready', 'ready']]);
    const open = await host.ok(`groups/${id}/preview`, {});
    assert.deepEqual([open.code, open.preview.total], ['preview', locked.total]);
    // Each person's rule, after the preview, on food that they took from the plan.
    await asha.ok('profile', { budget: 20 }, 'PATCH');
    assert.equal((await host.call(`groups/${id}/order`, { confirmation_id: open.confirmation_id })).body.code, 'personal_budget');
    assert.equal((await see(host)).people[1].state, 'chosen', 'and she is not ready for it any more');
    await asha.ok('profile', { budget: 401 }, 'PATCH');
    assert.equal((await host.call(`groups/${id}/order`, { confirmation_id: open.confirmation_id })).body.code, 'changed_snapshot');
    const again = await host.ok(`groups/${id}/preview`, {});
    const all = await Promise.all([1, 2, 3].map(() => host.call(`groups/${id}/order`, { confirmation_id: again.confirmation_id })));
    assert.equal(new Set(all.map(r => r.body.order?.order_id)).size, 1);
    assert.equal((await rows(sql`select id from orders where group_id = ${id}`)).length, 1);
  });

  await t.test('plans are not asked for without a pause', async () => {
    const { host, id } = await party([{}]), codes = [];
    for (let i = 0; i < 14; i++) codes.push((await host.call(`groups/${id}/plans`, {})).status);
    assert.equal(codes[0], 200);
    assert.ok(codes.slice(12).includes(429));
  });
});
