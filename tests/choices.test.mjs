// An open choice between limits: it outlives a vague yes and small talk, never its own end, and a letter never reaches the model.
// Found by the gate R1c on 25 December: after "yes" the letter "A" put another dish into the cart.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { find, stageFor, use } from './talk.mjs';
import { lettered } from '../server/genie/tradeoffs.ts';

const url = process.env.TEST_DATABASE_URL;
const place = (id, name, extra = {}) => ({ id, name, city: 'Pune', lat: 18.5204, lng: 73.8567, description: 'Good food', rating: 4, cuisine: 'Biryani', is_open: true, open_hours: 'Always', price_band: 1, ...extra });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 1, veg_type: 'veg', allergens: [], jain_friendly: false, prep_minutes: 10, rating: 4, ...extra });
const source = {
  restaurants: [place('R851', 'Masala Cafe'), place('R852', 'Dosa Cafe', { cuisine: 'Street Food' }), place('R853', 'Slow Pot')],
  dishes: [food('D8501', 'R851', 'Veg Biryani', 184, { prep_minutes: 20 }), food('D8502', 'R851', 'Mutton Biryani', 160, { veg_type: 'nonveg' }), food('D8503', 'R851', 'Paneer Biryani', 170, { allergens: ['dairy'] }),
    food('D8504', 'R852', 'Lemon Rice', 114), food('D8505', 'R852', 'Bhel Puri', 120), food('D8506', 'R853', 'Veg Biryani', 140, { prep_minutes: 70 })]
};
const asks = find({ dish: 'veg biryani', max_price: 150, max_eta_minutes: 40 });
const both = 'veg biryani under 150 within 40 minutes';
/** What the model did in R1c: its own question after the yes, then the first dish of its list. */
const itsOwn = { text: 'Which of these would you like to add to your cart?\n\n1. Lemon Rice – ₹114\n2. Bhel Puri – ₹120' };
const grabs = use('add_to_cart', { dish_id: 'D8504', operation: 'add', quantity: 1 });
const avoid = { allergens: ['dairy'] };

test('a letter is read in every usual wording and never inside other words', () => {
  for (const [message, id] of [['A', 'A'], ['a.', 'A'], ['A)', 'A'], ['(b)', 'B'], ['choice a', 'A'], ['yes A', 'A'], ['okay b please', 'B'], ['A wala', 'A'], ['add A', 'A'], ['A add karo', 'A'], ['option a, add it', 'A'], ['the A one', 'A'], ['I choose B', 'B'], ['order A', 'A']]) assert.equal(lettered(message), id, message);
  for (const message of ['yes', 'a dosa', 'a plate', 'add a dosa', 'order a biryani', 'A or B', 'a lot', 'add it', '1']) assert.equal(lettered(message), undefined, message);
});

test('an open choice between limits', { skip: !url }, async t => {
  const stage = await stageFor(url, source, 'choices');
  const noon = new Date('2026-12-25T13:00:00+05:30'), after = minutes => stage.at(new Date(+noon + minutes * 60_000));
  t.after(() => stage.close());
  t.afterEach(() => after(0));
  const nothing = async (user, why) => assert.deepEqual([(await user.cart()).items, await user.orders()], [[], 0], why);
  const cap = user => user.most();
  const start = async (profile = avoid) => {
    const user = await stage.person(profile), shown = await user.say(both, asks);
    assert.deepEqual(shown.tradeoff.choices.map(c => [c.id, c.dish.id]), [['A', 'D8501'], ['B', 'D8506']], shown.reply);
    return { user, shown };
  };

  await t.test('the conversation of R1c: the yes changes nothing, the letter leads to its dish and adds nothing', async () => {
    const user = await stage.person(avoid);
    const shown = await user.say('Veg biryani under 130', find({ dish: 'biryani', diet: 'veg', max_price: 130, mode: 'lowest_price' }));
    assert.equal(shown.tradeoff.choices[0].dish.id, 'D8506', shown.reply);
    const yes = await user.free('yes', itsOwn);
    assert.deepEqual([yes.tradeoff, yes.usage.model_calls], [shown.tradeoff, 0], yes.reply);
    const a = await user.free('A', grabs);
    assert.deepEqual([a.kind, a.options[0].id, a.usage.model_calls, await cap(user)], ['options', 'D8506', 0, 140], a.reply);
    await nothing(user);
    assert.ok(a.options.every(d => d.veg_type === 'veg' && !d.allergens.includes('dairy')));
    const more = await user.say('show me more biryani', find({ dish: 'biryani', diet: 'nonveg' }));
    assert.ok((more.options ?? []).every(d => d.veg_type === 'veg' && d.price <= 140), more.reply);
    await nothing(user);
  });

  await t.test('every vague yes keeps the same choices open and moves nothing', async () => {
    const { user, shown } = await start();
    for (const message of ['yes', 'okay', 'ok', 'haan', 'haan ji', 'theek hai', 'sure', 'go ahead', 'hmm', 'do it', '👍', 'A or B']) {
      const reply = await user.free(message, itsOwn, grabs);
      assert.deepEqual([reply.tradeoff, reply.usage.model_calls, await cap(user)], [shown.tradeoff, 0, 149.99], `${message}: ${reply.reply}`);
      // The dishes that fit are on the screen again, so a number still means what it says.
      assert.deepEqual(reply.options?.map(d => d.id), shown.options?.map(d => d.id), message);
      await nothing(user, message);
    }
    assert.equal((await user.say('B')).options[0].id, 'D8506', 'and B is still B');
    assert.equal(await cap(user), 149.99, 'B moves the time only');
  });

  await t.test('other subjects and small talk in between change nothing', async () => {
    for (const [message, ...script] of [['Who invented the telephone?'], ['thanks', { text: 'You are welcome.' }], ['what is in my cart?', { text: 'Your cart is empty.' }], ['wait a moment', { text: 'Take your time.' }]]) {
      const { user } = await start();
      const between = await user.free(message, ...script);
      assert.match(between.reply, /\bA\b[\s\S]*\bB\b/, `${message}: the open choice is named: ${between.reply}`);
      assert.equal(await cap(user), 149.99);
      const a = await user.free('A', grabs);
      assert.deepEqual([a.options?.[0]?.id, a.usage.model_calls, await cap(user)], ['D8501', 0, 184], `${message}: ${a.reply}`);
      await nothing(user, message);
    }
  });

  await t.test('with one fitting dish the reply does not ask for a yes', async () => {
    const user = await stage.person({ allergens: ['dairy', 'peanut'] });
    const shown = await user.say('veg biryani under 118 within 40 minutes', find({ dish: 'veg biryani', max_price: 118, max_eta_minutes: 40 }));
    assert.deepEqual(shown.options.map(d => d.id), ['D8504']);
    for (const reply of [shown, await user.free('yes', grabs)]) { assert.ok(reply.tradeoff); assert.doesNotMatch(reply.reply, /Shall I add it/); }
    await nothing(user);
  });

  await t.test('nothing extends the end of a choice', async () => {
    const { user, shown } = await start();
    after(8);
    assert.ok((await user.free('yes', itsOwn)).tradeoff);
    after(14);
    assert.ok((await user.free('Who invented the telephone?')).tradeoff);
    after(16);
    for (const message of ['yes', 'A', 'option a', shown.tradeoff.choices[0].say]) {
      const { user, shown: again } = await (async () => { after(0); const s = await start(); after(14); await s.user.free('okay', itsOwn); after(16); return s; })();
      const late = await user.free(message, grabs, itsOwn);
      assert.match(late.reply, /no longer open/, message);
      assert.deepEqual([late.usage.model_calls, late.tradeoff, await cap(user)], [0, undefined, 149.99], message);
      assert.ok(again.tradeoff);
      await nothing(user, message);
    }
    const outside = await user.free('Who invented the telephone?');
    assert.equal(outside.tradeoff, undefined, 'an ended choice is not shown again');
  });

  await t.test('new food, a no or a new limit ends the choice, and its letter then does nothing', async () => {
    for (const [message, ...script] of [['no'], ['show me lemon rice', find({ dish: 'lemon rice' })], ['under 130 please', find({ dish: 'veg biryani', max_price: 130, max_eta_minutes: 40 })]]) {
      const { user } = await start();
      const between = await user.free(message, ...script);
      const a = await user.free('A', grabs);
      if (between.tradeoff) assert.equal(a.options?.[0]?.id ?? 'none', between.tradeoff.choices[0].dish.id, 'A is the A of the newest offer');
      else assert.match(a.reply, /no longer open/, message);
      assert.equal(a.usage.model_calls, 0);
      await nothing(user, message);
    }
    // Without any choice ever offered.
    const user = await stage.person();
    await user.say('something to snack on', find({ cuisine: 'Street Food' }));
    for (const message of ['A', 'b', 'add A', 'C please', 'option d']) {
      const reply = await user.free(message, grabs);
      assert.equal(reply.usage.model_calls, 0, message);
      await nothing(user, message);
    }
  });

  await t.test('a price, a menu or an allergy that changed meanwhile is never applied', async () => {
    const { user } = await start();
    await user.free('yes', itsOwn);
    await stage.database.db.execute("update dishes set price_paise = 19900 where id = 'D8501'");
    const moved = await user.free('A', grabs);
    assert.match(moved.reply, /Something changed/);
    assert.deepEqual([await cap(user), moved.tradeoff.choices[0].dish.price], [149.99, 199]);
    await stage.database.db.execute("update dishes set price_paise = 18400 where id = 'D8501'");
    await nothing(user);

    const { user: shut } = await start();
    await shut.free('haan', itsOwn);
    await stage.database.db.execute("update restaurants set is_open = false where id = 'R851'");
    const closed = await shut.free('A', grabs);
    await stage.database.db.execute("update restaurants set is_open = true where id = 'R851'");
    assert.ok(!(closed.options ?? []).some(d => d.id === 'D8501'), closed.reply);
    assert.equal(await cap(shut), 149.99);
    await nothing(shut);

    const { user: careful, shown } = await start();
    await careful.free('okay', itsOwn);
    await stage.database.db.execute(`insert into order_limits (user_id, allergens) select user_id, '{peanut}' from conversations where id = '${shown.conversation_id}' on conflict (user_id) do update set allergens = '{peanut}'`);
    const now = await careful.free('A', grabs);
    assert.match(now.reply, /Something changed/);
    assert.equal(await cap(careful), 149.99);
    await nothing(careful);
  });

  await t.test('a cart of another kitchen keeps its lines through the yes and the choice', async () => {
    const user = await stage.person(avoid);
    await user.say('show me lemon rice', find({ dish: 'lemon rice' }));
    await user.say('add the first one');
    const shown = await user.say(both, asks);
    const lines = async () => (await user.cart()).items.map(i => [i.dish_id, i.quantity]);
    const yes = await user.free('yes', grabs);
    assert.deepEqual([yes.tradeoff, yes.awaiting_approval, await lines()], [shown.tradeoff, false, [['D8504', 1]]], 'no preview and no second plate');
    const a = await user.free('A', use('add_to_cart', { dish_id: 'D8501', operation: 'swap', replacement_dish_id: 'D8501' }));
    assert.deepEqual([a.options[0].id, a.awaiting_approval, await lines(), await user.orders()], ['D8501', false, [['D8504', 1]], 0], a.reply);
  });

  await t.test('"add A" chooses, and adding still needs its own word', async () => {
    const { user } = await start();
    const a = await user.free('add A', grabs);
    assert.equal(a.options[0].id, 'D8501', a.reply);
    await nothing(user);
    assert.deepEqual((await user.say('add the first one')).cart.items.map(i => i.dish_id), ['D8501']);
    assert.equal(await user.orders(), 0);
  });

  await t.test('while a choice is open the model adds nothing the person did not ask for', async () => {
    for (const message of ['hmm which is better?', 'maybe the biryani', 'A or maybe B?']) {
      const { user } = await start();
      await user.free(message, grabs, { text: 'I added Lemon Rice.' });
      await nothing(user, message);
    }
    const { user } = await start();
    await user.free('add the lemon rice', grabs);
    assert.deepEqual((await user.cart()).items.map(i => i.dish_id), ['D8504'], 'their own wish still works');
  });
});
