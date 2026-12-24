import type { Dish } from './types.js';

// Which dish Genie names when a person asks it to choose, and which order a list has to be in when they said what matters.
// Every reason is a comparison of recorded prices, times and ratings, so it can be checked.

export type Order = 'fastest' | 'lowest_price' | 'highest_rated';
const scores: Record<Order | 'spiciest' | 'mildest', (d: Dish) => number> = {
  fastest: d => -(d.minutes ?? Infinity), lowest_price: d => -d.price, highest_rated: d => d.rating ?? 0, spiciest: d => d.spice, mildest: d => -d.spice
};
const best = (dishes: Dish[], order: keyof typeof scores) => Math.max(...dishes.map(scores[order]));

/** True when this list starts with the best there is of `all` and goes down from there. */
export const inOrder = (dishes: Dish[], all: Dish[], order: Order) => dishes.length > 0 && scores[order](dishes[0]!) >= best(all, order)
  && dishes.every((d, i) => !i || scores[order](dishes[i - 1]!) >= scores[order](d));

/** The dish to name: the model's own choice, unless the person said what matters and another dish is better at that. */
export function decide(dishes: Dish[], order?: Order, named?: Dish) {
  if (named && (!order || scores[order](named) >= best(dishes, order))) return named;
  const by = order ?? 'highest_rated';
  return dishes.find(d => scores[by](d) >= best(dishes, by))!;
}

/** What this dish alone is best at among these, what matters to the person first. */
export function strengths(dish: Dish, dishes: Dish[], order?: Order) {
  const others = dishes.filter(d => d.id !== dish.id);
  return (['highest_rated', 'lowest_price', 'fastest'] as const).filter(o => others.length && others.every(d => scores[o](dish) > scores[o](d)))
    .sort((a, b) => Number(b === order) - Number(a === order));
}

const superlatives: [RegExp, keyof typeof scores][] = [
  [/\b(?:cheapest|lowest[- ](?:price|cost)\w*|least expensive|sabse sast\w*)/i, 'lowest_price'], [/\b(?:fastest|quickest|shortest|soonest|sabse jaldi)\b/i, 'fastest'],
  [/\b(?:highest|best|top)[- ]rat\w+|\brated (?:the )?(?:highest|best)\b|\bsabse acch?i rating/i, 'highest_rated'],
  [/\b(?:spiciest|(?:most|highest) spic\w*|sabse (?:zyada )?teekh\w*)/i, 'spiciest'], [/\b(?:mildest|least spic\w*|lowest spice)\b/i, 'mildest']
];
/** Nothing the text calls the most or the least is untrue for this dish. */
export const truthful = (text: string, dish: Dish, dishes: Dish[]) => superlatives.every(([said, by]) => !said.test(text) || scores[by](dish) >= best(dishes, by));
/** The text says something recorded about the dish that can stand as a reason. */
export const reasoned = (text: string) => {
  const reason = /\b(?:because|since|due to|reason|as (?:it|its|it's)|kyunki|kyonki|kyuki|isliye)\b.*/is.exec(text)?.[0] ?? '';
  return /₹ ?\d|\b\d+ ?(?:min|rs\b|rupees)|\brat(?:ed|ing)\W+\d/i.test(text) || /\b(?:pric|cheap|cost|fast|quick|minute|soon|spic|mild|rat(?:ed|ing)|sast|jaldi|teekh)/i.test(reason);
};
