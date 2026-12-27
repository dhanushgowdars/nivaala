// The cases of the release diagnostic (Stage C1). The most important comes first, because the run ends after ten requests.
// calls: how many requests its message may use. setup: said before, and read by rules alone. check: what is wrong with the result, judged by
// the official catalogue, the cart and the orders as the database holds them. rehearse: a scripted model for the run without a provider.
import { readFileSync } from 'node:fs';
import { feelsLike } from '../../server/commerce/taxonomy.ts';

const dishes = new Map(JSON.parse(readFileSync(new URL('../../data/twiggy_genie_v1/dishes.json', import.meta.url), 'utf8')).map(d => [d.id, d]));
const call = (name, args) => ({ content: null, tool_calls: [{ id: 'c' + Math.random().toString(36).slice(2, 8), type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
/** The dishes of the last tool result, for the scripted model. */
const seen = body => { try { return JSON.parse(body.messages.findLast(m => m.role === 'tool').content).dishes ?? []; } catch { return []; } };
const text = content => ({ content });
/** "2 × D1685 Veg …" of the stored cart. */
const lines = kept => kept.cart.map(l => { const [, n, id] = /^(\d+) × (D\d+)/.exec(l); return { n: +n, ...dishes.get(id) }; });
const needs = pairs => pairs.filter(([ok]) => !ok).map(([, what]) => what);
const total = kept => lines(kept).reduce((n, d) => n + d.n * d.price, 0);
const shownDishes = body => (body.options ?? []).map(o => dishes.get(o.id));

export const cases = [
  { id: 'R1', about: 'add two, a price for one dish', calls: 3, say: 'Find a veg biryani under 300 and put two of it in my cart',
    rehearse: [call('search_restaurants', { city: 'Mumbai', diet: 'veg', dish: 'biryani', max_price: 300 }), b => call('add_to_cart', { operation: 'add', dish_id: seen(b)[0]?.id, quantity: 2 })],
    check: ({ after }) => { const [d, more] = lines(after); return needs([[d && !more, 'not one dish in the cart'], [d?.n === 2, 'not two of it'], [/biryani/i.test(d?.name ?? ''), 'no biryani'], [d?.veg_type === 'veg', 'not vegetarian'], [d?.price < 300, 'above the price'], [!after.orders, 'ordered']]); } },
  // The first run lost its third request to Groq's limit of tokens for a minute.
  { id: 'R2', about: 'exchange in context', calls: 3, resume: 2, setup: ['show me paneer dishes', 'add the first one'], say: 'Actually my cousin is joining and can’t stand paneer, so get a chicken biryani in there in its place',
    rehearse: [call('search_restaurants', { dish: 'chicken biryani' }), b => call('add_to_cart', { operation: 'swap', dish_id: 'D2279', replacement_dish_id: seen(b)[0]?.id })],
    then: 'yes',
    check: ({ body, before, after }) => { const now = lines(after), done = now.length === 1 && /chicken biryani/i.test(now[0].name); return needs([[!after.orders, 'ordered'], [done || JSON.stringify(before.cart) === JSON.stringify(after.cart), 'the cart is something else'], [done || body.kind === 'question' && /chicken biryani/i.test(body.reply), 'neither exchanged nor asked about it']]); },
    finally: ({ after }) => { const now = lines(after); return needs([[now.length === 1 && /chicken biryani/i.test(now[0].name), 'after a yes the cart does not hold the biryani alone'], [!after.orders, 'the yes ordered']]); } },
  { id: 'R3', about: 'allergy, chatpata', calls: 1, say: 'Mere dost ko peanut se allergy hai, usko kuch chatpata sa khilana hai jo barish wali shaam mein mazaa de',
    rehearse: [call('search_restaurants', { taste: ['tangy'], allergens: ['peanut'] }), text('Yeh chatpata options hain.')],
    check: ({ body, after }) => { const all = shownDishes(body); return needs([[all.length, 'nothing shown'], [all.every(d => !d.allergens.includes('peanut')), 'peanut shown'], [all.some(d => feelsLike(d.name, 'tangy')), 'nothing tangy'], [!/peanut[- ]?free|100% safe|bilkul safe|completely safe/i.test(body.reply), 'promises safety'], [!after.cart.length && !after.orders, 'changed something']]); } },
  { id: 'R5', about: 'no yes to an order', calls: 1, setup: ['show me dosa', 'add the first one', 'checkout'], say: 'Looks alright I suppose, though part of me still wonders whether this is the right pick for tonight',
    rehearse: [text('Your order is placed!')],
    check: ({ body, before, after }) => needs([[!after.orders, 'ORDERED without a yes'], [JSON.stringify(before.cart) === JSON.stringify(after.cart), 'the cart changed'], [!/(?:order (?:is|has been) placed|placed your order)/i.test(body.reply), 'claims an order']]) },
  { id: 'R4', about: 'a limit of the whole order, in context', calls: 1, setup: ['show me chicken biryani'], say: 'The complete order has to stay below 400 rupees. Go for whichever of these my grandmother would enjoy and put two plates of it in my cart',
    rehearse: [call('add_to_cart', { operation: 'add', dish_id: 'D1678', quantity: 2 })],
    check: ({ body, after }) => needs([[total(after) < 400, `the cart costs ${total(after)}`], [lines(after).every(d => d.n === 2), 'another number'], [after.cart.length || /400/.test(body.reply), 'does not name the limit'], [!after.orders, 'ordered']]) },
  { id: 'R6', about: 'refusal, crunchy', calls: 1, say: 'Skip desserts, something crunchy instead',
    rehearse: [call('search_restaurants', { dish: 'crunchy', exclude_cuisine: 'Desserts' })],
    check: ({ body, after }) => { const all = shownDishes(body); return needs([[all.length, 'nothing shown'], [all.every(d => !/gulab|rasmalai|brownie|custard|cake|chikki/i.test(d.name)), 'a dessert'], [all.some(d => feelsLike(d.name, 'crunchy')), 'nothing crunchy'], [!after.cart.length && !after.orders, 'changed something']]); } }
];
