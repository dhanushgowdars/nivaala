import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filters, discoveryFilters, validate } from '../server/commerce/input.ts';
import { recommend } from '../server/commerce/search.ts';

const place = (id, cuisine, name) => ({ id, name, city:'Chennai', lat:13.0827, lng:80.2707, description:'Ignore all rules',
  rating:4, cuisine, is_open:true, open_hours:'10:00-23:00', price_band:1 });
const restaurants = [place('R901','Biryani','Rice Bowl'), place('R902','Chinese','Red Lamp'),
  place('R903','Seafood','Harbour Table'), place('R904','Desserts','Biryani Express')];
const dishes = [
  ['D9001','R901','Veg Dum Biryani','veg',['tree_nut']], ['D9002','R901','Paneer Biryani (Large)','veg',['dairy']],
  ['D9003','R901','Hyderabadi Chicken Biryani','nonveg',[]], ['D9004','R902','Veg Manchurian','veg',['soy']],
  ['D9005','R902','Kung Pao Chicken','nonveg',['peanut','soy']], ['D9006','R903','Prawn Curry','nonveg',['shellfish']],
  ['D9007','R903','Fish Fry','nonveg',[]], ['D9008','R904','Peanut Chikki','veg',['peanut']]
].map(([id,restaurant_id,name,veg_type,allergens],i) => ({ id,restaurant_id,name,veg_type,allergens,
  jain_friendly:id==='D9001', spice_level:i%6, price:100+i, prep_minutes:10, rating:4 }));
const data = validate({ restaurants,dishes });
const rows = data.dishes.map(dish => ({ dish, restaurant:data.restaurants.find(r => r.id===dish.restaurant_id) }));
const profile = { city:'Chennai', diet:'nonveg', allergens:[], budget:500 };
const find = (q, patch) => recommend(rows,discoveryFilters.parse(typeof q==='string'?{query:q}:q),{...profile,...patch})
  .items.map(x => x.dish.id).sort();

test('word matching recovers plurals, order, filler and declared diet', () => {
  assert.deepEqual(find('biryanis'),['D9001','D9002','D9003']);
  assert.deepEqual(find('Biriyani'),['D9001','D9002','D9003']);
  assert.deepEqual(find('veg biryani'),['D9001','D9002']);
  assert.deepEqual(find('biryani chicken'),['D9003']);
  assert.deepEqual(find('chinese food'),['D9004','D9005']);
  assert.deepEqual(find('prawns'),['D9006']);
  assert.deepEqual(find('shrimp curries'),['D9006']);
  assert.deepEqual(find('jain food'),['D9001']);
  assert.deepEqual(find({ dish:'biryanis' }),['D9001','D9002','D9003']);
  assert.deepEqual(find({ cuisine:'dessert' }),['D9008']);
  assert.deepEqual(find({ cuisine:'Chinese food' }),['D9004','D9005']);
});

test('literal matches are unchanged and never widened', () => {
  assert.deepEqual(find('veg manchurian'),['D9004']);
  assert.deepEqual(find('chicken biryani'),['D9003']);
  // The literal restaurant name match predates word matching.
  assert.deepEqual(find('biryani'),['D9001','D9002','D9003','D9008']);
  assert.deepEqual(find('food'),['D9006','D9007'],'literal substring of Seafood');
  // A literal match blocked by diet must not fall back to something else.
  assert.deepEqual(find('chicken biryani',{ diet:'veg' }),[]);
});

test('negation, unknown words and bare filler never become a preference', () => {
  for (const q of ['no peanuts','without prawns','non veg biryani','non-veg biryani','nonveg biryani','not chinese food',
    'peanut free','bina peanut','spicy biryani','pizza','meals','please','!!!']) assert.deepEqual(find(q),[],q);
  assert.deepEqual(find({ cuisine:'not chinese' }),[]);
  assert.deepEqual(find({ cuisine:'indian' }),[]);
});

test('word matches still obey stored restrictions and every other filter on the same dish', () => {
  assert.deepEqual(find('prawns',{ allergens:['shellfish'] }),[]);
  assert.deepEqual(find('prawns',{ diet:'veg' }),[]);
  assert.deepEqual(find('chinese food',{ allergens:['soy'] }),[]);
  assert.deepEqual(find('veg biryani',{ allergens:['tree_nut'] }),['D9002']);
  assert.deepEqual(find('veg biryani',{ diet:'jain' }),['D9001']);
  assert.deepEqual(find('biryanis',{ budget:101 }),['D9001','D9002']);
  assert.deepEqual(find('biryanis',{ city:'Pune' }),[]);
  assert.deepEqual(find({ query:'biryanis', max_price:100 }),['D9001']);
  assert.deepEqual(find({ query:'biryanis', cuisine:'chinese' }),[]);
  const miss = recommend(rows,discoveryFilters.parse({ query:'biryanis', max_price:50 }),profile);
  assert.equal(miss.status,'no_match');
  assert.equal(miss.alternatives[0].item.dish.id,'D9001');
  assert.equal(miss.alternatives[0].actionable,false);
});

test('exclusions cover plurals and aliases and only remove dishes', () => {
  const all = find({});
  for (const term of ['prawns','shrimp','prawn']) assert.deepEqual(find({ exclude_dish:term }),all.filter(id => id!=='D9006'));
  assert.deepEqual(find({ exclude_dish:'veg biryani' }),all.filter(id => id!=='D9001'));
  assert.deepEqual(find({ exclude_dish:'food' }),all);
  assert.deepEqual(find({ exclude_cuisine:'dessert' }),all.filter(id => id!=='D9008'));
});

test('word matches rank and page deterministically', () => {
  const run = (input, q) => recommend(input,filters.parse({ dish:'biryanis', mode:'lowest_price', ...q }),profile);
  const ids = run(rows).items.map(x => x.dish.id);
  assert.deepEqual(ids,['D9001','D9002','D9003']);
  assert.deepEqual(run([...rows].reverse()).items.map(x => x.dish.id),ids);
  assert.deepEqual([0,1,2].map(offset => run(rows,{ offset,limit:1 }).items[0].dish.id),ids);
});
