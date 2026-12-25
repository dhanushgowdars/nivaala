// Phase 7.3D. A price or a time in Genie's answer has to be that of the dish it is said about, not of any dish in the answer.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grounded, mentioned } from '../server/genie/grounding.ts';
import { releaser, standsAlone } from '../server/genie/streaming.ts';

const dish = (id, name, restaurant, price, minutes) => ({ id, name, restaurant, restaurant_id: 'R' + id, price, minutes, spice: 3, veg_type: 'veg', jain_friendly: false, allergens: [] });
const dosa = dish('D1', 'Masala Dosa', 'Dosa Hut 2', 120, 20), tikka = dish('D2', 'Paneer Tikka', 'Tikka House 5', 240, 35);
const large = dish('D3', 'Masala Dosa (Large)', 'Dosa Bar 9', 180, 28), twin = dish('D4', 'Paneer Tikka', 'Spice Point 7', 260, 40);
const facts = (dishes = [dosa, tikka], extra = {}) => ({ dishes, about: dishes, amounts: [500], minutes: [], edited: false, placed: false, cancelled: false, ...extra });
const say = (text, dishes, extra) => grounded(text, facts(dishes, extra)).text;
const stays = (list, dishes, extra) => { for (const t of list) assert.equal(say(t, dishes, extra), t); };
const goes = (list, dishes, extra) => { for (const t of list) assert.equal(say(t, dishes, extra), '', t); };

test('two dishes with swapped prices are refused, however it is written', () => {
  goes(['The Masala Dosa is ₹240 and the Paneer Tikka is ₹120.', 'Masala Dosa (₹240), Paneer Tikka (₹120).', 'Masala Dosa and Paneer Tikka are ₹240 and ₹120.', '₹240 for the Masala Dosa and ₹120 for the Paneer Tikka.',
    'The ₹240 Masala Dosa or the ₹120 Paneer Tikka.', 'Masala Dosa ₹240 ka hai aur Paneer Tikka ₹120 ka.', 'Masala Dosa is Rs. 240.', 'Masala Dosa costs 240 and Paneer Tikka 120.', 'Masala Dosa: price 240.', '1. Masala Dosa – ₹240 – 20 min\n2. Paneer Tikka – ₹120 – 35 min']);
  assert.equal(say('I like the Masala Dosa. It costs ₹240. The Paneer Tikka is richer.'), 'I like the Masala Dosa. The Paneer Tikka is richer.');
  assert.equal(grounded('Masala Dosa is ₹240 and Paneer Tikka is ₹120.', facts()).mixed, true);
});

test('two right prices stay, however it is written', () => {
  stays(['The Masala Dosa is ₹120 and the Paneer Tikka is ₹240.', 'Masala Dosa (₹120), Paneer Tikka (₹240).', 'Masala Dosa and Paneer Tikka are ₹120 and ₹240.', '₹120 for the Masala Dosa and ₹240 for the Paneer Tikka.',
    'Masala Dosa is Rs. 120.', 'Masala Dosa costs 120.', 'The ₹120 Masala Dosa or the ₹240 Paneer Tikka.', 'Masala Dosa ₹120 ka hai aur Paneer Tikka ₹240 ka.', 'I like the Masala Dosa. It costs ₹120 and takes 20 minutes.', 'Masala Dosa at ₹120 beats the Paneer Tikka at ₹240.',
    '1. **Masala Dosa** – ₹120 – 3 spice – 20 min – Dosa Hut 2\n2. **Paneer Tikka** – ₹240 – 3 spice – 35 min – Tikka House 5', '| Masala Dosa | ₹120 |\n| Paneer Tikka | ₹240 |', '**Masala Dosa**\n- Price: ₹120\n- Time: 20 min']);
});

test('the same name in two kitchens, and variants, each keep their own price', () => {
  const all = [dosa, large, tikka, twin];
  stays(['Paneer Tikka from Tikka House 5 is ₹240 and Paneer Tikka from Spice Point 7 is ₹260.', 'Masala Dosa (Large) is ₹180.', 'Masala Dosa from Dosa Hut 2 is ₹120.', 'Paneer Tikka is ₹260 and takes 40 minutes.'], all);
  goes(['Paneer Tikka from Tikka House 5 is ₹260.', 'Paneer Tikka from Spice Point 7 is ₹240.', 'Masala Dosa (Large) is ₹120.', 'Masala Dosa from Dosa Hut 2 is ₹180.', 'Masala Dosa is ₹180.',
    'Paneer Tikka is ₹260 and takes 35 minutes.'], all);
});

test('a price for one is not a price for several', () => {
  stays(['Two Masala Dosa would be ₹240.', '2 × Masala Dosa is ₹240.', '2 plates of Masala Dosa come to ₹240.', 'Masala Dosa is ₹120, so ₹240 for two.', 'Two Masala Dosa at ₹120 each.', 'Two Masala Dosa at ₹120, ₹240 in total.', 'Masala Dosa is ₹120. Two plates cost ₹240.']);
  goes(['Masala Dosa is ₹360.', 'Paneer Tikka is ₹480.', 'Two Masala Dosa cost ₹120.', 'Three Masala Dosa cost ₹240.']);
  stays(['Masala Dosa is ₹240 for what is in your cart.'], undefined, { lines: [{ id: 'D1', quantity: 2 }] });
});

test('totals, limits and what is left are not dish prices', () => {
  const cart = { totals: [360], left: [140] };
  stays(['Your cart is at ₹360.', 'You have ₹140 left.', 'Your budget is ₹500.', 'Masala Dosa fits your ₹500 budget.', 'Masala Dosa is ₹120, within your ₹500 limit.', 'Masala Dosa is under ₹500.', 'The total is ₹360.', 'Masala Dosa would leave ₹380.', 'Both together come to ₹360: Masala Dosa and Paneer Tikka.',
    'Masala Dosa is ₹120, which leaves ₹380 of your ₹500.', 'Yeh ₹500 ke andar hai.'], undefined, cart);
  goes(['Masala Dosa costs ₹500.', 'Paneer Tikka is ₹360.', 'Paneer Tikka is ₹140.', 'Your budget is ₹240.', 'You have ₹240 left.', 'The total is ₹400.'], undefined, cart);
  assert.equal(say('Masala Dosa is nice. It costs ₹500.'), 'Masala Dosa is nice.');
  goes(['It costs ₹500.', 'Truffle Pizza is ₹500.']);
  assert.equal(say('Masala Dosa is nice. Truffle Pizza costs ₹120.'), 'Masala Dosa is nice.');
  goes(['Paneer Tikka is under ₹200.'], undefined, { amounts: [200] });
});

test('comparisons and differences are worked out from the two dishes', () => {
  stays(['Masala Dosa is ₹120 cheaper than Paneer Tikka.', 'Paneer Tikka is ₹120 more than Masala Dosa.', 'Paneer Tikka is ₹240, ₹120 more than the Masala Dosa.', 'Masala Dosa saves you ₹120 over Paneer Tikka.', 'Masala Dosa is 15 minutes faster than Paneer Tikka.', 'Masala Dosa is not ₹240, it is ₹120.']);
  goes(['Paneer Tikka is ₹120 cheaper than Masala Dosa.', 'Masala Dosa is ₹100 cheaper than Paneer Tikka.', 'Masala Dosa is 20 minutes faster than Paneer Tikka.', 'Masala Dosa is not ₹120.']);
});

test('the nearest dish above a limit may be named with its price', () => {
  const near = { amounts: [200] };
  stays(['Nothing under ₹200 fits, the nearest is Paneer Tikka at ₹240.', 'Paneer Tikka is ₹240, just ₹40 over your limit.', 'I found no Paneer Tikka under ₹200.', 'Paneer Tikka at ₹240 is over ₹200.'], undefined, near);
  goes(['Paneer Tikka is ₹240, just ₹20 over your limit.', 'Paneer Tikka is ₹200.'], undefined, near);
});

test('a time belongs to its dish too', () => {
  stays(['Masala Dosa takes 20 minutes and Paneer Tikka 35 minutes.', 'Masala Dosa arrives within 30 minutes.', 'Your order arrives in 30 minutes.'], undefined, { minutes: [30] });
  goes(['Masala Dosa takes 35 minutes and Paneer Tikka 20 minutes.', 'Masala Dosa takes 30 minutes.', 'Paneer Tikka arrives within 30 minutes.'], undefined, { minutes: [30] });
});

test('what cannot be told apart is left out', () => {
  goes(['One is ₹120 and the other ₹240.', 'Masala Dosa is a better deal than Paneer Tikka at ₹120.']);
  assert.equal(say('Masala Dosa and Paneer Tikka look good. It costs ₹240.'), 'Masala Dosa and Paneer Tikka look good.');
  // After its own sentence is gone, "it" would be read as the dish before.
  assert.equal(say('Masala Dosa is nice. Paneer Tikka is ₹999. It takes 35 minutes.'), 'Masala Dosa is nice.');
  assert.equal(say('It costs ₹120.\nIt costs ₹240.', undefined, {}), '');
  assert.equal(grounded('It costs ₹120. It costs ₹240.', facts(), 'I would pick the Masala Dosa.').text, 'It costs ₹120.', 'the part already on the page says what "it" is');
});

test('an early sentence follows the same rules, and later ones cannot contradict it', () => {
  const both = facts([dosa, tikka, large, twin]);
  for (const good of ['Masala Dosa from Dosa Hut 2 is ₹120.', 'Paneer Tikka from Spice Point 7 is ₹260.']) assert.equal(standsAlone(good, both, 'en'), true, good);
  for (const bad of ['Paneer Tikka from Spice Point 7 is ₹240.', 'Masala Dosa from Dosa Hut 2 is ₹180.', 'Masala Dosa from Dosa Hut 2 takes 28 minutes.', 'Masala Dosa from Dosa Hut 2 is ₹500.', 'Paneer Tikka from Spice Point 7 is ₹520.']) assert.equal(standsAlone(bad, both, 'en'), false, bad);
  const shown = [];
  const answer = 'I would pick the Masala Dosa. Masala Dosa is ₹120. Actually, Masala Dosa is ₹240. Masala Dosa is not ₹120. Enjoy.';
  const r = releaser({ facts: facts(), lang: 'en', message: 'which one', show: t => shown.push(t) });
  for (const c of answer) r.push(c);
  assert.equal(shown.join(''), 'I would pick the Masala Dosa. Masala Dosa is ₹120.');
  assert.equal(say(answer), 'I would pick the Masala Dosa. Masala Dosa is ₹120. Enjoy.');
});

test('a greeting or a question that claims something is not shown early', () => {
  for (const good of ['Hello!', 'Hi there!', 'Good morning!', 'Which one would you like?', 'What are you in the mood for?', 'Would you like something sweet?', 'Would you like the Paneer Tikka?', 'Aapko kya chahiye?']) assert.equal(standsAlone(good, facts(), 'en') || standsAlone(good, facts(), 'hi'), true, good);
  for (const bad of ['Did you know our kitchens are rated five stars?', 'Would you like the dish that won an award?', 'Hello, our chefs are the finest in town!', 'Great choice, it is gluten friendly!', 'Here are ten dishes from your favourite kitchen!', 'Would you like the award-winning Paneer Tikka?', 'Since you love Paneer Tikka, shall I pick it?',
    'Why is Paneer Tikka so famous?', 'Would you like the ten minute one?', 'Masala Dosa is rated five stars.']) assert.equal(standsAlone(bad, facts(), 'en'), false, bad);
});

test('a card is still found by its price', () => {
  assert.deepEqual(mentioned('Paneer Tikka, ₹260', [tikka, twin]).map(d => d.id), ['D4']);
});
