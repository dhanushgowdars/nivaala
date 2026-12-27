import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avoided } from '../server/genie/allergies.ts';
import { romanized } from '../server/genie/script.ts';

test('an allergy to "things with" a food is an allergy to that food, however the word for things is written (E-01)', () => {
  const read = m => { const a = avoided(romanized(m)); return [a.allergens.join(), a.untracked.join()]; };
  for (const [allergen, ...said] of [
    ['dairy', 'मुझे दूध वाली चीज़ों से एलर्जी है', 'मुझे दूध वाली चीजों से एलर्जी है', 'दूध से बनी चीज़ों से मुझे एलर्जी है', 'दूध की चीज़ों से एलर्जी है', 'दूध वाले पदार्थों से एलर्जी है', 'दूध वाली चीज़ें मत देना', 'doodh wali chizon se allergy hai', 'doodh wale products se dikkat hai', 'दूध से एलर्जी है'],
    ['egg', 'मुझे अंडे वाली चीज़ों से एलर्जी है', 'अंडे वाली चीज़ें मत दिखाओ'], ['peanut', 'मूंगफली वाली चीज़ों से एलर्जी है'], ['soy', 'सोया वाले खाने से एलर्जी है'], ['gluten', 'gluten wali cheezon se allergy hai']
  ]) for (const m of said) assert.deepEqual(read(m), [allergen, ''], m);
  assert.deepEqual(read('मछली और झींगा वाली चीज़ों से एलर्जी है'), ['shellfish', 'machli'], 'fish is on no menu, and that is said');
  for (const m of ['मुझे दूध से एलर्जी नहीं है', 'मुझे अंडे वाली चीज़ें पसंद हैं', 'doodh wali cheezon se allergy nahi hai', 'mujhe egg wali cheez chahiye', 'दूध वाली चीज़ दिखाओ']) assert.deepEqual(read(m), ['', ''], m);
});
