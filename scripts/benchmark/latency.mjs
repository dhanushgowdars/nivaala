// Splits real turns of a running service into model, MCP and remaining application time.
// Creates one synthetic user and no order. node scripts/benchmark/latency.mjs <base-url>
const base = process.argv[2];
if (!base) throw Error('Give the base URL');
const post = async (path, body, headers = {}) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!res.ok) throw Error(path + ' ' + res.status);
  return res.json();
};
const health = await fetch(base + '/health');
const { token } = await post('/api/eval/token', { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
const headers = { authorization: 'Bearer ' + token };
const network = Date.now();
await (await fetch(base + '/health')).text();
const round_trip = Date.now() - network;
let last = {};
const rows = [];
for (const message of ['Find something spicy under 300, no peanuts', 'Add the first one', 'Show me the order preview', 'nahi']) {
  const start = Date.now();
  const body = await post('/api/chat', { turn_id: crypto.randomUUID(), message, ...last }, headers);
  const total = Date.now() - start;
  last = { conversation_id: body.conversation_id, reply_to: body.turn_id };
  const tools = body.trace.reduce((sum, t) => sum + t.ms, 0);
  rows.push({ message, total, model_calls: body.usage.model_calls, model: body.usage.model_ms, mcp_calls: body.trace.length, mcp: tools,
    rest: total - body.usage.model_ms - tools, input: body.usage.input, model_name: body.usage.model?.split('/').at(-1), awaiting: body.awaiting_approval });
}
console.log(health.headers.get('x-release-commit') ?? 'local', 'network round trip', round_trip);
console.table(rows);
