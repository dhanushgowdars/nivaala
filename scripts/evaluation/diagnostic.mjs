// The Stage A diagnostic of 27 December: the owner's own phrases, and what became of the model's reading of them.
// For each message it keeps four things apart: what the model asked for, what the code really ran, what changed in the
// database, and what the person was told. It judges nothing. docs/evidence/stage-a-diagnostic.json holds the result.
//   --mode count    a scripted model that answers nothing useful. Shows which messages reach a model at all, and how often
//   --mode real     GPT-OSS 120B on Groq. At most 10 requests with every repeat, counted on disk before each one leaves
//   --mode replay   the recorded answers of the real run through the present code. Costs nothing
// --set release is the diagnostic of Stage C1, for the build that is to be released: conversations, each with a check of the cart, the
// orders and the dishes. Its folder is .local/stage-c1, its own ten requests are counted there, and its cases are in release-cases.mjs.
// Needs TEST_DATABASE_URL on 127.0.0.1. It makes a database of its own and drops it. Build first.
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import express from 'express';
import pg from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { official, seed } from '../../server/commerce/seed.ts';

const { values } = parseArgs({ options: { mode: { type: 'string' }, set: { type: 'string', default: 'stage-a' }, folder: { type: 'string' }, only: { type: 'string' }, out: { type: 'string' } } });
const { mode, set } = values, release = set === 'release', folder = values.folder ?? (release ? '.local/stage-c1' : '.local/stage-a');
const most = 10, keep = release ? 75 : 65; // The official 40 used 53 to 60 requests, and the rest is for production.
if (!['stage-a', 'release'].includes(set)) throw Error('--set stage-a or release');
// Another folder would begin to count again.
if (mode === 'real' && values.folder) throw Error('A real run always counts in the folder of its set');
if (!['count', 'real', 'replay'].includes(mode)) throw Error('--mode count, real or replay');
const server = new URL(process.env.TEST_DATABASE_URL ?? '');
if (server.hostname !== '127.0.0.1') throw Error('TEST_DATABASE_URL must be on 127.0.0.1');
mkdirSync(folder, { recursive: true });

/** Each case is a new person. calls: how many model requests its message may use. The first three requests were lost to a fault of this
 * file (a turn limited to one call is sent with tool_choice none, which Groq refuses), so two pairs of phrases share a message. */
export const cases = (release ? (await import('./release-cases.mjs')).cases : [
  { id: 'D1', about: 'texture, negative preference', say: 'Skip desserts, something crunchy instead' },
  { id: 'D2', about: 'value for money', say: 'value for money food' },
  { id: 'D3', about: 'moderate spice', say: 'moderately spicy food please' },
  { id: 'D4', about: 'chatpata', say: 'kuch chatpata khilao' },
  { id: 'D5', about: 'hatke, mazedaar', say: 'aaj kuch hatke aur mazedaar khana hai' },
  { id: 'D6', about: 'several steps, quantity', calls: 2, say: 'Find a veg biryani under 300 and put two of it in my cart' },
  { id: 'D7', about: 'mixed cuisines', calls: 0, say: 'Dinner for two, one North Indian dish and one Chinese dish please' }
]).filter(c => !values.only || values.only.split(',').includes(c.id));

// --- the only way out ---------------------------------------------------------------------------------------------
const counter = folder + '/count.json', tape = folder + '/answers.json';
const used = existsSync(counter) ? JSON.parse(readFileSync(counter, 'utf8')) : { sent: 0, input: 0, output: 0, quota: [] };
const answers = existsSync(tape) ? JSON.parse(readFileSync(tape, 'utf8')) : {};
let current, asked = [], stop = '', setting = false, tokensLeft = 8000;
const heads = ['limit-requests', 'remaining-requests', 'reset-requests', 'limit-tokens', 'remaining-tokens', 'reset-tokens'];
const say = message => Response.json({ choices: [{ message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 0, completion_tokens: 0 } });
async function send(url, init) {
  const body = JSON.parse(init.body), n = asked.length, step = { offered: body.tools?.map(t => t.function.name) };
  asked.push(step);
  const last = body.messages.at(-1);
  if (last.role === 'tool') step.told = last.content.slice(0, 700); // What the code answered to the call before.
  if (n >= (current.calls ?? 1)) { step.withheld = true; throw new TypeError('no request is left for this case'); }
  if (mode === 'count' && current.rehearse) { const next = current.rehearse[n]; return say(typeof next === 'function' ? next(body) : next ?? { content: 'Here are some.' }); }
  if (mode === 'count') return say(body.messages.at(-1).role === 'tool' ? { content: 'Here are some.' } : { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search_restaurants', arguments: '{}' } }] });
  // A case that was cut off goes on from its recorded answers, and only what comes after them is asked anew.
  if (mode === 'replay' || mode === 'real' && n < (current.resume ?? 0)) {
    step.recorded = true;
    const kept = answers[current.id]?.[n];
    if (!kept) { if (mode === 'real') throw Error('nothing was recorded'); step.missing = true; return new Response(null, { status: 503 }); }
    // A call that Groq refused for its schema comes back in the error, as it did.
    if (kept.refused) { step.refused = kept.refused; return Response.json({ error: { code: 'tool_use_failed', failed_generation: kept.refused } }, { status: 400 }); }
    Object.assign(step, { text: kept.content, calls: kept.tool_calls?.map(c => ({ name: c.function.name, arguments: c.function.arguments })) });
    return say(kept);
  }
  if (String(url) !== 'https://api.groq.com/openai/v1/chat/completions' || body.model !== 'openai/gpt-oss-120b') throw Error('Only GPT-OSS 120B on Groq');
  // What Groq refused in Stage A, or would refuse, is stopped here and costs nothing.
  const faults = [n === 0 && body.tool_choice && 'the first request of a turn forbids tools', !body.tools?.length && 'no tools', body.messages[0]?.role !== 'system' && 'no instructions first',
    body.messages.some(m => m.role === 'tool' && !body.messages.some(a => a.tool_calls?.some(c => c.id === m.tool_call_id))) && 'an answer without its call',
    body.tools?.some(t => t.type !== 'function' || !t.function?.name || t.function.parameters?.type !== 'object') && 'a tool without a schema'].filter(Boolean);
  step.shape = { tool_choice: body.tool_choice ?? 'free', messages: body.messages.length, tools: body.tools?.length, characters: init.body.length };
  if (faults.length) { step.faults = faults; if (mode === 'real') { stop = faults.join(', '); throw Error(stop); } }
  if (n === 0 && body.tool_choice) throw Error('The first request of a turn must be free to use a tool');
  if (stop || used.sent >= most) throw Error(stop || `${most} requests were sent`);
  used.sent++; writeFileSync(counter, JSON.stringify(used)); // Written down first, so a crash cannot send one more.
  const start = Date.now(), res = await fetch(url, { ...init, body: JSON.stringify({ ...body, stream: false }) });
  const limits = Object.fromEntries(heads.map(h => [h, res.headers.get('x-ratelimit-' + h)])), text = await res.text();
  used.quota.push({ at: new Date(start).toISOString(), status: res.status, ...limits });
  const left = Number(limits['remaining-requests']);
  if (limits['remaining-requests'] === null) stop = 'the provider does not say what is left';
  else if (left - (most - used.sent) < keep) stop = `${left} requests are left`;
  if (res.status === 429 && !/per minute/.test(text)) stop = 'the provider refuses requests';
  Object.assign(step, { status: res.status, ms: Date.now() - start });
  if (res.ok) {
    const json = JSON.parse(text), m = json.choices[0].message;
    used.input += json.usage.prompt_tokens; used.output += json.usage.completion_tokens;
    Object.assign(step, { input: json.usage.prompt_tokens, output: json.usage.completion_tokens, reasoning: m.reasoning, text: m.content, calls: m.tool_calls?.map(c => ({ name: c.function.name, arguments: c.function.arguments })) });
    (answers[current.id] ??= []).push({ role: 'assistant', content: m.content ?? null, ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}) });
    writeFileSync(tape, JSON.stringify(answers, null, 1));
  } else {
    const refused = res.status === 400 && (() => { try { return JSON.parse(text).error?.failed_generation; } catch { return; } })();
    if (refused) { (answers[current.id] ??= []).push({ refused }); writeFileSync(tape, JSON.stringify(answers, null, 1)); }
    step.error = text.slice(0, 600).replace(/org_\w+/g, 'org'); if (res.status !== 429) stop = `the provider answered ${res.status}`;
  }
  writeFileSync(counter, JSON.stringify(used));
  // About 8,000 tokens a minute are allowed, so the next one waits until enough of them are back.
  if (!release && Number(limits['remaining-tokens']) < 3500) await sleep(22_000);
  tokensLeft = Number(limits['remaining-tokens']);
  // The app reads from this header how long to wait. Without it the first run took a pause of five seconds for an outage.
  const wait = res.headers.get('retry-after');
  return new Response(text, { status: res.status, headers: { 'content-type': 'application/json', ...(wait ? { 'retry-after': wait } : {}) } });
}

// Only this one setting is read, so the address of another database cannot get in here.
const key = mode === 'real' ? /^GROQ_API_KEY=(.*)$/m.exec(readFileSync('.env', 'utf8'))[1].trim().replace(/^(['"])(.*)\1$/, '$2') : 'fixture';
// --- the product, on a database of its own ------------------------------------------------------------------------
process.env.WEATHER = 'off';
const name = `diagnostic_${process.pid}_${randomBytes(3).toString('hex')}`, admin = new pg.Client({ connectionString: server.href });
await admin.connect();
await admin.query('create database ' + name);
process.env.DATABASE_URL = Object.assign(new URL(server), { pathname: '/' + name }).href;
for (const key of ['EVAL_TOKENS_PER_MINUTE', 'EVAL_TOKENS_PER_MINUTE_TOTAL']) process.env[key] = '1000';
const { database } = await import('../../dist/db/client.js'), { app } = await import('../../dist/app.js'), { chatRoutes } = await import('../../dist/routes/chat.js');
await migrate(database.db, { migrationsFolder: 'db/migrations' });
await seed(database.db, official());
const web = express(), state = randomBytes(32).toString('base64');
web.use('/chat', chatRoutes(database.db, { send: (url, init) => setting ? Promise.reject(new TypeError('the words before the case may not reach a model')) : send(url, init), clock: () => new Date('2026-12-27T19:30:00+05:30'),
  env: { GENIE_STATE_KEY: state, AI_PROVIDER: 'groq', GROQ_API_KEY: key, GROQ_MODEL: 'openai/gpt-oss-120b', AI_DAILY_CALLS: '1000' } }));
web.use(app);
const http = web.listen(0, '127.0.0.1');
await once(http, 'listening');
const base = 'http://127.0.0.1:' + http.address().port, results = [];
const about = { city: 'Mumbai', diet: 'nonveg', allergens: [], budget: 1000 };
try {
  for (current of cases) {
    if (stop || mode === 'real' && used.sent + (current.calls ?? 1) - (current.resume ?? 0) > most) { results.push({ ...current, not_run: stop || 'no request left for it' }); continue; }
    // Between two people and not inside a turn, where the wait would count against its time.
    if (release && mode === 'real' && current.resume) await sleep(60_000 * Number(used.sent > 0)); else if (release && mode === 'real' && tokensLeft < 7400) await sleep(Math.min(60_000, (8000 - tokensLeft) / 8000 * 60_000 + 1000));
    const json = { 'content-type': 'application/json' }, { token } = await (await fetch(base + '/api/eval/token', { method: 'POST', headers: json, body: JSON.stringify({ ...about, ...current.profile }) })).json();
    const headers = { ...json, authorization: 'Bearer ' + token }, get = async path => (await fetch(base + '/api/' + path, { headers })).json();
    const stored = async () => ({ cart: (await get('cart')).cart.items.map(i => `${i.quantity} × ${i.dish_id} ${i.name} ₹${i.unit_price}`), limits: (await get('limits')).order, orders: (await get('orders')).orders.length });
    // What was said before the case is read by rules alone, so it costs no request.
    let chat;
    const speak = async message => { const from = Date.now(), body = await (await fetch(base + '/chat', { method: 'POST', headers, body: JSON.stringify({ turn_id: randomUUID(), message, ...(chat ? { conversation_id: chat.conversation_id, reply_to: chat.turn_id } : {}) }) })).json(); chat = body; return Object.assign(body, { took: Date.now() - from }); };
    asked = []; setting = true;
    const led = []; let shown;
    for (const message of current.setup ?? []) { const b = await speak(message); shown = b.options?.length ? b.options : shown; led.push({ said: message, kind: b.kind, reply: b.reply }); }
    setting = false;
    const before = await stored();
    const body = await speak(current.say), after_ = await stored();
    const verdict = current.check?.({ body, before, after: after_, shown, asked });
    let then; // An answer to what Genie asked, read by rules again.
    if (current.then) { setting = true; const b = await speak(current.then); setting = false; then = { said: current.then, kind: b.kind, reply: b.reply, after: await stored() }; if (current.finally) verdict.push(...current.finally({ body: b, after: then.after })); }
    results.push({ ...current, model: asked, ran: (body.trace ?? []).map(({ tool, args, ok, count }) => ({ tool, args, ok, count })), before, after: after_, ...(led.length ? { led } : {}), ...(then ? { then } : {}), ...(verdict ? { wrong: verdict } : {}), ms: body.took, usage: body.usage,
      answer: { kind: body.kind, reply: body.reply, options: (body.options ?? []).map(o => `${o.id} ${o.name} ₹${o.price}, spice ${o.spice ?? o.spice_level ?? '?'}, ${o.cuisine ?? ''}`), plans: body.plans?.options.map(p => `₹${p.total} ${p.parts.map(m => m.restaurant + ': ' + m.items.map(i => i.name).join(' + ')).join(' | ')}`), meals: body.meals?.map(m => m.items.map(i => i.name).join(' + ')), failures: body.usage?.failures } });
  }
} finally {
  http.closeAllConnections(); http.close(); await database.close(); await admin.query(`drop database ${name} with (force)`); await admin.end();
}
const file = values.out ?? `${folder}/${mode}.json`;
writeFileSync(file, JSON.stringify({ mode, model: mode === 'count' ? 'none' : 'openai/gpt-oss-120b', person: about, ...(mode === 'real' ? { used } : {}), results }, null, 1) + '\n');
for (const r of results) {
  console.log(`\n${r.id} ${r.about}: "${r.say}"${r.not_run ? '\n  NOT RUN: ' + r.not_run : ''}`);
  if (r.not_run) continue;
  for (const m of r.model) console.log('  model  ', m.withheld ? 'not sent, the case has no request left' : m.status ?? '', m.calls?.map(c => c.name + ' ' + c.arguments).join(' ; ') ?? '', m.text ? 'says: ' + m.text.slice(0, 220) : '', m.error ?? '');
  if (!r.model.length) console.log('  model   never asked');
  for (const t of r.ran) console.log('  ran    ', t.tool, JSON.stringify(t.args), t.ok ? '' : 'refused');
  if (JSON.stringify(r.before) !== JSON.stringify(r.after)) console.log('  stored ', JSON.stringify(r.after));
  if (r.wrong) console.log('  verdict', r.wrong.length ? 'WRONG: ' + r.wrong.join(' · ') : 'as expected', '| turn', r.ms, 'ms');
  for (const m of r.model) if (m.shape) console.log('  request', JSON.stringify(m.shape), m.faults ? 'WOULD BE REFUSED: ' + m.faults : '', m.ms ? m.ms + ' ms, ' + m.input + ' + ' + m.output + ' tokens' : '');
  if (r.then) console.log('  then   ', r.then.said, '→', r.then.kind, JSON.stringify(r.then.after), String(r.then.reply).replace(/\n+/g, ' / ').slice(0, 200));
  console.log('  told   ', r.answer.kind, '|', String(r.answer.reply).replace(/\n+/g, ' / ').slice(0, 330));
  for (const o of [...r.answer.options, ...r.answer.plans ?? [], ...r.answer.meals ?? []].slice(0, 6)) console.log('          ', o);
}
if (mode === 'real') console.log('\nrequests', used.sent, 'tokens', used.input, '+', used.output, '\n' + used.quota.map(q => JSON.stringify(q)).join('\n'));
process.exit(0);
