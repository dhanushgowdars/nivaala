import assert from 'node:assert/strict';
import test from 'node:test';
import { best, better, opening, reasons, tradeoff, wins } from '../web/src/logic.ts';
import { room, strict, upTo, version, within } from '../web/src/words.ts';

const dish = (id, price, minutes, rating, more = {}) => ({ id, name: `Dosa ${id}`, price, minutes, rating, restaurant: 'Kitchen ' + id, restaurant_id: 'R' + id, spice: 2, allergens: [], veg_type: 'veg', ...more });

test('a strict limit is shown as it was said and a real amount is never rounded', () => {
  assert.deepEqual([299.99, 300, 300.5, 43.01].map(upTo), ['Under ₹300', 'Up to ₹300', 'Up to ₹300.50', 'Up to ₹43.01']);
  assert.deepEqual([strict(299.99), strict(300), strict(300.01)], [true, false, false]);
  assert.match(within(299.99), /^under your ₹300$/);
  assert.equal(room(299.99, 257), 'under ₹43 left');
  assert.equal(room(300, 257), '₹43 left');
});
test('marks, trade-offs and reasons state only true differences', () => {
  const a = dish('1', 100, 45, 4.6), b = dish('2', 100, 36, 4.1), c = dish('3', 171, 53, 4.7);
  assert.deepEqual([wins([a, b, c]).get('2'), best([a, b, c]).get('2')], [['Lowest price', 'Fastest'], ['Fastest']]);
  assert.equal(wins([a, { ...a, id: '9' }]).size, 0, 'equal dishes have no winner');
  const said = tradeoff([a, b, c]);
  assert.equal(said.pick.price < said.rival.price && said.pick.minutes < said.rival.minutes, true);
  // One dish that is both cheaper and faster is offered once.
  const offers = better(c, [a, b, c]);
  assert.equal(new Set(offers.map(o => o.to.id)).size, offers.length);
  for (const o of offers) assert(o.to.price < c.price || o.to.minutes < c.minutes || o.to.rating > c.rating);
  assert.match(opening([c, b], false), /Dosa 2 is cheaper and faster/);
  assert.deepEqual(reasons(a, undefined, undefined, undefined), [], 'no request and no limits, so nothing is claimed');
  assert.equal(version('Fish (Coastal) (Special)'), 'Coastal, Special');
});
