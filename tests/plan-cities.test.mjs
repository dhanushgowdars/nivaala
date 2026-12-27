// Compared plans on the official catalogue in all six cities (8G): every price, limit and restriction is checked against the catalogue
// itself. No model step is given, so any model call fails it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
// The official dataset is not in the repository, so a fresh clone has none.
const here = existsSync(new URL('../data/twiggy_genie_v1/dishes.json', import.meta.url));
const file = name => JSON.parse(readFileSync(new URL(`../data/twiggy_genie_v1/${name}.json`, import.meta.url)));
const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

test('plans on the whole catalogue keep every limit in every city', { skip: !url || !here }, async t => {
  const restaurants = file('restaurants'), dishes = file('dishes'), stage = await stageFor(url, { restaurants, dishes }, 'plancity');
  t.after(() => stage.close());
  const byId = new Map(dishes.map(d => [d.id, d])), kitchen = new Map(restaurants.map(r => [r.id, r]));
  let several = 0;
  for (const city of cities) for (const profile of [{ city }, { city, diet: 'veg', allergens: ['peanut'] }]) {
    const user = await stage.person({ budget: 900, ...profile });
    for (const message of ['dinner for two with dessert', 'biryani and masala dosa from different restaurants']) {
      const body = await user.say(message);
      assert.deepEqual((await user.cart()).items, [], message);
      for (const plan of body.plans?.options ?? []) {
        let total = 0;
        for (const part of plan.parts) {
          assert.equal(kitchen.get(part.restaurant_id).city, city);
          for (const item of part.items) {
            const real = byId.get(item.id);
            assert.deepEqual([real.restaurant_id, real.price], [part.restaurant_id, item.price], item.name);
            if (profile.diet) assert.ok(real.veg_type === 'veg' && !real.allergens.includes('peanut'), item.name);
            total += item.price * item.quantity;
          }
        }
        assert.equal(+total.toFixed(2), plan.total);
        assert.ok(plan.total <= 900, `${city} ${message}: ${plan.total}`);
        if (plan.parts.length > 1) several++;
      }
    }
  }
  t.diagnostic(`plans of several kitchens: ${several}`);
  assert.ok(several, 'some city needs more than one kitchen');
});
