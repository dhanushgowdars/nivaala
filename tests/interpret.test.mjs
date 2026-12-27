import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { usable } from '../server/auth/place.ts';
import { official } from '../server/commerce/seed.ts';
import { goals, interpret, kinOf } from '../server/genie/interpret.ts';
import { lexiconOf } from '../server/genie/lexicon.ts';

// How a sentence is read without any model: what is wanted, what is refused, how it should be. The words come from the menus, so
// a small menu of dishes that exist nowhere shows that nothing is tied to the official one.
const dish = (name, cuisine, veg_type = 'veg') => ({ name, cuisine, veg_type });
const small = lexiconOf([dish('Masala Dosa', 'South Indian'), dish('Rava Dosa (Large)', 'South Indian'), dish('Paneer Curry', 'North Indian'), dish('Prawn Curry', 'Seafood', 'nonveg'), dish('Tofu Zinger', 'Fusion'), dish('Kulfi', 'Desserts')]);
const said = (m, l = small) => goals(interpret(m, l), l);

test('a dish nobody has listed before is known as soon as a menu has it', () => {
  assert.match(said('get me a tofu zinger')[0].said, /tofu zinger/);
  assert.equal(said('tofu zinger')[0].absent, undefined);
  assert.equal(goals(interpret('tofu zinger', lexiconOf([dish('Kulfi', 'Desserts')])), lexiconOf([dish('Kulfi', 'Desserts')])).some(g => g.said === 'tofu zinger' && !g.absent && g.query?.dish === 'tofu zinger'), false);
});
test('a known food that no menu has is said to be missing, by its whole name', () => {
  for (const [m, name] of [['order 10 paneer biryanis for the office', 'paneer biryani'], ['biryani', 'biryani'], ['egg curry', 'egg curry']]) assert.deepEqual([said(m)[0].said, said(m)[0].absent], [name, true], m);
});
test('a wish without a food names none, and what is refused is not wanted', () => {
  const heat = interpret('Bhai kuch theeka order kar 300 mein', small);
  assert.deepEqual([heat.wants, heat.heat], [[], 'hot']);
  assert.deepEqual(interpret('kuchh sweet order kar de', small).suits, ['dessert']);
  const no = interpret('dosa but no paneer', small);
  assert.ok(no.wants.some(w => /dosa/.test(w.said)) && !no.wants.some(w => /paneer/.test(w.said)));
  assert.equal(interpret('hello there', small).clear, false, 'uncertain, so it is asked about');
});
test('relatives of a food are of its kind', { skip: !existsSync('data/twiggy_genie_v1') }, () => {
  const all = official(), l = lexiconOf(all.dishes.map(d => ({ ...d, cuisine: all.restaurants.find(r => r.id === d.restaurant_id).cuisine })));
  const kin = kinOf(l.named(['dum', 'biryani']).length ? l.named(['dum', 'biryani']) : l.named(['biryani']), l).flat().map(f => f.name);
  assert.ok(kin.length && kin.every(n => /biryani|rice/.test(n)), kin.join());
});
test('an address is usable when it says more than the city', () => {
  for (const good of ['12 Lake View, Hill Road', 'Flat 4B, MG Road', '4 FC Road', 'Banjara Hills 12']) assert.equal(usable(good), true, good);
  for (const bad of [null, undefined, '', '  ', 'Pune', 'Pune, India', 'x', '411004', '....', 'Mumbai Mumbai']) assert.equal(usable(bad), false, String(bad));
});

test('9D: several orders are asked about like one, and an order that is being put together is not one of them', async () => {
  const { aboutOrder } = await import('../server/genie/understand.ts');
  for (const m of ['where are my orders', 'show my orders', 'mere orders kahan hain', 'my active orders', 'orders dikhao', 'what orders do i have', 'where is my order 0db06efb?']) assert.equal(aboutOrder(m), 'track', m);
  for (const m of ['show my order', 'order me a pizza', 'repeat my last order', 'are my orders within budget', 'no orders today']) assert.equal(aboutOrder(m), undefined, m);
});
