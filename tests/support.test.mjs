import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heard, supported } from '../server/genie/support.ts';
import { none } from '../server/genie/restrictions.ts';
import { namedFood } from '../server/genie/understand.ts';

const state = (extra = {}) => ({ restrictions: none(), dishes: [], ...extra });
const after = (args, message, extra) => { const s = state(extra); s.wishes = heard(s.wishes, message); return supported(args, s, message); };

test('a number limits a search only when the person said it', () => {
  const guess = { max_price: 250, max_eta_minutes: 45, min_rating: 3 };
  for (const message of ['get me a light jain lunch', 'chicken biryani for two', 'dinner for 4 people', 'order 10 dosas', 'something nice for my 3 kids', 'I have 20 minutes of work left, show me dosas', 'kuch accha dikhao', ''])
    assert.deepEqual(after(guess, message).args, {}, message);
  for (const [message, args] of [['dosa under 250', { max_price: 250 }], ['around ₹250 please', { max_price: 250 }], ['something for two hundred fifty', { max_price: 250 }], ['dhai sau tak ka khana', { max_price: 250 }],
    ['1,200 rupees of food', { max_price: 1200 }], ['in 45 minutes', { max_eta_minutes: 45 }], ['30 minute mein chahiye', { max_eta_minutes: 30 }], ['aadhe ghante ke andar', { max_eta_minutes: 30 }], ['within half an hour', { max_eta_minutes: 30 }],
    ['within an hour', { max_eta_minutes: 60 }], ['at least 4 stars', { min_rating: 4 }], ['4+ rating wala', { min_rating: 4 }]])
    assert.deepEqual(after(args, message).args, args, message);
  assert.deepEqual(after({ max_eta_minutes: 45 }, 'it took more than 45 minutes last time').args, {});
  assert.deepEqual(after({ max_price: 45 }, 'in 45 minutes').args, {}, 'a time is not an amount');
});

test('time and rating limits are read, kept, changed and dropped by the person alone', () => {
  for (const [message, minutes] of [['that arrives in 30 minutes', 30], ['deliver it to me in 25 min', 25], ['within thirty five minutes', 35], ['30 minute ke andar', 30], ['not more than 40 minutes', 40], ['under an hour', 60],
    ['I will be home in 40 minutes', undefined], ['I have been waiting 30 minutes', undefined], ['after 30 minutes', undefined], ['more than 30 minutes is fine', undefined], ['30 minutes ago', undefined], ['no time', undefined]])
    assert.equal(heard(undefined, message)?.minutes, minutes, message);
  assert.equal(heard({ minutes: 20 }, 'show me dosas').minutes, 20);
  assert.equal(heard({ minutes: 20 }, 'up to 50 minutes is fine').minutes, 50);
  for (const message of ['no rush', 'koi jaldi nahi', 'time doesn’t matter', 'it doesn’t matter how long']) assert.equal(heard({ minutes: 20 }, message)?.minutes, undefined, message);
  assert.deepEqual(heard({ minutes: 20 }, 'rated above 4'), { minutes: 20, rating: 4 });
  // The model can neither loosen nor tighten a number the person gave.
  for (const guess of [10, 90]) assert.equal(supported({ max_eta_minutes: guess }, state({ wishes: { minutes: 20 } }), 'dosas').args.max_eta_minutes, 20);
});

test('comparing with the list, tastes and ideas', () => {
  const list = { dishes: [{ id: 'D1', price: 200, minutes: 30 }], shown: ['D1'] };
  assert.deepEqual(supported({ max_price: 199 }, state(list), 'anything cheaper but filling').args, { max_price: 199, mode: 'lowest_price' });
  assert.deepEqual(supported({ max_price: 500 }, state(list), 'anything cheaper but filling').args, { mode: 'lowest_price' });
  assert.deepEqual(supported({ max_eta_minutes: 25 }, state(list), 'anything faster').args, { max_eta_minutes: 25, mode: 'fastest' });
  for (const [message, mode] of [['a quick bite', 'fastest'], ['jaldi kuch bhejo', 'fastest'], ['affordable lunch', 'lowest_price'], ['top rated dosa', 'highest_rated'], ['quick and cheap', undefined], ['fast food', undefined], ['koi jaldi nahi', undefined], ['not in a hurry', undefined]])
    assert.equal(supported({}, state(), message).args.mode, mode, message);
  // Until P7.3E the model's own order won here, so a quick bite could start with a slow dish.
  assert.equal(supported({ mode: 'highest_rated' }, state(), 'a quick bite').args.mode, 'fastest', 'what the person said decides');
  assert.equal(supported({ mode: 'highest_rated' }, state(), 'quick and well rated').args.mode, 'highest_rated', 'two wishes, so the model may weigh them');
  const idea = supported({ cuisine: 'Healthy', max_spice: 2 }, state(), 'a light lunch');
  assert.deepEqual([idea.args, idea.prefer, idea.dropped], [{}, { cuisine: 'Healthy', max_spice: 2 }, ['cuisine', 'max_spice']]);
  for (const [message, cuisine] of [['chinese food', 'Chinese'], ['something sweet', 'Desserts'], ['kuch meetha', 'Desserts'], ['biryanis', 'Biryani'], ['south indian breakfast', 'South Indian']]) assert.equal(supported({ cuisine }, state(), message).args.cuisine, cuisine, message);
  assert.equal(supported({ cuisine: 'Chinese' }, state({ query: { name: 'x', args: { cuisine: 'Chinese' }, subject: '' } }), 'under 200').args.cuisine, 'Chinese', 'kept from the search before');
  assert.deepEqual(supported({ cuisine: 'Chinese', dish: 'noodles' }, state(), 'noodles').prefer, {}, 'a named dish needs no cuisine');
  // Extra care about food is never taken away.
  assert.deepEqual(supported({ allergens: ['gluten'], diet: 'veg' }, state(), 'I have celiac disease').args, { allergens: ['gluten'], diet: 'veg' });
});

test('the food a message names, apart from its limits', () => {
  for (const [message, food] of [['egg fried rice please', 'egg fried rice'], ['egg fried rice under 300', 'egg fried rice'], ['Egg fried rice, I am allergic to egg', 'egg fried rice'], ['quick egg fried rice within 30 minutes', 'egg fried rice'],
    ['order 10 paneer biryanis for the office', 'paneer biryanis'], ['chicken biryani for two', 'chicken biryani'], ['mujhe prawn curry chahiye', 'prawn curry'], ['something nice', ''], ['a light jain lunch', ''], ['a vegetarian dinner without dairy under 350', ''], ['veg food', ''], ['veg biryani', 'veg biryani'], ['no egg fried rice please', ''],
    ['one egg fried rice for me', 'egg fried rice'], ['looking for egg fried rice', 'egg fried rice'], ['dosa, idli', ''], ['can you order something under 500', ''], ['write a python function that reverses a list', '']]) assert.equal(namedFood(message), food, message);
});
