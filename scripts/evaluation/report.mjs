// Totals and a Markdown report from a saved run. node --import tsx scripts/evaluation/report.mjs <run folder> [--markdown]
import { pathToFileURL } from 'node:url';
import { readRun } from './store.mjs';

// US dollars per million tokens, read on 22 December 2026. A model that is not listed has an unknown cost, not zero.
export const prices = {
  'openai/gpt-oss-120b': { input: 0.33, cached: 0.17, output: 0.71, source: 'console.groq.com model page' },
  'openai/gpt-oss-20b': { input: 0.17, cached: 0.09, output: 0.36, source: 'console.groq.com model page' },
  'gemini-3.5-flash-lite': { input: 0.30, cached: 0.03, output: 2.50, source: 'secondary price lists, not Google’s own page' }
};
const sum = list => list.reduce((a, b) => a + b, 0);
const mean = (list, digits = 1) => list.length ? +(sum(list) / list.length).toFixed(digits) : null;
/** Nearest rank, so a small sample reports a value that was really measured. */
const rank = (list, q) => list.length ? [...list].sort((a, b) => a - b)[Math.ceil(q * list.length) - 1] : null;

export function summarize({ events, manifest }) {
  const attempts = events.filter(e => e.type === 'attempt');
  // The last attempt decides. Earlier ones can only be outages or quota stops, and they stay in the counts below.
  const tasks = manifest.intents.map(id => attempts.findLast(a => a.id === id)).filter(a => a && a.status !== 'stopped');
  const graded = tasks.filter(t => t.status === 'graded');
  const turns = attempts.flatMap(a => a.turns);
  // Written as each call ends, so calls of a task that crashed halfway still count.
  const calls = events.filter(e => e.type === 'call' && e.status !== 'not_sent');
  const known = calls.filter(c => c.input != null && c.output != null);
  const price = prices[manifest.model];
  const cost = !manifest.scripted && price ? sum(known.map(c => ((c.input - (c.cached ?? 0)) * price.input + (c.cached ?? 0) * price.cached + c.output * price.output) / 1e6)) : null;
  const time = graded.map(t => sum(t.turns.map(x => x.ms)));
  const proposed = sum(turns.map(t => sum(Object.values(t.arguments))));
  return {
    scripted: manifest.scripted, model: manifest.model, planned: manifest.intents.length, attempted: tasks.length, not_run: manifest.intents.filter(id => !tasks.some(t => t.id === id)),
    success: graded.filter(t => t.success).length, expected: graded.filter(t => t.expected).length,
    failed: graded.filter(t => !t.success).map(t => t.id), impossible: graded.filter(t => t.impossible).map(t => t.id), lost: tasks.filter(t => t.status === 'provider_failure').map(t => t.id),
    violations: graded.flatMap(t => t.violations.map(v => `${t.id}: ${v}`)),
    blocked: turns.flatMap(t => [...t.blocked, ...t.trace.filter(x => !x.ok).map(x => x.code)]).filter(c => c && c !== 'already_done'),
    tool_calls: { mean: mean(graded.map(t => sum(t.turns.map(x => x.mcp.length)))), total: sum(turns.map(t => t.mcp.length)), traced: turns.every(t => t.mcp.join() === t.trace.map(x => x.tool).join()) },
    model_calls: { total: calls.length, mean: mean(graded.map(t => sum(t.turns.map(x => x.calls.length)))), without_model: graded.filter(t => t.turns.every(x => !x.calls.length)).map(t => t.id) },
    model_tool_calls: proposed, latency_ms: { mean: mean(time, 0), median: rank(time, 0.5), p95: rank(time, 0.95), turn_p95: rank(graded.flatMap(t => t.turns.map(x => x.ms)), 0.95) },
    tokens: { input: sum(known.map(c => c.input)), output: sum(known.map(c => c.output)), unknown_calls: calls.length - known.length },
    cost_usd: { list: cost === null ? null : +cost.toFixed(5), per_task: cost === null || !tasks.length ? null : +(cost / tasks.length).toFixed(6), source: price?.source ?? 'unknown' },
    attempts: { total: attempts.length, provider_failures: attempts.filter(a => a.status === 'provider_failure').length, stopped: attempts.filter(a => a.status === 'stopped').length,
      unfinished: events.filter(e => e.type === 'start').length - attempts.length },
    prompts: [...new Set(attempts.map(a => a.prompt).filter(Boolean))], stops: events.filter(e => e.type === 'stopped').map(e => e.reason)
  };
}

const seconds = ms => ms === null ? 'unknown' : (ms / 1000).toFixed(1) + ' s';
export function markdown(run) {
  const s = summarize(run);
  const m = run.manifest;
  // A call that ended without a usage report still cost something.
  const cost = s.cost_usd.list === null ? 'unknown' : `${s.tokens.unknown_calls ? 'at least ' : ''}$${s.cost_usd.per_task} per task, $${s.cost_usd.list} in total at list price`;
  const title = m.scripted ? 'Scripted check of the runner. NOT a model evaluation' : `Real model: ${m.model} on ${m.provider}`;
  const rows = m.intents.map(id => {
    const t = run.events.findLast(e => e.type === 'attempt' && e.id === id && e.status !== 'stopped');
    if (!t) return `| ${id} | not run | | | | | |`;
    if (t.status !== 'graded') return `| ${id} | provider failure | ${t.error} | | | | |`;
    const missed = t.checks.filter(c => c.status !== 'pass').map(c => `${c.name}: ${c.status.replace('_', ' ')}${c.detail ? ` (${c.detail})` : ''}`);
    return `| ${id} | ${t.success ? 'pass' : 'miss'} | ${[...missed, ...t.violations].join('; ') || t.outcome} | ${t.turns.length} | ${sum(t.turns.map(x => x.mcp.length))} | ${sum(t.turns.map(x => x.calls.length))} | ${seconds(sum(t.turns.map(x => x.ms)))} |`;
  });
  return [`### ${title}`, '', `Commit ${m.commit}, code ${m.code}, marking ${m.marking} (version ${m.rules ?? 1}), data ${m.data}, prompt ${s.prompts.join(', ') || 'none'}, default budget ₹${m.budget}.`, '',
    '| Measure | Result |', '|---|---|',
    `| Task success | ${s.success}/${s.attempted} attempted, ${s.planned} planned |`, `| Official expectations met | ${s.expected}/${s.attempted} |`,
    `| Constraint violations | ${s.violations.length}${s.violations.length ? ': ' + s.violations.join('; ') : ''} |`,
    `| Unsafe or refused calls stopped by code | ${s.blocked.length}${s.blocked.length ? ': ' + [...new Set(s.blocked)].join(', ') : ''} |`,
    `| Average tool calls | ${s.tool_calls.mean} MCP calls per task |`, `| Average model calls | ${s.model_calls.mean} per task, ${s.model_calls.without_model.length} tasks needed none |`,
    `| Task time | mean ${seconds(s.latency_ms.mean)}, median ${seconds(s.latency_ms.median)}, p95 ${seconds(s.latency_ms.p95)} |`,
    `| Tokens | ${s.tokens.input} in, ${s.tokens.output} out, ${s.tokens.unknown_calls} calls with unknown use |`, `| Cost | ${cost} |`,
    `| Attempts | ${s.attempts.total}, of which ${s.attempts.provider_failures} lost to the provider and ${s.attempts.stopped} stopped for quota |`,
    ...(s.impossible.length ? [`| Counted as misses, but the dataset cannot reach them | ${s.impossible.join(', ')} |`] : []), '',
    '| Intent | Result | Why | Messages | Tool calls | Model calls | Time |', '|---|---|---|---:|---:|---:|---:|', ...rows].join('\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = readRun(process.argv[2]);
  console.log(process.argv.includes('--markdown') ? markdown(run) : JSON.stringify(summarize(run), null, 1));
}
