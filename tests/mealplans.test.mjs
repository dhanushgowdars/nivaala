// Ordering from several kitchens (9B-B): one plan, one order and one yes for each kitchen, one amount for all of them, and a personal cart
// that none of it touches. On a disposable database, through REST, MCP and Genie without a model.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const place = (id, name, cuisine, extra = {}) => ({ id, name, city: 'Pune', cuisine, rating: 4.5, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2, ...extra });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, veg_type: 'veg', jain_friendly: false, spice_level: 2, allergens: ['gluten'], prep_minutes: 12, rating: 4.2, ...extra });
const small = { restaurants: [place('R701', 'Biryani Ghar', 'Biryani'), place('R702', 'Meetha Ghar', 'Desserts'), place('R703', 'Dosa Point', 'South Indian'), place('R704', 'Far Sweets', 'Desserts', { city: 'Mumbai', lat: 19.07, lng: 72.87 })],
  dishes: [food('D7001', 'R701', 'Veg Dum Biryani', 250), food('D7002', 'R701', 'Paneer Biryani', 300, { allergens: ['dairy'] }), food('D7003', 'R701', 'Party Biryani', 1100), food('D7011', 'R702', 'Gulab Jamun', 100, { allergens: ['dairy'] }), food('D7012', 'R702', 'Fruit Custard', 80),
    food('D7013', 'R702', 'Wedding Cake', 950), food('D7021', 'R703', 'Masala Dosa', 120), food('D7041', 'R704', 'Rasmalai', 90)] };
const price = Object.fromEntries(small.dishes.map(d => [d.id, d.price]));

test('a meal from several kitchens is ordered kitchen by kitchen', { skip: !url }, async t => {
  const stage = await stageFor(url, small, 'mealplans', undefined, { AI_PROVIDER: '' });
  t.after(() => stage.close());
  const db = stage.database.db.$client;
  const api = async (user, path, body, method = body ? 'POST' : 'GET') => {
    const r = await fetch(stage.base + '/api/' + path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token, 'x-nivaala': '1' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json() };
  };
  const lines = list => list.map(([dish_id, quantity = 1]) => ({ dish_id, quantity, expected_price: price[dish_id] }));
  const wanted = (parts, more = {}) => ({ people: 2, budget: 600, parts: Object.entries(parts).map(([restaurant_id, list]) => ({ restaurant_id, items: lines(list) })), ...more });
  const usual = wanted({ R701: [['D7001']], R702: [['D7011', 2]] });
  const make = async (user, body = usual) => { const r = await api(user, 'plans', body); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body.plan; };
  const at = (plan, n) => `plans/${plan.id}/parts/${plan.parts[n].id}`;
  const cartOf = async user => { const c = await user.cart(); return [c.version, c.items.map(i => [i.dish_id, i.quantity])]; };
  const states = plan => plan.parts.map(p => p.status);
  const ordersOf = async plan => (await db.query('select o.id, o.total_paise from orders o join meal_plan_parts p on p.id = o.plan_part_id where p.plan_id = $1', [plan.id])).rows;
  const orderPart = async (user, plan, n) => { const open = (await api(user, at(plan, n) + '/preview', {})).body; return api(user, at(plan, n) + '/order', { confirmation_id: open.confirmation_id }); };

  await t.test('M-01, M-02, M-07: reviewed, edited, approved one by one and found again, with the cart as it was', async () => {
    const user = await stage.person({ budget: 1000 });
    await api(user, 'cart/items', { dish_id: 'D7021', quantity: 2 });
    const cart = await cartOf(user), plan = await make(user);
    assert.deepEqual([plan.total, plan.remaining, plan.spent, states(plan), plan.parts.map(p => p.total)], [450, 150, 0, ['pending', 'pending'], [250, 200]]);
    // More of a dessert, and another one.
    const edited = await api(user, at(plan, 1) + '/items', { expected_version: plan.version, items: lines([['D7011'], ['D7012', 2]]) });
    assert.deepEqual([edited.status, edited.body.plan.total], [200, 510]);
    assert.equal((await api(user, at(plan, 1) + '/items', { expected_version: plan.version, items: lines([['D7011']]) })).body.code, 'stale_version', 'an older tab changes nothing');
    assert.equal((await api(user, at(plan, 0) + '/items', { expected_version: 2, items: lines([['D7001', 3]]) })).body.code, 'budget_exceeded');
    assert.equal((await api(user, at(plan, 0) + '/items', { expected_version: 2, items: lines([['D7011']]) })).body.code, 'unknown_dish', 'food of another kitchen');
    const open = (await api(user, at(plan, 0) + '/preview', {})).body;
    assert.deepEqual([open.code, open.preview.total, open.preview.restaurant.id, open.preview.budget, (await ordersOf(plan)).length], ['preview', 250, 'R701', 340, 0]);
    const first = await api(user, at(plan, 0) + '/order', { confirmation_id: open.confirmation_id });
    assert.deepEqual([first.status, states(first.body.plan), first.body.plan.spent, first.body.plan.pending], [200, ['placed', 'pending'], 250, 260]);
    // Read again as after a reload. What was ordered no longer changes.
    const again = (await api(user, 'plans/' + plan.id)).body.plan;
    assert.deepEqual([states(again), again.parts[0].order.order_id], [['placed', 'pending'], first.body.order.order_id]);
    assert.equal((await api(user, at(plan, 0) + '/items', { expected_version: again.version, items: lines([['D7001']]) })).body.code, 'already_ordered');
    const second = await orderPart(user, plan, 1);
    assert.deepEqual([second.status, states(second.body.plan), second.body.plan.spent, second.body.plan.remaining], [200, ['placed', 'placed'], 510, 90]);
    assert.deepEqual(await cartOf(user), cart);
    const { orders } = (await api(user, 'orders')).body;
    assert.deepEqual(orders.map(o => o.plan), [{ id: plan.id, position: 2, kitchens: 2 }, { id: plan.id, position: 1, kitchens: 2 }]);
    assert.equal((await api(user, 'plans')).body.plans[0].id, plan.id);
    for (const o of orders) { const { receipt } = (await api(user, `orders/${o.order_id}/receipt`)).body; assert.deepEqual([receipt.source, receipt.diet.applied !== undefined, Array.isArray(receipt.allergens), receipt.approvals.length], ['plan', true, true, 1]); }
    assert.equal((await api(user, `orders/${orders[0].order_id}/receipt`)).body.receipt.budget.from, 'plan');
  });

  await t.test('M-02: nobody else reads, changes or orders it', async () => {
    const [mine, other] = [await stage.person({ budget: 1000 }), await stage.person({ budget: 1000 })], plan = await make(mine);
    const { confirmation_id } = (await api(mine, at(plan, 0) + '/preview', {})).body;
    for (const [path, body] of [['plans/' + plan.id], [at(plan, 0) + '/preview', {}], [at(plan, 0) + '/order', { confirmation_id }], [at(plan, 0) + '/items', { expected_version: 1, items: lines([['D7001']]) }], [at(plan, 0) + '/skip', { expected_version: 1, skipped: true }], [`plans/${plan.id}/close`, {}], [`plans/${plan.id}/budget`, { expected_version: 1, budget: 500 }]]) {
      const r = await api(other, path, body);
      assert.deepEqual([r.status, r.body.code, r.body.plan], [404, 'not_found', undefined], path);
    }
    // A part of somebody else's plan behind one's own.
    const own = await make(other);
    assert.equal((await api(other, `plans/${own.id}/parts/${plan.parts[0].id}/preview`, {})).status, 404);
    assert.deepEqual([(await api(other, 'plans')).body.plans.map(p => p.id), (await api(mine, 'plans/' + plan.id)).body.plan.parts[0].error], [[own.id], undefined]);
    assert.equal((await fetch(stage.base + '/api/plans')).status, 401);
  });

  await t.test('M-04: splitting gets round neither the saved budget, nor the plan’s amount, nor the second yes', async () => {
    const user = await stage.person({ budget: 1000 });
    assert.equal((await api(user, 'plans', { ...usual, budget: 1001 })).body.code, 'over_saved_budget');
    assert.equal((await api(user, 'plans', { ...usual, budget: 449 })).body.code, 'budget_exceeded');
    const plan = await make(user);
    await orderPart(user, plan, 0);
    // The saved budget goes down between two orders. The rest no longer fits.
    await db.query('update profiles set budget_paise = 40000, revision = revision + 1 where user_id = (select user_id from meal_plans where id = $1)', [plan.id]);
    assert.equal((await api(user, at(plan, 1) + '/preview', {})).body.code, 'budget_exceeded');
    assert.equal((await ordersOf(plan)).length, 1);
    // Neither order is above ₹2,000 by itself. Together they are, so each asks twice.
    const rich = await stage.person({ budget: 5000 }), big = await make(rich, wanted({ R701: [['D7003']], R702: [['D7013']] }, { budget: 3000 }));
    assert.equal(big.additional_approval_required, true === big.total > 2000);
    const more = (await api(rich, at(big, 0) + '/items', { expected_version: 1, items: lines([['D7003'], ['D7001']]) })).body.plan;
    assert.deepEqual([more.total, more.additional_approval_required], [2300, true]);
    const ask = (await api(rich, at(big, 1) + '/preview', {})).body, next = await api(rich, at(big, 1) + '/order', { confirmation_id: ask.confirmation_id });
    assert.deepEqual([ask.preview.total, next.body.code, (await ordersOf(big)).length, next.body.plan.parts[1].status], [950, 'additional_confirmation_required', 0, 'approving']);
    const done = await api(rich, at(big, 1) + '/order', { confirmation_id: next.body.confirmation_id });
    assert.equal(done.body.order.total, 950);
    assert.equal((await api(rich, `orders/${done.body.order.order_id}/receipt`)).body.receipt.approvals.length, 2);
  });

  await t.test('M-05: pressed often, in two tabs, for two kitchens at once: one order for each', async () => {
    const user = await stage.person({ budget: 1000 }), plan = await make(user);
    const a = (await api(user, at(plan, 0) + '/preview', {})).body, same = await Promise.all(Array.from({ length: 5 }, () => api(user, at(plan, 0) + '/order', { confirmation_id: a.confirmation_id })));
    assert.equal(new Set(same.map(r => r.body.order?.order_id)).size, 1);
    const [b, c] = [(await api(user, at(plan, 1) + '/preview', {})).body, (await api(user, at(plan, 1) + '/preview', {})).body];
    const tabs = await Promise.all([b, c].map(x => api(user, at(plan, 1) + '/order', { confirmation_id: x.confirmation_id })));
    assert.deepEqual(tabs.map(r => r.status).sort(), [200, 409]);
    assert.equal((await ordersOf(plan)).length, 2);
    // The refused tab leaves no trace on a kitchen that did order.
    assert.deepEqual((await api(user, 'plans/' + plan.id)).body.plan.parts.map(p => [p.status, p.error]), [['placed', undefined], ['placed', undefined]]);
    // A yes for one kitchen is none for another.
    const next = await make(user, { ...usual, budget: 500 }), open = (await api(user, at(next, 0) + '/preview', {})).body;
    assert.equal((await api(user, at(next, 1) + '/order', { confirmation_id: open.confirmation_id })).body.code, 'invalid_confirmation');
    assert.equal((await api(user, 'orders', { confirmation_id: open.confirmation_id })).body.code, 'invalid_confirmation');
  });

  await t.test('M-03, M-06: one kitchen fails, the other stays ordered, and there is a safe way on', async () => {
    const user = await stage.person({ budget: 1000 }), plan = await make(user);
    await orderPart(user, plan, 0);
    const open = (await api(user, at(plan, 1) + '/preview', {})).body;
    await db.query("update restaurants set is_open = false where id = 'R702'");
    try {
      const failed = await api(user, at(plan, 1) + '/order', { confirmation_id: open.confirmation_id });
      assert.deepEqual([failed.status, failed.body.code, states(failed.body.plan), failed.body.plan.spent], [409, 'closed', ['placed', 'failed'], 250]);
      assert.deepEqual([failed.body.plan.parts[1].error, failed.body.plan.parts[1].conflicts], ['closed', ['closed']]);
      const left = await api(user, at(plan, 1) + '/skip', { expected_version: failed.body.plan.version, skipped: true });
      assert.deepEqual([states(left.body.plan), left.body.plan.total], [['placed', 'skipped'], 250]);
      assert.equal((await api(user, at(plan, 1) + '/skip', { expected_version: left.body.plan.version, skipped: false })).body.code, 'closed');
    } finally { await db.query("update restaurants set is_open = true where id = 'R702'"); }
    const back = (await api(user, 'plans/' + plan.id)).body.plan;
    assert.deepEqual(states((await api(user, at(plan, 1) + '/skip', { expected_version: back.version, skipped: false })).body.plan), ['placed', 'pending']);
    assert.deepEqual(states((await orderPart(user, plan, 1)).body.plan), ['placed', 'placed']);
  });

  await t.test('a price that changes is shown and needs a new yes, and an allergy that is new is refused', async () => {
    const user = await stage.person({ budget: 1000 }), plan = await make(user), open = (await api(user, at(plan, 1) + '/preview', {})).body;
    await db.query("update dishes set price_paise = 11000 where id = 'D7011'");
    try {
      assert.equal((await api(user, at(plan, 1) + '/order', { confirmation_id: open.confirmation_id })).body.code, 'changed_snapshot');
      const seen = (await api(user, 'plans/' + plan.id)).body.plan;
      assert.deepEqual([seen.parts[1].items[0].unit_price, seen.parts[1].items[0].was, seen.total], [110, 100, 470]);
    } finally { await db.query("update dishes set price_paise = 10000 where id = 'D7011'"); }
    await db.query("update profiles set allergens = '{dairy}', revision = revision + 1 where user_id = (select user_id from meal_plans where id = $1)", [plan.id]);
    assert.equal((await api(user, at(plan, 1) + '/preview', {})).body.code, 'allergen');
    assert.equal((await ordersOf(plan)).length, 0);
  });

  await t.test('M-08: a cancelled order gives its money back to the plan', async () => {
    const user = await stage.person({ budget: 1000 }), plan = await make(user), { order } = (await orderPart(user, plan, 0)).body;
    await api(user, `orders/${order.order_id}/cancel`, {});
    const now = (await api(user, 'plans/' + plan.id)).body.plan;
    assert.deepEqual([states(now), now.spent, now.pending, now.remaining], [['cancelled', 'pending'], 0, 200, 400]);
    await api(user, `plans/${plan.id}/close`, {});
    assert.equal((await api(user, at(plan, 1) + '/preview', {})).body.code, 'plan_closed');
    await api(user, `plans/${plan.id}/reopen`, {});
    assert.equal((await api(user, at(plan, 1) + '/preview', {})).body.code, 'preview');
  });

  await t.test('9D: all kitchens that are left, with one yes', async () => {
    const all = (user, plan, confirmation_id) => api(user, `plans/${plan.id}/${confirmation_id ? 'order' : 'preview'}`, confirmation_id ? { confirmation_id } : {});
    const user = await stage.person({ budget: 1000 });
    await api(user, 'cart/items', { dish_id: 'D7021', quantity: 2 });
    const cart = await cartOf(user), plan = await make(user), alone = (await api(user, at(plan, 0) + '/preview', {})).body, open = (await all(user, plan)).body;
    assert.deepEqual([open.code, open.stage, open.preview.total, open.preview.combined, open.preview.limit, open.preview.remaining, open.preview.kitchens.map(k => [k.restaurant.id, k.total, k.items[0].quantity, k.items[0].unit_price, k.eta.minutes > 0])],
      ['preview', 1, 450, 450, 600, 150, [['R701', 250, 1, 250, true], ['R702', 200, 2, 100, true]]]);
    assert.equal((await ordersOf(plan)).length, 0, 'looking orders nothing');
    // Pressed often and in two tabs: every kitchen once.
    const pressed = await Promise.all(Array.from({ length: 5 }, () => all(user, plan, open.confirmation_id)));
    assert.deepEqual([...new Set(pressed.map(r => r.body.orders.map(o => o.order_id).join()))].length, 1);
    assert.deepEqual([pressed.map(r => r.status), pressed.filter(r => r.body.replayed).length, (await ordersOf(plan)).length, states(pressed[0].body.plan)], [[200, 200, 200, 200, 200], 4, 2, ['placed', 'placed']]);
    assert.deepEqual(await cartOf(user), cart);
    assert.equal((await api(user, at(plan, 0) + '/order', { confirmation_id: alone.confirmation_id })).body.code, 'already_ordered', 'the earlier yes for one of them is over');
    assert.equal((await all(user, plan)).body.code, 'already_ordered');
    for (const o of pressed[0].body.orders) assert.equal((await api(user, `orders/${o.order_id}/receipt`)).body.receipt.source, 'plan');

    // What was ordered or left out before is not ordered again, and its money counts.
    const part = await make(user, wanted({ R701: [['D7001']], R702: [['D7011']], R703: [['D7021']] }));
    const { order } = (await orderPart(user, part, 0)).body, rest = (await all(user, part)).body;
    assert.deepEqual([rest.preview.kitchens.map(k => k.restaurant.id), rest.preview.spent, rest.preview.total, rest.preview.combined], [['R702', 'R703'], 250, 220, 470]);
    const done = (await all(user, part, rest.confirmation_id)).body;
    assert.deepEqual([done.orders.length, done.plan.parts[0].order.order_id, done.plan.spent], [2, order.order_id, 470]);

    // One that cannot be ordered stops all of them, by name, and nothing is half ordered.
    const shut = await make(user), yes = (await all(user, shut)).body;
    await db.query("update restaurants set is_open = false where id = 'R702'");
    try {
      const no = await all(user, shut, yes.confirmation_id);
      assert.deepEqual([no.status, no.body.code, no.body.parts, (await ordersOf(shut)).length, states(no.body.plan)], [409, 'closed', [{ part: shut.parts[1].id, code: 'closed' }], 0, ['pending', 'failed']]);
      const without = (await api(user, at(shut, 1) + '/skip', { expected_version: no.body.plan.version, skipped: true })).body.plan;
      const next = (await all(user, without)).body;
      assert.deepEqual([next.preview.kitchens.length, (await all(user, without, next.confirmation_id)).body.orders.length], [1, 1]);
    } finally { await db.query("update restaurants set is_open = true where id = 'R702'"); }

    // A price, the address or the plan that changes needs a new yes. Somebody else has none at all.
    const other = await stage.person({ budget: 1000 }), late = await make(user), old = (await all(user, late)).body;
    assert.deepEqual([(await all(other, late)).status, (await all(other, late, old.confirmation_id)).status], [404, 404]);
    await db.query("update dishes set price_paise = 11000 where id = 'D7011'");
    try { assert.equal((await all(user, late, old.confirmation_id)).body.code, 'changed_snapshot'); } finally { await db.query("update dishes set price_paise = 10000 where id = 'D7011'"); }
    await db.query("update profiles set address = '9 New Street', revision = revision + 1 where user_id = (select user_id from meal_plans where id = $1)", [late.id]);
    assert.equal((await all(user, late, old.confirmation_id)).body.code, 'changed_profile');
    await db.query("update profiles set address = '9 New Street, Delhi', revision = revision + 1 where user_id = (select user_id from meal_plans where id = $1)", [late.id]);
    assert.equal((await all(user, late)).body.code, 'address_city');
    assert.equal((await ordersOf(late)).length, 0);

    // Above ₹2,000 together, though no kitchen is: two answers, and the first one orders nothing.
    const rich = await stage.person({ budget: 5000 }), big = await make(rich, wanted({ R701: [['D7003'], ['D7001']], R702: [['D7013']] }, { budget: 3000 })), first = (await all(rich, big)).body;
    const second = (await all(rich, big, first.confirmation_id)).body;
    assert.deepEqual([first.preview.additional_approval_required, second.code, second.stage, (await ordersOf(big)).length], [true, 'additional_confirmation_required', 2, 0]);
    assert.equal((await all(rich, big, first.confirmation_id)).body.code, 'invalid_confirmation', 'the first yes twice is not two');
    const both = (await all(rich, big, second.confirmation_id)).body;
    assert.deepEqual([both.orders.length, both.plan.spent], [2, 2300]);
    for (const o of both.orders) assert.equal((await api(rich, `orders/${o.order_id}/receipt`)).body.receipt.approvals.length, 2);
    // The single and the common way at the same moment: each kitchen once.
    const two = await stage.person({ budget: 1000 }), race = await make(two), [one, lot] = [(await api(two, at(race, 0) + '/preview', {})).body, (await all(two, race)).body];
    await Promise.all([api(two, at(race, 0) + '/order', { confirmation_id: one.confirmation_id }), all(two, race, lot.confirmation_id)]);
    const got = await ordersOf(race);
    assert.ok(got.length === 1 || got.length === 2);
    assert.equal(new Set(got.map(o => o.id)).size, got.length);
  });

  await t.test('Genie makes the plan that was chosen and orders nothing', async () => {
    for (const [ask, take] of [['biryani and dessert from two different kitchens under ₹600', 'order plan 1'], ['do alag kitchen se biryani aur meetha chahiye 600 tak', 'plan 1 order karo'], ['biryani and dessert from two different kitchens under ₹600', 'order the first plan']]) {
      const user = await stage.person({ budget: 1000 });
      await api(user, 'cart/items', { dish_id: 'D7021' });
      const cart = await cartOf(user), offer = await user.say(ask), body = await user.say(take);
      assert.ok(body.plan_id, body.reply);
      const { plan } = (await api(user, 'plans/' + body.plan_id)).body;
      assert.deepEqual([plan.budget, plan.total, states(plan)], [600, offer.plans.options[0].total, ['pending', 'pending']]);
      assert.deepEqual([await cartOf(user), (await user.read('orders')).total], [cart, 0]);
      assert.match(body.reply, /Nothing is ordered yet|kuch order nahi hua/);
    }
  });
});
