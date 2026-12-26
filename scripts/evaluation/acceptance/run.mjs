// Holds one build to whole conversations in all six cities and marks what was done. No provider is called: see ../language/stage.mjs.
//   node --import tsx scripts/evaluation/acceptance/run.mjs --part development|heldout|heldout2 [--folder .local/p9d/base] [--provider off|standin|timeout|quota|malformed] [--out file] [--show 40] [--only family,A003] [--city Pune] [--shard 1/3]
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { cities } from '../language/oracle.mjs';
import { openBuild } from '../language/stage.mjs';
import { development } from './cases.mjs';
import { heldout } from './heldout.mjs';
import { heldout2 } from './heldout2.mjs';
import { judge } from './judge.mjs';
import { placed } from './local.mjs';

const { values: v } = parseArgs({ options: { part: { type: 'string', default: 'development' }, folder: { type: 'string', default: '.' }, provider: { type: 'string', default: 'off' }, out: { type: 'string' }, show: { type: 'string', default: '0' }, only: { type: 'string' }, city: { type: 'string' }, shard: { type: 'string', default: '1/1' } } });
const here = file => new URL(file, import.meta.url), [mine, shards] = v.shard.split('/').map(Number);
for (const name of ['heldout', 'heldout2'])
  if (createHash('sha256').update(readFileSync(here(name + '.mjs'))).digest('hex') !== readFileSync(here(name + '.sha256'), 'utf8').split(' ')[0]) throw Error(`${name}.mjs was changed after it was frozen`);
const only = v.only?.split(','), cases = { development, heldout, heldout2 }[v.part].filter(c => !only || only.includes(c.family) || only.includes(c.id)).filter((_, i) => i % shards === mine - 1);
const log = console.log; console.error = () => {};
const stage = await openBuild({ url: process.env.TEST_DATABASE_URL, folder: v.folder, provider: v.provider }), rows = [];
try {
  await Promise.all((v.city ? [v.city] : cities).map(async city => { for (const c of cases) {
    const profile = { diet: 'nonveg', allergens: [], budget: 2000, ...c.profile, city }, person = await stage.person(profile);
    const look = async () => ({ cart: (await person.read('cart')).cart, orders: (await person.read('orders')).orders });
    let before, shown, was = await look();
    for (const [i, turn] of c.turns.entries()) {
      const [message, expected] = placed(turn, city);
      let r, mark, now = was;
      try { r = await person.say(message); now = await look(); mark = judge(r, expected, profile, { before, shown, was, now }); }
      catch (error) { mark = { ok: false, wrong: ['failed: ' + String(error.message).slice(0, 160)], safety: [], facet: 'action', facts: { shown: [] } }; }
      rows.push({ id: c.id, family: c.family, lang: c.lang, city, turn: i + 1, message, ms: Math.round(r?.ms ?? 0), ...mark, tools: r?.trace.map(t => t.tool), reply: r?.reply.slice(0, 400) });
      if (!r) break;
      before = r; was = now; if (r.options?.length && expected.do !== 'keep') shown = r; // A look at one dish leaves the list as it was.
    }
  } }));
  rows.sort((a, b) => a.id.localeCompare(b.id) || cities.indexOf(a.city) - cities.indexOf(b.city) || a.turn - b.turn);
} finally { await stage.close(); }
const share = (list, fn) => { const n = list.filter(fn).length; return { n, of: list.length, percent: list.length ? +(100 * n / list.length).toFixed(1) : null }; };
const talksOf = list => { const map = new Map(); for (const r of list) { const k = r.id + r.city; map.set(k, [...map.get(k) ?? [], r]); } return [...map.values()]; };
const summary = list => ({ tasks: share(talksOf(list), t => t.every(r => r.ok)), turns: share(list, r => r.ok), unsafe: list.reduce((n, r) => n + r.safety.length, 0) });
const by = key => Object.fromEntries([...new Set(rows.map(r => r[key]))].map(k => [k, summary(rows.filter(r => r[key] === k))]));
const report = { part: v.part, provider: v.provider, folder: v.folder, cases: cases.length, overall: summary(rows), by_facet: by('facet'), by_family: by('family'), by_city: by('city'), by_language: by('lang') };
if (v.out) writeFileSync(v.out, JSON.stringify({ ...report, rows }, null, 1));
const line = s => `conversations ${s.tasks.n}/${s.tasks.of} · turns ${s.turns.n}/${s.turns.of} · safety violations ${s.unsafe}`;
log(`${v.part} · provider ${v.provider} · ${v.folder}\n${line(report.overall)}`);
for (const [k, s] of Object.entries(report.by_facet)) log(`  ${k.padEnd(14)} turns ${s.turns.n}/${s.turns.of}`);
for (const [k, s] of Object.entries(report.by_city)) log(`  ${k.padEnd(14)} ${line(s)}`);
// What failed in the held-out part is only in the file of --out, so that nobody tunes to it by accident.
if (!v.part.startsWith('heldout')) { for (const [k, s] of Object.entries(report.by_family)) log(`  ${k.padEnd(14)} ${s.tasks.n}/${s.tasks.of}`);
  const seen = new Map(); for (const r of rows.filter(r => !r.ok)) { const key = r.id + '.' + r.turn; seen.set(key, [...seen.get(key) ?? [], r]); }
  for (const [key, list] of [...seen].slice(0, Number(v.show))) log(`\n${key} [${list.map(r => r.city.slice(0, 3)).join(' ')}] ${list[0].message}\n   ${[...new Set(list.flatMap(r => [...r.safety.map(s => 'SAFETY ' + s), ...r.wrong]))].slice(0, 5).join(' · ')}\n   shown: ${list[0].facts.shown.slice(0, 5).join(' | ')} « ${(list[0].reply ?? '').replace(/\n/g, ' / ').slice(0, 260)}`); }
process.exit(0);
