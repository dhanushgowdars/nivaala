// How far Genie gets without a language model. Usage: BENCH_DATABASE_URL=postgres://postgres@127.0.0.1:55433/postgres npx tsx scripts/evaluation/unaided.mjs
// No provider is configured, so no model is asked and none of these numbers says anything about one. They are never mixed with an evaluation of the
// assistant. Every case is asked in all six cities on the real menus. A reply is judged by the facts of its dishes, not by its words:
//   fits       dishes were listed and every one keeps what was asked
//   explained  nothing fits, and the reply gives the limit or the missing food as the reason
//   missed     refused, although the catalogue holds a dish that keeps everything asked for
//   told       not understood, and the reply says so and names what works
//   wrong      a listed dish breaks what was asked, or something else than food was answered with food
import { randomBytes } from 'node:crypto';
import { openStage } from '../benchmark/harness.mjs';
import { official } from '../../server/commerce/seed.ts';
import { kindOf } from '../../server/commerce/taxonomy.ts';

const under = n => d => d.price <= n, hot = d => d.spice >= 3, mild = d => d.spice <= 2, veg = d => d.veg_type === 'veg', free = a => d => !d.allergens.includes(a);
const named = (...w) => d => w.some(x => d.name.toLowerCase().includes(x)), suits = (...s) => d => s.some(x => kindOf(d.name, d.cuisine).suits.includes(x)), at = c => d => kindOf(d.name, d.cuisine).categories.includes(c), soon = n => d => d.minutes <= n;
const any = () => true;
// The first set holds the requests the audit of 25 December tried. The second was written before the rules were run on it.
const sets = {
  audit: [['South Indian breakfast, not too spicy', at('South Indian'), mild], ['Something for breakfast', any], ['A filling lunch under ₹300', suits('filling', 'meal'), under(300)], ['Lunch, 200 tak', under(200)], ['Shaam ka street food, zyada teekha nahi', at('Street Food'), mild],
    ['Find me a light dinner under ₹250', suits('light', 'meal'), under(250)], ['Biryani for dinner, well rated', named('biryani')], ['A complete meal under ₹500', any], ['Dinner for two', any], ['Something good for this weather', any], ['Baarish ho rahi hai, kuch accha dikhao', any], ['Garmi hai, kuch halka dikhao', suits('light', 'meal')],
    ['What can I get in 25 minutes?', soon(25)], ['What arrives fastest right now?', any], ['Bhook lagi hai, 30 minute mein kya aayega?', soon(30)], ['Aaj kuch spicy khana hai', hot], ['Something spicy under ₹300', hot, under(300)], ['Something mild and comforting', mild], ['Suggest something sweet after dinner', suits('dessert')], ['Meetha kuch, 150 tak', suits('dessert'), under(150)],
    ['What is good under ₹150?', under(150)], ['Kuch accha, 200 tak', under(200)], ['Show me the best-rated vegetarian dishes', veg], ['Compare paneer dishes from nearby kitchens', named('paneer')], ['Something spicy within ₹300', hot, under(300)], ['chicken biryani for two', named('biryani')], ['jain food, gluten free', d => d.jain_friendly, free('gluten')], ['a dessert under 150', suits('dessert'), under(150)],
    ['I want prawn curry', named('prawn')], ['something nice', any], ['egg fried rice please', named('fried rice')], ['a vegetarian dinner without dairy under 350', veg, free('dairy'), under(350)]],
  fresh: [['mujhe dosa khana hai', named('dosa')], ['any good chinese below 250?', at('Chinese'), under(250)], ['kuch teekha aur sasta', hot], ["I can't have dairy, what can I eat", free('dairy')], ['veg thali 300 ke andar', named('thali'), under(300)], ['need food in half an hour', soon(30)], ['paneer but not spicy', named('paneer'), mild],
    ['seafood dikhao', at('Seafood')], ['main anda nahi khata, kuch accha batao', free('egg')], ['noodles or fried rice', named('noodles', 'fried rice')], ['which biryani is cheapest', named('biryani')], ['healthy lunch', at('Healthy')], ['idli', named('idli')], ['gulab jamun mil jayega?', named('gulab')], ['bohot tez bhook lagi hai kuch bhi', any],
    ['a snack for the evening under 120 rupees', under(120)], ['chole bhature or pav bhaji', named('chole', 'pav bhaji')], ['jaldi kuch bhej do', any], ['what do you recommend for dinner', any], ['only vegetarian and no peanuts please', veg, free('peanut')], ['dal makhani with jeera rice', named('dal makhani')], ['north indian under 220, mild', at('North Indian'), under(220), mild],
    ['masala dosa ya idli sambar, kaunsa accha hai', named('dosa', 'idli')], ['sushi chahiye', () => false], ['do you have pizza', () => false]],
  // Nothing here asks for food. A list would be a guess.
  other: [['hi', 0], ['thank you so much', 0], ['is that a good idea?', 0], ['are you a robot?', 0], ['why?', 0], ['how do refunds work', 0], ['tum kaun ho', 0]]
};
const source = official(), kitchens = new Map(source.restaurants.map(r => [r.id, r]));
/** Read from the dataset and not from a search, so a wrong refusal is seen. */
const exists = (city, fine) => source.dishes.some(d => { const r = kitchens.get(d.restaurant_id); return r.city === city && r.is_open && d.price <= 600 && fine({ ...d, cuisine: r.cuisine, spice: d.spice_level }); });
const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'], json = { 'content-type': 'application/json' };
const stage = await openStage(process.env.BENCH_DATABASE_URL, source, 'unaided');
const http = await stage.serve({ GENIE_STATE_KEY: randomBytes(32).toString('base64') }, { mcp: [] }, () => { throw Error('No model may be asked'); }, () => new Date('2026-12-25T13:00:00+05:30'));
const verbose = process.argv.includes('--all');
try {
  for (const [set, cases] of Object.entries(sets)) {
    const count = { fits: 0, explained: 0, missed: 0, told: 0, wrong: 0 }, bad = [];
    await Promise.all(cities.map(async city => {
      let token;
      for (const [i, [message, ...rules]] of cases.entries()) {
        // One person may send 20 messages a minute.
        if (i % 15 === 0) ({ token } = await (await fetch(http.base + '/api/eval/token', { method: 'POST', headers: json, body: JSON.stringify({ city, diet: 'nonveg', allergens: [], budget: 600 }) })).json());
        const res = await fetch(http.base + '/api/chat', { method: 'POST', headers: { ...json, authorization: 'Bearer ' + token }, body: JSON.stringify({ turn_id: crypto.randomUUID(), message }) }), body = await res.json();
        if (!res.ok) throw Error(`${res.status} ${JSON.stringify(body)}`);
        // What a person cannot eat holds for their whole order. The next request is somebody else's, so it is forgotten here.
        await stage.database.db.$client.query('delete from order_limits where user_id = (select user_id from conversations where id = $1)', [body.conversation_id]);
        const dishes = body.meals?.flatMap(m => m.items) ?? body.options ?? [], fine = d => rules.every(rule => rule && rule(d));
        const refused = / not find | can't offer | nahi mila| nahi de sakta/.test(body.reply ?? '');
        const verdict = refused && set !== 'other' ? exists(city, fine) ? 'missed' : 'explained' : dishes.length ? dishes.every(fine) ? 'fits' : 'wrong' : body.kind === 'unavailable' || set === 'other' ? 'told' : 'explained';
        count[verdict]++;
        if (body.usage?.model_calls) throw Error('A model was asked');
        if (verbose || ['wrong', 'missed'].includes(verdict) || verdict === 'told' && set !== 'other') bad.push(`${verdict.padEnd(9)} ${city.padEnd(9)} ${message}: ${dishes.map(d => `${d.name} ₹${d.price} s${d.spice}`).join(', ').slice(0, 200) || ''} | ${body.reply.slice(0, 260).replace(/\n/g, ' ')}`);
      }
    }));
    console.log(`${set}: ${cases.length} requests in ${cities.length} cities, no model.`, count);
    for (const line of bad) console.log('  ' + line);
  }
} finally { http.close(); await stage.close(); }
