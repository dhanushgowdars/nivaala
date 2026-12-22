// Official M6 evaluation. Build first: npm run evaluate -- <provider> [model] [options], or npm run evaluate -- --scripted
//   --intents pilot|all|1,3-5   pilot is 1,3,4,5,11,12        --supplemental   two extra cases, always reported apart
//   --label name                same label resumes that run    --budget 500     used only when an intent has none
//   --reserve 40                requests kept for production   --max-calls 60   most model calls this session
//   --rpm n                     for providers without token headers
// BENCH_DATABASE_URL must be a loopback PostgreSQL server. Transcripts stay in .local/eval, outside Git.
import { createHash, randomBytes } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { openStage, provider as boundary, revision } from '../benchmark/harness.mjs';
import { blocked, ledger, remaining } from '../benchmark/quota.mjs';
import { evaluate } from './evaluate.mjs';
import { load, select, supplemental } from './intents.mjs';
import { markdown } from './report.mjs';
import { send as script } from './scripted.mjs';
import { openRun } from './store.mjs';

const { positionals: [provider, model], values } = parseArgs({ allowPositionals: true, options: {
  scripted: { type: 'boolean', default: false }, supplemental: { type: 'boolean', default: false }, intents: { type: 'string', default: 'pilot' }, label: { type: 'string', default: 'run' },
  budget: { type: 'string', default: '500' }, reserve: { type: 'string', default: '40' }, 'max-calls': { type: 'string', default: '60' }, rpm: { type: 'string', default: '0' }, neurons: { type: 'string', default: '3000' } } });
if (values.scripted ? provider : !provider) throw Error('Name one provider, or use --scripted alone');
const number = key => { const n = Number(values[key]); if (!Number.isFinite(n) || n < 0) throw Error('Invalid --' + key); return n; };
const [reserve, most, rpm, neurons, budget] = ['reserve', 'max-calls', 'rpm', 'neurons', 'budget'].map(number);
if (!/^[\w.-]+$/.test(values.label)) throw Error('Use letters, digits, dots and dashes in --label');

const { config } = await import('../../dist/genie/provider.mjs');
const keys = values.scripted ? { AI_PROVIDER: 'groq', GROQ_API_KEY: 'scripted', GROQ_MODEL: 'scripted' } : { ...process.env, AI_PROVIDER: provider, ...(model ? { [provider.toUpperCase() + '_MODEL']: model } : {}) };
const chosen = config(keys.AI_PROVIDER, keys);
const data = load();
const intents = values.supplemental ? supplemental : select(data.intents, values.intents);
/** The compiled code that is really being tested, so a changed or stale build cannot join an older run. */
const code = createHash('sha256');
for (const file of readdirSync('dist', { recursive: true }).map(String).filter(f => /\.m?js$/.test(f)).sort()) code.update(file.replaceAll('\\', '/')).update(readFileSync('dist/' + file));
/** The marking scheme belongs to the result as much as the code does. */
const marking = createHash('sha256');
for (const file of ['evaluation/customer', 'evaluation/evaluate', 'evaluation/grade', 'evaluation/intents', 'benchmark/harness']) marking.update(readFileSync(`scripts/${file}.mjs`, 'utf8').replaceAll('\r\n', '\n'));
const folder = `.local/eval/${values.scripted ? 'scripted' : 'real'}-${values.label}`;
const run = openRun(folder, { scripted: values.scripted, provider: values.scripted ? 'none' : provider, model: chosen.model, commit: revision(), code: code.digest('hex').slice(0, 16), marking: marking.digest('hex').slice(0, 12), data: data.fingerprint,
  budget, supplemental: values.supplemental, intents: intents.map(x => x.id) });

const use = ledger('.local/bench/quota.json');
let calls = 0;
const guard = limits => values.scripted ? '' : blocked(limits, reserve) || (calls >= most ? `${most} model calls were allowed in this session` : '') || (use.used(provider) >= neurons ? 'neuron cap for today' : '');
if (!values.scripted && intents.some(x => !run.finished(x.id))) {
  const limits = await remaining(chosen);
  const reason = guard(limits);
  console.log('Quota:', JSON.stringify(limits));
  if (reason) { console.error('Not started: ' + reason); process.exit(3); }
}
const watched = boundary({ rpm, guard, ...(values.scripted ? { send: script } : {}), onCall(call) {
  if (call.status !== 'not_sent') calls++;
  if (call.neurons) use.add(provider, call.neurons);
  const { status, ms, input, output, cached } = call;
  run.write({ type: 'call', status, ms, input, output, cached });
} });
// Only the catalogue is loaded. The intents and their expected outcomes never reach the application.
const stage = await openStage(process.env.BENCH_DATABASE_URL, { restaurants: data.restaurants, dishes: data.dishes }, 'eval');
try {
  const reason = await evaluate({ intents, data, run, stage, budget, watched, stop: () => guard(watched.limits()),
    env: { ...keys, AI_FALLBACK: '', AI_DAILY_CALLS: '100000', GENIE_STATE_KEY: randomBytes(32).toString('base64') },
    report: a => console.log(`${String(a.id).padEnd(3)} ${(a.status === 'graded' ? a.success ? 'pass' : 'miss' : a.status).padEnd(16)} ${a.outcome.padEnd(12)} ${a.turns.map(t => t.ms + 'ms/' + t.calls.length).join(' ')}  ${[...(a.checks ?? []).filter(c => c.status !== 'pass').map(c => `${c.name} ${c.status} ${c.detail}`), ...a.violations ?? []].join('; ')}`) });
  if (reason) console.log('Stopped: ' + reason + '. Run the same command again to continue.');
} finally { await stage.close(); }
writeFileSync(folder + '/report.md', markdown(run) + '\n');
console.log('\n' + markdown(run));
