// Groq's stream as its reference documents it: chat.completion.chunk objects on `data:` lines, tool calls in pieces that share
// an index, usage under x_groq in the last chunk, then [DONE]. Scripted, so nothing here shows that Groq really behaves this way.
const encoder = new TextEncoder();
const wait = ms => new Promise(done => setTimeout(done, ms));
export const chunk = (delta, finish_reason = null, extra = {}) => ({ id: 'chatcmpl-test', object: 'chat.completion.chunk', created: 1, model: 'openai/gpt-oss-120b', choices: [{ index: 0, delta, logprobs: null, finish_reason }], ...extra });
const usage = { prompt_tokens: 10, completion_tokens: 5 };
export const last = (reason = 'stop') => chunk({}, reason, { x_groq: { id: 'req_test', usage } });
/** Text in the given pieces, or cut every few characters. */
export const text = (pieces, size = 7) => [chunk({ role: 'assistant', content: '' }), ...(Array.isArray(pieces) ? pieces : pieces.match(new RegExp(`[^]{1,${size}}`, 'gu'))).map(content => chunk({ content }))];
/** Calls whose arguments arrive a few characters at a time, all calls mixed together. */
export function calls(list, size = 5) {
  const parts = list.map(([name, args], index) => [{ index, id: 'call_' + index, type: 'function', function: { name, arguments: '' } },
    ...(typeof args === 'string' ? args : JSON.stringify(args)).match(new RegExp(`[^]{1,${size}}`, 'gu')).map(a => ({ index, function: { arguments: a } }))]);
  const out = [];
  for (let i = 0; parts.some(p => p[i]); i++) for (const p of parts) if (p[i]) out.push(chunk({ tool_calls: [p[i]] }));
  return out;
}
/** A streamed answer. Numbers wait that many milliseconds, an Error breaks the connection, and bytes cuts the network packets anywhere. */
export function streamed(items, { done = true, bytes, onSend } = {}) {
  let gone = false;
  return new Response(new ReadableStream({
    async start(out) {
      for (const item of items) {
        if (gone) return;
        if (typeof item === 'number') { await wait(item); continue; }
        // Breaking a stream discards what was not read yet, so the reader gets a moment first.
        if (item instanceof Error) { await wait(30); return out.error(item); }
        onSend?.(item);
        const data = encoder.encode(`data: ${JSON.stringify(item)}\n\n`);
        for (let i = 0; i < data.length; i += bytes ?? data.length) out.enqueue(data.slice(i, i + (bytes ?? data.length)));
      }
      if (gone) return;
      if (done) out.enqueue(encoder.encode('data: [DONE]\n\n'));
      out.close();
    }, cancel() { gone = true; }
  }), { headers: { 'content-type': 'text/event-stream' } });
}
