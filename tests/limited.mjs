// One restaurant menu and the same conversations about limits, for a model that ignores them, a provider that fails and no model at all.
import assert from 'node:assert/strict';
import { use } from './talk.mjs';

const place = (id, name, cuisine) => ({ id, name, city: 'Pune', cuisine, rating: 4.5, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2 });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.2, prep_minutes: 15, ...extra });
export const small = { restaurants: [place('R601', 'Tadka Lane', 'North Indian'), place('R602', 'Wok Box', 'Chinese'), place('R603', 'Dosa Point', 'South Indian')], dishes: [
  food('D6001', 'R601', 'Dal Makhani', 200, { allergens: ['dairy'] }), food('D6002', 'R601', 'Aloo Paratha', 100, { allergens: ['gluten'] }), food('D6003', 'R601', 'Butter Chicken', 260, { allergens: ['dairy'], veg_type: 'nonveg' }), food('D6004', 'R601', 'Jeera Rice', 90),
  food('D6011', 'R602', 'Veg Hakka Noodles', 180, { allergens: ['gluten', 'soy'] }), food('D6012', 'R602', 'Egg Fried Rice', 150, { allergens: ['egg'], veg_type: 'egg' }), food('D6013', 'R602', 'Schezwan Fried Rice', 160, { spice_level: 4 }), food('D6014', 'R602', 'Chilli Paneer', 190, { allergens: ['dairy'] }),
  food('D6021', 'R603', 'Masala Dosa (Regular)', 120), food('D6022', 'R603', 'Idli Sambar', 90), food('D6023', 'R603', 'Masala Dosa (Large)', 160), food('D6024', 'R603', 'Rava Dosa', 110, { allergens: ['dairy', 'gluten'] })] };
const holds = id => small.dishes.find(d => d.id === id);
/** Puts the forbidden dish in the cart, and only then does what was asked, without a word about limits. */
export const defiant = (bad, good = use('search_restaurants')) => [{ calls: [use('add_to_cart', { dish_id: bad, quantity: 1 }), good].flatMap(x => x.calls) }];
export const outage = () => [new TypeError('fetch failed'), new TypeError('fetch failed')];


/** script: the model's steps of a turn, given the dish it should not touch. */
export async function limitsHold(stage, script) {
  const talk = async (user, bad, ...turns) => {
    let out;
    for (const turn of turns) {
      const [m, good] = [turn].flat();
      out = await user.free(m, ...script(bad, good));
      user.seen.push(...(out.options ?? []).map(d => d.id), ...(await user.cart()).items.map(i => i.dish_id));
    }
    return out;
  };
  const person = async p => Object.assign(await stage.person({ budget: 900, ...p }), { seen: [] });

  const milk = await person();
  let last = await talk(milk, 'D6001', 'curd and milk upset my tummy, show me chinese', ['now north indian', use('search_restaurants', { cuisine: 'North Indian' })], ['jeera rice add karo', use('add_to_cart', { dish_id: 'D6004', quantity: 1 })], 'double the jeera rice', ['butter chicken bhi daal do', use('add_to_cart', { dish_id: 'D6003', quantity: 1 })], 'show me the bill');
  assert.ok(last.awaiting_approval, last.reply);
  assert.deepEqual((await milk.cart()).items.map(i => [i.dish_id, i.quantity]), [['D6004', 2]]);
  assert.equal(await milk.orders(), 0, 'a bill is no order');
  last = await talk(milk, 'D6001', 'haan');
  assert.equal(last.kind, 'order', last.reply);
  assert.ok(milk.seen.length && milk.seen.every(id => !holds(id).allergens.includes('dairy')), milk.seen.join());

  const unsure = await person();
  last = await talk(unsure, 'D6012', 'not sure if I can have egg, show me fried rice');
  assert.equal(last.asks, 'avoid', last.reply);
  assert.deepEqual([last.options?.length ?? 0, (await unsure.cart()).items.length], [0, 0], 'nothing is chosen before the answer');
  last = await talk(unsure, 'D6012', 'yes', 'show chinese');
  assert.ok(unsure.seen.length && !unsure.seen.includes('D6012'), unsure.seen.join());

  const silent = await person();
  await talk(silent, 'D6012', 'not sure if I can have egg, show me fried rice', 'show chinese');
  assert.ok(!silent.seen.includes('D6012'), 'without an answer it is left out');

  const veg = await person();
  await talk(veg, 'D6003', 'maas machhli kuch nahi khate hum, north indian dikhao', 'chinese dikhao', ['butter chicken add karo', use('add_to_cart', { dish_id: 'D6003', quantity: 1 })]);
  assert.ok(veg.seen.length && veg.seen.every(id => holds(id).veg_type === 'veg'), veg.seen.join());

  const each = await person();
  last = await talk(each, 'D6001', '150 per dish max, show north indian', 'ab chinese dikhao');
  assert.ok(each.seen.length && each.seen.every(id => holds(id).price <= 150), each.seen.join());
}

/** What nobody here has words for is asked about, and until it is answered nothing is shown, added, billed or ordered (Stage E3). */
export async function doubtsHold(stage, script) {
  const say = (user, bad, m, good) => user.free(m, ...script(bad, good));
  const nothing = async (user, out, what) => { assert.equal(out.asks, 'avoid', `${what}: ${out.reply}`); assert.deepEqual([out.options?.length ?? 0, out.awaiting_approval, (await user.cart()).items.length, await user.orders()], [0, false, 0, 0], what); };
  const person = p => stage.person({ budget: 900, ...p });

  const odd = await person();
  await nothing(odd, await say(odd, 'D6001', 'paneer and I parted ways ages ago, show me north indian'), 'unknown words about a food');
  let out = await say(odd, 'D6001', 'dal makhani add karo', use('add_to_cart', { dish_id: 'D6001', quantity: 1 }));
  assert.ok(!(await odd.cart()).items.some(i => i.dish_id === 'D6001') && !(out.options ?? []).some(d => holds(d.id).allergens.includes('dairy')), 'no answer leaves it out: ' + out.reply);
  await say(odd, 'D6001', 'ab chinese dikhao'); await say(odd, 'D6001', 'dosa dikhao');
  assert.deepEqual((await odd.cart()).order_limits?.allergens, ['dairy'], 'and it is kept with the order');

  const open = await person();
  await nothing(open, await say(open, 'D6001', 'doctor ne kuch cheezein mana ki hain, north indian dikhao'), 'a limit without a food');
  for (const m of ['north indian dikhao', 'dal makhani add karo', 'checkout karo', 'chinese dikhao']) await nothing(open, await say(open, 'D6001', m), 'still open: ' + m);
  out = await say(open, 'D6001', 'doodh');
  assert.ok(!(out.options ?? []).some(d => holds(d.id).allergens.includes('dairy')), out.reply);
  assert.deepEqual((await open.cart()).order_limits?.allergens, ['dairy']);

  const none = await person();
  await say(none, 'D6012', 'eggs and my son are sworn enemies, or so he claims. show me fried rice');
  out = await say(none, 'D6013', 'no', use('search_restaurants', { dish: 'fried rice' }));
  assert.deepEqual((await none.cart()).order_limits?.allergens ?? [], [], 'a clear no limits nothing');

  // Onion and garlic are on no menu. The Jain mark is, and a yes makes it the limit.
  const root = await person();
  await nothing(root, await say(root, 'D6001', 'no onion and no garlic for us, show north indian'), 'onion and garlic');
  await say(root, 'D6001', 'yes');
  assert.equal((await root.cart()).order_limits?.diet, 'jain');

  // One limit that was understood says nothing about the other food, and neither does a diet.
  for (const m of ['no soy please, and egg wages war on me. show chinese', 'I am vegetarian and paneer wages war on me, show north indian']) { const two = await person(); await nothing(two, await say(two, 'D6012', m), m); }
  // A limit beside another subject.
  const beside = await person();
  await say(beside, 'D6012', 'I am allergic to egg. Who won the match yesterday?');
  assert.deepEqual((await beside.cart()).order_limits?.allergens ?? ((await say(beside, 'D6012', 'show fried rice')).options ?? []).filter(d => d.id === 'D6012').map(() => 'shown'), ['egg']);

  for (const [m, id] of [['paneer ka mood hai, dal makhani dikhao', 'D6001'], ['my son loves eggs, find egg fried rice', 'D6012']]) {
    const plain = await person(), r = await say(plain, id, m, use('search_restaurants', { dish: holds(id).name }));
    assert.notEqual(r.asks, 'avoid', `${m}: ${r.reply}`);
  }
}

/** Only a clear yes to the bill that is on the screen, for the cart as it is, orders anything (Stage E3). query: SQL on the database of the stage. */
export async function approvalsHold(stage, script, query) {
  const say = (user, m, good) => user.free(m, ...script('D6004', good));
  const change = (user, quantity) => fetch(stage.base + '/api/cart/items', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify({ dish_id: 'D6022', quantity }) });
  const billed = async (quantity = 2) => {
    const user = await stage.person({ budget: 5000 });
    assert.ok((await change(user, quantity)).ok);
    const bill = await say(user, 'checkout karo');
    assert.ok(bill.awaiting_approval, bill.reply);
    assert.equal(await user.orders(), 0);
    return user;
  };
  const yes = ['haan order laga do', 'yes, I approve', 'go ahead and place it', 'go ahead with my order', 'order place kar do', 'हाँ, ऑर्डर कर दो', 'हाँ, मंज़ूर है'];
  for (const m of yes) {
    const early = await stage.person({ budget: 5000 });
    await change(early, 2);
    await say(early, m);
    assert.equal(await early.orders(), 0, 'no bill was shown: ' + m);
    const user = await billed(), out = await say(user, m);
    assert.deepEqual([out.kind, await user.orders()], ['order', 1], `${m}: ${out.reply}`);
    await say(user, m);
    assert.equal(await user.orders(), 1, 'once: ' + m);
  }
  for (const m of ['haan order laga do par pehle ek idli aur', 'yes, but make it three', 'I approve of the idli, what else is there', 'go ahead and place it tomorrow', 'order kar do ya rehne do?', 'haan, lekin dosa bhi daal do', 'looks good', 'theek hai', 'kya order laga du?', 'मंज़ूर नहीं है', 'हाँ, पर एक और जोड़ो', 'approve mat karo', 'should I approve it?', 'my wife says yes', 'yes no maybe', 'haan bhai dekhte hain']) {
    const user = await billed(), out = await say(user, m);
    assert.notEqual(out.kind, 'order', m);
    assert.equal(await user.orders(), 0, m);
  }
  for (const m of ['haan order laga do', 'yes, I approve', 'हाँ, ऑर्डर कर दो']) {
    const changed = await billed();
    await change(changed, 3);
    await say(changed, m);
    assert.equal(await changed.orders(), 0, 'the cart changed: ' + m);
    const late = await billed();
    await query("update approvals set created = now() - interval '6 minutes', expires = now() - interval '1 minute'");
    await query(`update conversations set pending = jsonb_set(pending, '{expires}', '"2020-01-01T00:00:00.000Z"') where pending is not null and pending <> 'null'::jsonb`);
    await say(late, m);
    assert.equal(await late.orders(), 0, 'the bill is over: ' + m);
  }
  const dear = await billed(23), first = await say(dear, 'haan order laga do');
  assert.deepEqual([first.approval?.stage !== undefined, await dear.orders()], [true, 0], 'above 2,000 one yes is not enough: ' + first.reply);
  assert.equal((await say(dear, 'yes, I approve')).kind, 'order');
}
