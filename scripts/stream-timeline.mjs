// Records when a scripted provider writes each piece, when the server sends each event and what was held back. No model is called.
// TEST_DATABASE_URL=... node --import tsx scripts/stream-timeline.mjs [file]
import { writeFileSync } from 'node:fs';
import { calls, last, text } from '../tests/stream.mjs';
import { stageFor } from '../tests/talk.mjs';
const kitchen = { id: 'R601', name: 'Dosa Hut', city: 'Pune', lat: 18.52, lng: 73.86, description: 'x', rating: 4, cuisine: 'South Indian', is_open: true, open_hours: 'Always', price_band: 1 };
const dish = { id: 'D6001', restaurant_id: 'R601', name: 'Masala Dosa', price: 110, spice_level: 1, veg_type: 'veg', allergens: [], jain_friendly: true, prep_minutes: 10, rating: 4 };
const stage = await stageFor(process.env.TEST_DATABASE_URL, { restaurants: [kitchen], dishes: [dish] }, 'timeline');
const provider = [], start = Date.now();
const onSend = c => { const d = c.choices[0].delta; provider.push({ at_ms: Date.now() - start, ...(d.tool_calls ? { tool_call_piece: d.tool_calls[0].function } : d.content ? { text: d.content } : { finish: c.choices[0].finish_reason }) }); };
const slow = (list, ms) => list.flatMap(c => [c, ms]);
const person = await stage.person(), offset = Date.now() - start;
const { events, body } = await person.watch('which dosa would you pick for lunch and why', [
  { stream: [...slow(calls([['search_restaurants', { dish: 'dosa' }]], 6), 20), last('tool_calls')], onSend },
  { stream: [...slow(text(['I would pick ', 'the Masala Dosa.', ' Masala Dosa', ' is ₹110.', ' It is totally', ' peanut', '-', 'free', ' and safe.', ' Your order', ' is placed.']), 120), last()], onSend }]);
const server = events.map(e => ({ at_ms: e.at + offset, event: e.name, ...(e.name === 'tool' ? { tool: e.data.tool, state: e.data.state } : e.name === 'reply' ? { text: e.data.text } : {}) }));
const out = { note: 'Scripted provider on this computer. Shows how the code handles a stream, not how Groq behaves.', provider, server, saved_reply: body.reply, held_back: ['peanut-free and safe', 'Your order is placed'].filter(x => !body.reply.includes(x)) };
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out, null, 1) + '\n');
console.log(`first text ${server.find(e => e.event === 'reply').at_ms} ms, provider ended ${provider.at(-1).at_ms} ms, done ${server.at(-1).at_ms} ms`);
await stage.close(); process.exit(0);
