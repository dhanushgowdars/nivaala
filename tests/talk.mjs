// People talking to Genie with a scripted model, over the compiled app, HTTP, MCP and a disposable PostgreSQL database.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { openStage } from '../scripts/benchmark/harness.mjs';
import { streamed } from './stream.mjs';

export const use = (name, args = {}) => ({ calls: [[name, args]] });
export const find = (args = {}) => use('search_restaurants', args);
export const names = body => (body.options ?? []).map(d => d.name);

/** One in the afternoon in India. The hour counts in Genie's lists, so tests never use the real one. */
export const noon = new Date('2026-12-25T13:00:00+05:30');

/** settings: environment of the app. An empty AI_PROVIDER runs it without any model. */
export async function stageFor(url, source, prefix, weather, settings = {}) {
  let now = noon;
  const stage = await openStage(url, source, prefix);
  const log = { mcp: [] };
  let steps = [];
  const sent = [];
  let extra = 0, spare;
  const send = async (_url, options) => {
    sent.push(options.body);
    let step = steps.shift();
    // Thrown here it would look like an outage to the app, so it is counted and reported by say().
    if (step === undefined && spare) step = spare;
    if (step === undefined) { extra++; throw new TypeError('unexpected model call'); }
    if (typeof step === 'function') step = await step(JSON.parse(options.body));
    if (step instanceof Error) throw step;
    if (step instanceof Response) return step;
    if (step.stream) return streamed(step.stream, step);
    if (step.refused) return Response.json({ error: { code: 'tool_use_failed', ...step.refused } }, { status: 400 });
    const message = step.text ? { content: step.text } : { content: null, tool_calls: step.calls.map(([name, args], i) => ({ id: 'c' + i, type: 'function', function: { name, arguments: JSON.stringify(args) } })) };
    return Response.json({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  };
  const http = await stage.serve({ AI_PROVIDER: 'groq', GROQ_API_KEY: 'fixture', GENIE_STATE_KEY: randomBytes(32).toString('base64'), AI_DAILY_CALLS: '100000', ...settings }, log, send, () => now, weather);
  const json = { 'content-type': 'application/json' };
  return {
    /** Moves the clock of the whole stage. */
    at(time) { now = new Date(time); },
    base: http.base, log, sent, database: stage.database,
    async close() { http.close(); await stage.close(); },
    async person(profile = {}) {
      const issued = await fetch(http.base + '/api/eval/token', { method: 'POST', headers: json, body: JSON.stringify({ city: 'Pune', diet: 'nonveg', allergens: [], budget: 500, ...profile }) });
      const { token } = await issued.json();
      const headers = { ...json, authorization: 'Bearer ' + token };
      let conversation, last, unsure = false, looking;
      const read = async path => (await fetch(http.base + '/api/' + path, { headers })).json();
      return {
        token, read,
        /** Sends one message. Every scripted model step must be used, and no more than those. */
        async say(message, ...script) {
          steps = script;
          extra = 0;
          spare = undefined;
          const res = await fetch(http.base + '/api/chat', { method: 'POST', headers, body: JSON.stringify({ turn_id: crypto.randomUUID(), message, ...(unsure ? { unsure } : {}), ...(conversation ? { conversation_id: conversation, reply_to: last } : {}) }) });
          const body = await res.json();
          assert.equal(res.status, 200, JSON.stringify(body));
          conversation = body.conversation_id;
          last = body.turn_id;
          looking = body.looking?.max_price;
          assert.equal(extra, 0, `model calls without a script: ${message}: ${body.reply}`);
          if (steps.length) throw Object.assign(new assert.AssertionError({ message: `unused model steps: ${message}: ${body.reply}` }), { body });
          return body;
        },
        /** The same message as the site sends it. Returns every event with the time it arrived, and stops reading after `leave` events. */
        async watch(message, script, { leave = Infinity, turn = crypto.randomUUID() } = {}) {
          steps = [...script];
          extra = 0;
          spare = undefined;
          const start = Date.now();
          const res = await fetch(http.base + '/api/chat', { method: 'POST', headers: { ...headers, accept: 'text/event-stream' }, body: JSON.stringify({ turn_id: turn, message, ...(conversation ? { conversation_id: conversation, reply_to: last } : {}) }) });
          assert.match(res.headers.get('content-type'), /event-stream/);
          const events = [];
          let rest = '';
          reading: for await (const part of res.body.pipeThrough(new TextDecoderStream())) {
            rest += part;
            for (let end; (end = rest.indexOf('\n\n')) >= 0; rest = rest.slice(end + 2)) {
              const [, name, data] = /^event: (.*)\ndata: (.*)$/s.exec(rest.slice(0, end)) ?? [];
              if (name) events.push({ name, data: JSON.parse(data), at: Date.now() - start });
              if (events.length >= leave) break reading;
            }
          }
          const body = events.find(e => e.name === 'done')?.data;
          if (body) { conversation = body.conversation_id; last = body.turn_id; assert.equal(extra, 0, `model calls without a script: ${message}: ${body.reply}`); }
          return { events, body, turn, conversation: events[0]?.data.conversation_id, early: events.filter(e => e.name === 'reply').map(e => e.data.text) };
        },
        /** The same message as speech that the browser was not sure of. */
        async mumble(message, ...script) { unsure = true; try { return await this.say(message, ...script); } finally { unsure = false; } },
        /** For a model that may stop early: unused steps are fine, and a missing one is a plain sentence. */
        async free(message, ...script) {
          const run = this.say(message, ...script);
          spare = { text: 'Done.' };
          return run.catch(error => { if (/unused model steps/.test(error.message)) return error.body; throw error; });
        },
        /** The amount that limits the next search: the one said for looking around, or the limit of the order. */
        most: async () => looking ?? (await read('cart')).cart.order_limits?.max_total,
        cart: async () => (await read('cart')).cart,
        orders: () => stage.orders(conversation)
      };
    }
  };
}
/** The arguments of the last search a reply made. */
export const searched = body => body.trace.findLast(x => x.tool === 'search_restaurants')?.args;
