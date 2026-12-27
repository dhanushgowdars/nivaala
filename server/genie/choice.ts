import { origins } from '../auth/input.js';
import type { Dish } from './types.js';

// Which dish Genie names when a person asks it to choose, and which order a list has to be in when they said what matters.
// Every reason is a comparison of recorded prices, times and ratings, so it can be checked.

/** best_value: rating for each rupee, as the search tool counts it. The reply says that this is what it means. */
export type Order = 'fastest' | 'lowest_price' | 'highest_rated' | 'best_value';
const scores: Record<Order | 'spiciest' | 'mildest', (d: Dish) => number> = {
  fastest: d => -(d.minutes ?? Infinity), lowest_price: d => -d.price, highest_rated: d => d.rating ?? 0, best_value: d => (d.rating ?? 0) / d.price, spiciest: d => d.spice, mildest: d => -d.spice
};
const best = (dishes: Dish[], order: keyof typeof scores) => Math.max(...dishes.map(scores[order]));

/** True when this list starts with the best there is of `all` and goes down from there. */
export const inOrder = (dishes: Dish[], all: Dish[], order: Order) => dishes.length > 0 && scores[order](dishes[0]!) >= best(all, order)
  && dishes.every((d, i) => !i || scores[order](dishes[i - 1]!) >= scores[order](d));

/** Dishes from the best down, with the same order among equals as the search. */
export const inRank = (dishes: Dish[], order: Order) => [...dishes].sort((a, b) => scores[order](b) - scores[order](a) || (b.restaurant_rating ?? 0) - (a.restaurant_rating ?? 0)
  || (a.minutes ?? 0) - (b.minutes ?? 0) || a.price - b.price || a.id.localeCompare(b.id));
export const equal = (a: Dish, b: Dish, order: Order) => scores[order](a) === scores[order](b);

/** The dish to name: the model's own choice, unless the person said what matters and another dish is better at that. */
export function decide(dishes: Dish[], order?: Order, named?: Dish) {
  if (named && (!order || scores[order](named) >= best(dishes, order))) return named;
  const by = order ?? 'highest_rated';
  return dishes.find(d => scores[by](d) >= best(dishes, by))!;
}

/** What this dish alone is best at among these, what matters to the person first. */
export function strengths(dish: Dish, dishes: Dish[], order?: Order) {
  const others = dishes.filter(d => d.id !== dish.id);
  return (['highest_rated', 'lowest_price', 'fastest', ...(order === 'best_value' ? ['best_value' as const] : [])] as const).filter(o => others.length && others.every(d => scores[o](dish) > scores[o](d)))
    .sort((a, b) => Number(b === order) - Number(a === order));
}

const superlatives: [RegExp, keyof typeof scores][] = [
  [/\b(?:cheapest|lowest[- ](?:price|cost)\w*|least expensive|sabse sast\w*)/i, 'lowest_price'], [/\b(?:fastest|quickest|shortest|soonest|sabse (?:jaldi|tez))\b/i, 'fastest'],
  [/\b(?:highest|best|top)[- ]rat\w+|\brated (?:the )?(?:highest|best)\b|\bsabse acch?i rating/i, 'highest_rated'],
  [/\b(?:spiciest|(?:most|highest) spic\w*|sabse (?:zyada )?teekh\w*)/i, 'spiciest'], [/\b(?:mildest|least spic\w*|lowest spice)\b/i, 'mildest']
];
/** Nothing the text calls the most or the least is untrue for this dish. */
export const truthful = (text: string, dish: Dish, dishes: Dish[]) => superlatives.every(([said, by]) => !said.test(text) || scores[by](dish) >= best(dishes, by));
/** The one dish that alone is best at this among these. */
export const strengthOf = (dishes: Dish[], order: Order) => dishes.find(d => strengths(d, dishes).includes(order));
const city = Object.keys(origins).join('|');
/** Places and amounts no answer has compared: a search sees some dishes, within this person's limits. */
const everywhere = new RegExp(`\\b(?:in|across|around|throughout|all over) (?:the |all |all of )?(?:${city}|city|town|area|neighbou?rhood|menus?|catalogue|country|india)\\b|\\b(?:anywhere|available|nearby|around here|on offer)\\b|\\b(?:${city}|sheher|shehar) (?:mein|me|ka|ki|ke|bhar)\\b`, 'i');
const beyond = /\b(?:cheaper|less expensive|faster|quicker|sooner|milder|spicier|(?:better|higher)[- ]rated) than (?:most|many|any|all|every\w*|(?:the )?(?:usual|average|other\w*|rest))\b/i;
/** The best value there is for the whole search, not only among the listed dishes. A list holds one dish of a kitchen, so its cheapest is
 * rarely the cheapest there is. */
export type Record_ = Partial<Record<keyof typeof scores, number>>;
/** "The cheapest of these" compares only what is on the list. */
const among = /\b(?:of|among|from) (?:these|them|those|the (?:\w+ )?(?:listed|shown|options?|choices?|dishes|two|three|four|five|\d))\b|\b(?:in|inn?) ?(?:me|mein|sab)\b|\bon (?:the|this) list\b/i;
/** What a text calls the most or the least of all, so it can be looked up. */
export const ranked = (text: string) => superlatives.filter(([said]) => said.test(text)).map(([, by]) => by);
export const scoreOf = (dish: Dish, by: keyof typeof scores) => scores[by](dish);
/** The sentence ranks a dish higher than the recorded prices, times and ratings of `about` allow. own: the dishes it is about. */
export function overstated(text: string, own: Dish[], about: Dish[], record?: Record_) {
  const claims = superlatives.flatMap(([said, by]) => {
    const m = said.exec(text), before = text.slice(0, m?.index);
    // "Not the cheapest" and "you asked for the cheapest" rank nothing.
    return !m || /(?:\b(?:not|never|nahi)|n['’]t)(?: \w+){0,3} $/i.test(before) || /\b(?:you|your|aap\w*)\b.*\b(?:ask|want|said|prefer|look|need)\w*/i.test(before) ? [] : [by];
  });
  if (beyond.test(text)) return true;
  if (!claims.length || !own.length && /\?\W*$/.test(text)) return false;
  return everywhere.test(text) || own.length > 0 && claims.some(by => about.length < 2 || !own.some(d => scores[by](d) >= best(about, by) && (among.test(text) || record?.[by] === undefined || scores[by](d) >= record[by])));
}
/** The text says something recorded about the dish that can stand as a reason. */
export const reasoned = (text: string) => {
  const reason = /\b(?:because|since|due to|reason|as (?:it|its|it's)|kyunki|kyonki|kyuki|isliye)\b.*/is.exec(text)?.[0] ?? '';
  return /₹ ?\d|\b\d+ ?(?:min|rs\b|rupees)|\brat(?:ed|ing)\W+\d/i.test(text) || /\b(?:pric|cheap|cost|fast|quick|minute|soon|spic|mild|rat(?:ed|ing)|sast|jaldi|teekh)/i.test(reason);
};
