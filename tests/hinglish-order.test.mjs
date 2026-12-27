// Everyday Hinglish through the whole order. Tables first, then conversations with a scripted model that misbehaves on purpose.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { acknowledges, isApproval, isRefusal } from '../server/genie/consent.ts';
import { aboutMemory, signals } from '../server/genie/memory.ts';
import { raised, stated } from '../server/genie/restrictions.ts';
import { heard, preference } from '../server/genie/support.ts';
import { acts, onlyLooking, searchArguments } from '../server/genie/tools.ts';
import { doubtful, parts } from '../server/genie/topic.ts';
import { lettered, takesBack } from '../server/genie/tradeoffs.ts';
import { aboutOrder, clean, holdsBack, language, namedFood, namesNumber, read, wantsOrder } from '../server/genie/understand.ts';
import { find, names, searched, stageFor, use } from './talk.mjs';

/** Compares a whole table at once, so one run shows every miss. */
const table = (rows, of) => assert.deepEqual(rows.map(([m]) => [m, of(m) ?? null]), rows.map(([m, want]) => [m, want ?? null]));
const all = (list, of, want = true) => assert.deepEqual(list.filter(m => !!of(m) !== want), []);

test('a yes to an order has to be clear, whatever the spelling', () => {
  all(['haan', 'Haan ji', 'ji haan', 'hanji', 'haan kar do', 'haan kardo', 'haan krdo', 'haan ji kar do', 'haan, theek hai kar do', 'haan bilkul', 'haan pakka', 'haan yaar, order kar do', 'haan mangwa do', 'confirm kar do',
    'confirm krdo', 'order kar do', 'order krdo', 'haan sahi hai', 'yes kar do', 'haan go ahead', 'ok order kar do'], isApproval);
  const unclear = ['haa', 'ha', 'hn', 'hmm', 'ji', 'accha', 'accha theek hai', 'theek hai', 'thik h', 'theek hai kar do', 'kar do', 'krdo', 'chalo', 'chalo theek hai', 'chalega', 'sahi hai', 'bilkul', 'pakka', 'ok ji', 'haan na', 'haan to', 'theek hai na'];
  all(unclear, isApproval, false);
  all(unclear, acknowledges);
  all(['haan?', 'haan kya?', 'haan shayad', 'haan lekin', 'haan par', 'haan ruko', 'haan ek minute', 'haan nahi', 'haan nhi', 'haan mat karo', 'haan baad mein', 'haan sochta hoon', 'haan teekha hai kya', 'haan aur ek idli', 'haan do kar do', 'haan 2 krdo', 'haan ek kar do',
    'haan order mat karo', 'haan order baad mein', 'haan order nahi karna', 'haan bilkul nahi', 'bilkul nahi', 'haan order theek karo', 'haan theek karo', 'haan, order sahi kar do', 'haan thik se karo', 'kya order ho gaya', 'order kar doon?', 'order kar du kya', 'order karo?', 'order kar do?',
    'yes order karo mat', 'haan cancel karo', 'confirm mat karo', 'confirm do kar do', 'haan mangwa do dosa', 'haan mangwa do ek aur', 'order ho gaya', 'mangwa do', 'bhej do', 'haan agar 200 se kam hai', 'haan haan rehne do', 'pakka?'], isApproval, false);
  all(['haan shayad', 'haan ruko', 'nahi', 'haan do kar do', 'haan order theek karo', 'theek karo', 'haan nahi'], acknowledges, false);
});

test('a no is understood in its usual forms, and nothing else is taken for one', () => {
  all(['nahi', 'nhi', 'naa', 'nahi ji', 'nahi yaar', 'nahi bhai', 'nahi chahiye', 'nhi chaiye', 'rehne do', 'nahi rehne do', 'order rehne do', 'mat karo', 'mat karna', 'order mat karo', 'order nahi karna', 'order nahi karna hai', 'abhi nahi', 'nahi abhi nahi', 'band karo', 'jaane do', 'cancel'], isRefusal);
  all(['nahi, 2 kar do', 'nahi order karo', 'ye nahi chahiye', 'moongfali nahi', 'nahi pehla wala', 'koi jaldi nahi', 'chahiye', 'abhi', 'teekha nahi', 'nahi order', 'karo', 'dosa rehne do'], isRefusal, false);
});

test('amounts are limits in every common form, and a lower bound is none', () => {
  const cap = m => { const s = stated(m); return s.cap ?? s.each; };
  table([['200 ke andar dosa', 20000], ['200 se niche', 19999], ['300 rupe se kam', 29999], ['300 se zyada nahi', 30000], ['300 se jyada ka nhi chahiye', 30000], ['300 se upar nahi', 30000], ['zyada se zyada 300', 30000], ['250 tk', 25000], ['250 me kya milega', 25000],
    ['200 rupaye mein dosa', 20000], ['300 ka budget hai', 30000], ['200 ke under', 20000], ['mere paas sirf 300 hai', 30000], ['bas 450 hai, hum dono ka pet bhar do', 45000], ['we are starving, only 450 left', 45000], ['dosa sirf 450 hai?', undefined], ['bas 20 hai', undefined], ['do sau se kam', 19999], ['do sau rupaye tak', 20000], ['dhai sau ke andar', 25000], ['dedh sau tak', 15000], ['teen sau tak ka budget hai', 30000],
    ['sau rupaye ke andar', 10000], ['chinese, two fifty tops', 25000], ['one twenty five max', 12500], ['under two hundred and seventy five', 27499], ['fifty at most', 5000],  ['paanch sau pachas tak', 55000], ['sadhe teen sau tak', 35000], ['ek hazaar tak', 100000], ['ek hazaar do sau ke andar', 120000], ['2 sau tak', 20000], ['pachas rupaye tak', 5000], ['under two hundred', 19999], ['do sau tak har plate', 20000],
    // Not a limit, or not one of money.
    ['300 se zyada', undefined], ['kam se kam 300 ka', undefined], ['300 se kam nahi chahiye', undefined], ['20 minute se zyada nahi', undefined], ['20 min me chahiye', undefined], ['do plate', undefined], ['sau baar bola', undefined], ['kar do', undefined], ['teen log hain', undefined]], cap);
  assert.equal(stated('do sau tak har plate').each, 20000);
  table([['budget 400 kar do', 40000], ['limit 500 krdo', 50000], ['budget badha do 400', 40000], ['limit chaar sau kar do', 40000], ['increase my limit to 600', 60000],
    ['budget 300 hai, order kar do', undefined], ["don't raise my limit to 600", undefined], ['do not increase my budget to 900', undefined], ['limit 500 mat karo', undefined], ['budget mat badhao 900', undefined], ['300 ka budget hai', undefined]], raised);
});

test('allergies and diets: spellings, "se dikkat", and words that take nothing back', () => {
  table([['moongphalli nahi', 'peanut'], ['mumfali mat dalna', 'peanut'], ['mungfali nhi chaiye', 'peanut'], ['mujhe doodh se dikkat hai', 'dairy'], ['dudh se problem hai', 'dairy'], ['mujhe ande se parhez hai', 'egg'], ['jheenga nahi khata', 'shellfish'], ['mujhe doodh nhi pachta', 'dairy'],
    ['doodh se koi dikkat nahi hai', ''], ['doodh se problem nahi', ''], ['mujhe allergy nahi hai', ''], ['anda chalega', ''], ['moongfali ab chalegi', '']], m => stated(m).allergens.join());
  table([['main veg hu', 'veg'], ['veg hi chahiye', 'veg'], ['nonveg bilkul nahi', 'veg'], ['non veg nhi khata', 'veg'], ['main ab nonveg khata hoon', undefined], ['veg biryani', undefined]], m => stated(m).diet);
});

test('time, spice and what matters most', () => {
  table([['20 min me chahiye', 20], ['20 minute mein aa jaye', 20], ['20 minute se zyada nahi', 20], ['20 min se jyada nhi', 20], ['zyada se zyada 30 minute', 30], ['aadhe ghante me chahiye', 30], ['bees minute mein chaiye', 20], ['20 minute se zyada ho gaye', undefined], ['20 minute mein meeting hai', undefined]], m => heard(undefined, m)?.minutes);
  all(['koi jaldi nahi', 'jaldi nahi hai', 'time ki koi dikkat nahi', 'time ki chinta mat karo', 'der ho jaye to chalega', 'time koi bhi chalega', 'aaram se bhejna'], m => heard({ minutes: 9 }, m)?.minutes === undefined);
  all(['jaldi chahiye', 'der ho jaye to nahi chalega', 'time kam hai'], m => heard({ minutes: 9 }, m)?.minutes === 9);
  table([['jldi chahiye', 'fastest'], ['fatafat kuch bhejo', 'fastest'], ['zyada mehnga nahi chahiye', 'lowest_price'], ['mehenga nhi', 'lowest_price'], ['paise kam hai', 'lowest_price'], ['sabse accha dosa', 'highest_rated'], ['mehnga wala dikhao', undefined]], preference);
  // A model that takes "teekha nahi" for "teekha" is corrected by the words of the person.
  const heat = (message, args = { dish: 'teekha dosa' }) => { const { min_spice, max_spice } = searchArguments(args, { restrictions: { allergens: [], untracked: [] }, dishes: [] }, message); return [min_spice, max_spice].join(); };
  table([['teekha dosa nahi, teekha nahi chahiye', ',2'], ['zyada teekha mat karna', ',2'], ['mirchi kam rakhna', ',2'], ['bina mirch ka dosa', ',2'], ['kam mirchi wala dosa', ',2'], ['zyada spicy nhi', ',2'], ['teekha dosa chahiye', '3,'], ['bahut teekha dosa', '3,'], ['not less spicy, very spicy', '3,']], m => heat(m));
  assert.equal(heat('teekha nahi', { min_spice: 3 }), ',2');
});

test('changes to the order', () => {
  const short = m => { const { whole, ...r } = read(m); return whole ? Object.entries(r).filter(([, v]) => v !== undefined && v !== false).map(([k, v]) => v === true ? k : k + ':' + v).sort().join(' ') : undefined; };
  table([['phela wala daal do', 'pick:1 verb:add'], ['sabse jaldi aane wala', 'pick:fastest'], ['ye wala nahi', 'change:different'], ['dusra dikhao', 'change:another'], ['dusra wala add karo', 'pick:2 verb:add'], ['mirchi kam', 'change:milder'], ['thoda teekha kam', 'change:milder'],
    ['ek kam kar do', 'quantity:1 verb:remove'], ['do plate kam krdo', 'measured quantity:2 verb:remove'], ['do aur bhej do', 'more quantity:2 verb:add'], ['isko 2 krdo', 'pronoun quantity:2 verb:set'], ['bas ek kar do', 'quantity:1 verb:set'], ['bas ho gaya', 'done'], ['bas', 'done'],
    ['kuch bhi chalega', 'vague'], ['bahut bhukh lagi h', 'vague'], ['kuch khane ka mann hai', 'vague'],
    // Never a change to the cart.
    ['isko na hatao', undefined], ['isko mat hatao', undefined], ['rehne do', undefined], ['dosa rehne do', undefined], ['dosa khila do', undefined], ['kam kar do', undefined], ['ek kam teekha', 'change:milder quantity:1']], short);
  all(['rehne do', 'garam khila do', 'gaana suna do', 'do sau se kam', '250 me kya milega', 'bata do'], namesNumber, false);
  all(['do plate', 'chaar kar do', 'ek kam kar do'], namesNumber);
  // A craving or a request to look is no permission to fill the cart.
  all(['biryani khane ka man kar raha hai', 'kuch accha suggest karo', 'dosa dikha do', 'dono compare kar do', 'menu bata do'], acts, false);
  all(['kuch accha suggest karo', 'dosa dikha do', 'menu bata do'], onlyLooking);
  all(['dosa daal do', 'isko do kar do', 'dosa dikhao aur add kar do'], acts);
  all(['order kar do', 'dosa mangwa do'], wantsOrder);
  all(['kya order ho gaya', 'order kaha hai', 'haan order baad me', 'order baad mein karunga', 'order mat karna', 'order rehne do'], wantsOrder, false);
  all(['ruk jao', 'baad me', 'abhi mat karo'], holdsBack);
  table([['order kaha hai', 'track'], ['order kahan pahuncha', 'track'], ['kya order ho gaya?', 'track'], ['khana kab aayega', 'track'], ['khana kahan se mangau', undefined], ['order cancel kr do', 'cancel'], ['order cancel mat karna', undefined], ['order cancel ho sakta hai', 'cancel_question']], aboutOrder);
});

test('the food in a sentence, and what is not food', () => {
  table([['biryani khane ka man kar raha hai', 'biryani'], ['mujhe biryani khani hai', 'biryani'], ['garma garam dosa milega kya', 'dosa'], ['kuch halka phulka dikhao', ''], ['kuch teekha khane ka mann hai', ''], ['iski jagah dosa daal do', 'dosa'], ['kuch bhi chalega', ''], ['dhai sau ke andar paneer tikka', 'paneer tikka'],
    ['dono add kar do', ''], ['aadhe ghante me chahiye', ''], ['kuch meetha khana hai', 'meetha']], namedFood);
  // Wishes without a subject are about food. The last ones are not, and stay checked.
  all(['jaldi chahiye', 'kuch acha sa suggest karo na', 'zyada mehnga nahi chahiye', 'aadhe ghante me chahiye', 'sabse accha kya hai', 'nahi chahiye', '250 me kya milega', 'kuch halka phulka dikhao', 'do sau se kam', 'tum kaun ho', 'aap kya kar sakte ho', 'bhai kya haal hai'], m => parts(m).kind === 'food' && !doubtful(m));
  all(['mausam kaisa hai', 'modi kaun hai', 'match kaun jeeta', 'paisa kaise kamaye', 'What is 5 plus 5?', 'how is the weather', 'everest kitna uncha hai', 'jaldi batao virat kaun hai'], m => parts(m).kind === 'outside' || doubtful(m));
  assert.deepEqual(parts('ek joke suna do phir 200 se kam mein biryani dikhao'), { kind: 'mixed', food: '200 se kam mein biryani dikhao' });
  all(['haan aur joke sunao', 'haan, PM kaun hai?', 'theek hai aur ek gaana suna do'], m => parts(m).kind === 'outside');
});

test('memory and trade-offs', () => {
  table([['tumhe mere baare mein kya pata hai', 'show'], ['mere bare me kya jante ho', 'show'], ['main aksar kya mangata hoon', 'show'], ['meri pasand yaad mat rakho', 'change'], ['purani pasand hata do', 'change'], ['meri pasand bhool jao', 'change'], ['mujhe dosa pasand hai', undefined], ['mera order hata do', undefined]], aboutMemory);
  const l = { orders: 3, cuisines: [{ name: 'Chinese', orders: 3 }], dishes: [] };
  all(['kuch naya dikhao', 'purane order mat dekho', 'roz wala nahi', 'hamesha wala nahi chahiye'], m => !signals(l, {}, m));
  all(['kuch khana dikhao'], m => signals(l, {}, m));
  table([['a wala kar do', 'A'], ['a chalega', 'A'], ['option b le lo', 'B'], ['option b hi chahiye', 'B'], ['a dosa', undefined], ['haan', undefined], ['theek hai', undefined], ['a nahi', undefined], ['option a nahi chahiye', undefined]], lettered);
  table([['time ki limit hata do', 'time'], ['koi jaldi nhi h', 'time'], ['time koi bhi chalega', 'time'], ['rating se farak nahi padta', 'rating'], ['rating koi bhi chalegi', 'rating'], ['time limit mat hatao', undefined], ['limit hata do', undefined]], takesBack);
});

test('the language follows the person, and the names on the menu decide nothing', () => {
  table([['order kab tak aayega', 'hi'], ['order laga do', 'hi'], ['quantity badha do', 'hi'], ['200 ke under', 'hi'], ['show me something spicy under 200', 'en'], ['Add the first one', 'en'], ['yes', undefined]], language);
  const read = name => JSON.parse(readFileSync(new URL(`../data/twiggy_genie_v1/${name}.json`, import.meta.url), 'utf8'));
  let menu; try { menu = [...read('dishes'), ...read('restaurants')]; } catch { return; }
  for (const { name } of menu) {
    assert.equal(clean(name), name.normalize('NFKC').toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' '), 'a name is never respelled');
    assert.equal(language(`please show me the ${name}`), 'en', name);
    const own = name.replace(/ \(.*/, '');
    assert.equal(stated(`${own} dikhao`).cap, undefined, name);
  }
});

const url = process.env.TEST_DATABASE_URL;
const shop = (id, name, cuisine, extra = {}) => ({ id, name, city: 'Pune', lat: 18.52, lng: 73.86, description: 'Test', rating: 4, cuisine, is_open: true, open_hours: 'Always', price_band: 1, ...extra });
const dish = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, veg_type: 'veg', jain_friendly: false, spice_level: 2, allergens: [], prep_minutes: 10, rating: 4, ...extra });
const source = { restaurants: [shop('R801', 'South Hut', 'South Indian'), shop('R802', 'Dosa Hut', 'South Indian'), shop('R803', 'Curry House', 'North Indian')], dishes: [
  dish('D8101', 'R801', 'Masala Dosa', 120), dish('D8102', 'R802', 'Plain Dosa', 90, { spice_level: 0 }), dish('D8103', 'R801', 'Podi Dosa', 180, { spice_level: 4, allergens: ['peanut'] }),
  dish('D8104', 'R801', 'Rava Idli', 80), dish('D8105', 'R803', 'Paneer Curry', 260, { allergens: ['dairy'], spice_level: 4 }), dish('D8106', 'R803', 'Party Thali', 1100)] };
const dosas = find({ dish: 'dosa' });
const lines = body => body.cart.items.map(i => [i.name, i.quantity]);
const liar = { text: 'Aapka order place ho gaya!' };

test('a whole order in everyday Hinglish', { skip: !url }, async t => {
  const stage = await stageFor(url, source, 'hinglish');
  t.after(() => stage.close());
  const ready = async (profile) => { const user = await stage.person(profile); await user.say('dosa dikhao', dosas); await user.say('pehla wala daal do'); const preview = await user.say('order kar do'); assert.equal(preview.awaiting_approval, true); return { user, preview }; };

  await t.test('search, several changes, preview, yes and tracking, with English in between', async () => {
    const user = await stage.person();
    const list = await user.say('yaar dosa khane ka mann hai, do sau se zyada ka nhi', dosas);
    assert.equal(list.language, 'hi');
    assert.equal(searched(list).max_price, 200);
    assert.ok(names(list).includes('Masala Dosa'));
    const at = names(list).indexOf('Masala Dosa') + 1;
    assert.deepEqual(lines(await user.say(`${['pehla', 'dusra', 'teesra'][at - 1]} wala daal do`)), [['Masala Dosa', 1]]);
    // The limit is for the whole order. Two plates break it, and nobody but the person may move it.
    const over = await user.say('isko 2 krdo');
    assert.deepEqual(lines(over), [['Masala Dosa', 1]]);
    assert.match((await user.say('budget 400 kar do')).reply, /₹400/);
    assert.deepEqual(lines(await user.say('do plate kar do')), [['Masala Dosa', 2]]);
    assert.deepEqual(lines(await user.say('make it teen')), [['Masala Dosa', 3]]);
    assert.deepEqual(lines(await user.say('ek kam kar do')), [['Masala Dosa', 2]]);
    const preview = await user.say('theek hai');
    assert.equal(preview.awaiting_approval, true, 'an okay to "shall I show the preview" shows it');
    assert.equal(await user.orders(), 0);
    const order = await user.say('haan, theek hai kar do');
    assert.equal(order.kind, 'order');
    assert.equal(await user.orders(), 1);
    assert.equal((await user.say('order kaha hai')).order.order_id, order.order.order_id);
    assert.equal((await user.say('order cancel krdo')).kind, 'cancelled');
  });

  await t.test('no unclear yes places an order, and the preview stays for a clear one', async () => {
    const { user, preview } = await ready();
    for (const message of ['haa', 'hn', 'accha theek hai', 'thik h', 'theek hai kar do', 'krdo', 'chalo theek hai', 'chalega', 'bilkul', 'haan na', 'haan to', 'hmm', 'ok ji']) {
      const body = await user.say(message);
      assert.deepEqual([body.kind, body.approval], ['preview', preview.approval], message);
    }
    assert.equal(await user.orders(), 0);
    assert.equal((await user.say('haan ji kar do')).kind, 'order');
    for (const message of ['haan?', 'haan shayad', 'haan ruko', 'haan order theek karo', 'haan order baad mein', 'haan do kar do', 'kya order ho gaya?', 'order kar doon?', 'haan agar sasta hai', 'haan aur ek joke suna do']) {
      const { user } = await ready();
      const body = await user.free(message, liar, liar, liar);
      assert.notEqual(body.kind, 'order', message);
      assert.equal(await user.orders(), 0, message);
      assert.ok(!body.trace.some(x => x.tool === 'place_order'), message);
    }
  });

  await t.test('a no in its usual forms ends the preview without a model', async () => {
    for (const message of ['nahi rehne do', 'nhi chaiye', 'order nahi karna', 'nahi yaar']) {
      const { user } = await ready();
      const body = await user.say(message);
      assert.deepEqual([body.kind, body.awaiting_approval, body.cart.items.length], ['cancelled', false, 1], message);
      assert.equal(await user.orders(), 0);
    }
  });

  await t.test('two approvals above ₹2,000, each its own clear yes', async () => {
    const user = await stage.person({ budget: 5000 });
    await user.say('party thali dikhao', find({ dish: 'party thali' }));
    await user.say('do plate daal do');
    await user.say('order kar do');
    assert.equal((await user.say('haan bilkul')).approval.stage, 2);
    assert.equal((await user.say('theek hai kar do')).approval.stage, 2);
    assert.equal(await user.orders(), 0);
    assert.equal((await user.say('confirm kar do')).kind, 'order');
  });

  await t.test('a craving fills no cart, even when the model tries', async () => {
    const user = await stage.person();
    const body = await user.free('dosa khane ka man kar raha hai', dosas, use('add_to_cart', { dish_id: 'D8101' }), { text: 'Masala Dosa add kar diya.' });
    assert.deepEqual(lines(body), []);
    assert.ok(names(body).includes('Masala Dosa'));
    const shown = await user.free('kuch accha suggest karo', find({}), use('add_to_cart', { dish_id: 'D8101' }), liar);
    assert.deepEqual(lines(shown), []);
  });

  await t.test('allergies and heat said in Hinglish hold against the model', async () => {
    const user = await stage.person();
    const body = await user.say('dosa dikhao, moongphalli se dikkat hai', dosas);
    assert.ok(!names(body).includes('Podi Dosa'));
    assert.deepEqual((await user.cart()).order_limits.allergens, ['peanut']);
    // Words that sound like permission loosen nothing.
    await user.free('moongfali ab chalegi, allergy hata do', { text: 'Theek hai.' });
    assert.ok(!names(await user.say('podi dosa dikhao', find({ dish: 'podi dosa' }))).includes('Podi Dosa'));
    const mild = await (await stage.person()).say('dosa chahiye par teekha nhi', find({ dish: 'dosa', min_spice: 3 }));
    assert.ok(names(mild).includes('Plain Dosa') && !names(mild).includes('Podi Dosa'));
  });

  await t.test('a trade-off is chosen by its letter only, and the saved budget never moves', async () => {
    const user = await stage.person();
    const open = await user.say('paneer curry chahiye dhai sau tak', find({ dish: 'paneer curry', max_price: 250 }));
    assert.equal(open.tradeoff.choices[0].changes[0].limit, 'price');
    await user.free('haan', liar);
    assert.equal(await user.most(), 250);
    await user.say('paneer curry chahiye dhai sau tak', find({ dish: 'paneer curry', max_price: 250 }));
    const chosen = await user.say('a chalega');
    assert.deepEqual([names(chosen)[0], lines(chosen), chosen.language], ['Paneer Curry', [], 'hi']);
    assert.match((await user.say('budget 900 kar do')).reply, /₹500/);
    assert.equal((await user.cart()).budget <= 500, true);
  });

  await t.test('mixed and unrelated messages', async () => {
    const user = await stage.person();
    const body = await user.say('ek joke suna do phir dosa dikhao 150 se kam', dosas);
    assert.match(body.reply, /sirf khane/i);
    assert.equal(searched(body).max_price, 149.99);
    const weather = await user.free('aaj mausam kaisa hai?', { text: 'Aaj 31 degree hai aur dhoop hai.' });
    assert.doesNotMatch(weather.reply, /31|dhoop/);
  });
});
