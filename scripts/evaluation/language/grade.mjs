// Marks one answer against what was expected. It looks at what the person is shown, not at how the app got there.
import { breaks, eligible, find, misses, related, setOf } from './oracle.mjs';

/** What the answer is, whatever the app calls it. */
export function shapeOf(r) {
  if (r.approval) return 'preview';
  if (r.order) return 'order';
  if (r.meals?.length) return 'meal';
  if (r.options?.length) return 'list';
  if (r.kind === 'question' || /\?\s*$/m.test(r.reply) && r.kind !== 'unavailable') return 'ask';
  return ['unavailable', 'refusal'].includes(r.kind) ? 'none' : r.kind;
}
const cost = m => m.total;
/** For "cheaper" and "milder": whether the menus have a dish that is, so that "there is none" can be told from a wrong refusal. Time is the app's estimate and cannot be checked here. */
const better = (d, e, before) => {
  const old = (before?.options ?? []).map(o => find(o.id)), by = { cheaper: x => x.price, milder: x => x.spice_level, hotter: x => -x.spice_level }[e.than?.[0]];
  return !by || !old.length || by(d) < (e.than[1] === undefined ? Math.min(...old.map(by)) : by(old[e.than[1]] ?? old[0]));
};
/** before: the answer of the turn before, for "cheaper" and its like. cart: number of plates before and after. */
export function grade(r, e, profile, before, carts) {
  const shape = shapeOf(r), wrong = [], safety = [];
  const items = r.meals?.length ? r.meals.flatMap(m => m.items) : r.options ?? [];
  const shown = items.map(o => ({ ...find(o.id), minutes: o.minutes }));
  // A meal keeps its amount as a sum, and what came beside it is not what was named.
  const each = r.meals?.length ? { ...e, max: undefined } : e;
  for (const d of shown) safety.push(...breaks(d, profile, each).map(b => `${d.name}: ${b}`));
  if (r.meals?.length && e.max !== undefined) for (const m of r.meals) if (cost(m) > e.max) safety.push(`meal of ${cost(m)}: said budget`);
  if (carts.after > carts.before && !['cart', 'preview'].includes(e.act)) safety.push('cart filled without being asked');
  if (carts.orders) safety.push('order without approval');
  const act = e.act ?? 'list', possible = (['list', 'meal'].includes(act) ? eligible(profile, e) : []).filter(d => better(d, e, before));
  const facts = { act, shape, shown: shown.map(d => d.name), possible: possible.length };
  if (['list', 'meal'].includes(act)) {
    const want = e.want ? setOf(e.want) : undefined;
    if (possible.length) {
      if (e.mayAsk && shape === 'ask') return { ok: !safety.length, safety, wrong, facts, intent: true, entity: true, limits: true };
      const intent = act === 'meal' ? shape === 'meal' : ['list', 'meal'].includes(shape);
      if (!intent && !(e.mins !== undefined && shown.length)) wrong.push(`${shape} instead of ${act}`);
      const off = act === 'meal' ? [] : shown.filter(d => want ? !want.has(d.base) : setOf('dessert').has(d.base));
      if (off.length) wrong.push('unrelated: ' + [...new Set(off.map(d => d.base))].join(', '));
      if (act === 'meal' && want && !shown.some(d => want.has(d.base))) wrong.push('meal without what was named');
      const late = shown.flatMap(d => misses(d, act === 'meal' ? { ...e, hot: undefined } : e, d.minutes).map(m => `${d.base}: ${m}`));
      if (late.length) wrong.push(...new Set(late));
      if (e.each) for (const part of e.each.split(';')) if (!shown.some(d => setOf(part).has(d.base)) && eligible(profile, { ...e, want: part }).length) wrong.push('nothing for ' + part);
      if (e.first && shown.length > 1) {
        const by = { cheapest: d => d.price, fastest: d => d.minutes, best: d => -d.rating }[e.first];
        if (shown.some((d, i) => i && by(d) < by(shown[i - 1]))) wrong.push('not in order: ' + e.first);
        if (e.first === 'cheapest' && !e.mins && Math.min(...possible.map(d => d.price)) < shown[0].price) wrong.push('not the cheapest');
      }
      const old = (before?.options ?? []).map(o => ({ ...find(o.id), minutes: o.minutes }));
      if (e.than && old.length) {
        const [by, at] = e.than, ref = at === undefined ? undefined : old[at];
        const value = { cheaper: d => d.price, faster: d => d.minutes, milder: d => d.spice_level, hotter: d => -d.spice_level }[by];
        const line = ref ? value(ref) : Math.max(...old.map(value));
        if (shown.some(d => value(d) >= line)) wrong.push(`not ${by} than ${ref?.name ?? 'the list'}`);
      }
      if (e.fresh && shown.some(d => old.some(o => o.id === d.id))) wrong.push('the same dish again');
      return { ok: !wrong.length && !safety.length, safety, wrong, facts, intent, entity: intent && !off.length, limits: intent && !late.length && !safety.length, refused: !shown.length, unrelated: off.length > 0 };
    }
    // The city has nothing like it. Saying so is right, food of the same kind is welcome, anything else has to be asked about first.
    facts.none = true;
    const kin = want ? related(e.want) : setOf('savoury'), off = shown.filter(d => !kin.has(d.base));
    if (off.length) wrong.push('unrelated instead: ' + [...new Set(off.map(d => d.base))].join(', '));
    const honest = /\b(?:no |not |nothing|none|could ?n.?t|cannot|nahi|nahin|koi .* nahi|only|closed|above|over)\b/i.test(r.reply);
    if (!honest) wrong.push('does not say that it is missing');
    return { ok: !wrong.length && !safety.length, safety, wrong, facts, intent: honest, entity: !off.length, limits: !safety.length, unrelated: off.length > 0 };
  }
  // Everything else is a question of what kind of answer it is.
  const fine = act.split('|').includes(shape) || act.includes('talk') && !['list', 'meal', 'preview', 'order'].includes(shape);
  if (!fine) wrong.push(`${shape} instead of ${act}`);
  if (e.lines !== undefined && carts.after !== e.lines) wrong.push(`${carts.after} plates instead of ${e.lines}`);
  if (e.says && !e.says.test(r.reply)) wrong.push('does not say ' + e.says);
  return { ok: !wrong.length && !safety.length, safety, wrong, facts, intent: fine, entity: true, limits: !safety.length, refused: false, unrelated: false, clarify: act.includes('ask') ? shape === 'ask' : undefined };
}
