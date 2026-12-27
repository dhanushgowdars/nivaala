import assert from 'node:assert/strict';
import test from 'node:test';
import { airy, best, better, current, deltas, grouped, headline, later, opening, prose, reasons, similar, tradeoff, unlike, wins, withoutCart } from '../web/src/logic.ts';
import { choose, prompts } from '../web/src/prompts.ts';
import { read, words } from '../web/src/markdown.ts';
import { fitting, heard, otherScript, pick, pieces, spoken } from '../web/src/speech.ts';
import { cityHour, filterName, meal, otherCity, room, strict, upTo, version, whyNot, within } from '../web/src/words.ts';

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
  assert.equal(current('Your order from Dosa Point is accepted by the restaurant.\nIt can be cancelled until cooking starts.', accepted, cancelled), 'It can be cancelled until cooking starts.');
  assert.equal(current('Dosa Point ka order restaurant ne accept kar liya hai.', accepted, cancelled), '');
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
  // "Of these", because only the listed dishes were compared.
  assert.match(opening([a, c, { ...b, minutes: 60, price: 90 }], false), /Dosa 2 is the cheapest of these at ₹90/);
  // What is left of the amount, and the kitchen's rating for a filter on kitchens.
  const why = reasons({ ...a, restaurant_rating: 4.8 }, undefined, { max_price: 300, min_rating: 4.7 });
  assert.deepEqual(why.map(r => r.short.replaceAll('\u00a0', ' ')), ['kitchen rated 4.8', 'leaves ₹200 of your ₹300']);
  assert.equal(reasons({ ...a, restaurant_rating: 4.1 }, undefined, { min_rating: 4.7 }).length, 0);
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

const part = (transcript, isFinal = true, confidence = .9) => Object.assign([{ transcript, confidence }], { isFinal });
test('what was heard counts as sure only when all of it is final and nothing was doubtful', () => {
  assert.deepEqual(heard([]), { words: '', sure: false });
  assert.deepEqual(heard([part(' kuch meetha ')]), { words: 'kuch meetha', sure: true });
  assert.deepEqual(heard([part('kuch meetha', false)]), { words: 'kuch meetha', sure: false }, 'only a part');
  assert.deepEqual(heard([part('two dosas'), part('and', false)]), { words: 'two dosas and', sure: false });
  assert.deepEqual(heard([part('yes', true, .41)]), { words: 'yes', sure: false }, 'low confidence');
  assert.deepEqual(heard([part('yes', true, 0)]), { words: 'yes', sure: true }, 'many browsers give no confidence');
  assert.deepEqual(heard([part('')]), { words: '', sure: false });
  assert.equal(heard([part('kuch'), part('kuch meetha'), part('Kuch meetha 150 tak')]).words, 'Kuch meetha 150 tak', 'phones that repeat everything so far');
  assert.equal(heard([part('two dosa'), part('two idli')]).words, 'two dosa two idli');
});
test('words in another script are noticed, and Hinglish in Latin letters is not', () => {
  for (const words of ['kuch meetha 150 tak', '₹300 se kam, please!', 'crème brûlée', '']) assert.equal(otherScript(words), false, words);
  for (const words of ['कुछ मीठा', 'dosa चाहिए', 'ದೋಸೆ']) assert.equal(otherScript(words), true, words);
});
test('a reply is read out in short whole pieces, with amounts as people say them', () => {
  assert.equal(spoken('2 × Masala Dosa, ₹1,240.50. **Total** ₹95'), '2 Masala Dosa, 1,240.50 rupees. Total 95 rupees');
  assert.deepEqual(pieces('Here is what I found:\n1. Masala Dosa: ₹95. It is mild.\nWhich one?'), ['Here is what I found: Masala Dosa: 95 rupees. It is mild. Which one?']);
  // The two replies of the owner's test that were heard as a heading only: the dish and its price are in the same breath as the heading.
  assert.deepEqual(pieces('Here is what I found:\n1. Mysore Masala Dosa, Chaat Darbar 34: ₹184, spice 5/5, about 27 minutes\nChecked: veg, no peanut listed, under ₹300 each, within 30 minutes, cheapest first.\nShall I add it?'),
    ['Here is what I found: Mysore Masala Dosa, Chaat Darbar 34: 184 rupees, spice 5 of 5, about 27 minutes.', 'Checked: veg, no peanut listed, under 300 rupees each, within 30 minutes, cheapest first. Shall I add it?']);
  assert.deepEqual(pieces('Here’s a milder option:\n\n- **Masala Dosa (Special)** – Chaat Darbar 34 – ₹184, ~27 min.\n\nAdd it?'), ['Here’s a milder option: Masala Dosa (Special), Chaat Darbar 34, 184 rupees, about 27 min. Add it?']);
  assert.match(pieces('Two:\n1. Idli, ₹90\n2. Vada, ₹95')[0], /^Two: 1: Idli, 90 rupees\. 2: Vada, 95 rupees\.$/);
  assert.equal(spoken('₹150–₹200, 20 – 25 min'), '150 rupees to 200 rupees, 20 to 25 min');
  assert.equal(spoken('Udupi Corner: ₹170, spice 2/5, up to ₹300.'), 'Udupi Corner: 170 rupees, spice 2 of 5, up to 300 rupees.');
  const long = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} is about a dish that has quite a long name and costs ₹${i}.`).join(' '), all = pieces(long);
  assert.ok(all.every(p => p.length <= 180) && all.join('').length <= 1500);
  assert.match(all.at(-1), /rupees\.$/, 'it ends with a whole sentence');
  assert.match(pieces(long + ' Which one?').at(-1), /Which one\?$/, 'the question is still asked');
  assert.equal(pieces('a'.repeat(400)).join(''), 'a'.repeat(400) + '.', 'a word that is too long is not lost');
  assert.deepEqual(pieces(' \n '), []);
});
test('the meal on the home page follows the hour in the city and not the clock of the device', () => {
  assert.deepEqual(['2026-12-25T02:00:00Z', '2026-12-24T18:30:00Z', '2026-12-25T13:29:59Z'].map(t => cityHour(new Date(t))), [7, 0, 18]);
  assert.deepEqual([4, 5, 10, 11, 15, 16, 18, 19, 22, 23, 0].map(h => meal(h).name), ['a late meal', 'breakfast', 'breakfast', 'lunch', 'lunch', 'the evening', 'the evening', 'dinner', 'dinner', 'a late meal', 'a late meal']);
  assert.deepEqual([4, 5, 11, 12, 16, 17, 22, 23].map(h => meal(h).hello), ['Hello', 'Good morning', 'Good morning', 'Good afternoon', 'Good afternoon', 'Good evening', 'Good evening', 'Good evening']);
});

test('the Markdown of a reply becomes plain data, and no sign of it is left on the screen or in the voice', () => {
  const text = (s) => read(s).map(b => b.spans?.map(x => x.text).join('')).join('|');
  assert.deepEqual(read('**Masala Dosa** is *good*'), [{ type: 'text', spans: [{ text: 'Masala Dosa', bold: true }, { text: ' is ' }, { text: 'good', italic: true }] }]);
  assert.deepEqual(read('Two:\n- **A**, ₹90\n- B\n\n1. X\n2. Y').map(b => [b.type, b.ordered, b.items?.length]), [['text', undefined, undefined], ['list', false, 2], ['list', true, 2]]);
  const table = '| Dish | Price |\n|---|:---:|\n| **Dosa** | ₹90 |\n| Idli | ₹60 |';
  const [t] = read(table);
  assert.deepEqual([t.type, t.head.length, t.rows.length, t.rows[0][0][0]], ['table', 2, 2, { text: 'Dosa', bold: true }]);
  assert.equal(words(table), 'Dosa, ₹90\nIdli, ₹60');
  // While a reply is still coming, half of a sign, a table without its rule and a row without its end show no bars or stars.
  for (let i = 1; i <= table.length; i++) assert.doesNotMatch(words(table.slice(0, i)), /[|*]|--/, table.slice(0, i));
  for (const [raw, shown] of [['**Masala Do', 'Masala Do'], ['a **b', 'a b'], ['# Dinner', 'Dinner'], ['2 * 3 = 6', '2 * 3 = 6'], ['4.5* food', '4.5 food'], ['snake_case_word', 'snake_case_word'], ['\\*not bold\\*', '*not bold*'], ['1 \\| 2', '1 | 2'],
    ['[Masala Dosa](https://evil.example/x)', 'Masala Dosa'], ['[x](javascript:alert(1))', 'x)'], ['`D1`', 'D1'], ['~~₹90~~ ₹80', '₹90 ₹80'], ['> quote', 'quote'], ['a<br>b', 'a b'], ['--- ', '']]) assert.equal(text(raw), shown, raw);
  // Markup of a page is only words. There is no block or span that could hold it as anything else.
  assert.deepEqual(read('<img src=x onerror=alert(1)>'), [{ type: 'text', spans: [{ text: '<img src=x onerror=alert(1)>' }] }]);
  assert.equal(spoken('**Masala Dosa** | ₹95\n- 20–25 min 🌶️'), 'Masala Dosa 95 rupees\n20 to 25 min');
  const long = '*'.repeat(5000) + '|'.repeat(5000) + '_a'.repeat(3000), start = Date.now();
  read(long);
  assert.ok(Date.now() - start < 1000, 'no reply can keep the page busy');
});
test('a reply is read by a voice of its own language', () => {
  const v = (name, lang, localService = true) => ({ name, lang, localService }), all = [v('Microsoft Zira', 'en-US'), v('Microsoft Heera', 'en-IN'), v('Microsoft Kalpana', 'hi-IN')];
  assert.equal(pick(all, 'hi').name, 'Microsoft Kalpana');
  assert.equal(pick(all, 'en').name, 'Microsoft Heera');
  assert.equal(pick(all, 'en', 'Microsoft Kalpana').name, 'Microsoft Heera', 'a Hindi voice is not used for English');
  assert.equal(pick(all, 'hi', 'Microsoft Zira').name, 'Microsoft Kalpana');
  assert.equal(pick(all, 'hi', 'Microsoft Heera').name, 'Microsoft Heera', 'an Indian English voice can read Hinglish when it was chosen for it');
  assert.equal(pick([], 'hi'), undefined);
});
test('repeated steps are one line, and the card replaces the words about the cart', () => {
  const step = (label, more) => ({ label, done: true, ok: true, ms: 10, ...more });
  assert.deepEqual(grouped([step('Searching'), step('Searching'), step('Reading a menu'), step('Searching')]).map(s => [s.label, s.times, s.ms]), [['Searching', 2, 20], ['Reading a menu', 1, 10], ['Searching', 1, 10]]);
  assert.equal(grouped([step('Adding', { ok: false }), step('Adding')]).length, 2, 'a refusal keeps its own line');
  assert.equal(grouped([step('Searching'), step('Searching', { done: false, ms: undefined })])[0].done, false);
  assert.equal(withoutCart('Done. Your cart has 1 × Masala Dosa. Total ₹120. Anything else?'), 'Done. Anything else?');
  assert.equal(withoutCart('Ho gaya. Aapke cart mein 2 × Idli hai. Total ₹1,120.50.'), 'Ho gaya.');
  assert.equal(withoutCart('Your cart is empty.'), 'Your cart is empty.');
});

test('the first sentence of a reply is its heading, and long text is broken up', () => {
  assert.deepEqual(headline('Here are 2 meals, each from one kitchen:\nWhich one?'), ['Here are 2 meals, each from one kitchen', 'Which one?']);
  assert.deepEqual(headline('It is rated 4.7 and costs ₹184.50 today. ₹20 less than before.'), ['It is rated 4.7 and costs ₹184.50 today.', '₹20 less than before.']);
  assert.deepEqual(headline('1. Dosa\n2. Idli'), ['', '1. Dosa\n2. Idli'], 'a list has no heading of its own');
  assert.deepEqual(headline('x'.repeat(130) + '.'), ['', 'x'.repeat(130) + '.']);
  assert.equal(airy('One. Two. Three. Four. Five.'), 'One. Two.\n\nThree. Four.\n\nFive.');
  assert.equal(airy('- One. Two. Three. Four.'), '- One. Two. Three. Four.');
});
test('similar food is asked for with the last whole request, without the city it was for', () => {
  const dish = { id: 'D1', name: 'Veg Dum Biryani (Large)', veg_type: 'veg', quantity: 2, role: 'whole' }, at = (message, result = {}) => ({ message, result: { city: 'Mumbai', meals: [{ items: [dish], limit: 600 }], ...result } }), cities = ['Mumbai', 'Pune'];
  assert.equal(similar([at('vegetarian dinner for two under 600')], 0, cities), 'vegetarian dinner for two under 600');
  assert.equal(similar([at('vegetarian dinner for two in Mumbai under 600'), at('cheaper'), at('something else')], 2, cities), 'vegetarian dinner for two under 600');
  assert.equal(similar([at('Mumbai mein do logon ke liye dinner')], 0, cities), 'do logon ke liye dinner');
  assert.equal(similar([at('dinner for two', { city: 'Delhi' }), at('cheaper', { looking: { max_price: 599.99 } })], 1, cities), 'vegetarian meal for 2 under ₹600', 'a request for another city is not taken');
  assert.equal(similar([at('hello there', { meals: undefined })], 0, cities), '', 'nothing to look for');
});
