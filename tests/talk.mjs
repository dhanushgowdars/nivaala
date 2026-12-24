// People talking to Genie with a scripted model, over the compiled app, HTTP, MCP and a disposable PostgreSQL database.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { openStage } from '../scripts/benchmark/harness.mjs';

export const use = (name, args = {}) => ({ calls: [[name, args]] });
export const find = (args = {}) => use('search_restaurants', args);
export const names = body => (body.options ?? []).map(d => d.name);

export async function stageFor(url, source, prefix) {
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
    if (step.refused) return Response.json({ error: { code: 'tool_use_failed', ...step.refused } }, { status: 400 });
    const message = step.text ? { content: step.text } : { content: null, tool_calls: step.calls.map(([name, args], i) => ({ id: 'c' + i, type: 'function', function: { name, arguments: JSON.stringify(args) } })) };
    return Response.json({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  };
  const http = await stage.serve({ AI_PROVIDER: 'groq', GROQ_API_KEY: 'fixture', GENIE_STATE_KEY: randomBytes(32).toString('base64'), AI_DAILY_CALLS: '100000' }, log, send);
  const json = { 'content-type': 'application/json' };
  return {
    base: http.base, log, sent, database: stage.database,
    async close() { http.close(); await stage.close(); },
    async person(profile = {}) {
      const issued = await fetch(http.base + '/api/eval/token', { method: 'POST', headers: json, body: JSON.stringify({ city: 'Pune', diet: 'nonveg', allergens: [], budget: 500, ...profile }) });
      const { token } = await issued.json();
      const headers = { ...json, authorization: 'Bearer ' + token };
      let conversation, last;
      const read = async path => (await fetch(http.base + '/api/' + path, { headers })).json();
      return {
        token, read,
        /** Sends one message. Every scripted model step must be used, and no more than those. */
        async say(message, ...script) {
          steps = script;
          extra = 0;
          spare = undefined;
          const res = await fetch(http.base + '/api/chat', { method: 'POST', headers, body: JSON.stringify({ turn_id: crypto.randomUUID(), message, ...(conversation ? { conversation_id: conversation, reply_to: last } : {}) }) });
          const body = await res.json();
          assert.equal(res.status, 200, JSON.stringify(body));
          conversation = body.conversation_id;
          last = body.turn_id;
          assert.equal(extra, 0, `model calls without a script: ${message}: ${body.reply}`);
          if (steps.length) throw Object.assign(new assert.AssertionError({ message: `unused model steps: ${message}: ${body.reply}` }), { body });
          return body;
        },
        /** For a model that may stop early: unused steps are fine, and a missing one is a plain sentence. */
        async free(message, ...script) {
          const run = this.say(message, ...script);
          spare = { text: 'Done.' };
          return run.catch(error => { if (/unused model steps/.test(error.message)) return error.body; throw error; });
        },
        cart: async () => (await read('cart')).cart,
        orders: () => stage.orders(conversation)
      };
    }
  };
}
/** The arguments of the last search a reply made. */
export const searched = body => body.trace.findLast(x => x.tool === 'search_restaurants')?.args;
