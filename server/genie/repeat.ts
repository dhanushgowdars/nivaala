import { foodName } from '../commerce/search.js';
import { words } from '../commerce/text.js';
import type { Past } from '../orders/repeat.js';
import { plain } from './spelling.js';

// Reading a wish to have an earlier order again, in English and Hinglish. No model. A request must point at the past, by
// "again", "same", "last", "usual" or their Hinglish words, so an ordinary order is never taken for a repeat.

const text = (message: string) => ` ${plain(message).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const last = '(?:last|previous|latest|pichl[aei]|pichhl[aei]|pichle|aakhri|akhri)';
const meal = '(?:order|meal|khana|dinner|lunch|breakfast|food)';
const again = '(?:again|dobara|dubara|phir se|fir se|wapas)';
const patterns = [
  / re ?order /, new RegExp(` repeat (?:\\w+ ){0,4}?(?:${meal}|usual|${last}) `), new RegExp(` (?:${meal}|usual) (?:\\w+ ){0,2}?repeat `),
  new RegExp(` order (?:\\w+ ){0,3}?again | ${again} (?:\\w+ ){0,2}?order (?:kar\\w*|de|do|laga\\w*|mangwa\\w*) `),
  new RegExp(` (?:get|send|want|have|give|bring) (?:me )?(?:\\w+ ){0,4}?(?:${last}|usual) ${meal} (?:\\w+ ){0,2}?again `),
  new RegExp(` same (?:\\w+ )?(?:order|meal|thing|food|stuff) (?:as )?(?:${last}|before|yesterday|again) | same as (?:${last}|before|yesterday) | same (?:order|meal) (?:please )?(?:again|kar\\w*|mangwa\\w*) | order the same `),
  new RegExp(` (?:order|get|send|add|bring|mangwa\\w*) (?:me )?my usual | my usual (?:order )?(?:please|chahiye|mangwa\\w*|kar\\w*|de do) | usual (?:wala )?(?:order|khana) `),
  new RegExp(` same (?:food|dish\\w*|items?|things?|order|meal) (?:as|like|from) (?:in |my |the )*${last} (?:\\w+ ){0,2}order | ${last} (?:\\w+ ){0,2}order (?:ka |ke |ki |wala |wali )*(?:khana|dish\\w*|food) (?:\\w+ )?(?:phir|fir|dobara|dikha\\w*|mangwa\\w*|again) `),
  new RegExp(` what (?:i|we) (?:had|ordered|got|ate) (?:${last} time|${last} week|before|yesterday) | (?:what|same as what) i (?:usually )?ordered ${again} `),
  new RegExp(` ${last} (?:wala |wali )?(?:order|khana) (?:\\w+ ){0,2}?(?:${again}|repeat|mangwa\\w*|bhej\\w*|chahiye|add|kar\\w*) `),
  new RegExp(` (?:wahi|wohi|same) (?:wala )?(?:order|khana|cheez) (?:\\w+ )?(?:${again}|kar\\w*|mangwa\\w*|bhej\\w*|chahiye|de do) | ${again} wahi | wahi ${again} `),
  new RegExp(` (?:${last} (?:baar|bar|time)) (?:wala|wali|jaisa|jo) | (?:${last}) order (?:se|mein se|me se) `),
  new RegExp(` (?:from|of) (?:my|the) ${last} order (?:\\w+ )*${again} | (?:only|just|sirf) (?:\\w+ ){1,4}?from (?:my|the) ${last} order `)
];
/** A wish to repeat. A question about an order, its state or its cancelling is none. */
export function repeatAsked(message: string): { usual: boolean, newest: boolean } | undefined {
  const t = text(message);
  if (/ (?:cancel\w*|cancle|track\w*|status|where|kahan|kidhar|receipt|raseed) /.test(t) || / (?:do not|dont|mat|nahi) (?:repeat|reorder) | (?:repeat|reorder) (?:mat|nahi) /.test(t)) return;
  if (!patterns.some(p => p.test(t))) return;
  return { usual: / usual /.test(t), newest: new RegExp(` ${last} `).test(t) };
}

const generic = new Set(['veg', 'non', 'with', 'and', 'the', 'masala', 'special']);
/** The dishes of the order that the message points at. A dish named in full wins over one that shares a word. */
export function namedLines<T extends { name: string }>(message: string, lines: T[]): T[] {
  const said = new Set(words(text(message)));
  const has = (w: string) => said.has(w) || said.has(w + 's');
  const full = lines.filter(l => words(foodName(l.name)).every(has));
  return full.length ? full : lines.filter(l => words(foodName(l.name)).some(w => w.length > 2 && !generic.has(w) && has(w)));
}

export type Part = { dishes: string[], /** A food they asked for that the order did not hold. */ missing?: string };
/** Which dishes of the order are wanted: all of them, only some, or all but some. Undefined: the message does not say. */
export function part(message: string, lines: { dish_id: string, name: string }[]): Part | undefined {
  const t = text(message), hits = namedLines(message, lines), ids = (list: typeof lines) => list.map(l => l.dish_id);
  const without = / (?:without|except|skip|remove|leave out|drop|but not|no|bina|hata\w*|chhod\w*|chodke|nahi|mat) /.test(t);
  const only = / (?:only|just|sirf|bas|keval) /.test(t);
  if (without && hits.length) return { dishes: ids(lines.filter(l => !hits.includes(l))) };
  if (hits.length) return only || / add /.test(t) ? { dishes: ids(hits) } : undefined;
  const asked = / (?:only|just|sirf|bas|keval) (?:the |my |wala )?(\p{L}{3,})/u.exec(t)?.[1];
  return asked && !/^(?:repeat|reorder|order|same|last|usual|previous|add|this|that|these|wahi|pichl\w+)$/.test(asked) ? { dishes: [], missing: asked } : undefined;
}

/** Which order is meant: the usual one, the newest, or the newest with the dish or kitchen they named. */
export function pickOrder(message: string, wanted: { usual: boolean, newest: boolean }, all: Past[]): Past | undefined {
  if (wanted.usual) {
    const times = new Map<string, number>();
    for (const o of all) for (const i of o.items) times.set(i.dish_id, (times.get(i.dish_id) ?? 0) + 1);
    const [top, n] = [...times].sort((a, b) => b[1] - a[1])[0] ?? [];
    return n && n > 1 ? all.find(o => o.items.some(i => i.dish_id === top)) : all[0];
  }
  if (wanted.newest) return all[0];
  const t = text(message);
  return all.find(o => t.includes(text(o.restaurant.name))) ?? all.find(o => namedLines(message, o.items).length) ?? all[0];
}

const filler = new Set('add daal dalo daaldo it them these those all both this the order meal rest same others other only just sirf bas with without except no replacement replacements substitute substitutes alternative alternatives use please ok okay yes haan to too bhi my cart and aur kar do karo kardo dijiye ke saath wala wali'.split(' '));
/** A request to add what is offered. Any word about something else, such as another dish, makes it none. names: the dishes of the offer. */
export function takesOffer(message: string, names: string[]) {
  const t = text(message), known = new Set(names.flatMap(n => words(foodName(n))));
  if (/ (?:dont|do not|mat|nahi|nahin|not|wait|ruko|later) /.test(t) || !/ (?:add|daal|dalo|daaldo) /.test(t)) return false;
  return t.trim().split(' ').every(w => filler.has(w) || known.has(w) || known.has(w.replace(/s$/, '')));
}
export const wantsReplacements = (message: string) => / (?:with (?:the )?(?:replacements?|substitutes?|alternatives?)|(?:replacements?|substitutes?|alternatives?) (?:too|also|bhi|ke saath|add)|use (?:the )?(?:replacements?|substitutes?|alternatives?)) /.test(text(message));

/** A question about what was checked for a placed order. */
export const asksReceipt = (message: string) => / (?:receipt|raseed|rasid) | (?:what (?:was|did you|have you) check\w*|kya (?:kya )?check \w+) (?:\w+ ){0,4}?order | order (?:\w+ ){0,3}?(?:kya (?:kya )?check \w+|safety checks?) | safety checks? (?:\w+ ){0,3}?order /.test(text(message));
