import { feelings, feelsLike, type Feel, type Suit } from '../commerce/taxonomy.js';
import type { Order } from './choice.js';
import { joinPairs, type Food, type Lexicon, type Notion } from './lexicon.js';
import { forToday, someHeat } from './craving.js';
import { ranking, unread } from './understand.js';
import { plain } from './spelling.js';

// What a message asks for, in parts that can be checked one by one (9C): the foods and kinds that are wanted, those that are not, the taste,
// and what stayed unclear. Amounts, time, diet and allergens have readers of their own, see restrictions.ts, support.ts and allergies.ts. This
// one repairs the spelling for them first. It reads words in their clause, so "not spicy" is no wish for spice, and "biryani, no wait, noodles" is noodles.
// It never approves, orders or loosens anything.

export type Want = { /** As it is written on the menus. */ said: string, /** Words of a name. */ dish?: string, families?: string[], category?: string, /** How it should taste or feel, as the table in taxonomy.ts has it. */ feels?: Feel[], /** Sold nowhere here: what comes closest stands in the other fields. */ absent?: true,
  /** "And", "or" or a new clause stands before it, so it is a wish of its own and not one more word about the last. */ apart?: true };
export type Frame = {
  wants: Want[], /** Foods and kinds that were turned down. */ not: { words: string[], families: string[] }, suits: Suit[], heat?: 'hot' | 'mild' | 'some', mode?: Order,
  /** Words that may be a food and are on no menu. */ unknown: string[],
  /** Something about food was understood: a food, a kind or a taste. */ clear: boolean
};

/** What comes after one of these takes the place of what came before it. */
const turns = /(?:^|[\s,.;!-]+)(?:no wait|wait no|(?:oh |ah )?(?:sorry|oops)[, ]+(?:i (?:mean|meant)|not that|make (?:it|that))|i (?:mean|meant)|actually(?: no)?|scratch that|on second thoughts?|never ?mind(?: that)?|forget (?:it|that|about (?:it|that))|make (?:it|that) (?=[a-z])|(?:arre?y? )?nahi+n? nahi+n?|(?:arre?y? )(?:nahi+n?|ruko)|matlab|balki|rehne do|chhodo(?: ye| yeh| wo| woh)?)(?=[\s,.;!:-])[\s,.;!:-]*/gi;
/** The last version of what was said, and what it replaced. Nothing is dropped when no request follows. */
export function revised(message: string) {
  let at = 0, end = 0;
  for (const m of message.matchAll(turns)) if (/[\p{L}\p{N}]/u.test(message.slice(m.index + m[0].length)) && /[\p{L}\p{N}]/u.test(message.slice(0, m.index))) { at = m.index; end = m.index + m[0].length; }
  return end ? { now: message.slice(end), before: message.slice(0, at), /** "Mithai rehne do, kuch namkeen" turns the first down. It is no wish that still stands. */ refused: /(?:rehne do|chhodo)/i.test(message.slice(at, end)) } : { now: message, before: '', refused: false };
}

/** The message with misspelt words about food and taste put right. No word that could be a yes, an order or a number is ever changed or made. */
export function mended(message: string, lexicon: Lexicon) {
  return message.replace(/(?<![\p{L}\p{M}\p{N}@.])\p{L}{4,}(?![\p{L}\p{M}\p{N}@])/gu, word => {
    const low = word.toLowerCase(), right = lexicon.spelled(low);
    // Plurals and other words for the same thing are right as they are.
    return !right || right === low || low.startsWith(right) || right.startsWith(low) && low.length > 3 ? word : right;
  });
}

const before = new Set('no not without minus except avoid skip exclude forget drop dont doesnt isnt wont cant cannot never nothing neither nor hate dislike bina bagair less'.split(' '));
const after = new Set('nahi nahin mat alawa bajaye rehne chhod chhodo chodo chhodke chhodkar hatake hatao bina'.split(' '));
/** Refusals that are none. */
const harmless = / (?:cant (?:wait|resist|stop|get enough)|dont (?:know|mind|care|have (?:much|a lot|any idea))|not (?:sure|only|just|bad)|why not|no (?:problem|worries|idea|rush|hurry|more than|less than)|not (?:more|less|over|above) than|nahi (?:to|toh) )(?= |$)/g;
const tired = / (?:(?:sick|tired|bored|fed up) (?:of|with)|(?:anything|everything|something) (?:but|except|other than)|other than|instead of|apart from|had enough (?:of)?|(?:do not|did not) (?:want|like)|allergic to) /g;
const opens = new Set('but lekin par magar just only sirf instead then phir so give show want need get i'.split(' '));
const links = new Set('ki ka ke ko se wala wali wale type style and or aur ya with'.split(' '));

/** One thing to look for: every food it may be, and the search that finds exactly those. */
export type Goal = { said: string, foods: Food[], args: Record<string, any>, /** The taste or texture it stands for. */ feels?: Feel[], absent?: true, /** What comes closest to a dish no menu has, the closest first. */ near?: Food[][] };
const only = (list: Food[], other: Food[]) => list.filter(f => other.includes(f));

/** A search that finds these foods and no others. The tool can leave kinds and names out and cannot take several, so a set no single word names is asked for by what is beside it. */
export function searchFor(foods: Food[], lexicon: Lexicon, said = ''): Record<string, any> {
  const same = (list: Food[]) => list.length === foods.length && only(list, foods).length === foods.length;
  if (said && same(lexicon.named(said.split(' ')))) return { dish: said };
  const word = foods[0]?.words.find(w => !lexicon.weak(w) && same(lexicon.named([w])));
  if (word) return { dish: word };
  return searchForAll(foods, lexicon);
}
/** The same by kinds and names only, never by one word, for a search that others are merged into. */
export function searchForAll(foods: Food[], lexicon: Lexicon) {
  const families = [...new Set(foods.map(f => f.family))], rest = lexicon.foods.filter(f => families.includes(f.family) && !foods.includes(f));
  return { exclude_families: lexicon.beside(families), ...(rest.length ? { exclude_dish: rest.map(f => f.name).join(', ') } : {}) } as Record<string, any>;
}
/** The foods a want means. */
const meant = (w: Want, lexicon: Lexicon) => lexicon.foods.filter(f => !!w.dish && lexicon.named(w.dish.split(' ')).includes(f) || !!w.families?.includes(f.family) || !!w.category && f.categories.includes(w.category) || !!w.feels && w.feels.every(x => feelsLike(f.name, x)));

/** What to look for, one goal for each wish. "Chicken curry" is a curry with chicken, "dosa or idli" are two. */
export function goals(frame: Frame, lexicon: Lexicon): Goal[] {
  const out: (Goal & { from: Want[] })[] = [];
  for (const w of frame.wants) {
    const foods = meant(w, lexicon), last = out.at(-1), both = last && !last.absent && !w.absent && !w.apart ? only(last.foods, foods) : [];
    // "Crunchy" beside a food that is never that says nothing more about it.
    if (w.feels && last && !last.absent && !both.length) continue;
    // "Fish curry" is the name of one dish. When no menu has it, what comes closest is other fish and other curries, and never a fish of its own.
    if (last && !both.length && !w.apart && !w.feels && !(w.absent && last.absent) && last.from.length === 1 && lexicon.part(last.from[0]!.dish ?? last.said) && !lexicon.part(w.dish ?? w.said) && (!w.category || w.absent)) {
      const near = [...new Set([...last.foods, ...foods])], styles = new Set(last.foods.map(f => f.categories[0]));
      // A prawn curry first, then a fish fry, and only then a curry of something else.
      const rings = [styles.size === 1 ? foods.filter(f => f.categories.some(c => styles.has(c))) : [], last.foods, foods].filter(ring => ring.length);
      out[out.length - 1] = { said: `${last.said} ${w.said}`, foods: near, absent: true, near: rings, from: [...last.from, w], args: { dish: `${last.said} ${w.said}` } };
    } else if (last && both.length) out[out.length - 1] = { said: `${last.said} ${w.said}`, foods: both, ...(last.feels || w.feels ? { feels: [...last.feels ?? [], ...w.feels ?? []] } : {}), args: searchFor(both, lexicon), from: [...last.from, w] };
    else out.push({ said: w.said, foods, ...(w.feels ? { feels: w.feels } : {}), ...(w.absent ? { absent: true as const } : {}), from: [w], args: !foods.length ? { dish: w.said } : w.category && !w.dish && !w.families ? { category: w.category } : searchFor(foods, lexicon, w.dish) });
  }
  return out.map(({ from: _, ...goal }) => goal);
}

/** The foods a search is about, or nothing when it names none and any food would do. */
export function aboutOf(query: Record<string, any>, lexicon: Lexicon): Food[] | undefined {
  const dessert = !!query.suits?.includes('dessert');
  if (!query.dish && !query.category && !dessert && !query.suits?.includes('snacks') && (query.exclude_families?.length ?? 0) < lexicon.families.length / 2) return;
  const all = query.dish ? String(query.dish).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w && !/^(?:jain|vegetarian)$/.test(w)).map(w => lexicon.look(w)?.food ?? w) : [];
  const out = String(query.exclude_dish ?? '').split(',').map(p => p.trim().toLowerCase()).filter(Boolean);
  return (all.length ? lexicon.named(all) : lexicon.foods).filter(f => (!query.category || f.categories.includes(query.category)) && (!query.suits?.length || query.suits.every((s: Suit) => f.suits.includes(s)))
    && !query.exclude_families?.includes(f.family) && !out.some(p => p.split(' ').every(w => f.words.includes(w))));
}
/** What is like these foods, the closest first: the same kind, then the same ingredient, then the same kitchen style. Nothing else is. */
export function kinOf(foods: Food[], lexicon: Lexicon): Food[][] {
  const families = new Set(foods.map(f => f.family)), words = (foods[0]?.words ?? []).filter(w => !lexicon.weak(w) && foods.every(f => f.words.includes(w))), styles = new Set(foods.map(f => f.categories[0]));
  const sweet = foods.length > 0 && foods.every(f => f.suits.includes('dessert')), green = foods.every(f => f.veg);
  // Nobody who asked for dal is helped by a chicken curry.
  const fits = (f: Food) => f.suits.includes('dessert') === sweet && (!green || f.veg);
  // Biryani, fried rice and lemon rice are rice, and what is light in one way is light in another.
  const wide = lexicon.kindsAbove([...families]), light = foods.length > 0 && foods.every(f => f.suits.includes('light'));
  // What they all have in the name comes first: for a paneer curry another paneer dish, and only then another curry.
  const near = [families.size < 3 ? lexicon.foods.filter(f => families.has(f.family) && fits(f)) : [], lexicon.foods.filter(f => fits(f) && words.some(w => f.words.includes(w)) && f.categories.some(c => styles.has(c))), lexicon.foods.filter(f => fits(f) && words.some(w => f.words.includes(w))), lexicon.foods.filter(f => fits(f) && wide.includes(f.family)), light ? lexicon.foods.filter(f => fits(f) && f.suits.includes('light')) : []];
  return [...near, lexicon.foods.filter(f => fits(f) && f.categories.some(c => styles.has(c)))].filter(ring => ring.length);
}
/** Two searches about different things: hardly any food of the one is meant by the other. */
export const unrelated = (a: Food[], b: Food[]) => a.length > 0 && b.length > 0 && only(a, b).length < Math.min(a.length, b.length) / 3;

export function interpret(message: string, lexicon: Lexicon): Frame {
  const { now, before: earlier, refused } = revised(forToday(message)), last = read(now, lexicon), old = earlier ? read(earlier, lexicon) : undefined;
  if (!old) return last;
  if (refused) {
    const foods = old.wants.flatMap(w => w.dish ? [w.dish] : []), kinds = old.wants.flatMap(w => w.families ?? (w.category ? lexicon.familiesOf(w.category) : []));
    return { ...last, ...(!last.suits.length && !last.wants.length && old.suits.includes('dessert') ? { suits: ['savoury' as const] } : {}),
      not: { words: [...new Set([...last.not.words, ...old.not.words, ...foods])], families: [...new Set([...last.not.families, ...old.not.families, ...kinds])] }, clear: last.clear || old.clear };
  }
  // "Dosa under 200, I mean under 300" is still about dosa. A taste stays unless another was said.
  return { ...last, ...(last.wants.length || last.suits.length ? {} : { wants: old.wants, suits: old.suits }), ...(last.heat || last.wants.length ? {} : old.heat ? { heat: old.heat } : {}),
    not: { words: [...new Set([...last.not.words, ...old.not.words])], families: [...new Set([...last.not.families, ...old.not.families])] }, clear: last.clear || old.clear };
}

function read(message: string, lexicon: Lexicon): Frame {
  const wants: Want[] = [], not = { words: new Set<string>(), families: new Set<string>() }, said = new Set<Notion>(), refused = new Set<Notion>(), unknown: string[] = [];
  let text = plain(message).replace(/(?<=\d)[,.](?=\d)/g, '');
  let apart = false;
  const want = (w: Want) => { wants.push({ ...w, ...(apart && wants.length ? { apart: true as const } : {}) }); apart = false; };
  for (const clause of text.split(/[,.;!?\n]+|\s-+\s/)) {
    let line = ` ${lexiconText(clause)} `.replace(harmless, ' or ').replace(tired, ' without ');
    const all = line.trim().split(/\s+/).filter(Boolean), used = all.map(w => lexicon.spelled(w) ?? w), what = all.map(w => lexicon.look(w));
    const off = scope(all, i => !!what[i] && !what[i]!.plain || lexicon.weak(used[i]!));
    let run: number[] = [];
    const close = () => { if (run.length) take(run); run = []; };
    const take = (at: number[]) => {
      let words = at.map(i => used[i]!);
      const no = at.some(i => off[i]);
      while (words.length) {
        // The longest part that is on a menu, in any order, so that "dosa idli" is two foods and "butter paneer masala" one.
        let n = words.length;
        const strong = (w: string[]) => w.some(x => !lexicon.weak(x));
        while (n > 0 && !(strong(words.slice(0, n)) && lexicon.named(words.slice(0, n).map(w => lexicon.look(w)?.food ?? lexicon.look(w)?.kind ?? w)).length)) n--;
        const piece = words.slice(0, Math.max(1, n)).map(w => lexicon.look(w)?.food ?? lexicon.look(w)?.kind ?? w), one = piece.length === 1 ? lexicon.look(piece[0]!) : undefined;
        words = words.slice(Math.max(1, n));
        if (!strong(piece)) continue;
        const kind = one?.kind ? lexicon.kind(one.kind) : undefined;
        if (no) { if (kind?.families) for (const f of kind.families) not.families.add(f); if (kind?.category) for (const f of lexicon.familiesOf(kind.category)) not.families.add(f); if (!kind || kind.dish) not.words.add(piece.join(' ')); }
        else if (kind) { const { families, category, dish } = kind; want({ said: one!.kind!, ...(dish ? { dish } : {}), ...(families ? { families } : {}), ...(category ? { category } : {}) }); }
        else want({ said: piece.join(' '), dish: piece.join(' ') });
      }
    };
    all.forEach((word, i) => {
      const w = what[i];
      if (/^(?:or|and|aur|ya)$/.test(word)) { close(); apart = true; }
      if (w?.food || w?.kind || lexicon.weak(used[i]!)) { if (run.length && off[run[0]!] !== off[i]) close(); run.push(i); }
      if (w?.area) { if (off[i]) for (const f of lexicon.familiesOf(w.area)) not.families.add(f); else want({ said: w.area, category: w.area }); }
      // "Chilli paneer" is a name. "No chilli" is about heat.
      if (w?.notion || used[i] === 'chilli' || used[i] === 'chocolate') { const n = w?.notion ?? (used[i] === 'chilli' ? 'hot' : 'sweet'); const inName = lexicon.weak(used[i]!) && [i - 1, i + 1].some(j => what[j]?.food); if (!inName) (off[i] ? refused : said).add(n); }
      if (w?.absent) close();
      if (w?.absent && !off[i]) want({ said: w.absent, absent: true, ...lexicon.near(w.absent) });
      if (!(w?.food || w?.kind || lexicon.weak(used[i]!)) && !links.has(word)) close();
      if (!w && !off[i] && !links.has(word) && !before.has(word) && !after.has(word) && word.length > 2 && !/^\d/.test(word) && unread(word).length) unknown.push(word);
    });
    close();
    apart = true;
  }
  const mode = ranking(message)?.order;
  // Great hunger asks for something filling, unless anything at all will do.
  if (said.has('filling') && / (?:starving|famished|ravenous) /.test(` ${text} `.replace(/[^a-z]+/g, ' ')) && / (?:whatever|anything|kuch bhi|jo bhi) /.test(` ${text} `.replace(/[^a-z]+/g, ' '))) said.delete('filling');
  // "Not cheap" and "not fast" ask for nothing.
  const heat = someHeat(message) ? 'some' as const : refused.has('hot') || said.has('mild') && !refused.has('mild') ? 'mild' as const : said.has('hot') || refused.has('mild') ? 'hot' as const : undefined;
  const suits: Suit[] = said.has('sweet') ? ['dessert'] : [...(refused.has('sweet') ? ['savoury' as const] : []), ...(said.has('snacks') ? ['snacks' as const] : said.has('light') || refused.has('filling') ? ['light' as const] : said.has('filling') || refused.has('light') ? ['filling' as const] : said.has('meal') ? ['meal' as const] : said.has('salty') && !refused.has('sweet') ? ['savoury' as const] : [])];
  const feel = feelings.filter(f => said.has(f) && !refused.has(f));
  for (const f of feelings) if (refused.has(f)) for (const food of lexicon.foods) if (feelsLike(food.name, f)) not.words.add(food.name);
  if (feel.length && !wants.some(w => w.dish && !w.absent)) {
    // Two tastes that no dish has together: the first one counts.
    const all = lexicon.foods.some(f => feel.every(x => feelsLike(f.name, x))) ? feel : feel.slice(0, 1);
    wants.push({ said: all.join(' '), feels: all });
  }
  // A named food says more than a mood: "sweet dish" is a kind, "gulab jamun, something sweet" is gulab jamun.
  const unique = wants.filter((w, i) => wants.findIndex(x => x.said === w.said) === i), named = unique.filter(w => w.dish && !w.absent);
  const list = named.length ? unique.filter(w => !w.category || w.absent || !named.some(n => lexicon.named(n.dish!.split(' ')).some(f => f.categories.includes(w.category!)))) : unique;
  const order = mode ?? (said.has('cheap') && !refused.has('cheap') ? 'lowest_price' : said.has('fast') && !refused.has('fast') ? 'fastest' : undefined);
  return { wants: list.slice(0, 3), not: { words: [...not.words], families: [...not.families] }, suits: list.some(w => w.category === 'healthy') ? [] : suits, ...(heat ? { heat } : {}), ...(order ? { mode: order } : {}), unknown,
    clear: list.length > 0 || suits.length > 0 || !!heat || !!order || not.words.size > 0 || not.families.size > 0 };
}
const lexiconText = (clause: string) => joinPairs(clause.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim());

/** Which words of a clause a refusal covers. In English it stands in front and reaches to the end of the clause or to a new start, in Hindi it stands behind the word. */
function scope(all: string[], about: (i: number) => boolean) {
  const off = all.map(() => false);
  let open = false;
  all.forEach((word, i) => {
    if (before.has(word) && !(word === 'bina' && about(i - 1))) { open = true; return; }
    // "Dikha do na" begs. "Paneer na ho" refuses.
    if (after.has(word) || word === 'na' && /^(?:ho|hona|chahiye|dena|da+l\w*|rakh\w*|mile)$/.test(all[i + 1] ?? '')) {
      // "Rice nahi noodles": back over the words that belong together, not forward.
      for (let j = i - 1, seen = false; j >= 0 && i - j < 7; j--) { if (about(j)) { off[j] = true; seen = true; } else if (seen && !links.has(all[j]!) || !seen && i - j > 4) break; }
      open = false;
      return;
    }
    if (open && opens.has(word) && all.slice(0, i).some((_, j) => off[j])) open = false;
    // "Bina ande ke chawal": the refusal ends with its "ke".
    if (open && word === 'ke' && off[i - 1]) { open = false; return; }
    if (open && about(i)) off[i] = true;
  });
  return off;
}
