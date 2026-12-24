import assert from 'node:assert/strict';
import test from 'node:test';
import { best, better, current, deltas, later, opening, prose, reasons, tradeoff, unlike, wins } from '../web/src/logic.ts';
import { choose, prompts } from '../web/src/prompts.ts';
import { fitting, pick } from '../web/src/speech.ts';
import { filterName, otherCity, room, strict, upTo, version, whyNot, within } from '../web/src/words.ts';

const dish = (id, price, minutes, rating, more = {}) => ({ id, name: `Dosa ${id}`, price, minutes, rating, restaurant: 'Kitchen ' + id, restaurant_id: 'R' + id, spice: 2, allergens: [], veg_type: 'veg', ...more });

test('a strict limit is shown as it was said and a real amount is never rounded', () => {
  assert.deepEqual([299.99, 300, 300.5, 43.01].map(upTo), ['Under ₹300', 'Up to ₹300', 'Up to ₹300.50', 'Up to ₹43.01']);
  assert.deepEqual([strict(299.99), strict(300), strict(300.01)], [true, false, false]);
  assert.match(within(299.99), /^under your ₹300$/);
  assert.equal(room(299.99, 257), 'under ₹43 left');
  assert.equal(room(300, 257), '₹43 left');
});
test('an order only moves forward, and a reply drops the sentence that is no longer true', () => {
  const at = (...steps) => ({ status: steps.at(-1), restaurant: { name: 'Dosa Point' }, history: steps.map(status => ({ status })) });
  const placed = at('PLACED'), accepted = at('PLACED', 'ACCEPTED'), cancelled = at('PLACED', 'ACCEPTED', 'CANCELLED');
  assert.equal(later(undefined, placed), placed);
  assert.equal(later(placed, accepted), accepted);
  assert.equal(later(accepted, placed), accepted, 'a slow answer is older');
  assert.equal(later(accepted, at('PLACED', 'ACCEPTED')), accepted, 'the same step twice is the same order');
  assert.equal(later(cancelled, accepted), cancelled);
  const reply = 'Your simulated order is placed. 1 × Dosa. Total ₹95. Status PLACED. Estimated delivery 23 minutes.';
  assert.equal(current(reply, placed, placed), reply);
  assert.equal(current(reply, placed), reply, 'nothing is changed before the order is known');
  assert.equal(current(reply, placed, accepted), 'Your simulated order is placed. 1 × Dosa. Total ₹95. Estimated delivery 23 minutes.');
  assert.equal(current('Your order from Dosa Point is ACCEPTED. Cooking is next.\nIt can be cancelled until cooking starts.', accepted, cancelled), 'It can be cancelled until cooking starts.');
  assert.equal(current('Dosa Point ka order ACCEPTED hai. Khana banne wala hai.', accepted, cancelled), '');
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

test('trade-off labels say which way they go, and twins are told apart by facts', () => {
  assert.deepEqual(deltas({ price: 44, time: -18, rated: 0 }).map(d => [d.text, d.good]), [['₹44 less', true], ['18 min later', false]]);
  assert.deepEqual(deltas({ price: 0, time: 0, rated: 0 }), []);
  const twin = (id, more) => dish(id, 151, 34, 4.9, { name: 'Dosa (Combo)', restaurant_id: 'R1', ...more });
  const said = unlike([twin('1', {}), twin('2', { price: 100, minutes: 44, rating: 4.1 }), dish('3', 10, 10, 5)]);
  assert.match(said.get('1'), /quicker and better rated Combo/);
  assert.match(said.get('2'), /cheaper Combo/);
  assert.equal(said.has('3'), false);
  assert.match(unlike([twin('1', {}), twin('2', {})]).get('1'), /same details/);
});
const food = (name, from, fastest, best) => ({ name, slug: name.toLowerCase().replaceAll(' ', '-'), from, fastest, versions: 2, kitchens: 2, best: dish(name, from, fastest, 4.5, { name, ...best }) });
test('ideas for Genie fit the hour, the limits and what is on sale, and change only when asked', () => {
  const foods = [food('Gulab Jamun', 100, 30, { cuisine: 'Desserts', spice: 0 }), food('Idli Sambar', 90, 20, { cuisine: 'South Indian', spice: 1 }), food('Kadai Paneer', 280, 40, { cuisine: 'North Indian', spice: 3 })];
  const limits = { saved: { diet: 'veg', allergens: [], budget: 180, city: 'Pune' }, order: { allergens: [] } };
  const at = (hour, more = {}) => prompts({ hour, foods, limits, ...more }), text = list => list.map(p => p.text).join('\n');
  assert.match(text(at(9)), /breakfast/);
  assert.doesNotMatch(text(at(21)), /breakfast/);
  assert.doesNotMatch(text(at(13)), /₹300|₹200|200 tak/, 'nothing above a ₹180 budget is suggested');
  assert.doesNotMatch(text(at(21)), /[Bb]iryani/, 'nothing that is not on sale');
  assert.match(text(at(13, { cart: { items: [{ name: 'Idli Sambar', restaurant_name: 'Udupi Corner', line_total: 90, spice_level: 1 }], remaining: 90 } })), /from Udupi Corner/);
  assert.match(text(at(13, { last: 'Idli Sambar' })), /Idli Sambar again/);
  assert.deepEqual(choose(at(13), 3, 4), choose(at(13), 3, 4));
  assert.notDeepEqual(choose(at(13), 3, 0), choose(at(13), 3, 1));
  for (let turn = 0; turn < 12; turn++) assert.equal(new Set(choose(at(13), 3, turn).map(p => p.text)).size, 3);
});
test('the voice is chosen by name, remembered where it exists, and never left to chance', () => {
  const v = (name, lang) => ({ name, lang }), windows = [v('Microsoft David', 'en-US'), v('Microsoft Ravi', 'en-IN'), v('Microsoft Heera', 'en-IN'), v('Microsoft Zira', 'en-US')];
  assert.equal(pick(windows, 'en').name, 'Microsoft Heera');
  assert.equal(pick(windows, 'hi').name, 'Microsoft Heera', 'an Indian voice when there is no Hindi one');
  assert.equal(pick([...windows, v('Google हिन्दी', 'hi-IN')], 'hi').name, 'Google हिन्दी');
  assert.equal(pick(windows, 'en', 'Microsoft Ravi').name, 'Microsoft Ravi');
  assert.equal(pick(windows, 'en', 'A voice on another device').name, 'Microsoft Heera');
  assert.equal(pick([v('Anna', 'de-DE')], 'en'), undefined);
  assert.deepEqual(fitting([v('Anna', 'de-DE'), ...windows]).slice(0, 2).map(x => x.name), ['Microsoft Heera', 'Microsoft Ravi']);
});

test('an address is questioned only when it plainly names another city', () => {
  // [address, chosen city, city it names, whether Nivaala delivers there]
  for (const [address, city, name, served] of [['4 Sample Street, Mysuru 570001', 'Bengaluru', 'Mysuru', false], ['4 Sample Street, Mysore', 'Bengaluru', 'Mysuru', false], ['Flat 2, Sample Park, Mumbai', 'Pune', 'Mumbai', true],
    ['9 Sample Marg, BOMBAY', 'Delhi', 'Mumbai', true], ['7 Sample Nagar, New Delhi-110001', 'Chennai', 'Delhi', true]]) assert.deepEqual(otherCity(address, city), { name, served }, address);
  // A road is not a city, the chosen city settles it under any of its names, and no guess is made from an area or a PIN code.
  for (const [address, city] of [['12 Mysuru Road, Kengeri', 'Bengaluru'], ['8 Mumbai Highway', 'Pune'], ['3 Delhi Gate', 'Hyderabad'], ['Mysore Bank Circle, Bangalore', 'Bengaluru'], ['1 Sample Street, Mumbai side, Poona', 'Pune'],
    ['4 Sample Street, 570001', 'Bengaluru'], ['Punekar House, 2nd floor', 'Mumbai'], ['', 'Pune'], [null, 'Pune']]) assert.equal(otherCity(address, city), undefined, String(address));
});
test('filters and empty pages speak in words, and never offer to drop a limit', () => {
  assert.deepEqual([['max_spice', '0'], ['max_spice', '1'], ['max_spice', '2'], ['min_spice', '3'], ['min_spice', '4'], ['min_rating', '3.5'], ['max_price', '150']].map(([k, v]) => filterName(k, v)),
    ['Not spicy', 'Mild or less', 'Medium or less', 'Spicy', 'Extra spicy', 'Kitchen rated 3.5+', 'Up to ₹150']);
  const why = (limit, source, ...values) => whyNot({ reason: 'limits', message: '', examples: ['Lemon Rice (Large)', 'Lemon Rice'], limits: [{ limit, source, values }] });
  assert.equal(why('allergen', 'profile', 'peanut', 'tree_nut'), 'Lemon Rice is on a menu here, but it lists peanut, tree nuts, which you avoid.');
  assert.match(why('closed', 'restaurant'), /closed now\.$/);
  assert.match(why('budget', 'profile', '100'), /more than ₹100, your limit for one order/);
  assert.equal(whyNot({ reason: 'not_listed', message: '', limits: [] }), undefined);
});

test('the text beside the choices of a trade-off and beside an order loses its list and nothing else', () => {
  const choices = 'I can\'t offer “masala dosa”: nothing matching costs under ₹100.\nIt would work with this change, and only you decide that:\nA. Raise the price limit to ₹120: Masala Dosa, Udupi Corner, ₹120, ₹20 over your ₹100 limit, about 20 minutes.\nWhat never changes: your saved budget of ₹800. I have not added anything.';
  assert.equal(prose(`${choices}\nOther food that fits your limits:\n1. Vada Pav, Snack Stop: ₹60\nChecked: ₹99 each.\nWhich one would you like?`), `${choices}\nOther food that fits your limits:\nWhich one would you like?`);
  const tracked = 'Your order from Dosa Point is ACCEPTED. The restaurant accepted it. Total ₹95. You can still cancel it.';
  assert.equal(prose(tracked), tracked);
});
