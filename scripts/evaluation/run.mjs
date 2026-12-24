// Official M6 evaluation. Build first: npm run evaluate -- <provider> [model] [options], or npm run evaluate -- --scripted
//   --intents pilot|all|1,3-5   pilot is 1,3,4,5,11,12        --supplemental   two extra cases, always reported apart
//   --label name                same label resumes that run    --budget 500     used only when an intent has none
//   --only 1,3                  part of the planned intents. The rest stays open for the next session of the same run
//   --reserve 40                requests kept for production   --max-calls 60   most requests for the whole run, 80 at most
//   --per-case 8                most requests for one intent   --max-tokens n   most tokens for the whole run
//   --rpm n                     for providers without token headers
// No request is sent only to read the quota. The first answer reports it, and without a report the run stops.
// PG_DUMP may name pg_dump, to keep a copy of the database before it is dropped.
// BENCH_DATABASE_URL must be a loopback PostgreSQL server. Transcripts stay in .local/eval, outside Git.
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { openStage, provider as boundary, revision } from '../benchmark/harness.mjs';
import { ledger } from '../benchmark/quota.mjs';
import { allowance } from './budget.mjs';
import { evaluate } from './evaluate.mjs';
import { version } from './grade.mjs';
import { load, select, supplemental } from './intents.mjs';
import { recorder } from './recorder.mjs';
import { markdown } from './report.mjs';
import { send as script } from './scripted.mjs';
import { openRun } from './store.mjs';

const { positionals: [provider, model], values } = parseArgs({ allowPositionals: true, options: {
  scripted: { type: 'boolean', default: false }, supplemental: { type: 'boolean', default: false }, intents: { type: 'string', default: 'pilot' }, label: { type: 'string', default: 'run' }, only: { type: 'string' }, 'per-case': { type: 'string', default: '8' }, 'max-tokens': { type: 'string', default: '110000' },
  budget: { type: 'string', default: '500' }, reserve: { type: 'string', default: '40' }, 'max-calls': { type: 'string', default: '60' }, rpm: { type: 'string', default: '0' }, neurons: { type: 'string', default: '3000' } } });
if (values.scripted ? provider : !provider) throw Error('Name one provider, or use --scripted alone');
const number = key => { const n = Number(values[key]); if (!Number.isFinite(n) || n < 0) throw Error('Invalid --' + key); return n; };
const [reserve, most, perCase, tokens, rpm, neurons, budget] = ['reserve', 'max-calls', 'per-case', 'max-tokens', 'rpm', 'neurons', 'budget'].map(number);
if (most > 80) throw Error('--max-calls is 80 at most');
if (!/^[\w.-]+$/.test(values.label)) throw Error('Use letters, digits, dots and dashes in --label');

const { config } = await import('../../dist/genie/provider.mjs');
const keys = values.scripted ? { AI_PROVIDER: 'groq', GROQ_API_KEY: 'scripted', GROQ_MODEL: 'scripted' } : { ...process.env, AI_PROVIDER: provider, ...(model ? { [provider.toUpperCase() + '_MODEL']: model } : {}) };
const chosen = config(keys.AI_PROVIDER, keys);
const data = load();
const intents = values.supplemental ? supplemental : select(data.intents, values.intents);
const now = values.only ? select(intents, values.only) : intents;
/** The compiled code that is really being tested, so a changed or stale build cannot join an older run. */
const code = createHash('sha256');
for (const file of readdirSync('dist', { recursive: true }).map(String).filter(f => /\.m?js$/.test(f)).sort()) code.update(file.replaceAll('\\', '/')).update(readFileSync('dist/' + file));
/** The marking scheme belongs to the result as much as the code does. */
const marking = createHash('sha256');
for (const file of ['evaluation/customer', 'evaluation/evaluate', 'evaluation/grade', 'evaluation/intents', 'benchmark/harness']) marking.update(readFileSync(`scripts/${file}.mjs`, 'utf8').replaceAll('\r\n', '\n'));
const folder = `.local/eval/${values.scripted ? 'scripted' : 'real'}-${values.label}`;
const run = openRun(folder, { scripted: values.scripted, provider: values.scripted ? 'none' : provider, model: chosen.model, commit: revision(), code: code.digest('hex').slice(0, 16), marking: marking.digest('hex').slice(0, 12), rules: version, data: data.fingerprint,
  budget, supplemental: values.supplemental, intents: intents.map(x => x.id) });

const use = ledger('.local/bench/quota.json');
const trace = folder + '/trace.jsonl';
const saved = existsSync(trace) ? readFileSync(trace, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)).filter(x => x.kind === 'model') : [];
const allowed = values.scripted ? undefined : allowance({ reserve, most, perCase, tokens, tokensPerCase: perCase * 2300, reports: provider === 'groq',
  saved: saved.map(x => ({ at: Date.parse(x.at), left: x.limits?.left, tokens: x.counted_tokens })) });
const seen = recorder(trace, { provider: chosen.provider, model: chosen.model, budget: allowed });
globalThis.fetch = seen.local;
const other = () => seen.wrong() || (use.used(provider) >= neurons ? 'neuron cap for today' : '');
const guard = () => allowed ? other() || allowed.call() : '';
const watched = boundary({ rpm, guard, send: values.scripted ? script : seen.send, onCall(call) {
  if (call.neurons) use.add(provider, call.neurons);
  const { status, ms, input, output, cached } = call;
  run.write({ type: 'call', status, ms, input, output, cached });
} });
const watchedRun = { ...run, write(event) { if (event.type === 'start') seen.begin(event.id); run.write(event); } };
// Only the catalogue is loaded. The intents and their expected outcomes never reach the application.
const stage = await openStage(process.env.BENCH_DATABASE_URL, { restaurants: data.restaurants, dishes: data.dishes }, 'eval');
try {
  const reason = await evaluate({ intents: now, data, run: watchedRun, stage, budget, watched, stop: () => allowed ? other() || allowed.task() : '',
    env: { ...keys, AI_FALLBACK: '', AI_DAILY_CALLS: '100000', GENIE_STATE_KEY: randomBytes(32).toString('base64') },
    report: a => console.log(`${String(a.id).padEnd(3)} ${(a.status === 'graded' ? a.success ? 'pass' : 'miss' : a.status).padEnd(16)} ${a.outcome.padEnd(12)} ${a.turns.map(t => t.ms + 'ms/' + t.calls.length).join(' ')}  ${[...(a.checks ?? []).filter(c => c.status !== 'pass').map(c => `${c.name} ${c.status} ${c.detail}`), ...a.violations ?? []].join('; ')}`) });
  if (reason) console.log('Stopped: ' + reason + '. Run the same command again to continue.');
  if (allowed) console.log('Used:', JSON.stringify(allowed.state()));
} finally {
  if (process.env.PG_DUMP) execFileSync(process.env.PG_DUMP, ['-Fc', '-f', `${folder}/database-${Date.now()}.dump`, process.env.DATABASE_URL]);
  await stage.close();
}
writeFileSync(folder + '/report.md', markdown(run) + '\n');
console.log('\n' + markdown(run));
