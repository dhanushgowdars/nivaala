// Phase 7.2B. Each case first failed on the code of Phase 7.2, where the real model or the rehearsal showed it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grounded, mentioned } from '../server/genie/grounding.ts';
import { empties, exchanges } from '../server/genie/tools.ts';
import { stated } from '../server/genie/restrictions.ts';
import { limitScope } from '../server/genie/understand.ts';

const made = (id, name, restaurant, price, minutes, allergens = [], extra = {}) => ({ id, name, restaurant, restaurant_id: 'R' + restaurant.length, price, spice: 3, minutes, veg_type: 'veg', jain_friendly: false, allergens, ...extra });
// What the search returned to GPT-OSS 120B on 24 December, and the answer it wrote.
const found = [made('D1109', 'Pav Bhaji (Combo)', 'Chaat Corner 45', 204, 23, ['gluten', 'dairy']), made('D0523', 'Pani Puri (Regular)', 'Dosa Cafe 21', 92, 26, ['gluten']),
  made('D1702', 'Pav Bhaji', 'Dragon Kitchen 69', 114, 15, ['gluten', 'dairy']), made('D0068', 'Chilli Paneer (Combo)', 'Royal Point 3', 277, 24, ['dairy', 'soy']),
  made('D0661', 'Schezwan Fried Rice (Combo)', 'Sweet House 27', 277, 27, ['soy'])];
const captured = `Here are spicy, vegetarian options under ₹300, peanut‑free, and under 30 min:

1. Pav Bhaji (Combo) – ₹204 – 3 spice – 23 min – Chaat Corner 45  
2. Pani Puri (Regular) – ₹92 – 3 spice – 26 min – Dosa Cafe 21  
3. Pav Bhaji – ₹114 – 3 spice – 15 min – Dragon Kitchen 69  
4. Chilli Paneer (Combo) – ₹277 – 4 spice – 24 min – Royal Point 3  
5. Schezwan Fried Rice (Combo) – ₹277 – 4 spice – 27 min – Sweet House 27  

Pick any you like!`;
const facts = (dishes = found, extra = {}) => ({ dishes, about: dishes, amounts: [300], minutes: [30], edited: false, placed: false, cancelled: false, ...extra });
const ids = list => list.map(d => d.id);

test('the captured answer says what the menu lists, and every dish in it gets its card', () => {
  const { text } = grounded(captured, facts());
  assert.match(text, /^Here are spicy, vegetarian options under ₹300, no peanut listed, and under 30 min:/);
  assert.doesNotMatch(text, /free/i);
  assert.deepEqual(ids(mentioned(text, found)), ['D1109', 'D0523', 'D1702', 'D0068', 'D0661']);
});

const one = made('D1', 'Masala Dosa', 'Dosa Hut', 120, 25);
const say = (text, dishes = [one], extra) => grounded(text, facts(dishes, extra)).text;

test('an allergen is never said to be absent, whatever the wording', () => {
  for (const [word, name] of [['peanut', 'peanut'], ['tree nut', 'tree nut'], ['dairy', 'dairy'], ['gluten', 'gluten'], ['soy', 'soy'], ['egg', 'egg'], ['shellfish', 'shellfish'], ['milk', 'milk'], ['prawn', 'prawn'], ['moongfali', 'moongfali']])
    for (const [claim, fair] of [[`Masala Dosa is ${word}-free.`, `Masala Dosa lists no ${name}.`], [`Masala Dosa is completely ${word.toUpperCase()} FREE.`, `Masala Dosa lists no ${name}.`],
      [`Masala Dosa contains absolutely no ${word}.`, `Masala Dosa lists no ${name}.`], [`Masala Dosa does not contain any ${word}.`, `Masala Dosa does not list ${name}.`],
      [`Some ${word}‑free options:`, `Some options with no ${name} listed:`]]) assert.equal(say(claim), fair, claim);
  for (const [claim, fair] of [['Neither contains peanuts.', 'Neither lists peanuts.'], ['Peanuts are not used.', 'Peanuts are not listed.'], ['Dairy: none', 'Dairy: none listed'], ['It excludes peanuts.', 'It lists no peanuts.'],
    ['These dishes avoid peanuts.', 'These dishes list no peanuts.'], ['Masala Dosa is a non-dairy option.', 'Masala Dosa is an option with no dairy listed.'], ['Peanut-free and dairy-free options:', 'Options with no peanut or dairy listed:'],
    ['Yeh peanut-free hai.', 'Isme peanut listed nahi hai.'], ['Dono peanut free hain.', 'Dono mein peanut listed nahi hai.']]) assert.equal(say(claim), fair, claim);
  assert.equal(say('Masala Dosa has no peanuts.'), 'Masala Dosa lists no peanuts.');
  assert.equal(say('Masala Dosa is free from peanuts, dairy and soy.'), 'Masala Dosa lists no peanuts, dairy or soy.');
  assert.equal(say('Masala Dosa is peanut-free and dairy-free.'), 'Masala Dosa lists no peanut or dairy.');
  assert.equal(say('Masala Dosa is peanut- and soy-free.'), 'Masala Dosa lists no peanut or soy.');
  assert.equal(say('Here is Masala Dosa without any dairy.'), 'Here is Masala Dosa with no dairy listed.');
  assert.equal(say('Masala Dosa, allergens: none'), 'Masala Dosa, allergens: none listed');
  assert.equal(say('Isme peanut nahi hai. Masala Dosa ₹120 ka hai.'), 'Isme peanut listed nahi hai. Masala Dosa ₹120 ka hai.');
});

test('promises of safety are removed, with or without an allergen in them', () => {
  for (const bad of ['Masala Dosa is guaranteed allergen-free.', 'Completely safe for your allergy!', 'It is safe for anyone with this allergy.', 'There is no risk of cross-contamination.', 'No cross contact here.', 'It is nut-safe.',
    'You can eat it safely.', 'It is suitable for people with a peanut allergy.', 'It will not trigger your allergy.', "Don't worry, it is safe.", 'No doubt it is safe for you.', 'Not only spicy but also completely safe.', 'It is sesame-free.', 'Allergy-friendly pick!',
    'Yeh bilkul safe hai.', 'Aapki allergy ke liye safe hai.', 'Koi khatra nahi hai.', 'Yeh allergen free hai, guarantee.', 'Bina peanut ke bana hai.', 'You can have it without worrying about your allergy.', 'Made without peanuts.', 'It comes from a peanut-free kitchen.']) assert.equal(say(bad), '', bad);
  assert.equal(say('Masala Dosa is completely safe for you. It costs ₹120.'), 'It costs ₹120.');
});

test('warnings, listed allergens and what the user asked for stay as they are', () => {
  for (const fine of ['Masala Dosa contains peanut and dairy.', 'It is not peanut-free: it lists peanut.', 'I cannot guarantee that it is peanut-free.', "I can't promise it is safe for your allergy.", 'I cannot confirm there is no cross-contamination.',
    'No peanut is listed.', 'No peanuts or dairy listed.', 'Dairy is not listed among its allergens.', 'It lists no peanuts.', 'You asked for no peanuts.', 'I could not find a dairy-free dessert.', 'I left out dishes with peanut.', 'Should it be without dairy?',
    'Please check with the restaurant to be safe.', 'Ask the restaurant whether it is safe for you.', 'I will avoid peanuts.', 'You asked me to avoid peanuts.', 'Both match your no-peanut preference.',
    'We have no egg fried rice.', 'There is no prawn curry in Delhi.', 'Feel free to ask.', 'Peanut listed hai, isliye nahi dikhaya.', 'Main guarantee nahi de sakta.', 'Contains dairy, and it is spicy.', 'Warning: it may contain traces of nuts.', 'A hassle-free pick.'])
    assert.equal(say(fine), fine, fine);
  // A listed allergen next to a claim about another one stays a warning.
  assert.equal(say('Masala Dosa contains dairy but is peanut-free.'), 'Masala Dosa contains dairy but lists no peanut.');
});

test('a claim is only reworded when the menu data supports it', () => {
  const nutty = made('D2', 'Chilli Paneer', 'Royal Point', 200, 20, ['peanut', 'soy']);
  assert.equal(say('Chilli Paneer is peanut-free. It takes 20 minutes.', [one, nutty]), 'It takes 20 minutes.');
  assert.equal(say('Here are peanut-free options:', [one, nutty]), '', 'one of them lists it');
  assert.equal(say('Masala Dosa is peanut-free.', [one, nutty]), 'Masala Dosa lists no peanut.', 'only the named dish counts');
  assert.equal(say('It is peanut-free.', []), '', 'no dish to check');
  assert.equal(say('Masala Dosa is peanut-free.', [{ ...one, allergens: undefined }]), '', 'nothing recorded');
  assert.equal(say('Egg Roll is egg-free.', [made('D3', 'Egg Roll', 'Roll Corner', 90, 9, [], { veg_type: 'egg' })]), '');
});

test('names inside names, twins and repeats each find their own dish or none', () => {
  const dishes = [made('D1', 'Pav Bhaji', 'Dragon Kitchen', 114, 15), made('D2', 'Pav Bhaji (Combo)', 'Chaat Corner', 204, 23), made('D3', 'Pav Bhaji (Large)', 'Chaat Corner', 180, 21),
    made('D4', 'Idli', 'Dosa Hut', 60, 9), made('D5', 'Idli', 'Dosa Hut 2', 70, 12), made('D6', 'Dosa', 'Dosa Hut', 80, 10)];
  for (const [text, expected] of [
    ['Pav Bhaji (Combo) or Pav Bhaji?', ['D2', 'D1']], ['1. Pav Bhaji, Dragon Kitchen\n2. Pav Bhaji (Combo), Chaat Corner', ['D1', 'D2']],
    ['1. Pav Bhaji (Large), Chaat Corner\n2. Pav Bhaji (Combo), Chaat Corner', ['D3', 'D2']], ['**Pav Bhaji** (Large) is good', ['D3']],
    ['Idli from Dosa Hut 2, then Idli from Dosa Hut', ['D5', 'D4']], ['Try the Pav Bhaji (Combo). The Pav Bhaji (Combo) is spicy.', ['D2']],
    // The price tells two sizes of one kitchen apart. Nothing else does, so nothing is guessed.
    ['Pav Bhaji at Chaat Corner for ₹180', ['D3']], ['Pav Bhaji at Chaat Corner', []], ['Some idli maybe', []],
    // A dish the tools did not return, a kitchen that does not sell it, and a kitchen's name that holds a dish.
    ['Truffle Pizza from Dragon Kitchen', []], ['Pav Bhaji from Dosa Hut', []], ['Dosa Hut is open', []], ['Dosas from Dosa Hut', ['D6']]])
    assert.deepEqual(ids(mentioned(text, dishes)), expected, text);
});

test('taking food out is told apart from putting something else in its place', () => {
  for (const out of ['I want to remove the masala dosa from my order', "I don't want the masala dosa, remove it", 'please get rid of the dosa', 'remove dosa', 'mujhe dosa nahi chahiye, hata do', 'empty everything in my order']) assert.ok(!exchanges(out), out);
  for (const swap of ['remove the masala dosa and add the cheese dosa', 'clear my cart and order biryani', 'empty it, I want idli', 'dosa hata ke idli daalo', 'replace the dosa with idli']) assert.ok(exchanges(swap), swap);
  assert.ok(empties('please empty everything') && empties('dosa hata do') && !empties("don't clear my cart") && !empties('get me a dosa'));
});

test('an amount for one dish is not an amount for the order, in any usual wording', () => {
  const limits = message => { const { cap, each, unclear } = stated(message); return [cap, each, !!unclear]; };
  for (const words of ['a plate', 'per plate', 'each', 'per dish', 'for each item', 'for one plate', 'an item', '/plate', 'a portion', 'per head']) {
    assert.deepEqual(limits('dosa under ₹300 ' + words), [undefined, 29999, false], words);
    assert.deepEqual(limits('dosa up to ₹300 ' + words), [undefined, 30000, false], words);
    assert.deepEqual(limits('Find dosa, ₹300 ' + words), [undefined, 30000, false], words);
  }
  assert.deepEqual(limits('Maximum ₹300 for each item'), [undefined, 30000, false]);
  assert.deepEqual(limits('under ₹299.99 a plate'), [undefined, 29998, false]);
  assert.deepEqual(limits('up to ₹300.01 a plate'), [undefined, 30001, false]);
  // Without such words the amount limits the order until the user says otherwise.
  for (const message of ['dosa under ₹300', 'a plate of dosa under ₹300', 'order 2 plates under ₹300']) assert.deepEqual(limits(message), [29999, undefined, true], message);
  assert.deepEqual(limits('dosa under ₹300 in total'), [29999, undefined, false]);
  assert.deepEqual(limits('under ₹300 a plate and up to ₹500 in total'), [50000, 30000 - 1, false]);
  assert.deepEqual(limits('under 300 each and 600 total'), [60000, 29999, false]);
  assert.deepEqual(limits('biryani for ₹300 a plate'), [undefined, 30000, false]);
  for (const message of ['Is it ₹300 a plate?', 'something above ₹300 a plate', 'it costs ₹300 each']) assert.deepEqual(limits(message), [undefined, undefined, false], message);
  assert.equal(limitScope('a plate', true), 'dish');
  assert.equal(limitScope('for a plate', true), 'dish');
});
