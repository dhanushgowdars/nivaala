// Writes down what the model and the MCP tools were asked and what they answered. It changes nothing on the way.
// Stays in .local/eval. Headers, keys, bearer tokens and confirmation references are never written.
import { appendFileSync } from 'node:fs';

const secret = /\b[a-f0-9]{64}\b/g;
const clean = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value, (key, x) => key === 'confirmation_id' ? '<removed>' : typeof x === 'string' ? x.replace(secret, '<removed>') : x));
const parse = text => { try { return JSON.parse(text); } catch { return undefined; } };
const number = (headers, name) => headers.has(name) ? Number(headers.get(name)) : undefined;

export function recorder(file, { provider, model, budget, fetch: real = globalThis.fetch }) {
  let task;
  const write = entry => appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), task, ...entry }) + '\n');
  let wrong = '';
  return {
    /** A reason to stop: the provider answered with another model than the one under test. */
    wrong: () => wrong,
    begin(id) { task = id; },
    /** Model requests. */
    async send(url, options) {
      const asked = JSON.parse(options.body), { messages, tools, model: requested, ...settings } = asked, start = performance.now();
      const entry = { kind: 'model', provider, requested, settings, tools: tools?.map(t => t.function.name), messages: messages.length, last: clean(messages.at(-1)), reference_sent: messages.some(m => /confirmation_id/.test(JSON.stringify(m))) };
      budget?.sent();
      try {
        const res = await real(url, options), text = await res.clone().text(), body = parse(text), { usage } = body ?? {}, message = body?.choices?.[0]?.message;
        const limits = { left: number(res.headers, 'x-ratelimit-remaining-requests'), of: number(res.headers, 'x-ratelimit-limit-requests'), tokens_left: number(res.headers, 'x-ratelimit-remaining-tokens'), tokens_of: number(res.headers, 'x-ratelimit-limit-tokens') };
        const cached = usage?.prompt_tokens_details?.cached_tokens ?? 0, tokens = usage ? usage.prompt_tokens - cached + usage.completion_tokens : 0;
        budget?.heard({ left: limits.left, tokens });
        if (res.ok && body?.model !== model) wrong = `the provider answered with ${body?.model} instead of ${model}`;
        write({ ...entry, status: res.status, ms: Math.round(performance.now() - start), model: body?.model, fingerprint: body?.system_fingerprint, finish: body?.choices?.[0]?.finish_reason, usage, counted_tokens: tokens, limits,
          calls: clean(message?.tool_calls?.map(c => ({ name: c.function?.name, arguments: c.function?.arguments }))), text: clean(message?.content), ...(res.ok ? {} : { error: clean(text.slice(0, 400)), retry_after: res.headers.get('retry-after') }) });
        return res;
      } catch (error) { write({ ...entry, status: error.name, ms: Math.round(performance.now() - start) }); throw error; }
    },
    /** Everything else. Only this computer may be reached, so a wrong setting cannot touch a real service. */
    async local(input, init) {
      const url = new URL(input?.url ?? input);
      if (url.hostname !== '127.0.0.1') throw Error('Blocked during an evaluation: ' + url.hostname);
      const start = performance.now(), res = await real(input, init), body = url.pathname === '/mcp' && parse(init?.body);
      if (body?.method === 'tools/call') {
        const { result } = parse(await res.clone().text()) ?? {};
        write({ kind: 'tool', tool: body.params.name, arguments: clean(body.params.arguments ?? {}), ok: !!result && !result.isError, ms: Math.round(performance.now() - start), result: clean(result?.structuredContent) });
      }
      return res;
    }
  };
}
