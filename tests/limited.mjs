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
