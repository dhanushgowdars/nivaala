import type { Dish } from './types.js';

// Checks text the model wrote. Facts must match what the tools returned in this conversation.
export type Facts = {
  dishes: Dish[],
  /** Amounts that are true without naming a dish: totals, limits and numbers the user said. */
  amounts: number[], minutes: number[],
  edited: boolean, placed: boolean, cancelled: boolean
};

export const baseName = (name: string) => name.replace(/ \(.*/, '').toLowerCase();
const amount = /(?:₹|\brs\.?|\binr)\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:\/-|rs\b|rupees?\b|rupaye\b|inr\b)/gi;
const duration = /(\d+)\s*(?:-|–|to|se)?\s*(\d+)?\s*(?:min|mins|minutes?|minat)\b/gi;
const denial = /\b(no|nothing|none|not|never|cannot|don't|doesn't|isn't|haven't|nahi|nahin|mat|without)\b|n['’]t\b/i;
// Things Twiggy has no data for. Saying they are unknown is fine. Stating them is not.
const unknown = /\b(minimum order|min order|delivery (?:fee|charges?)|free delivery|discounts?|coupons?|promo\w*|cashback|refund\w*|cash on delivery|\bcod\b|\bupi\b|loyalty|gst|taxes|calories|\bkcal\b)\b/i;
const guarantee = /\b(100% safe|completely safe|totally safe|guarantee\w*|allergen[- ]free|safe for (?:you|your|people))\b/i;
const edit = /\b(added|removed|updated|swapped|replaced|changed (?:it|the|your)|cart mein (?:daal|add)|(?:add|daal|hata|update) (?:kar )?(?:diya|di|diye|gaya))\b/i;
const placement = /\border\b[^.!?]{0,30}\b(?:is|has been|was|ho gaya|successfully|kar diya)\b[^.!?]{0,20}\b(?:placed|confirmed|place)\b|\border (?:place|confirm) (?:ho gaya|kar diya|ho chuka)/i;
const cancellation = /\b(?:order|it)\b[^.!?]{0,30}\b(?:is|has been|was)\b[^.!?]{0,12}\bcancell?ed\b|\bcancel (?:ho gaya|kar diya)/i;

/** Models copy earlier previews from the conversation. Only preview_order can really ask for approval. */
export const imitatesPreview = (text: string) =>
  /^\W*order preview\W*$|\b(?:reply|say|type|likho) "?(?:yes|haan)\b|"?haan"? (?:ya "?yes"? )?likho|nothing is ordered yet|abhi kuch order nahi hua hai|\bapprove\b[^.?!]*\border\b/im.test(text);

/** False when a sentence claims an action that did not happen. */
export function honest(text: string, facts: Facts) {
  return text.split(/(?<=[.!?])\s+|\n/).every(s => denial.test(s) || s.trim().endsWith('?') ||
    ((facts.placed || !placement.test(s)) && (facts.cancelled || !cancellation.test(s)) && (facts.edited || facts.placed || !edit.test(s))));
}

/** The text without the sentences whose facts cannot be matched, and whether any were dropped. */
export function grounded(text: string, facts: Facts) {
  const lower = text.toLowerCase();
  const named = facts.dishes.filter(d => lower.includes(baseName(d.name)));
  const price = (n: number) => facts.amounts.includes(n) || named.some(d => {
    const times = n / d.price;
    return times <= 99 && Math.abs(times - Math.round(times)) < 1e-9 && times >= 1;
  });
  const time = (n: number) => facts.minutes.includes(n) || named.some(d => d.minutes === n);
  let dropped = false;
  const good = (s: string) => {
    const amounts = [...s.matchAll(amount)].map(m => Number((m[1] ?? m[2])!.replaceAll(',', '')));
    const minutes = [...s.matchAll(duration)].flatMap(m => [m[1], m[2]].filter(Boolean).map(Number));
    // A line that starts like a menu entry must name a dish the tools returned.
    const entry = /^\s*(?:[-*•]|\d+[.)])\s/.test(s) && amounts.length > 0;
    const fine = amounts.every(price) && minutes.every(time) && !(unknown.test(s) && !denial.test(s)) && !guarantee.test(s) &&
      (!entry || named.some(d => s.toLowerCase().includes(baseName(d.name))) || /total|limit|budget/i.test(s));
    if (!fine) dropped = true;
    return fine;
  };
  const kept = text.split('\n').map(line => line.split(/(?<=[.!?])\s+(?=\S)/).reduce<string[]>((parts, part) => {
    // "1." is a list marker, not a sentence.
    if (parts.length && /^\W*\d+\.$/.test(parts.at(-1)!)) parts[parts.length - 1] += ' ' + part; else parts.push(part);
    return parts;
  }, []).filter(part => !part.trim() || good(part)).join(' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text: kept, dropped };
}

/** Dishes in the order the reply names them, so "the first one" means what the user saw. */
export function mentioned(reply: string, dishes: Dish[]) {
  const text = reply.toLowerCase();
  const taken = new Set<number>();
  return [...dishes].sort((a, b) => b.name.length - a.name.length).map(dish => {
    const full = text.indexOf(dish.name.toLowerCase());
    const at = full >= 0 ? full : text.indexOf(baseName(dish.name));
    // Two dishes can share a name. The first match keeps the place unless the restaurant tells them apart.
    if (at < 0 || taken.has(at)) return { dish, at: -1 };
    if (dishes.some(d => d !== dish && baseName(d.name) === baseName(dish.name)) && !text.includes(dish.restaurant.toLowerCase())) return { dish, at: -1 };
    taken.add(at);
    return { dish, at };
  }).filter(x => x.at >= 0).sort((a, b) => a.at - b.at).map(x => x.dish);
}
