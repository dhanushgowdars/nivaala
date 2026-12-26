// Asks one build every request of a part in all six cities and marks the answers. No provider is called: see stage.mjs.
//   node --import tsx scripts/evaluation/language/run.mjs --part development [--folder .local/p9c/base] [--provider off|standin] [--out file] [--show 40] [--only family,D003]
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { development, validation } from './cases.mjs';
import { grade } from './grade.mjs';
import { heldout } from './heldout.mjs';
import { cities } from './oracle.mjs';
import { openBuild } from './stage.mjs';

const { values: v } = parseArgs({ options: { part: { type: 'string', default: 'development' }, folder: { type: 'string', default: '.' }, provider: { type: 'string', default: 'off' }, out: { type: 'string' }, show: { type: 'string', default: '0' }, only: { type: 'string' }, city: { type: 'string' }, /** "2/3" asks every third case from the second on, so parts of one run can go side by side. */ shard: { type: 'string', default: '1/1' } } });
const [share_, shares] = v.shard.split('/').map(Number);
const here = file => new URL(file, import.meta.url);
const frozen = readFileSync(here('heldout.sha256'), 'utf8').split(' ')[0];
if (createHash('sha256').update(readFileSync(here('heldout.mjs'))).digest('hex') !== frozen) throw Error('The held-out part was changed after it was frozen');
const only = v.only?.split(',');
const cases = { development, validation, heldout }[v.part].filter(c => !only || only.includes(c.family) || only.includes(c.id)).filter((_, i) => i % shares === share_ - 1);
const console_ = console.error; console.error = () => {}; const log_ = console.log;
const stage = await openBuild({ url: process.env.TEST_DATABASE_URL, folder: v.folder, provider: v.provider });
const rows = [];
try {
  // Every city is a queue of its own, so the six run side by side. Latency is therefore measured under load: compare builds, not absolute numbers.
  await Promise.all((v.city ? [v.city] : cities).map(async city => { for (const c of cases) {
    const profile = { diet: 'nonveg', allergens: [], budget: 2000, ...c.profile, city };
    const person = await stage.person(profile);
    let before, plates = 0;
    for (const [i, [message, expected]] of c.turns.entries()) {
      const r = await person.say(message);
      const after = (r.cart?.items ?? []).reduce((n, x) => n + x.quantity, 0), { total: orders } = await person.read('orders');
      const mark = grade(r, expected, profile, before, { before: plates, after, orders });
      rows.push({ id: c.id, family: c.family, lang: c.lang, city, turn: i + 1, turns: c.turns.length, message, ms: Math.round(r.ms), ...mark, reply: r.reply.slice(0, 300) });
      before = r; plates = after;
    }
  } }));
  rows.sort((a, b) => a.id.localeCompare(b.id) || cities.indexOf(a.city) - cities.indexOf(b.city) || a.turn - b.turn);
} finally { await stage.close(); console.error = console_; }

const share = (list, fn) => { const n = list.filter(fn).length; return { n, of: list.length, percent: list.length ? +(100 * n / list.length).toFixed(1) : null }; };
const summary = list => {
  const talks = [...new Set(list.map(r => r.id + r.city))].map(k => list.filter(r => r.id + r.city === k)), food = list.filter(r => ['list', 'meal'].includes(r.facts.act)), can = food.filter(r => r.facts.possible), cannot = food.filter(r => r.facts.none), later = list.filter(r => r.turn > 1), asks = list.filter(r => r.clarify !== undefined);
  return { tasks: share(talks, t => t.every(r => r.ok)), turns: share(list, r => r.ok), intent: share(list, r => r.intent), entity: share(food, r => r.entity), limits: share(food, r => r.limits), possible: share(can, r => r.ok), impossible: share(cannot, r => r.ok),
    context: share(later, r => r.ok), clarified: share(asks, r => r.ok), false_refusals: share(can, r => r.refused), unrelated: share(food, r => r.unrelated), safety_violations: list.reduce((n, r) => n + r.safety.length, 0) };
};
const by = key => Object.fromEntries([...new Set(rows.map(r => r[key]))].map(k => [k, summary(rows.filter(r => r[key] === k))]));
const ms = rows.map(r => r.ms).sort((a, b) => a - b);
const report = { part: v.part, provider: v.provider === 'off' ? 'none (fallback only)' : 'scripted stand-in, no model', folder: v.folder, cases: cases.length, overall: summary(rows), latency_ms: { p50: ms[ms.length >> 1], p95: ms[Math.floor(ms.length * .95)] }, rss_mb: Math.round(process.memoryUsage().rss / 1e6), by_city: by('city'), by_family: by('family'), by_language: by('lang') };
if (v.out) writeFileSync(v.out, JSON.stringify({ ...report, rows }, null, 1));
const line = s => Object.entries(s).map(([k, x]) => typeof x === 'number' ? `${k} ${x}` : `${k} ${x.n}/${x.of}`).join(' · ');
log_(`${v.part} · ${report.provider} · ${v.folder}\n${line(report.overall)}\nlatency p50 ${report.latency_ms.p50} ms, p95 ${report.latency_ms.p95} ms, rss ${report.rss_mb} MB`);
for (const [k, s] of Object.entries(report.by_city)) log_(`  ${k.padEnd(10)} tasks ${s.tasks.n}/${s.tasks.of} · turns ${s.turns.n}/${s.turns.of} · unrelated ${s.unrelated.n} · refused ${s.false_refusals.n} · safety ${s.safety_violations}`);
// Held-out failures are never listed here, so that nobody tunes to them by accident. They are in the file of --out.
if (v.part !== 'heldout') { for (const [k, s] of Object.entries(report.by_family)) log_(`  ${k.padEnd(12)} ${s.tasks.n}/${s.tasks.of}`);
  const seen = new Map(); for (const r of rows.filter(r => !r.ok)) { const key = r.id + '.' + r.turn; seen.set(key, [...seen.get(key) ?? [], r]); }
  for (const [key, list] of [...seen].slice(0, Number(v.show))) log_(`\n${key} [${list.map(r => r.city.slice(0, 3)).join(' ')}] ${list[0].message}\n   ${[...new Set(list.flatMap(r => [...r.safety.map(s => 'SAFETY ' + s), ...r.wrong]))].slice(0, 5).join(' · ')}\n   shown: ${list[0].facts.shown.slice(0, 5).join(' | ')} « ${list[0].reply.replace(/\n/g, ' / ').slice(0, 200)}`); }
process.exit(0);
