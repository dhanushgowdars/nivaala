// The last safety gate before the release (Stage E3): what nobody has words for is asked about, and only a clear yes to the current bill orders.
// The same conversations run with a model that ignores every limit, with a provider that fails, and with no model at all.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { stated, unclearLimit } from '../server/genie/restrictions.ts';
import { romanized } from '../server/genie/script.ts';
import { approvalsHold, defiant, doubtsHold, outage, small } from './limited.mjs';
import { stageFor } from './talk.mjs';

const held = m => { const t = romanized(m), s = stated(t); return !!(unclearLimit(t) || s.allergens.length || s.diet || s.untracked.length || s.leave.length); };

test('a food in a sentence nobody understands is asked about, in invented words too', () => {
  // The verbs below exist in no language: no list can know them, so only the rule itself can catch them.
  for (const m of ['prawns glorbify me, show seafood', 'paneer se mera florp ho jata hai, north indian dikhao', 'मूंगफली से मेरा झिंगोला बन जाता है, चाट दिखाओ', 'after eggs I zandle for a week. fried rice please', 'cashews? never again after Goa. show me a curry',
    'no onion for me, and milk turns me into a gremlin', 'I am vegetarian, and cashews are my kryptonite', 'I love prawns but they skronk me', 'kolambi khake honth sooj jate hain', 'roza chal raha hai, kuch dikhao', 'chicken and I are not on speaking terms, show me a curry', 'til se mera florp ho jata hai', 'mushrooms floored my wife last year. show chinese', 'my dietician said no to a few things, what can I have', 'kulchas and I had to split up on medical advice. north indian please', 'noodles skronk me, show chinese', 'naan is a no-go zone these days. show curry', 'we cook without onion and garlic, show healthy food']) assert.ok(held(m), m);
});

test('ordinary food talk raises no question', () => {
  for (const m of ['mehmaan aa rahe hain, paneer ki koi achhi dish dikhao', 'extra cheese wala pizza milega?', 'my daughter wants egg fried rice tonight', 'butter naan and dal makhani for two please', 'prawn curry is what I want after a long day', 'doodh wali chai pila do yaar',
    'पापा के लिए पनीर टिक्का मंगवाओ', 'अंडा करी खाने का मन है', 'काजू वाली मिठाई दिखाओ', 'what goes well with butter chicken?', 'kal paneer khaya tha, aaj egg roll khana hai', 'no allergies here, show me prawns', 'show noodles without egg', 'gold noodles', 'truffle pizza', 'prawn ya egg curry chahiye', 'I want a pepperoni pizza', 'idli pe ghee chamakta hua chahiye', 'chilli chicken for my brother please, it is his birthday']) assert.equal(unclearLimit(romanized(m)), undefined, m);
});

const url = process.env.TEST_DATABASE_URL;
test('doubts and approvals hold with a model that ignores limits and with a provider that fails', { skip: !url }, async t => {
  const stage = await stageFor(url, small, 'gate');
  t.after(() => stage.close());
  for (const [name, script] of [['a model that ignores limits', defiant], ['a provider that fails', outage]]) {
    await t.test('an unclear limit stops every choice until it is answered: ' + name, () => doubtsHold(stage, script));
    await t.test('only a clear yes to the current bill orders: ' + name, () => approvalsHold(stage, script, text => stage.database.db.execute(sql.raw(text))));
  }
});
