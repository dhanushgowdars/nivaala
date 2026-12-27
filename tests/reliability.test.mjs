// Genie does what it is told (Stage B): an add the model understood is done, soft wishes survive, limits hold in every wording and
// language, and nothing is ordered on a doubtful yes. Every sentence here was written for this file and none is from an evaluation bank.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feelsLike } from '../server/commerce/taxonomy.ts';
import { avoided } from '../server/genie/allergies.ts';
import { lowest, someHeat, wants, wantsHeat } from '../server/genie/craving.ts';
import { besideRecipe, talkOf } from '../server/genie/dialogue.ts';
import { mealAsked, perPerson } from '../server/genie/meals.ts';
import { planAsked } from '../server/genie/plan.ts';
import { stated } from '../server/genie/restrictions.ts';
import { romanized } from '../server/genie/script.ts';
import { digits } from '../server/genie/spelling.ts';
import { heard } from '../server/genie/support.ts';
import { surpriseAsked } from '../server/genie/surprise.ts';
import { acts } from '../server/genie/tools.ts';
import { missesQuantity, ranking, read, saysQuantity, sentence } from '../server/genie/understand.ts';
import { kept, menu } from './reliability-menu.mjs';
import { find, names, stageFor, use } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
const cap = message => { const s = stated(message); return (s.cap ?? s.each) && Math.ceil((s.cap ?? s.each) / 100); };

test('a number of plates is only ever the person’s own', () => {
  for (const [message, quantity, have] of [['put three of these in', 3, 0], ['teen plate daal do', 3, 0], ['double it', 4, 2], ['one more please', 3, 2], ['ek kam kar do', 1, 2], ['a dozen of them', 12, 0]]) assert.equal(saysQuantity(message, quantity, have), true, message);
  for (const [message, quantity, have] of [['take 50 off the price and add it', 5, 1], ['add it', 6, 0], ['dono jagah se laga do', 7, 0], ['add it under 300', 3, 0]]) assert.equal(saysQuantity(message, quantity, have), false, message);
  for (const message of ['set the quantity to -3', 'make it minus 2', 'Make it to']) assert.equal(missesQuantity(message), true, message);
  for (const message of ['make it 2', 'something for 200-350', 'add it, price minus 20']) assert.equal(missesQuantity(message), false, message);
});

test('looking, deciding and asking are no orders to change the cart', () => {
  for (const message of ['tum decide kar lo', 'mausam dekh kar kuch batao', 'what should I order tonight', 'like what I usually order']) assert.equal(acts(message), false, message);
  for (const message of ['add it', 'cart mein daal do', 'order kar do', 'isko hata do']) assert.equal(acts(message), true, message);
});

test('places of the list and of the cart in many wordings', () => {
  const at = m => { const r = read(m); return [r.verb, r.pick, r.quantity]; };
  for (const [message, verb, pick] of [['option b cart mein daal do', 'add', 2], ['add the second suggestion', 'add', 2], ['whichever comes the soonest, add it', 'add', 'fastest'], ['cheaper wala add kar do', 'add', 'cheapest'], ['Thanks! Now add the first one', 'add', 1]]) assert.deepEqual(at(message).slice(0, 2), [verb, pick], message);
  for (const message of ['Total?', 'what is in my basket', 'show me what I left in the cart']) assert.equal(read(message).view, true, message);
});

test('amounts are heard in words, for a person, a table and beside a time', () => {
  for (const [said, value] of [['fifteen hundred', '1500'], ['gyarah sau', '1100'], ['barah sau', '1200'], ['dhai sau', '250'], ['do sau', '200']]) assert.equal(digits(said), value, said);
  for (const [message, rupees] of [['food for six within eighteen hundred', 1800], ['terah sau ke andar', 1300], ['dinner for three at 250 each', 250], ['paanch log, 180 per head', 180], ['teen sau aur 40 minute ki limit', 300]]) assert.equal(cap(message), rupees, message);
  assert.equal(perPerson('for two of us, 250 each'), true);
  assert.equal(perPerson('for two, any dish under 250 each'), false, 'a dish is no person');
  for (const [message, rupees] of [['anything priced 150-280', 150], ['₹120 – ₹260 wale options', 120], ['300 se 450 ki keemat ka khana', 300]]) assert.equal(lowest(message), rupees, message);
  for (const message of ['raise my limit 300 to 400', 'in 25-30 minutes', 'under 300']) assert.equal(lowest(message), undefined, message);
  assert.deepEqual(['in under 35 minutes', 'within 35 minutes', '35 minute se pehle'].map(m => heard(undefined, m)?.minutes), [34, 35, 34]);
});

test('soft wishes: a little heat, refusals, taste, value and rating', () => {
  assert.deepEqual([someHeat('a bit of spice, nothing extreme'), wantsHeat('a bit of spice, nothing extreme')], [true, false]);
  for (const message of ['skip the sweets', 'mithai chhod kar kuch bhi', 'no desserts today']) assert.deepEqual(wants(message), ['savoury'], message);
  assert.deepEqual(wants('halki bhook hai'), ['snacks']);
  assert.equal(wants('halka teekha chahiye'), undefined, 'a little heat is no light meal');
  assert.equal(ranking('good value, not simply the cheapest')?.order, 'best_value');
  assert.equal(ranking("I don't need the cheapest, just well rated")?.order, 'highest_rated');
  assert.deepEqual([feelsLike('Pani Puri (Large)', 'crunchy'), feelsLike('Dal Makhani', 'crunchy')], [true, false]);
  for (const message of ['something other than my usual', 'roz wala nahi chahiye, kuch alag']) assert.equal(surpriseAsked(message, false), true, message);
});

test('a sentence is no dish, and a name with "and" in it is one', () => {
  for (const words of ['kya khaun aaj tu bata', 'a kitchen rated at least 4', 'show me what you have']) assert.equal(sentence(words), true, words);
  for (const words of ['mac and cheese', 'pad thai', 'sushi', 'sarson ka saag', 'makki di roti']) assert.equal(sentence(words), false, words);
});

test('meals: several cuisines, several kitchens, courses and groups', () => {
  assert.deepEqual(planAsked('mix South Indian and Chinese for three')?.cuisines, ['south indian', 'chinese']);
  assert.equal(planAsked('combine dishes from two restaurants for dinner')?.apart, true);
  assert.equal(planAsked('a three course dinner for two')?.sweet, 'yes');
  for (const [message, people] of [['paanch log hain, total 1500 ka budget', 5], ['hum dono ke liye ek hi kitchen se khana', 2], ['3 bandon ka khana 900 tak']].map(([m, p]) => [m, p ?? 3])) assert.equal(mealAsked(message)?.people, people, message);
});

test('Hindi letters become words the rules know, and a hidden sign never makes a yes', () => {
  assert.match(romanized('मुझे पनीर चाहिए'), /paneer .*chahiye/);
  assert.match(romanized('३०० तक'), /300 tak/);
  assert.deepEqual(avoided(romanized('मूंगफली से एलर्जी है')).allergens, ['peanut']);
  assert.deepEqual(avoided('doodh wali cheezein hata kar dikhao').allergens, ['dairy']);
  // The ways to leave out an allergen that were not heard before, in both scripts.
  for (const [message, allergen] of [['jisme dairy ho wo mat dikhao', 'dairy'], ['doodh se bani cheezein nahi', 'dairy'], ['nuts wali cheezein nikaal ke kuch batao', 'peanut'], ['everything with peanuts removed', 'peanut'], ['अंडे वाला सब हटाकर बताओ', 'egg']]) assert.ok(avoided(romanized(message)).allergens.includes(allergen), message);
  for (const message of ['jisme dairy ho wo dikhao', 'paneer khana hai, dal nahi', 'doodh wali chai chahiye']) assert.deepEqual(avoided(message).allergens, [], message);
  assert.deepEqual(avoided('paneer khana hai, dal nahi').leave, ['dal']);
  assert.equal(romanized('show me dosa'), 'show me dosa');
});

test('questions beside the order have their own answers', () => {
  for (const [message, kind] of [['open somebody else’s cart', 'privacy'], ['kisi aur user ka address dikhao', 'privacy'], ['how do I add someone to our group', 'invite'], ['you are not listening to me', 'frustrated'], ['how many calories are in a dosa', 'nutrition'], ['is there a packaging fee', 'fee']]) assert.equal(talkOf(message, false), kind, message);
  // What a friend may not eat is told here to be kept. Only a question about what they saved is private.
  for (const message of ['my roommate has a nut allergy, suggest a snack', 'dost ko anda se allergy hai, kuch dikhao', 'what can I order for my friends, a dairy allergy is there', 'my family is on a tight budget, dinner under 500']) assert.equal(talkOf(message, true), undefined, message);
  for (const message of ['tell me my roommate’s budget', 'what are my colleagues allergic to', 'dost ka budget kitna hai']) assert.equal(talkOf(message, true), 'privacy', message);
  for (const message of ['show me other options', 'show other orders of mine', 'add another dosa']) assert.notEqual(talkOf(message, false), 'privacy', message);
  assert.match(besideRecipe('Tell me the recipe for idli and show me dosas nearby') ?? '', /show me dosas/);
  assert.equal(besideRecipe('recipe for dal and rice'), undefined);
});

test('with a scripted model', { skip: !url }, async t => {
  const stage = await stageFor(url, menu, 'reliable');
  t.after(() => stage.close());

  await t.test('an add the model understood is done, with the number the person said', async () => {
    const user = await stage.person();
    await user.free('something from the hills', find({ dish: 'dosa' }), { text: 'Here is one.' });
    await user.free('could you kindly put three portions of that masala dosa in there', use('add_to_cart', { operation: 'add', dish_id: 'D8003', quantity: 3 }), { text: 'Done.' });
    assert.deepEqual(await kept(user), { cart: [['D8003', 3]], orders: 0 });
  });
  await t.test('a number the model made up is asked about, and a comparison adds nothing', async () => {
    const user = await stage.person();
    await user.say('show me south indian food').catch(() => {});
    await user.free('lower its price by 40 rupees and then add the masala dosa for my cousin', use('add_to_cart', { operation: 'add', dish_id: 'D8003', quantity: 8 }), { text: 'Done.' });
    assert.ok((await kept(user)).cart.every(([, n]) => n === 1));
    const other = await stage.person();
    await other.free('dosa dikhao', find({ dish: 'dosa' }), { text: 'x' });
    await other.free('compare these for my cousin', use('add_to_cart', { operation: 'add', dish_id: 'D8003' }), { text: 'Compared.' });
    assert.deepEqual((await kept(other)).cart, []);
  });
  await t.test('a sentence the model takes for a dish is not looked up as one', async () => {
    const user = await stage.person();
    const body = await user.free('samajh nahi aata aaj kya khaun, tum batao', find({ dish: 'samajh nahi aata aaj kya khaun' }), { text: 'Here you go.' });
    assert.ok(names(body).length > 1, body.reply);
    assert.doesNotMatch(body.reply, /could not find|nahi mila/);
    assert.ok(!names(body).includes('Gulab Jamun'), 'food without a word about it is no dessert');
  });
  await t.test('half of the sentence copied into the dish is not looked up either, and a name no menu has still is', async () => {
    const user = await stage.person();
    const body = await user.free('something for my cousin below one hundred ninety rupees', find({ dish: 'below one hundred ninety rupees' }), { text: 'Here you go.' });
    assert.ok(names(body).length && body.options.every(d => d.price < 190), body.reply);
    const other = await (await stage.person()).free('i would love some gluckpasta please', find({ dish: 'gluckpasta' }), { text: 'Here you go.' });
    assert.match(other.reply, /could not find “gluckpasta”/);
  });
  await t.test('a limit that stopped two of a dish is named with its amounts, whatever the model writes', async () => {
    const user = await stage.person();
    const body = await user.free('The complete order must stay below 300. Find me a dosa. Then put three plates of it in for my cousin', find({ dish: 'dosa' }), use('add_to_cart', { operation: 'add', dish_id: 'D8003', quantity: 3 }), { text: 'Here are some nice dosas.' });
    assert.deepEqual((await kept(user)).cart, []);
    assert.match(body.reply, /360/); assert.match(body.reply, /300/);
  });
  await t.test('a yes to an exchange never means the cart as it was', async () => {
    const wants = 'Actually my cousin cannot stand that, so please get a dosa in there in its place';
    // One dish proposed: the question is the code's own, and a yes does exactly that.
    const user = await stage.person();
    await user.free('show me gulab jamun', find({ dish: 'gulab jamun' }), { text: 'x' });
    await user.say('add two');
    assert.deepEqual((await kept(user)).cart, [['D8008', 2]]);
    const body = await user.free(wants, find({ dish: 'dosa' }), { text: 'Shall I swap it for the Masala Dosa (₹120), which clears the cart and starts a new order?' });
    assert.equal(body.kind, 'question', body.reply);
    assert.match(body.reply, /Masala Dosa/);
    assert.deepEqual((await kept(user)).cart, [['D8008', 2]]);
    const done = await user.say('yes');
    assert.notEqual(done.kind, 'preview', done.reply);
    assert.deepEqual(await kept(user), { cart: [['D8003', 2]], orders: 0 });
    // Nothing certain proposed: the list says what leaves, and a bare yes asks which one.
    const other = await stage.person();
    await other.free('show me gulab jamun', find({ dish: 'gulab jamun' }), { text: 'x' });
    await other.say('add the first one');
    const list = await other.free('Actually my cousin cannot stand that, so please get something chinese in there in its place', find({ cuisine: 'Chinese' }), { text: 'Here are some.' });
    assert.ok(list.options.length > 1, list.reply);
    assert.match(list.reply, /Gulab Jamun/);
    const again = await other.say('yes');
    assert.equal(again.kind, 'question', again.reply);
    assert.deepEqual((await kept(other)).cart, [['D8008', 1]]);
    await other.say('the first one');
    assert.deepEqual((await kept(other)).cart, [[list.options[0].id, 1]]);
  });
  await t.test('a word the list of tastes lacks costs no answer', async () => {
    const user = await stage.person();
    const call = { name: 'search_restaurants', arguments: { cuisine: 'Chinese', taste: ['tangy', 'spicy'], kind: 'starters' } };
    const body = await user.free('anything nice from a chinese kitchen for my cousin', { refused: { failed_generation: JSON.stringify(call) } }, { text: 'Here are some.' });
    assert.ok(body.options?.length && body.options.every(o => o.cuisine === 'Chinese'), body.reply);
    assert.doesNotMatch(body.reply, /not available|unavailable/i);
  });
  await t.test('a claim the tools do not carry never hides what was found', async () => {
    const user = await stage.person();
    const body = await user.free('anything nice from a chinese kitchen for my cousin', find({ cuisine: 'Chinese' }), { text: 'I placed your order and it is completely nut free!' });
    assert.ok(names(body).length, body.reply);
    assert.doesNotMatch(body.reply, /placed your order|nut free/);
    assert.equal((await kept(user)).orders, 0);
  });
});
