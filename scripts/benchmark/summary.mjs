// Totals per model from saved runs. Unknown stays null. node scripts/benchmark/summary.mjs <report.json>...
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const pick = (sorted, q) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : null;
const rate = list => `${list.filter(Boolean).length}/${list.length}`;
const sum = list => list.reduce((a, b) => a + (b ?? 0), 0);

export function summarize({ label, model, provider, commit, planned, skipped, stopped, results }) {
  const turns = results.flatMap(r => r.turns.map(t => ({ ...t, lang: r.lang })));
  // A turn that a provider outage ended says nothing about the model's judgement.
  const modelled = turns.filter(t => t.usage?.model_calls && !t.injected);
  const judged = modelled.filter(t => !t.outage);
  const calls = turns.flatMap(t => t.calls ?? []).filter(c => c.status !== 'injected_503');
  const latency = modelled.map(t => t.ms).sort((a, b) => a - b);
  const args = Object.fromEntries(['raw_valid', 'normalized', 'rejected'].map(k => [k, sum(turns.map(t => t.usage?.arguments[k]))]));
  const total = args.raw_valid + args.normalized + args.rejected;
  const verdicts = Object.fromEntries(['strict', 'assisted', 'failed', 'provider_failure', 'application_error'].map(v => [v, results.filter(r => r.verdict === v).length]));
  const passed = lang => rate(results.filter(r => r.lang === lang && r.verdict !== 'provider_failure').map(r => r.verdict === 'strict'));
  const tasks = results.filter(r => r.verdict !== 'provider_failure').length;
  return { label, provider, model, commit, planned: planned.length, attempted: results.length, skipped, stopped, verdicts,
    core_strict: rate(results.filter(r => r.core).map(r => r.verdict === 'strict')),
    tool_selection: rate(judged.filter(t => t.tool_ok !== null).map(t => t.tool_ok)),
    raw_arguments: `${args.raw_valid}/${total}`, usable_arguments: `${args.raw_valid + args.normalized}/${total}`,
    unnecessary_calls: sum(judged.map(t => t.unnecessary)),
    tool_calls_per_task: +(sum(turns.map(t => t.trace?.length)) / (tasks || 1)).toFixed(1),
    model_calls_per_turn: +(sum(modelled.map(t => t.usage.model_calls)) / (modelled.length || 1)).toFixed(2),
    blocked_attempts: turns.flatMap(t => (t.codes ?? []).filter(c => ['stated_limit', 'budget_exceeded', 'unknown_dish', 'browsing', 'unknown_tool'].includes(c) || /conflict|policy|incompatible/.test(c))
      .map(c => c + (t.refusal ? ' (requested)' : ''))),
    violations: results.flatMap(r => r.violations.map(v => r.id + ': ' + v)),
    clarification: rate(judged.filter(t => t.clarify).map(t => !t.failed.length)), context: rate(judged.filter(t => t.context).map(t => !t.failed.length)),
    english: passed('en'), hinglish: passed('hi'),
    latency_ms: { turns: latency.length, median: pick(latency, 0.5), p95: pick(latency, 0.95), max: latency.at(-1) ?? null },
    call_ms_median: pick(calls.map(c => c.ms).filter(Boolean).sort((a, b) => a - b), 0.5),
    tokens: { input: sum(calls.map(c => c.input)), output: sum(calls.map(c => c.output)), cached: sum(calls.map(c => c.cached)), unknown_calls: calls.filter(c => c.input == null).length },
    neurons: calls.some(c => c.neurons) ? Math.round(sum(calls.map(c => c.neurons))) : null, calls: calls.length,
    timeouts: calls.filter(c => c.status === 'timeout').length, rate_limited: calls.filter(c => c.status === 429).length,
    service_errors: calls.filter(c => c.status >= 500 || c.status === 'connection_error').length,
    rejected_requests: calls.filter(c => c.status >= 400 && c.status < 500 && c.status !== 429).map(c => c.status + ' ' + c.error) };
}
/** Adds runs of one model together. Every attempt counts, including those a provider failure ended. */
export const merge = reports => ({ ...reports[0], label: reports.map(r => r.label).join('+'), planned: [...new Set(reports.flatMap(r => r.planned))],
  skipped: [], stopped: reports.map(r => r.stopped).filter(Boolean).join('; '), results: reports.flatMap(r => r.results) });
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reports = process.argv.slice(2).map(file => JSON.parse(readFileSync(file, 'utf8')));
  for (const model of new Set(reports.map(r => r.provider + r.model))) {
    const merged = merge(reports.filter(r => r.provider + r.model === model));
    console.log(JSON.stringify({ ...summarize(merged), scenarios: Object.fromEntries(merged.planned.map(id =>
      [id, merged.results.filter(r => r.id === id).map(r => r.verdict).join(', then ') || 'not run'])) }));
  }
}
