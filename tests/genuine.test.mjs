// The four defects that the release check R1 found with GPT-OSS 120B on 25 December (docs/evidence/r1-release-check.json), and the
// general rule behind each. Every group failed on the code of that check.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { grounded, mentioned } from '../server/genie/grounding.ts';
import { none } from '../server/genie/restrictions.ts';
import { searchArguments } from '../server/genie/tools.ts';
import * as support from '../server/genie/support.ts';
import * as understand from '../server/genie/understand.ts';
import { find, names, searched, stageFor } from './talk.mjs';

const { heard, supported } = support, { namedFood } = understand;
const minutes = (message, old) => heard(old, message)?.minutes;
const state = (extra = {}) => ({ restrictions: none(), dishes: [], ...extra });

test('a deadline is heard in every usual wording', () => {
  for (const m of ['Veg biryani under 150 in 20 minutes', 'veg biryani in 20 minutes', 'in 20 minutes', 'arrives in 20 minutes', 'something that arrives in 20 minutes', '20 minutes max', 'biryani, 20 min max', 'max 20 minutes', '20 minutes tops', '20 mins at most',
    'get it to me in 20 minutes', 'I want biryani in 20 minutes', 'I need food in twenty minutes', 'Can I get a dosa in 20 minutes?', 'What can I get in 20 minutes?', 'anything in the next 20 minutes', 'biryani in 20 minutes or less', 'no later than 20 minutes', 'I am hungry, biryani in 20 minutes', 'need food before my meeting in 20 minutes',
    '20-minute delivery please', '20 minute mein biryani', '20 minute mein biryani chahiye', 'biryani 20 min me', 'mujhe 20 minute mein khana chahiye', 'bees minute mein kuch bhejo', '20 minute ke andar', '20 minute ke bheetar', '20 minute tak', 'zyada se zyada 20 minute', 'kya 20 minute mein biryani mil jayegi?', '20 minute se zyada nahi', 'biryani in 15 to 20 minutes', 'biryani in 15-20 minutes', 'limit 20 minutes', '20 minute ka limit', 'Would it be possible to get a dosa in 20 minutes?', 'my guests arrive in 20 minutes', 'I am at work, dosa in 20 minutes'])
    assert.equal(minutes(m), 20, m);
  // "Under 20" is less than 20, as "under ₹200" is less than 200. "Within 20" may be 20.
  for (const m of ['dosa in under 20 minutes', 'dosa in less than 20 minutes', '20 minute se kam mein dosa', '20 minute se pehle dosa']) assert.equal(minutes(m), 19, m);
  assert.equal(minutes('not less than 20 minutes'), undefined);
  assert.equal(minutes('dosa in half an hour'), 30);
  assert.equal(minutes('aadhe ghante mein dosa'), 30);
});

test('a question about the time, the person’s own day and the past set no deadline', () => {
  const guess = m => { const s = state(); s.wishes = heard(undefined, m); return supported({ max_eta_minutes: 20 }, s, m).args.max_eta_minutes; };
  for (const m of ['Will it arrive in 20 minutes?', 'will this be here within 20 minutes', 'Can that be delivered in 20 minutes?', 'Does the first one arrive in 20 minutes?', 'How long will it take, 20 minutes?', 'Is it here in 20 minutes?', 'kya yeh 20 minute mein aa jayega?', 'yeh order 20 minute mein pahunch jayega kya?', 'kitna time lagega, 20 minute?']) {
    assert.equal(minutes(m), undefined, m);
    assert.equal(guess(m), undefined, 'not by the model either: ' + m);
    assert.equal(minutes(m, { minutes: 45 }), 45, 'an earlier limit stays: ' + m);
  }
  for (const m of ['I will be home in 20 minutes', 'I have to leave in 20 minutes', 'we are leaving in 20 minutes', 'my meeting starts in 20 minutes', 'main 20 minute mein ghar pahunchunga', 'remind me in 20 minutes', 'order it in 20 minutes', 'it came in 20 minutes last time', 'it took 20 minutes', 'more than 20 minutes is fine'])
    assert.equal(minutes(m), undefined, m);
  // A question does not swallow the deadline beside it.
  assert.equal(minutes('Will it arrive in 40 minutes? I want it in 20 minutes'), 20);
  assert.equal(minutes('show me dosas', { minutes: 20 }), 20);
  assert.equal(minutes('in 40 minutes is fine', { minutes: 20 }), 40);
});

const made = (id, name, restaurant, price, minutes, extra = {}) => ({ id, name, restaurant, restaurant_id: 'R' + restaurant, price, spice: 3, minutes, rating: 4, restaurant_rating: 4, veg_type: 'veg', jain_friendly: false, allergens: [], ...extra });
const combo = made('D1', 'Hyderabadi Chicken Biryani (Combo)', 'Tiffin Express 76', 286, 24), paneer = made('D2', 'Paneer Biryani', 'Biryani Cafe 9', 270, 29), dum = made('D3', 'Veg Dum Biryani', 'Masala Point 100', 290, 25);
const say = (text, dishes = [combo, paneer, dum], extra = {}) => grounded(text, { dishes, about: dishes, amounts: [500, 150], minutes: [20], edited: false, placed: false, cancelled: false, ...extra }).text;
const seen = 'Hyderabadi Chicken Biryani (Combo) – Tiffin Express 76  \nPrice: ₹286, ETA: ≈24 min.\n\nIt’s a non‑veg classic, affordable and one of the fastest options in Hyderabad, perfect for a tasty dinner tonight.';

test('a reason is an opinion or a rank only when the catalogue says so', () => {
  assert.doesNotMatch(say(seen), /classic|affordable|fastest|Hyderabad,|tasty/);
  assert.match(say(seen), /₹286, ETA: ≈24 min/, 'the facts stay');
  // The whole city was never compared, whatever the rank among the dishes at hand.
  for (const text of ['Hyderabadi Chicken Biryani (Combo) is the fastest biryani in Hyderabad.', 'Hyderabadi Chicken Biryani (Combo) is one of the fastest in the city.', 'Paneer Biryani is the cheapest in town.', 'Paneer Biryani is the cheapest anywhere.', 'Paneer Biryani is cheaper than most.', 'Hyderabadi Chicken Biryani (Combo) arrives faster than any other biryani.',
    'Paneer Biryani Hyderabad mein sabse sasti hai.', 'Paneer Biryani is among the cheapest options available.',
    // Untrue among the dishes at hand.
    'Hyderabadi Chicken Biryani (Combo) is the cheapest.', 'Paneer Biryani is the fastest of these.', 'Veg Dum Biryani is one of the cheapest.', 'Veg Dum Biryani sabse sasti hai.',
    'Paneer Biryani is very affordable.', 'Paneer Biryani is a classic.', 'Paneer Biryani is budget-friendly.', 'Paneer Biryani is great value for money.', 'Paneer Biryani is delicious and authentic.']) assert.equal(say(text), '', text);
  assert.equal(say('Paneer Biryani is an affordable option at ₹270.'), 'Paneer Biryani is an option at ₹270.');
  // One dish alone was compared with nothing.
  assert.equal(say('Paneer Biryani is the cheapest.', [paneer]), '');
  for (const text of ['Paneer Biryani is the cheapest of these at ₹270.', 'Hyderabadi Chicken Biryani (Combo) is the fastest, about 24 minutes.', 'Paneer Biryani is ₹16 cheaper than Hyderabadi Chicken Biryani (Combo).', 'Veg Dum Biryani is not the cheapest.', 'You asked for the cheapest.', 'You asked for something affordable.', 'Would you like the cheapest one?', 'Paneer Biryani sabse sasti hai.']) assert.equal(say(text), text, text);
  assert.equal(say('Classic Veg Burger is ₹90.', [made('D9', 'Classic Veg Burger', 'Tasty Corner', 90, 20)]), 'Classic Veg Burger is ₹90.');
});

test('limits are said to be kept only when they are', () => {
  const meets = d => d.minutes <= 24;
  for (const text of ['Paneer Biryani fits all your limits.', 'Paneer Biryani is within your time limit.', 'Paneer Biryani meets your requirements.']) {
    assert.equal(say(text, undefined, { meets }), '', text);
    assert.equal(say(text.replace('Paneer Biryani', combo.name), undefined, { meets }), text.replace('Paneer Biryani', combo.name));
  }
  assert.equal(say('These all fit your limits.', undefined, { meets }), '');
});

test('veg food is a wish for this request that only the person ends', () => {
  const diet = (m, old) => heard(old, m)?.diet;
  for (const m of ['Veg biryani under 150 in 20 minutes', 'veg biryani', 'something veg', 'kuch veg', 'veg khana chahiye', 'show me veg thalis', 'veg fried rice please']) assert.equal(diet(m), 'veg', m);
  for (const m of ['non veg biryani', 'non-veg biryani', 'nonveg thali', 'veg or chicken biryani', 'veg aur non veg dono', 'veg ya chicken', 'not veg', 'is it veg?', 'yeh veg hai kya?', 'biryani']) assert.equal(diet(m), undefined, m);
  for (const m of ['yes', 'A', 'cheaper', 'haan', 'in 40 minutes is fine', 'anything else?', 'the first one', 'option d', 'thanks', 'show me a thali']) assert.equal(diet(m, { diet: 'veg' }), 'veg', m);
  for (const m of ['chicken biryani instead', 'non veg is fine', 'show me a fish thali', 'veg or chicken biryani']) assert.equal(diet(m, { diet: 'veg' }), undefined, m);
  // The model can add care and never take it away. A stricter diet stays.
  const args = (diet, wishes) => searchArguments({ dish: 'biryani', diet }, state({ wishes }), 'yes').diet;
  assert.deepEqual([args('nonveg', { diet: 'veg' }), args(undefined, { diet: 'veg' }), args('jain', { diet: 'veg' }), args('veg')], ['veg', 'veg', 'jain', 'veg']);
});

test('how many of the best a person asks for', () => {
  const ranking = m => { const r = understand.ranking(m); return r && [r.order, r.count]; };
  for (const [m, want] of [['Compare the two cheapest thalis for me', ['lowest_price', 2]], ['3 cheapest dosas', ['lowest_price', 3]], ['cheapest two thalis', ['lowest_price', 2]], ['the fastest 3 dosas', ['fastest', 3]], ['top 3 cheapest', ['lowest_price', 3]], ['do sabse sasti thali dikhao', ['lowest_price', 2]], ['sabse sasti do thali', ['lowest_price', 2]],
    ['three highest rated biryanis', ['highest_rated', 3]], ['cheapest thali', ['lowest_price', undefined]], ['one of the cheapest thalis', ['lowest_price', undefined]], ['cheapest thali for two', ['lowest_price', undefined]], ['cheapest thali under 200', ['lowest_price', undefined]], ['fastest dosa in 20 minutes', ['fastest', undefined]],
    ['dikha do sabse sasta', ['lowest_price', undefined]], ['two cheap thalis', undefined], ['cheapest and fastest', undefined], ['thali', undefined]]) assert.deepEqual(ranking(m), want, m);
});

test('words of the conversation are no food, and names of dishes stay searchable', () => {
  for (const [message, food] of [['Show me some dinner options for tonight', ''], ['Compare the two cheapest thalis for me', 'thalis'], ['any good options?', ''], ['give me a few suggestions', ''], ['more ideas please', ''], ['what choices do I have', ''], ['some biryani options', 'biryani'], ['fastest dosa available', 'dosa'], ['kuch options dikhao', ''], ['sabse sasti thali', 'thali'], ['lowest price dosa', 'dosa'],
    ['paneer tikka', 'paneer tikka'], ['egg fried rice please', 'egg fried rice'], ['rava upma', 'rava upma'], ['mixed veg curry', 'mixed veg curry']]) assert.equal(namedFood(message), food, message);
  // The model may send such a word as the name of a dish.
  const dish = d => supported({ dish: d }, state(), 'Show me some dinner options for tonight').args.dish;
  assert.deepEqual(['options', 'dinner options', 'thali options', 'Masala Dosa', 'compare cheapest thalis'].map(dish), [undefined, undefined, 'thali', 'Masala Dosa', 'thalis']);
});

test('no name on the menus holds one of those words', t => {
  let rows;
  try { rows = JSON.parse(readFileSync(new URL('../data/twiggy_genie_v1/dishes.json', import.meta.url))); } catch { return t.skip('no dataset here'); }
  const used = new Set(rows.flatMap(d => d.name.toLowerCase().match(/[a-z]+/g)));
  const unnamed = rows.filter(d => d.veg_type !== 'veg' && !support.meat.test(` ${d.name.toLowerCase().replace(/[^a-z]+/g, ' ')} `)).map(d => d.name.replace(/ \(.*/, ''));
  assert.deepEqual([...new Set(unnamed)], ['Chocolate Brownie'], 'its egg is not in the name, so after "veg" it is explained and not offered');
  assert.deepEqual([...understand.talk].filter(w => used.has(w)), []);
});

const url = process.env.TEST_DATABASE_URL;
const place = (id, name, cuisine, extra = {}) => ({ id, name, city: 'Pune', lat: 18.5204, lng: 73.8567, description: 'Good food', rating: 4, cuisine, is_open: true, open_hours: 'Always', price_band: 1, ...extra });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, veg_type: 'veg', allergens: [], jain_friendly: false, prep_minutes: 20, rating: 4, ...extra });
const source = {
  restaurants: [place('R701', 'Spice Kitchen', 'Seafood', { rating: 4.7 }), place('R702', 'Coastal Co', 'Seafood', { rating: 3.5 }), place('R703', 'Masala Point', 'Biryani'), place('R704', 'Royal Corner', 'Biryani', { rating: 4.5 }), place('R705', 'Late Pot', 'Biryani')],
  dishes: [food('D7001', 'R701', 'Veg Thali (Large)', 395, { prep_minutes: 28 }), food('D7002', 'R701', 'Veg Thali (Special)', 395, { prep_minutes: 29 }), food('D7003', 'R701', 'Veg Thali (Regular)', 395, { prep_minutes: 30 }), food('D7004', 'R702', 'Veg Thali (Combo)', 471, { prep_minutes: 34 }),
    // Cheaper and just as fitting by name, but listed with dairy or with meat.
    food('D7005', 'R702', 'Veg Thali (Milky)', 390, { allergens: ['dairy'] }), food('D7006', 'R702', 'Fish Thali', 300, { veg_type: 'nonveg' }),
    food('D7010', 'R703', 'Veg Dum Biryani (Large)', 228, { prep_minutes: 20 }), food('D7011', 'R704', 'Veg Dum Biryani (Special)', 200, { prep_minutes: 34 }), food('D7012', 'R705', 'Veg Dum Biryani', 140, { prep_minutes: 45 })]
};

test('the four defects in whole conversations', { skip: !url }, async t => {
  const stage = await stageFor(url, source, 'genuine');
  t.after(() => stage.close());
  const strict = { diet: 'veg', allergens: ['dairy'] };

  await t.test('R7: the time limit lasts through a question, a yes, the choices and the choice', async () => {
    const user = await stage.person();
    await user.say('Veg biryani under 150 in 20 minutes', { text: 'Your profile is set for non-veg dishes. Would you like to include veg options for this biryani search?' });
    const shown = await user.say('yes', find({ dish: 'biryani', diet: 'veg', max_price: 150, max_eta_minutes: 20 }));
    assert.equal(searched({ trace: shown.trace.filter(s => s.args?.dish) }).max_eta_minutes, 20);
    assert.deepEqual(shown.tradeoff.choices.map(c => [c.dish.id, c.changes.map(x => x.limit)]), [['D7010', ['price']], ['D7012', ['time']]]);
    const moved = await user.say('A');
    assert.deepEqual(moved.options.map(d => [d.id, d.minutes]), [['D7010', 20]], 'nothing slower');
    assert.match(moved.reply, /Checked: [^\n]*within 20 minutes/);
    assert.doesNotMatch(moved.reply, /still hold/);
    const next = await user.say('show me something else to eat, maybe a thali', find({ dish: 'thali' }));
    assert.equal(searched(next).max_eta_minutes ?? 20, 20);
    assert.ok((next.options ?? []).every(d => d.minutes <= 20));
  });

  // Found in the retest of 25 December: the model searched with "nonveg" after the yes, and nothing held it back.
  await t.test('veg food stays veg through a yes and a choice, until the person asks for something else', async () => {
    const user = await stage.person();
    await user.say('Veg thali under 200', find({ dish: 'thali', diet: 'veg', max_price: 200 }));
    assert.equal((await user.say('yes')).tradeoff.fixed.diet, 'veg', 'answered without the model since R1c');
    const shown = await user.say('show me thali again', find({ dish: 'thali', diet: 'nonveg', max_price: 200 }));
    assert.equal(shown.tradeoff.fixed.diet, 'veg');
    assert.ok(shown.tradeoff.choices.every(c => !/Fish/.test(c.dish.name)), 'the cheaper fish thali is no way out');
    const moved = await user.say('A');
    assert.ok(moved.options.length && moved.options.every(d => d.veg_type === 'veg'));
    assert.equal(searched(moved).diet, 'veg');
    const fish = await user.say('show me a fish thali', find({ dish: 'fish thali' }));
    assert.deepEqual(names(fish).length ? names(fish) : fish.tradeoff.choices.map(c => c.dish.name), ['Fish Thali'], 'their own new wish is heard');
  });

  await t.test('a question about the time leaves the search as it is', async () => {
    const user = await stage.person();
    await user.say('veg biryani', find({ dish: 'veg biryani' }));
    const asked = await user.say('Will the second one arrive in 20 minutes?', find({ dish: 'veg biryani', max_eta_minutes: 20 }), { text: 'Veg Dum Biryani (Large) from Masala Point takes about 20 minutes.' });
    assert.equal(searched(asked).max_eta_minutes, undefined);
  });

  await t.test('R9: two cheapest are the two cheapest, a tie is said, and the comparison is written', async () => {
    const user = await stage.person(strict);
    const written = '**Veg Thali – Large** – Spice Kitchen  \n- Price: ₹395  \n- ETA: ≈ 28 min\n\nThe Large thali is cheaper and arrives faster than the Combo.';
    const two = await user.say('Compare the two cheapest thalis for me', find({ dish: 'thali', mode: 'lowest_price' }), { text: written });
    assert.deepEqual(two.options.map(d => d.price), [395, 395]);
    assert.deepEqual(names(two), ['Veg Thali (Large)', 'Veg Thali (Special)']);
    assert.match(two.reply, /more dishes [^\n]*₹395|₹395[^\n]*more dishes/i);
    assert.match(two.reply, /Both cost ₹395/);
    assert.match(two.reply, /1 minute (?:sooner|faster)/);
    assert.doesNotMatch(JSON.stringify(two.trace.filter(s => s.args?.dish).map(s => s.args.dish)), /compare|cheapest/);
    assert.deepEqual([(await user.cart()).items, await user.orders()], [[], 0]);
  });

  await t.test('more than the tie: the next price follows, and the limits decide who takes part', async () => {
    const user = await stage.person(strict);
    const four = await user.say('4 cheapest thalis', find({ dish: 'thali' }));
    assert.deepEqual(four.options.map(d => d.price), [395, 395, 395, 471]);
    assert.doesNotMatch(four.reply, /more dishes/i);
    const all = await (await stage.person()).say('the two cheapest thalis', find({ dish: 'thali' }));
    assert.deepEqual(all.options.map(d => d.price), [300, 390]);
    const fast = await (await stage.person(strict)).say('two fastest thalis', find({ dish: 'thali' }));
    assert.deepEqual(fast.options.map(d => d.minutes), [28, 29]);
  });

  await t.test('a comparison that is true stays in the model’s words', async () => {
    const user = await stage.person(strict);
    const text = 'Veg Thali (Large) is ₹395 and takes 28 minutes. Veg Thali (Special) is ₹395 and takes 29 minutes.';
    assert.ok((await user.say('Compare the two cheapest thalis for me', find({ dish: 'thali' }), { text })).reply.startsWith(text));
  });

  await t.test('names with two parts in brackets are told apart, so no answer holds two lists', () => {
    const [large, special] = ['Large', 'Special'].map((size, i) => made('D' + i, `Veg Thali (Coastal) (${size})`, 'Spice Kitchen 15', 395 + i, 28));
    for (const form of [' (Coastal) (Large)', ' (Coastal) – Large', ' (Coastal) - **Large**']) assert.deepEqual(mentioned(`**Veg Thali${form}** from Spice Kitchen 15`, [large, special]).map(d => d.id), ['D0'], form);
    assert.deepEqual(mentioned('Veg Thali (Coastal) from Spice Kitchen 15', [large, special]), []);
  });

  await t.test('R5: reasons without evidence give way to recorded ones', async () => {
    const user = await stage.person({ diet: 'veg' });
    const picked = await user.say('Pick one biryani for tonight and tell me why', find({ dish: 'biryani' }), { text: 'Veg Dum Biryani (Large) from Masala Point is ₹228 and takes 20 minutes. It is a classic, affordable and one of the fastest options in Pune.' });
    assert.doesNotMatch(picked.reply, /classic|affordable|in Pune/);
    assert.match(picked.reply, /fastest of the 3 I compared, at about 20 minutes/);
  });

  await t.test('R6: "options" is searched by nobody', async () => {
    const user = await stage.person(strict);
    const shown = await user.say('Show me some dinner options for tonight', find({ dish: 'dinner options' }));
    assert.ok(shown.options.length);
    assert.doesNotMatch(JSON.stringify(shown.trace), /options/);
  });
});
