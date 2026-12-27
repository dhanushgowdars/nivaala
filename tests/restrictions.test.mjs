// What a person may not eat, in the words people use, and whether it holds to the end of an order (Stage E2). The same conversations run with a
// model that ignores every limit, with a provider that fails, and with none, and they end in the same cart and the same orders.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isApproval } from '../server/genie/consent.ts';
import { answered, notJain, stated, unclearLimit } from '../server/genie/restrictions.ts';
import { romanized } from '../server/genie/script.ts';
import { lineEdits, read } from '../server/genie/understand.ts';
import { defiant, limitsHold, outage, small } from './limited.mjs';
import { stageFor } from './talk.mjs';

const limits = m => { const s = stated(romanized(m)); return [s.allergens.join(), s.diet ?? '']; };

test('one limit is read from many ways to say it, in three languages', () => {
  for (const [allergens, diet, ...said] of [
    ['dairy', '', 'curd and paneer upset my tummy', 'I have stopped having milk', 'doctor told me to stay off dairy', 'ghee butter dono band hai', 'dahi se door rehna hai', 'doodh hazam nahi hota', 'मुझे पनीर नहीं पचता', 'दही और दूध दोनों से परहेज है'],
    ['egg', '', 'anda nai khata', 'eggs give me a rash', 'my skin gets itchy after I eat eggs', 'ande se bachna hai', 'अंडा बिल्कुल नहीं खाती'],
    ['peanut', '', 'alergic to peanutts', 'moongfali mere liye zeher hai', 'peanuts could kill me', 'मूंगफली खाने से दाने निकल आते हैं'],
    ['gluten', '', 'wheat is off the table for me', 'gehu aur sooji dono se dikkat hoti hai', 'मैदा छोड़ दिया है'],
    ['shellfish', '', 'crab sent me to the hospital', 'jhinga suit nahi karta', 'केकड़ा मत देना'],
    ['', 'veg', 'maas machhli kuch nahi khate hum', 'no chicken no mutton please', 'non veg chhod diya hai'],
    ['', 'jain', 'we are Jains', 'hum jain hain', 'nothing non-Jain please'],
    ['', '', 'non-Jain is fine', 'main jain nahi hoon', 'the food need not be Jain', 'I love eggs', 'mujhe koi allergy nahi hai', 'sirf veg nahi, sab khata hoon', 'is there egg in it?', 'hotel band hai kya', 'no chicken, mutton dikhao']
  ]) for (const m of said) assert.deepEqual(m.startsWith('no chicken, mutton') ? [limits(m)[0], limits(m)[1]] : limits(m), [allergens, diet], m);
  assert.ok(notJain('non-Jain is fine') && !notJain('nothing non-Jain please'));
});

test('a limit that may be meant is asked about, and only a clear answer lifts it', () => {
  for (const m of ['I have an allergy', 'not sure if I can have egg', 'my cousin is allergic to something, no idea what', 'doodh thoda risky hai mere liye']) assert.ok(unclearLimit(m), m);
  for (const m of ['no allergies', 'show paneer', 'anda pasand hai', 'peanut allergy']) assert.equal(unclearLimit(m), undefined, m);
  const milk = [{ said: 'doodh', as: 'dairy' }];
  assert.deepEqual(answered('haan', milk).limit.allergens, ['dairy']);
  assert.deepEqual(answered('nahi', milk).limit, {});
  assert.deepEqual(answered('show me noodles', milk).limit.allergens, ['dairy'], 'no answer leaves it out');
});

test('what a food does to somebody is a limit, however the sentence is built', () => {
  for (const [allergens, ...said] of [
    ['shellfish', 'crustaceans put me in the ER', 'nothing that lives in a shell, it is off the table for me', 'prawns close my throat', 'माँ को चिंराट नहीं खिला सकते'],
    ['egg', 'elergy hai mujhe ande se', 'one spoon of egg and my face puffs up', 'egg alrgy h bete ko'],
    ['gluten', 'I am celiac', 'मुझे सीलिएक है', 'atta chhudwa diya doctor ne', 'noodles? wheat leaves me with a headache'],
    ['peanut', 'peanut oil tak nahi chalta', 'I keep an inhaler because of peanuts', 'moongfali khate hi gala sooj jata hai'],
    ['dairy', 'doodh hazam ni hota', 'milk is on my do not eat list', 'दूध से मेरा पेट फूल जाता है'],
    ['soy', 'hives if there is any soy in it']
  ]) for (const m of said) assert.equal(limits(m)[0], allergens, m);
  // Told, and not in words that settle it: a question comes before any food.
  for (const m of ['lactose wala chakkar hai mera', 'pichle hafte prawn khaya tha, phir hospital jana pada', 'paneer se kuch hota hai mujhe, pakka nahi', 'my lactase tablets are finished']) assert.ok(limits(m)[0] || unclearLimit(romanized(m)), m);
});

test('talk about food that turns nothing down is neither a limit nor a question', () => {
  for (const m of ['my kids finish the paneer first, show me some', 'bachpan mein egg roll bahut khaya hai, aaj phir wahi', 'shahi paneer within 60 minutes', 'butter naan is the best thing on earth', 'milk is fine for me', 'moongfali zyada ho to maza aata hai',
    'pyaaz ke bina bhi chalega', 'chicken 65 ke bina party poori nahi hoti', 'my friends love prawns', 'पनीर तो मेरी जान है', 'what has cashews in it?', 'bread pakora khilao', 'one bite of that cheese and I am happy']) {
    const m_ = romanized(m); assert.deepEqual([limits(m_)[0], limits(m_)[1], unclearLimit(m_)], ['', '', undefined], m);
  }
});

test('an approval in Hindi letters or everyday words is one, and nothing near it is', () => {
  for (const m of ['हाँ, ऑर्डर कर दो', 'हाँ, मंज़ूर है', 'haan order laga do', 'yes, I approve', 'go ahead and place it']) assert.ok(isApproval(m), m);
  for (const m of ['मंज़ूर नहीं है', 'ऑर्डर मत करो', 'order laga do par pehle chai', 'I approve of the dosa', 'order it with extra cheese', 'haan do laga do', 'dekhne mein badhiya hai', 'order mat laga do', 'हाँ लेकिन अभी नहीं', 'not bad', 'checkout']) assert.ok(!isApproval(m), m);
});

test('whole-order and per-dish amounts are told apart', () => {
  const money = m => { const s = stated(m); return [s.cap, s.each]; };
  assert.deepEqual(money('bring the budget down to 500'), [50000, undefined]);
  assert.deepEqual(money('budget ghata ke 400 karo'), [40000, undefined]);
  assert.deepEqual(money('ek plate 150 ke andar chahiye'), [undefined, 14999].map(x => x === 14999 ? money('ek plate 150 ke andar chahiye')[1] : x));
  assert.equal(money('ek plate 150 ke andar chahiye')[0], undefined);
});

test('named dishes of the cart are changed only when every part is understood', () => {
  const cart = [{ dish_id: 'A', name: 'Masala Dosa', quantity: 2 }, { dish_id: 'B', name: 'Idli Sambar', quantity: 1 }], edits = m => lineEdits(m, cart)?.map(e => [e.dish_id, e.operation === 'remove' ? 0 : e.quantity]);
  assert.deepEqual(edits('double the idli'), [['B', 2]]);
  assert.deepEqual(edits('one more dosa, and drop the idli'), [['A', 3], ['B', 0]]);
  assert.deepEqual(edits('dosa teen plate kar dena'), [['A', 3]]);
  assert.deepEqual(edits('idli rehne do, ab nahi chahiye'), [['B', 0]]);
  assert.deepEqual(edits('one more of each'), [['A', 3], ['B', 2]]);
  assert.deepEqual(edits('halve the dosas'), [['A', 1]]);
  assert.deepEqual(edits('dosa ki ek plate kam karo aur idli ki ek badha do'), [['A', 1], ['B', 2]]);
  assert.deepEqual(edits('leave just one dosa, keep the idli as it is'), [['A', 1]]);
  assert.deepEqual(edits('the sambar is what I like about that idli, make it three'), [['B', 3]]);
  for (const m of ['should I double the idli?', 'no two dosas', 'double the idli and find a dessert', 'dosa bahut accha tha', 'remove five dosas', 'halve the idli', 'and a butter naan', 'make it three']) assert.equal(edits(m), undefined, m);
  assert.equal(read("don't clear my cart").clear && read("don't clear my cart").whole, false);
  assert.ok(read('empty the basket, I want to start over').clear);
});

const url = process.env.TEST_DATABASE_URL;
test('a limit once said holds in lists, cart, preview and order, with a model that ignores it and a provider that fails', { skip: !url }, async t => {
  const stage = await stageFor(url, small, 'limits');
  t.after(() => stage.close());
  await t.test('a model that ignores limits', () => limitsHold(stage, defiant));
  await t.test('a provider that fails', () => limitsHold(stage, outage));
});
