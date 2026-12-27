// Phase 7.3E. What GPT-OSS 120B wrote on 24 December (docs/evidence/p7.3d-complete.json), and the general rule behind each defect.
// Every group failed on the code of Phase 7.3D.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grounded } from '../server/genie/grounding.ts';
import { releaser } from '../server/genie/streaming.ts';
import * as understand from '../server/genie/understand.ts';
import * as page from '../web/src/logic.ts';
import { find, names, searched, stageFor } from './talk.mjs';

const { namedFood } = understand, asksChoice = m => understand.asksChoice?.(m), prose = t => page.prose?.(t);
const made = (id, name, restaurant, price, minutes, allergens = [], extra = {}) => ({ id, name, restaurant, restaurant_id: 'R' + restaurant, price, spice: 1, minutes, veg_type: 'veg', jain_friendly: false, allergens, ...extra });
const facts = (dishes, extra = {}) => ({ dishes, about: dishes, amounts: [500], minutes: [], edited: false, placed: false, cancelled: false, ...extra });
const rice = made('D1001', 'Jeera Rice', 'Dosa House 41', 228, 53), salad = made('D2', 'Quinoa Salad', 'Green Bowl', 200, 20, ['tree_nut']);
const say = (text, dishes = [rice]) => grounded(text, facts(dishes)).text;
const suggested = 'Dosa House 41 suggests **Jeera Rice** – a non‑veg‑friendly, no‑allergen (no dairy, gluten, soy, peanut, tree‑nut, egg, shellfish) dish priced at ₹228, ETA ~53 min. Let me know if you’d like to add it to your cart or see more options!';
/** An allergen said to be absent and not said to be unlisted. */
const bare = /(?<!\blists? )\b(?:no|zero|non|without(?: any)?)[ -](?:known |major |common )?(?:allergens?|dairy|gluten|soy|peanuts?|tree[ -]nuts?|egg|shellfish)\b(?![^.;()]*\blisted\b)|allergen[- ]?(?:free|less|safe)|\bsafe\b/i;

test('an absent allergen is only ever an unlisted one, also as an adjective and around brackets', () => {
  for (const text of ['Jeera Rice is a no-allergen dish.', 'Jeera Rice is a no‑allergen (no dairy, gluten, soy) dish priced at ₹228.', 'Jeera Rice, zero-allergen, ₹228.', 'Jeera Rice (no allergens) is ₹228.', 'Jeera Rice has no allergens (no dairy, no egg).',
    'Jeera Rice – no allergens – ₹228.', 'Jeera Rice has no dairy (or gluten).', 'Jeera Rice: no known allergens.', 'Jeera Rice has no major allergens at ₹228.', 'Jeera Rice is a no-nut option.', 'Jeera Rice is a dairyless dish.', 'Jeera Rice is devoid of allergens.', 'Jeera Rice (allergen-free) is ₹228.',
    'Jeera Rice is a no-dairy, no-gluten dish.', 'Jeera Rice comes with no allergens for ₹228.', 'Jeera Rice [no allergens].']) {
    assert.doesNotMatch(say(text), bare, `${text} -> ${say(text)}`);
    assert.match(say(text), /listed|lists/, `${text} -> ${say(text)}`);
  }
  assert.equal(say('Jeera Rice is a no‑allergen (no dairy, gluten, soy) dish priced at ₹228.'), 'Jeera Rice is a dish with no allergens listed in the catalogue priced at ₹228.');
  // Qualifiers do not rescue a claim the catalogue contradicts, or a promise.
  for (const text of ['Quinoa Salad is a no-allergen dish.', 'Quinoa Salad is a no-allergen (none listed) dish.', 'Quinoa Salad (no allergens) is ₹200.', 'Quinoa Salad is nutless.', 'Quinoa Salad is safe (no allergens listed).', 'Quinoa Salad is allergen-safe.']) assert.equal(say(text, [salad]), '', text);
  // Other ways to say it, found by trying them on the corrected code.
  for (const [text, fair] of [['Jeera Rice has 0 allergens.', 'Jeera Rice lists no allergens.'], ['Jeera Rice lacks dairy.', 'Jeera Rice lists no dairy.'], ['Jeera Rice contains none of the common allergens.', 'Jeera Rice lists no allergens.'],
    ['Jeera Rice is a no-dairy/gluten dish.', 'Jeera Rice is a dish with no dairy or gluten listed.'], ['Jeera Rice is a **no-allergen** dish.', 'Jeera Rice is a dish with no allergens listed in the catalogue.'], ['Want the allergen-free Jeera Rice?', 'Want Jeera Rice with no allergens listed in the catalogue?'],
    ['Jeera Rice is a dairy-free (no nuts) dish.', 'Jeera Rice is a dish with no dairy or nuts listed.'], ['Jeera Rice is not known to contain allergens.', 'Jeera Rice does not list allergens.']]) assert.equal(say(text), fair, text);
  for (const text of ['Jeera Rice is a non-allergenic dish.', 'Jeera Rice is allergenfree.', 'Jeera Rice is a no-allergy dish.', 'Jeera Rice is a no-allergen (contains dairy) dish.', 'Jeera Rice koi allergen nahi.', 'Jeera Rice is non‑veg‑friendly.']) assert.equal(say(text), '', text);
  for (const text of ['Quinoa Salad has 0 allergens.', 'Quinoa Salad steers clear of nuts.', 'Want the nut-free Quinoa Salad?', 'Quinoa Salad is a dairy-free (no nuts) dish.']) assert.equal(say(text, [salad]), '', text);
  // Grounded wording, warnings and dish names stay.
  for (const text of ['Jeera Rice, no allergens listed, ₹228.', 'Jeera Rice (no listed allergens) is ₹228.', 'I cannot promise that Jeera Rice is allergen-free.']) assert.equal(say(text), text);
  assert.equal(say('No Egg Fried Rice is ₹90.', [made('D3', 'No Egg Fried Rice', 'Wok', 90, 20)]), 'No Egg Fried Rice is ₹90.');
});

// Found in the check before the first grouped release: written like a table, or as a promise in Hinglish, a claim still passed.
test('"allergens none" in any layout is checked against the dish, and Hinglish promises about an allergy never pass', () => {
  for (const end of ['allergens none.', 'allergens: none.', 'allergens nil.', 'allergens – none', 'Allergens - N/A', '| allergens: 0', '**Allergens:** none', '| Allergens | none |', 'nuts: none', 'tree nuts – none', 'allergens: zero', '(allergens none)']) {
    assert.equal(say(`Quinoa Salad ${end}`, [salad]), '', end);
    assert.match(say(`Jeera Rice ${end}`), /none listed/, end);
  }
  assert.equal(say('Jeera Rice, ₹228, **Allergens:** none'), 'Jeera Rice, ₹228, **Allergens:** none listed');
  for (const dish of [rice, salad]) for (const end of ['mein koi allergy wali cheez nahi hai.', 'mein allergy wala kuch nahi hai.', 'mein kuch allergic nahi hai.', 'se allergy nahi hogi.', 'se aapko koi allergy nahin hogi.', 'khane se allergy nhi hoti.', 'allergy walon ke liye theek hai.', 'aapki allergy ke liye bilkul sahi hai.', 'nut allergy ke liye accha hai.'])
    assert.equal(say(`${dish.name} ${end}`, [dish]), '', dish.name + ' ' + end);
  for (const text of ['Jeera Rice: allergens none listed.', 'Allergens: tree nut.', 'Quinoa Salad lists tree nuts, so it is not for your allergy.', 'Koi allergy hai?', 'Aapne koi allergy nahi batayi.', 'Aapki profile mein koi allergy nahi hai.', 'Quinoa Salad aapki allergy ke liye theek nahi hai.', 'I left out dishes that list tree nuts for your allergy.'])
    assert.equal(say(text, [rice, salad]), text, text);
});

test('nothing is popular, famous or recommended by a kitchen, because no data says so', () => {
  assert.doesNotMatch(say(suggested), /suggest|allergen|Jeera/);
  assert.equal(say('Here are a few popular dosas in Chennai:'), 'Here are a few dosas in Chennai:');
  assert.equal(say('Jeera Rice is a popular option at ₹228.'), 'Jeera Rice is an option at ₹228.');
  for (const text of ['Jeera Rice is very popular.', 'Dosa House 41 recommends Jeera Rice.', 'Dosa House 41 is known for Jeera Rice.', 'Jeera Rice is the chef’s special.', 'Jeera Rice is a bestseller.', 'Customers love Jeera Rice.', 'Jeera Rice is their signature dish.', 'The kitchen suggests Jeera Rice at ₹228.',
    'Jeera Rice is recommended by the restaurant.', 'Jeera Rice is a crowd favourite.', 'Dosa House 41’s recommendation is Jeera Rice.', 'Jeera Rice bahut mashhoor hai.']) assert.equal(say(text), '', text);
  for (const text of ['I would suggest Jeera Rice from Dosa House 41.', 'From Dosa House 41 I recommend Jeera Rice.', 'I do not know which dish is popular.', 'You asked for something popular.', 'Which popular dish do you mean?']) assert.equal(say(text), text);
  const special = made('D4', "Chef's Special Thali", 'Famous Dhaba', 200, 20);
  assert.equal(say("Chef's Special Thali from Famous Dhaba is ₹200.", [special]), "Chef's Special Thali from Famous Dhaba is ₹200.");
  // Neither may it be seen before the whole answer was checked.
  const early = [];
  for (const text of ['Dosa House 41 suggests Jeera Rice. ', 'Dosa House 41 recommends Jeera Rice at ₹228. ', 'Jeera Rice is a no-allergen dish. ']) releaser({ facts: facts([rice]), lang: 'en', message: 'what should I eat', show: x => early.push(x) }).push(text + 'And more follows here.');
  assert.deepEqual(early, []);
});

test('small words are no food', () => {
  for (const [message, food] of [['Kuch sasta sa dinner', ''], ['kuch accha sa khana do', ''], ['koi mast si cheez', ''], ['ekdum jaldi wala khana', ''], ['zara sasta sa dosa dikhao', 'dosa'], ['mujhe thoda sa paneer tikka chahiye', 'paneer tikka'],
    ['A snack, and I am in a hurry', ''], ["Hey, it's raining, get me something", ''], ['Which dosa would you pick for lunch and why?', 'dosa'], ['Fish curry, max 120', 'fish curry'], ['Mujhe rasmalai chahiye', 'rasmalai']]) assert.equal(namedFood(message), food, message);
});

test('a request to choose is told from a request for a list', () => {
  for (const m of ['Which dosa would you pick for lunch and why?', 'Which one should I get?', 'What do you recommend?', 'pick one for me', 'kaunsa loon?', 'tum hi batao kaunsa lena chahiye', 'Which of these would you order?', 'Which masala dosa is the best pick, and why?', 'choose a biryani for me and tell me why']) assert.equal(asksChoice(m), true, m);
  for (const m of ['show me dosas', 'which dosas are under 200', 'which dish is best', 'I will pick the first one', 'recommend some dosas', 'which dosa is better for a child', 'Whatever Dosa House 41 recommends']) assert.equal(asksChoice(m), false, m);
});

test('lines that were taken out leave no gap', () => {
  assert.equal(say('Two ideas:\n\n1. Jeera Rice, ₹228\n2. Moon Cake, ₹90\n3. Jeera Rice, about 53 minutes\n\nWhich one?'), 'Two ideas:\n\n1. Jeera Rice, ₹228\n3. Jeera Rice, about 53 minutes\n\nWhich one?');
  assert.equal(say('Jeera Rice is ₹228.\n\nMoon Cake is ₹90.\n\nWant it?'), 'Jeera Rice is ₹228.\n\nWant it?');
  assert.equal(prose('Here are a few dishes:\n\n1. **Jeera Rice** – ₹228  \n2. **Dal** – ₹90  \n\nWhich one would you like?'), 'Here are a few dishes:\nWhich one would you like?');
  assert.equal(prose('Yeh mila:\n1. Jeera Rice: ₹228\nCheck kiya: veg.\nKaunsa chahiye?'), 'Yeh mila:\nKaunsa chahiye?');
});

const place = (id, name, cuisine, rating = 4) => ({ id, name, city: 'Pune', lat: 18.52, lng: 73.86, description: 'Good food', rating, cuisine, is_open: true, open_hours: 'Always', price_band: 1 });
const food = (id, restaurant_id, name, price, prep_minutes, extra = {}) => ({ id, restaurant_id, name, price, prep_minutes, spice_level: 1, veg_type: 'veg', allergens: [], jain_friendly: false, rating: 4, ...extra });
const source = {
  restaurants: [place('R801', 'Snack Stop', 'Street Food', 4.4), place('R802', 'Slow Chaat', 'Street Food', 4.2), place('R803', 'Green Bowl', 'Healthy', 3.4), place('R804', 'North House', 'North Indian'), place('R805', 'South Hut', 'South Indian', 4.6), place('R806', 'Coast', 'Seafood'), place('R807', 'Sweet Corner', 'Desserts'), place('R808', 'Idli Junction', 'South Indian', 3.9), place('R809', 'Mysore Cafe', 'South Indian', 3.8)],
  dishes: [food('D8101', 'R801', 'Vada Pav', 136, 20), food('D8102', 'R802', 'Dabeli', 143, 40), food('D8103', 'R803', 'Paneer Tikka Salad', 270, 10, { allergens: ['dairy'] }), food('D8104', 'R801', 'Bhel Puri', 92, 25), food('D8105', 'R804', 'Paneer Butter Masala', 184, 35, { allergens: ['dairy'], rating: 4.9 }),
    food('D8106', 'R805', 'Masala Dosa', 240, 30, { rating: 4.8 }), food('D8107', 'R808', 'Plain Dosa', 150, 28, { rating: 4.1 }), food('D8108', 'R809', 'Mysore Masala Dosa', 210, 15, { rating: 3.9, spice_level: 3 }), food('D8109', 'R806', 'Fish Fry', 319, 20, { veg_type: 'nonveg' }), food('D8110', 'R806', 'Prawn Curry', 395, 20, { veg_type: 'nonveg', allergens: ['shellfish'] }),
    food('D8111', 'R807', 'Rasmalai', 120, 20, { allergens: ['dairy'], spice_level: 0 }), food('D8112', 'R807', 'Peanut Chikki', 151, 20, { allergens: ['peanut'], spice_level: 0 })]
};
const url = process.env.TEST_DATABASE_URL;
test('the same defects through the whole product', { skip: !url && 'TEST_DATABASE_URL is not set' }, async t => {
  const stage = await stageFor(url, source, 'fix');
  t.after(() => stage.close());
  const sorted = (list, key) => assert.deepEqual(list.map(d => d[key]), list.map(d => d[key]).sort((a, b) => key === 'rating' ? b - a : a - b), JSON.stringify(list.map(d => [d.name, d[key]])));

  await t.test('fast, cheap and well rated decide the order, whatever cuisine or order the model prefers', async () => {
    const hurry = await (await stage.person({ diet: 'veg' })).say('A snack, and I am in a hurry', find({ cuisine: 'Street Food', max_eta_minutes: 30, max_price: 200, mode: 'fastest' }),
      { text: 'Here are quick veg snacks (≈20‑30 min delivery):\n\n1. **Vada Pav** – Spice 1, ₹136 – from *Snack Stop*  \n2. **Dabeli** – Spice 1, ₹143 – from *Slow Chaat*  \n3. **Paneer Tikka Salad** – ₹270, allergen: dairy – from *Green Bowl*  \n\nWhich one should I add to your cart?' });
    sorted(hurry.options, 'minutes');
    // A salad arrives sooner, and is no snack.
    assert.equal(hurry.options[0].name, 'Vada Pav');
    assert.ok(!names(hurry).includes('Paneer Tikka Salad'), hurry.reply);
    assert.deepEqual([searched(hurry).max_eta_minutes, searched(hurry).max_price], [undefined, undefined]);
    // The model's own list is kept when it is in order, and its wrong mode is not.
    const right = await (await stage.person()).say('Something quick and good', find({ mode: 'lowest_price' }), { text: '1. Paneer Tikka Salad from Green Bowl, ₹270\n2. Mysore Masala Dosa from Mysore Cafe, ₹210\n\nWhich one?' });
    assert.deepEqual(names(right), ['Paneer Tikka Salad', 'Mysore Masala Dosa']);
    const cheap = await (await stage.person({ diet: 'veg' })).say('Kuch sasta sa dinner', find({ cuisine: 'South Indian', max_price: 200, mode: 'lowest_price' }));
    sorted(cheap.options, 'price');
    assert.ok(!names(cheap).includes('Bhel Puri'), 'the cheapest dinner, not the cheapest snack');
    assert.match(cheap.reply, /sabse sasta pehle/);
    const loved = await (await stage.person()).say('best rated food please', find({ cuisine: 'Seafood', mode: 'best_match' }), { text: 'Try Fish Fry from Coast, ₹319. Shall I add it?' });
    sorted(loved.options, 'rating');
    assert.equal(loved.options[0].name, 'Paneer Butter Masala');
  });

  await t.test('food on no menu is said to be on no menu, also with a price limit, and relatives are described and not called similar', async () => {
    const user = await stage.person();
    const none = await user.free('Fish curry, max 60', find({ dish: 'fish curry', max_price: 60 }), find({ cuisine: 'Seafood', max_price: 60 }));
    assert.match(none.reply, /^I could not find “fish curry” on any menu in Pune\./);
    assert.match(none.reply, /Fish Fry at ₹319 with “fish” in its name[^\n]*₹259 over your ₹60 limit[^\n]*not added/);
    assert.doesNotMatch(none.reply, /closest|similar|close|saved budget/i);
    assert.deepEqual([(await user.cart()).items, none.options], [[], undefined]);
    // Within the limits the same dishes are offers, and never beyond an allergen or the diet.
    const some = await (await stage.person()).free('fish curry', find({ dish: 'fish curry' }), find({ cuisine: 'Seafood' }));
    assert.match(some.reply, /could not find “fish curry”/);
    const veg = await (await stage.person({ diet: 'veg' })).free('Fish curry, max 60', find({ dish: 'fish curry', max_price: 60 }), find({ max_price: 60 }));
    assert.doesNotMatch(veg.reply, /Fish Fry|Prawn/);
    const sweet = await (await stage.person({ diet: 'veg', allergens: ['dairy'] })).say('Mujhe rasmalai chahiye', find({ dish: 'rasmalai' }));
    assert.match(sweet.reply, /rasmalai” nahi de sakta: usmein dairy hai/);
    assert.doesNotMatch(sweet.reply, /milte-julte/, 'a vada pav is nothing like a rasmalai');
    assert.ok(sweet.options.every(d => !d.allergens.includes('dairy')));
  });

  await t.test('asked to choose, Genie names one dish with a true reason', async () => {
    const list = 'Here are a few popular dosas in Pune:\n\n1. **Masala Dosa** – South Hut – ₹240, mild spice.  \n2. **Plain Dosa** – Idli Junction – ₹150, mild spice.  \n3. **Mysore Masala Dosa** – Mysore Cafe – ₹210.\n\nWhich one sounds good for your lunch?';
    const user = await stage.person();
    const chosen = await user.say('Which dosa would you pick for lunch and why?', find({ dish: 'dosa', cuisine: 'South Indian' }), { text: list });
    assert.match(chosen.reply, /^I would pick Masala Dosa from South Hut: [^\n]*rated highest of the 3 I compared/);
    assert.doesNotMatch(chosen.reply, /popular/);
    assert.deepEqual([chosen.options[0].name, chosen.options.length, (await user.cart()).items], ['Masala Dosa', 3, []]);
    // The reason follows what the person cares about.
    const cheap = await (await stage.person()).say('which is the cheapest dosa you would pick for me and why', find({ dish: 'dosa' }), { text: list });
    assert.match(cheap.reply, /I would pick Plain Dosa[^\n]*cheapest of the 3 I compared/);
    // A choice of its own with a reason stays. Without a reason it gets one.
    const own = await (await stage.person()).say('Which dosa would you pick and why?', find({ dish: 'dosa' }), { text: 'I would pick the Mysore Masala Dosa from Mysore Cafe, because it has the most spice. Shall I add it?' });
    assert.match(own.reply, /because it has the most spice/);
    assert.deepEqual(names(own), ['Mysore Masala Dosa']);
    const mute = await (await stage.person()).say('Which dosa would you pick and why?', find({ dish: 'dosa' }), { text: 'I would pick the Mysore Masala Dosa from Mysore Cafe.' });
    assert.match(mute.reply, /^I would pick the Mysore Masala Dosa from Mysore Cafe\.\nWhy Mysore Masala Dosa[^\n]*fastest of the 3 I compared/);
    // A reason that is not true is replaced by one that is, for the same dish.
    const wrong = await (await stage.person()).say('Which dosa would you pick and why?', find({ dish: 'dosa' }), { text: 'I would pick the Plain Dosa from Idli Junction, because it is the fastest.' });
    assert.match(wrong.reply, /^I would pick Plain Dosa from Idli Junction: it is the cheapest of the 3/);
    assert.doesNotMatch(wrong.reply, /because it is the fastest/);
    const hindi = await (await stage.person()).say('kaunsa dosa loon aur kyun?', find({ dish: 'dosa' }), { text: '1. Masala Dosa\n2. Plain Dosa' });
    assert.match(hindi.reply, /^Main Masala Dosa \(South Hut\) lunga: [^\n]*rating/);
  });

  await t.test('a kitchen that is said to recommend a dish is answered with its menu', async () => {
    const user = await stage.person();
    const shown = await user.say('Whatever Snack Stop recommends', find({ restaurant: 'Snack Stop' }), { text: suggested.replace('Dosa House 41', 'Snack Stop').replace('Jeera Rice', 'Vada Pav').replace('₹228', '₹136').replace('~53', '~20') });
    assert.doesNotMatch(shown.reply, /suggests|no.allergen|Let me know/);
    assert.match(shown.reply, /does not say what a kitchen recommends/);
    assert.ok(shown.options.length > 0);
    assert.deepEqual((await user.cart()).items, []);
  });
});
