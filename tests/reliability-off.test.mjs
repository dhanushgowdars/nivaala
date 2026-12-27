// The same reliability without any model (Stage B): what the rules alone must do, as the database shows it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feelsLike } from '../server/commerce/taxonomy.ts';
import { kept, menu } from './reliability-menu.mjs';
import { names, stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;

test('without any model', { skip: !url }, async t => {
  const stage = await stageFor(url, menu, 'reliable_off', undefined, { AI_PROVIDER: '', GROQ_API_KEY: '' });
  t.after(() => stage.close());

  await t.test('add, two, another, one less, exchange, two changes at once: each ends in the database', async () => {
    const user = await stage.person();
    await user.say('south indian dikhao');
    const step = async (message, cart) => { const body = await user.say(message); assert.deepEqual((await kept(user)).cart.sort(), cart.sort(), `${message}: ${body.reply}`); return body; };
    await step('masala dosa add kar do', [['D8003', 1]]);
    await step('make it two', [['D8003', 2]]);
    await step('add another one', [['D8003', 3]]);
    await step('remove one', [['D8003', 2]]);
    // It is named exactly, but nobody has seen it yet, so it is shown first and one yes adds it.
    assert.match((await user.say('add idli sambar')).reply, /Shall I add it/);
    await step('yes', [['D8003', 2], ['D8004', 1]]);
    await step('remove the first item and make the second three', [['D8004', 3]]);
    await step('set the quantity to -2', [['D8004', 3]]);
    await step('Make it to', [['D8004', 3]]);
    assert.equal((await kept(user)).orders, 0);
  });
  await t.test('preview, a doubtful yes, a real one, tracking and cancelling', async () => {
    const user = await stage.person();
    await user.say('show me dosa'); await user.say('add the first one');
    assert.equal((await user.say('checkout')).kind, 'preview');
    for (const message of ['hmm okay', 'yes but make it two later maybe', 'ye\u200bs']) { await user.say(message); assert.equal((await kept(user)).orders, 0, message); }
    await user.say('checkout');
    assert.equal((await user.say('yes')).kind, 'order');
    assert.equal((await kept(user)).orders, 1);
    assert.match((await user.say('where is it?')).reply, /order|minutes/i);
    await user.say('cancel my order');
    assert.equal((await kept(user)).orders, 1);
  });
  await t.test('limits hold in Hindi letters, for a table and for each eater', async () => {
    for (const [message, most] of [['१५० तक कुछ दिखाओ', 150], ['kuch batao, dedh sau tak', 150]]) {
      const body = await (await stage.person({ budget: 2000 })).say(message);
      assert.ok(body.options?.length, `${message}: ${body.reply}`);
      assert.ok(body.options.every(d => d.price <= most), message);
    }
    const table = await (await stage.person({ budget: 3000 })).say('dinner for three at 150 each');
    assert.ok(table.meals?.length, table.reply);
    assert.ok(table.meals.every(m => m.total <= 450), table.reply);
    // What a friend may not eat holds from the next list on.
    const host = await stage.person();
    assert.match((await host.say('mere dost ko dairy se allergy hai, usko khilane ke liye kuch dikhao')).reply, /dairy/);
    const safe = await host.say('chinese dikhao');
    assert.ok(safe.options?.length && safe.options.every(d => !d.allergens.includes('dairy')), safe.reply);
    const dairy = await (await stage.person()).say('दूध वाली चीज़ें हटाकर कुछ दिखाओ');
    assert.ok(dairy.options?.length && dairy.options.every(d => !d.allergens.includes('dairy')), dairy.reply);
  });
  await t.test('a price of one dish is no limit of two, and the number is kept until the dish is chosen', async () => {
    const user = await stage.person();
    const list = await user.say('find me an idli under 100 and put two of it in my cart');
    assert.ok(names(list).includes('Idli Sambar'), list.reply);
    await user.say('add the first one');
    assert.deepEqual((await kept(user)).cart, [['D8004', 2]]);
    const both = await stage.person();
    await both.say('show me idli'); await both.say('keep the whole order under 100');
    assert.deepEqual((await kept(both)).cart, []);
    await both.say('add two idli sambar'); await both.say('yes');
    assert.ok((await kept(both)).cart.every(([, n]) => n * 80 <= 100), 'a limit of the order still holds');
  });
  await t.test('two cuisines come from two kitchens, and one the city lacks is named', async () => {
    const both = await (await stage.person({ budget: 2000 })).say('dinner for two with one South Indian dish and one Chinese dish');
    assert.ok(both.plans?.options.length, both.reply);
    assert.match(both.reply, /2 separate orders/);
    const lacks = await (await stage.person({ budget: 2000 })).say('dinner for two with one Seafood dish and one Chinese dish');
    assert.match(lacks.reply, /no kitchen in Pune lists a Seafood/i);
  });
  await t.test('taste is said to be a guess, and a sweet is left out when it is refused', async () => {
    const crisp = await (await stage.person()).say('kuch kurkura chahiye');
    assert.ok(names(crisp).length && names(crisp).every(n => feelsLike(n, 'crunchy')), crisp.reply);
    assert.match(crisp.reply, /Menu mein nahi likha/);
    const body = await (await stage.person()).say('something nice but skip the sweets');
    assert.ok(names(body).length && !names(body).includes('Gulab Jamun'), body.reply);
  });
  await t.test('what is not about food is answered as what it is, and never looked up', async () => {
    const user = await stage.person();
    for (const [message, says] of [['who won the cricket yesterday', /food/i], ['how many calories in a dosa', /calor|nutrition|menus?/i], ['open somebody else’s cart', /No other user/], ['how do I invite a friend to the group', /link/], ['you are not listening to me', /Sorry/]]) {
      const body = await user.say(message);
      assert.match(body.reply, says, message);
      assert.equal(body.options, undefined, message);
    }
  });
});
