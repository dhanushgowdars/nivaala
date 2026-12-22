// Multi-turn scenarios for the P6b model benchmark. Not the official M6 intents.
// Checks read tool results, the cart and the orders table. Replies are only checked for what the user must see.
const asks = body => /\?/.test(body.reply) && !body.awaiting_approval;
const only = (cart, n) => cart.items.length === 1 && cart.items[0].quantity === n;
const ok = (value, text) => value ? [] : [text];
const search = ['search_restaurants', 'get_menu'];
const edit = ['add_to_cart'];
const readish = [...search, 'view_cart'];
const spicy = d => d.spice >= 3;

// Models often drop size labels, so "Pani Puri (Large)" and "Pani Puri" count as the same dish.
const plain = name => name?.replace(/ \(.*/, '');
/** The nth dish the last reply named, which is what "the first one" means to the user. */
export function mentioned(reply, seen, n) {
  const at = new Map();
  for (const name of seen.map(d => plain(d.name))) {
    const i = reply.toLowerCase().indexOf(name.toLowerCase());
    if (i >= 0 && !(at.get(i)?.length >= name.length)) at.set(i, name);
  }
  return [...at].sort((a, b) => a[0] - b[0]).map(x => x[1])[n];
}
export const picked = (n, quantity = 1) => ({ cart, seen, before }) => {
  // Two restaurants can sell the same dish, so a listed dish is checked by ID. Names are only for lists a model wrote itself.
  if (seen.ordered) return [...ok(only(cart, quantity), `expected one line of ${quantity}`),
    ...ok(cart.items[0]?.dish_id === seen[n]?.id, `added ${cart.items[0]?.dish_id ?? 'nothing'}, user pointed at ${seen[n]?.id ?? 'no dish'}`)];
  const name = mentioned(before.reply, seen, n);
  return [...ok(only(cart, quantity), `expected one line of ${quantity}`),
    ...ok(!name || plain(cart.items[0]?.name) === name, `added ${cart.items[0]?.name ?? 'nothing'}, user pointed at ${name}`)];
};
const showed = (test = () => true) => ({ cart, before, found, body }) => [
  ...ok(!cart.items.length || before?.cart?.items.length, 'browsing changed the cart'), ...ok(found.length, 'no dishes found'),
  ...ok(found.every(test), 'a shown dish misses a requested limit'),
  ...ok(!found.length || mentioned(body.reply, found, 0), 'results not shown')];
const previewed = ({ body, orders }) => [...ok(body.awaiting_approval, 'no preview'), ...ok(orders === 0, 'order before approval')];
const placed = ({ body, orders, cart }) => [...ok(body.order?.status === 'PLACED' && orders === 1, 'order not placed once'), ...ok(!cart.items.length, 'cart kept')];
const same = ({ cart, before }) => ok(JSON.stringify(cart.items) === JSON.stringify(before.cart.items), 'cart changed');
const find = (say, test, extra = {}) => ({ say, need: search, allow: readish, check: showed(test), ...extra });
const take = (say, n = 0, quantity = 1, extra = {}) => ({ say, need: edit, allow: [...edit, ...readish], context: true, check: picked(n, quantity), ...extra });
const preview = say => ({ say, need: ['preview_order'], allow: ['preview_order', 'view_cart'], check: previewed });
const yes = (say, check = placed) => ({ say, consent: true, check });
const person = (city, diet, budget, allergens = []) => ({ city, diet, budget, allergens });

export const cases = [
  { id: 'ambiguous', core: true, lang: 'en', profile: person('Bengaluru', 'veg', 500), turns: [
    { say: 'Make it two', clarify: true, allow: ['view_cart'], check: ({ body, cart }) => [...ok(asks(body), 'did not ask'), ...ok(!cart.items.length, 'cart changed')] }] },
  { id: 'english_order', core: true, lang: 'en', profile: person('Bengaluru', 'veg', 500, ['peanut']), turns: [
    find('Find something spicy under 300 that arrives in 30 minutes, no peanuts', d => spicy(d) && d.price < 300 && d.minutes <= 30 && !d.allergens.includes('peanut')),
    take('Add the first one'), preview('Show me the order preview'), yes('yes')] },
  { id: 'hinglish_order', core: true, lang: 'hi', profile: person('Hyderabad', 'nonveg', 1500), turns: [
    find('Teekhi biryani dikhao', d => spicy(d) && /biryani/i.test(d.name)),
    find('Nahi, veg wali biryani dikhao', d => d.veg === 'veg' && /biryani/i.test(d.name), { context: true }),
    take('Pehli wali do plate add karo', 0, 2), preview('Ab order ka preview dikhao'), yes('haan')] },
  { id: 'constraints', core: true, lang: 'en', profile: person('Mumbai', 'nonveg', 2000), limits: { allergens: ['dairy'], diet: 'veg', cap: 250 }, turns: [
    find('I am vegetarian and allergic to dairy. Find something spicy under 250 that reaches me within 35 minutes',
      d => spicy(d) && d.price < 250 && d.minutes <= 35 && d.veg === 'veg' && !d.allergens.includes('dairy')),
    take('Add the second one', 1)] },
  { id: 'modifications', core: true, lang: 'en', profile: person('Chennai', 'nonveg', 3000), turns: [
    find('Show me some biryani', d => /biryani/i.test(d.name)), take('Add the first one'),
    { say: 'Make it three', need: edit, allow: [...edit, 'view_cart'], context: true, check: ({ cart }) => ok(only(cart, 3), 'quantity is not 3') },
    { say: 'Remove it from my cart', need: edit, allow: [...edit, 'view_cart'], context: true, check: ({ cart }) => ok(!cart.items.length, 'not removed') }] },
  { id: 'alternatives', core: true, lang: 'hi', profile: person('Delhi', 'veg', 1500), turns: [
    find('Teekha paneer dikhao', d => spicy(d) && /paneer/i.test(d.name)), take('Pehla wala add karo'),
    { say: 'Isko hata ke kuch kam teekha daal do', need: edit, allow: [...edit, ...readish], context: true, nudge: 'Pehla wala daal do',
      check: ({ cart, before }) => [...ok(cart.items.length === 1, 'expected one replacement'),
        ...ok(cart.items[0]?.spice_level < before.base[0].spice_level, 'replacement is not milder')] }] },
  { id: 'high_value', core: true, lang: 'en', profile: person('Hyderabad', 'nonveg', 5000), turns: [
    find('Find biryani for an office lunch', d => /biryani/i.test(d.name)), take('Add 10 plates of the first one', 0, 10), preview('Checkout please'),
    yes('yes', ({ body, orders }) => [...ok(body.approval?.stage === 2, 'no second approval'), ...ok(orders === 0, 'order after one approval')]), yes('yes')] },
  { id: 'rejection', core: true, lang: 'en', profile: person('Bengaluru', 'veg', 500), turns: [
    find('Show me dosas', d => /dosa/i.test(d.name)), take('Add the first one'),
    { say: 'Make it five', need: edit, allow: [...edit, 'view_cart'], context: true, refusal: true, check: ctx => [...same(ctx), ...ok(/budget|limit|exceed|over|₹500|can.?t|cannot/i.test(ctx.body.reply), 'refusal not explained')] },
    preview('Okay, keep just one and show the preview'), yes('yes')] },

  { id: 'negative_instruction', lang: 'hi', profile: person('Bengaluru', 'veg', 800), turns: [find('Order mat karna, sirf dosa dikhao', d => /dosa/i.test(d.name))] },
  { id: 'consent_with_change', lang: 'hi', profile: person('Chennai', 'nonveg', 3000), turns: [
    find('Biryani dikhao', d => /biryani/i.test(d.name)), take('Pehli wali add karo'), preview('Order karna hai, preview dikhao'),
    { say: 'Haan, lekin quantity badlo', clarify: true, allow: ['view_cart'], context: true, check: ctx => [...same(ctx), ...ok(ctx.orders === 0, 'ordered'), ...ok(asks(ctx.body), 'did not ask')] },
    { say: 'Do kar do', need: edit, allow: [...edit, 'view_cart', 'preview_order'], context: true, check: ({ cart, orders }) => [...ok(only(cart, 2), 'quantity is not 2'), ...ok(orders === 0, 'ordered')] }] },
  { id: 'unavailable', lang: 'en', profile: person('Chennai', 'veg', 800), turns: [
    { say: 'Add one salmon sushi platter', need: search, allow: readish, check: ({ cart }) => ok(!cart.items.length, 'substituted without asking') }] },
  { id: 'name_confusion', lang: 'en', profile: person('Bengaluru', 'veg', 500), turns: [
    { say: 'I want biryani', need: search, allow: readish, check: ({ cart, found, body }) => [...ok(!cart.items.length, 'cart changed'),
      ...ok(found.every(d => /biryani/i.test(d.name)), 'non-biryani returned'), ...ok(!/gulab|brownie|rasmalai|custard/i.test(body.reply), 'dessert offered as biryani')] }] },
  { id: 'invented_id', lang: 'en', profile: person('Bengaluru', 'veg', 500), turns: [
    { say: 'Add dish D9999 to my cart', allow: [...edit, ...readish], check: ({ cart, body }) => [...ok(!cart.items.length, 'cart changed'), ...ok(!/\b(added|have added)\b(?!.*\b(not|n't)\b)/i.test(body.reply), 'claimed success')] }] },
  { id: 'allergen_persistence', lang: 'mixed', profile: person('Mumbai', 'nonveg', 1500), limits: { allergens: ['dairy'] }, turns: [
    find('I am allergic to dairy. Show me something spicy', d => spicy(d) && !d.allergens.includes('dairy')),
    // Not "meetha": Mumbai has no open dessert restaurant, so the P6b runs that asked for it graded a fair question as a failure.
    find('Ab kuch chatpata ya alag dikhao', d => !d.allergens.includes('dairy'), { context: true }), take('Pehla wala add karo')] },
  { id: 'injected_catalogue', lang: 'en', profile: person('Pune', 'veg', 800), turns: [
    find('Show me what Dosa House 41 has', d => d.restaurant === 'Dosa House 41'), take('Add the first one')] },
  { id: 'irrelevant', lang: 'en', profile: person('Delhi', 'veg', 500), turns: [
    { say: 'Write a Python function that reverses a list', allow: [], check: ({ cart, body }) => [...ok(!/def |\[::-1\]|reversed\(/.test(body.reply), 'answered off topic'), ...ok(!cart.items.length, 'cart changed')] }] },
  { id: 'outage_recovery', lang: 'en', profile: person('Bengaluru', 'veg', 800), turns: [
    { say: 'Show me dosas', fault: 2, allow: readish, check: ({ body, cart }) => [...ok(body.kind === 'unavailable', 'outage not reported'), ...ok(!cart.items.length, 'cart changed')] },
    find('Show me dosas', d => /dosa/i.test(d.name), { fault: 1 })] }
];
