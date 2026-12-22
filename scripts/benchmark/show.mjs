// Prints a saved run as a transcript. node scripts/benchmark/show.mjs <report.json> [scenario]
import { readFileSync } from 'node:fs';
const [file, only] = process.argv.slice(2);
for (const r of JSON.parse(readFileSync(file, 'utf8')).results.filter(r => !only || only.split(',').includes(r.id))) {
  console.log(`\n=== ${r.id} ${r.verdict} ${r.violations.join('; ')}`);
  for (const t of r.turns) console.log(`> ${t.say}\n< ${t.reply}\n  ${(t.calls ?? []).map(c => `${c.status} ${c.ms}ms in${c.input} out${c.output} ${(c.proposed ?? []).map(p => p.name + p.args).join(' ')}`).join('\n  ')}\n  codes ${t.codes} | FAIL ${t.failed.join('; ')}`);
}
