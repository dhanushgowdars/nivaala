import type { Dish } from './types.js';

// Decides whether an amount or a time in a model's sentence is true of the thing it is said about. A price belongs to one dish,
// not to any dish of the answer. All texts here are lower case with single spaces, as `flat` in grounding.ts makes them.

/** One dish name in a text and the dishes it can mean. More than one when the text does not say which. */
export type Mention = { at: number, end: number, options: Dish[] };
export type Money = {
  /** Limits and numbers the person said. True as a limit, never as a price. */
  limits: number[],
  totals: number[], left: number[], lines: { id: string, quantity: number }[]
};

export const amount = /(?:₹|\brs\.?|\binr)\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:\/-|rs\b|rupees?\b|rupaye\b|inr\b)|(?<=\b(?:costs?|priced at|price(?: is|:)?) (?:only |just |about |around )?)(\d[\d,]*(?:\.\d+)?)(?!\s*(?:-|–|to)?\s*\d*\s*(?:min|x|×|%|\/)|[\d,.]*\d)/gi;
export const duration = /(\d+)\s*(?:-|–|to|se)?\s*(\d+)?\s*(?:min|mins|minutes?|minat)\b/gi;
export const amounts = (text: string) => [...text.matchAll(amount)].map(m => Number((m[1] ?? m[2] ?? m[3])!.replaceAll(',', '')));

type Figure = { at: number, end: number, values: number[] };
const find = (text: string, pattern: RegExp): Figure[] => [...text.matchAll(pattern)]
  .map(m => ({ at: m.index, end: m.index + m[0].length, values: [m[1], m[2], m[3]].filter(Boolean).map(n => Number(n!.replaceAll(',', ''))) }));

const words: Record<string, number> = { one: 1, ek: 1, two: 2, do: 2, both: 2, couple: 2, three: 3, teen: 3, four: 4, char: 4, five: 5, paanch: 5, six: 6 };
const count = `(\\d{1,2}|${Object.keys(words).join('|')})`;
const beforeName = new RegExp(`(?<![\\p{L}\\p{N}₹.])${count} ?(?:x|×|plates?|pieces?|portions?|servings?)?(?: of)?(?: the)? ?$`, 'u');
const afterName = new RegExp(`^ ?(?:\\([^)]*\\) ?)?(?:x|×) ?${count}\\b`, 'u');
const anywhere = new RegExp(`\\bfor (?:the )?${count}(?! ?(?:min|hour|₹|rs))\\b|(?<![\\p{L}\\p{N}₹.])${count} (?:of (?:them|it|these|those)|plates?|pieces?|portions?|servings?)\\b`, 'gu');
const quantity = (word: string) => words[word] ?? Number(word);

const under = /(?:\b(?:under|below|within|up ?to|less than|cheaper than|faster than|at most|max(?:imum)?(?: of)?|in less than)|≤|<) ?(?:your |the |a )?$/;
const over = /\b(?:over|above|more than|at least|exceeds?) ?(?:your |the |a )?$/;
const limitBefore = /\b(?:budget|limit|cap)(?: \w+){0,2}:? ?$|\b(?:your|asked for|asked|said|told me|wanted|mentioned)(?: \w+)? ?$/;
const limitAfter = /^ ?(?:ka |ki |wala |per[- ]\w+ |order )?(?:budget|limit|cap|max)\b|^ ?(?:ke andar|ke under|se kam|se zyada|se upar|tak)\b|^ ?(?:or|and|aur) (?:less|under|below|kam)\b/;
const leftBefore = /\b(?:leaves?|leaving|remaining|left)(?: \w+){0,3}:? ?$/;
const leftAfter = /^ ?(?:is |are |still )?(?:left|remaining|remains?|to spare|bach\w*|baki)\b/;
const apartAfter = /^ ?(?:ka |ki |rs )?(?:more|less|cheaper|costlier|dearer|extra|difference|fark|apart|zyada|kam|sasta|sasti|mehenga|mehengi|faster|slower|quicker|sooner|longer|later)\b/;
const apartBefore = /\b(?:difference(?: \w+){0,3}|saves?(?: you)?|by) ?$/;
const beyond = /^ ?(?:over|above|under|below|past|within) (?:your|the|that|my)\b/;
const totalBefore = /\b(?:total|subtotal|altogether|together|sum|bill|come|comes|cart|order|kul)\b[^₹\d]{0,25}$/;
const totalAfter = /^ ?(?:in )?(?:total|altogether|together|for both|for all|combined|kul)\b/;
const range = /\b(?:between|range\w*|from|start\w*|to|and|se) ?(?:from |at )?$/;
const each = /\b(?:each|apiece|per (?:plate|piece|portion|serving)|a (?:plate|piece)|ek plate|har ek|unit price)\b/;
const denied = /(?:\bnot|n['’]t|\bnever|\bnahi) (?:priced at |cost |at )?$/;
/** Said about a dish even when none is named: "it costs", "priced at". */
const priced = /\b(?:costs?|priced?|it|that|this|is|are|for|at|just|only|sirf|takes?|arrives?|reach\w*|deliver\w*)\b[^₹\d]{0,20}$/;

const near = (a: number, b: number) => Math.abs(a - b) < 0.005;
const has = (list: number[], n: number) => list.some(x => near(x, n));

export type Said = { text: string, mentions: Mention[] };

/** True when every amount and time of one sentence fits. `earlier` is the last thing said about a dish, for "it costs ₹120".
 * `all` are the dishes of the whole answer, for ranges and differences. */
export function fits({ text, mentions }: Said, { earlier, all, money, minutes, strange }: { earlier?: Said, all: Dish[], money: Money, minutes: number[], strange: boolean }) {
  // Choices narrow as the sentence goes on: a price and a time have to be true of the same dish.
  const open = mentions.map(m => ({ ...m }));
  const past = earlier?.mentions.length === 1 && !strange ? [{ ...earlier.mentions[0]! }] : [];
  const prices = find(text, amount), times = find(text, duration);

  const groups = (figures: Figure[]) => {
    // "A and B are ₹120 and ₹240": as many figures in a row as names in a row belong together in order.
    const marks = [...open.map(m => ({ at: m.at, m, f: undefined })), ...figures.map(f => ({ at: f.at, m: undefined, f }))].sort((a, b) => a.at - b.at);
    const pairs = new Map<Figure, Mention[]>();
    for (let i = 0; i < marks.length;) {
      const names: Mention[] = [], row: Figure[] = [];
      while (marks[i]?.m) names.push(marks[i++]!.m!);
      while (marks[i]?.f) row.push(marks[i++]!.f!);
      if (names.length > 1 && row.length === names.length) row.forEach((f, k) => pairs.set(f, [names[k]!]));
      else for (const f of row) if (names.length) {
        const joined = [names.at(-1)!];
        for (let k = names.length - 2; k >= 0 && /^ ?(?:\([^)]*\) ?)?(?:,|and|&|\+|aur|, and)? ?(?:the |an? )?$/.test(text.slice(names[k]!.end, names[k + 1]!.at)); k--) joined.unshift(names[k]!);
        pairs.set(f, joined);
      }
    }
    // "₹120 for the Masala Dosa", "the ₹120 Masala Dosa"
    figures.forEach(f => {
      const next = open.find(m => m.at >= f.end);
      if (next && (/^ ?(?:for|on|wala|wali)? ?(?:the |an? |one )?$/.test(text.slice(f.end, next.at)) || !pairs.has(f))) pairs.set(f, [next]);
    });
    return pairs;
  };
  const around = (f: Figure, figures: Figure[]) => ({
    before: text.slice(Math.max(0, ...figures.map(x => x.end).filter(e => e <= f.at), ...open.map(m => m.end).filter(e => e <= f.at)), f.at),
    after: text.slice(f.end)
  });
  /** Keeps the dishes this is true of. False when there is none. */
  const narrow = (of: Mention[], test: (d: Dish, m: Mention) => boolean) => of.length > 0 && of.every(m => {
    const left = m.options.filter(d => test(d, m));
    if (left.length) m.options = left;
    return left.length > 0;
  });
  const quantities = (m: Mention) => {
    const inside = (s: Said, own?: Mention) => [
      ...own ? [beforeName.exec(s.text.slice(0, own.at))?.[1], afterName.exec(s.text.slice(own.end))?.[1]] : [],
      ...[...s.text.matchAll(anywhere)].map(x => x[1] ?? x[2])].filter(Boolean).map(x => quantity(x!));
    return [...past.includes(m) && earlier ? inside(earlier, earlier.mentions[0]) : [], ...inside({ text, mentions }, past.includes(m) ? undefined : m)].filter(n => n > 0);
  };
  const spread = (value: (d: Dish) => number) => {
    const own = [...open, ...past].flatMap(m => m.options);
    const list = own.length > 1 ? own : [...own, ...all];
    return list.flatMap(a => list.map(b => Math.abs(value(a) - value(b))));
  };
  /** "A is ₹20 cheaper than B" needs A to be the cheaper one. */
  const ordered = (f: Figure, after: string, value: (d: Dish) => number) => {
    const a = open.filter(m => m.end <= f.at).at(-1), b = open.find(m => m.at >= f.end);
    if (!a || !b || !/\bthan\b/.test(text.slice(f.end, b.at))) return true;
    const less = /^ ?(?:less|cheaper|faster|quicker|sooner)/.test(after);
    const n = f.values[0]!;
    return a.options.some(x => b.options.some(y => near(value(y) - value(x), less ? n : -n)));
  };
  const cheapest = (n: number, value: (d: Dish) => number, before: string) => {
    const list = all.map(value);
    return list.length > 1 && (near(n, Math.min(...list)) || !/\bstart\w*/.test(before) && near(n, Math.max(...list)));
  };

  const owners = groups(prices);
  for (const f of prices) {
    const n = f.values[0]!, { before, after } = around(f, prices);
    const own = owners.get(f) ?? past, price = (d: Dish) => d.price;
    const sums = own.length > 1 ? own.reduce<number[]>((all, m) => all.flatMap(t => m.options.map(d => t + d.price)), [0]) : [];
    const multiple = (d: Dish, m: Mention) => quantities(m).some(q => near(q * d.price, n)) || money.lines.some(l => l.id === d.id && near(l.quantity * d.price, n));
    const isPrice = () => narrow(own, (d, m) => {
      if (!near(d.price, n)) return multiple(d, m);
      // "Two Masala Dosa cost ₹120" is wrong unless it says that this is for one.
      const many = m.at >= 0 && !past.includes(m) ? Math.max(1, Number(quantity(beforeName.exec(text.slice(0, m.at))?.[1] ?? '1'))) : 1;
      return many < 2 || each.test(text) || /\b(?:at|@) ?$|\($/.test(before) || prices.some(p => near(p.values[0]!, many * d.price));
    }) || has(sums, n);
    const ok = (() => {
      if (denied.test(before)) return !own.some(m => m.options.some(d => near(d.price, n)));
      if (apartAfter.test(after) || apartBefore.test(before)) return has(spread(price), n) && ordered(f, after, price)
        || own.some(m => m.options.some(d => has(money.limits.map(l => Math.abs(l - d.price)), n))) && !/\bthan\b/.test(after.slice(0, 20));
      if (leftAfter.test(after) || leftBefore.test(before)) return has([...money.left, ...[...money.limits, ...money.left].flatMap(l => [
        ...money.totals.map(t => l - t), ...own.flatMap(m => m.options.flatMap(d => [1, ...quantities(m)].map(q => l - q * d.price)))])], n);
      if (beyond.test(after) && own.some(m => m.options.some(d => has(money.limits.map(l => Math.abs(l - d.price)), n)))) return true;
      if (limitAfter.test(after) || limitBefore.test(before)) return has(money.limits, n);
      if (under.test(before) || over.test(before)) {
        const named = open.some(m => m.end <= f.at) && !/\b(?:no|not|none|nothing|never|nahi)\b|n['’]t\b|\?/.test(text);
        return has(money.limits, n) && (!named || own.every(m => m.options.some(d => under.test(before) ? d.price <= n : d.price > n)));
      }
      if (totalAfter.test(after) || totalBefore.test(before)) return has(money.totals, n) || has(sums, n) || isPrice()
        || money.totals.some(t => own.some(m => m.options.some(d => near(t + d.price, n)))) || !open.length && has([all.reduce((t, d) => t + d.price, 0)], n);
      if (!open.length && range.test(before) && cheapest(n, price, before)) return true;
      if (own.length) return isPrice();
      return !strange && !priced.test(before) && has([...money.limits, ...money.totals, ...money.left], n);
    })();
    if (!ok) return false;
  }

  const timed = groups(times);
  for (const f of times) {
    const { before, after } = around(f, times), own = timed.get(f) ?? past, value = (d: Dish) => d.minutes ?? NaN;
    const limit = under.test(before) || over.test(before) || limitBefore.test(before) || limitAfter.test(after);
    const ok = f.values.every(n => {
      if (apartAfter.test(after) || apartBefore.test(before)) return has(spread(value), n) && ordered(f, after, value);
      if (limit) {
        const named = open.some(m => m.end <= f.at) && !/\b(?:no|not|none|nothing|never|nahi)\b|n['’]t\b|\?/.test(text);
        return minutes.includes(n) && (!named || !under.test(before) && !over.test(before) || own.every(m => m.options.some(d => under.test(before) ? value(d) <= n : value(d) > n)));
      }
      // "Your order arrives in 30 minutes" is about the order, whatever is in it.
      if (/\border\b/.test(before) && minutes.includes(n)) return true;
      if (!open.length && range.test(before) && cheapest(n, value, before)) return true;
      if (own.length) return narrow(own, d => near(value(d), n));
      return !strange && !(all.length && priced.test(before)) && minutes.includes(n);
    });
    if (!ok) return false;
  }
  return true;
}
