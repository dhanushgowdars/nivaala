import type { assess } from './cart.js';
import type { OrderLimits } from './limits.js';

// What a refusal says to a program: the rule, its value, and what would fit. The words name dishes by ID,
// because dish and restaurant names are untrusted text and an error is often read by a model.
type Basket = ReturnType<typeof assess>;
type Rules = { profile: { city: string, diet: string, allergens: string[], budgetPaise: number }, limits: OrderLimits,
  products: Map<string, { restaurant: { city: string } }>, /** The food is a group's, so nothing is said about whose rule it was. */ party?: unknown, /** One kitchen of a meal plan. */ plan?: unknown };
/** The dish an add or a set is about, and how many were in the cart before. */
type Target = { id: string, before: number };
export type Details = {
  limit?: number, limit_source?: 'profile' | 'order', total?: number, excess?: number,
  dish_id?: string, unit_price?: number, resulting_quantity?: number, max_total_quantity?: number, max_additional_quantity?: number,
  max_dish_price?: number, diet?: string, allergens?: string[], city?: string, restaurant_id?: string, version?: number
};
export const most = 99;
const paise = (rupees: number) => Math.round(rupees * 100);
const list = (values: string[]) => values.join(', ').replaceAll('_', ' ');

export function describe(basket: Basket, { profile, limits, products, party, plan }: Rules, held?: string, target?: Target) {
  const details: Details = {};
  const said: string[] = [];
  const has = (code: string) => basket.conflicts.includes(code);
  if (has('restaurant_conflict')) {
    if (held) details.restaurant_id = held;
    said.push(`One order comes from one restaurant${held ? `, and the cart has dishes from ${held}` : ''}. To change restaurant, ask the user whether to give up the current cart, then use replace_cart.`);
  }
  if (has('gone')) said.push('A dish of this plan is no longer sold.');
  for (const item of basket.items) for (const code of item.conflicts) {
    details.dish_id ??= item.dish_id;
    if (party && ['diet', 'allergen', 'dish_limit'].includes(code)) {
      said.push(`${item.dish_id} does not fit the ${code === 'diet' ? 'diet' : code === 'allergen' ? 'allergens' : 'price limit'} of everyone it is for.`);
      continue;
    }
    if (code === 'closed') said.push(`${item.dish_id} is from a restaurant that is closed now.`);
    if (code === 'wrong_city') {
      details.city = profile.city;
      said.push(`${item.dish_id} is from a restaurant in ${products.get(item.dish_id)!.restaurant.city}, and the saved delivery city is ${profile.city}.`);
    }
    if (code === 'diet') {
      details.diet = basket.order_limits?.diet && basket.order_limits.diet !== profile.diet ? basket.order_limits.diet : profile.diet;
      said.push(`${item.dish_id} does not fit the ${details.diet} diet.`);
    }
    if (code === 'allergen') {
      const avoided = [...profile.allergens, ...limits.allergens];
      const found = [...new Set([...item.allergens, ...(item.veg_type === 'egg' ? ['egg'] : [])])].filter(a => avoided.includes(a));
      details.allergens = [...new Set([...details.allergens ?? [], ...found])];
      said.push(found.length ? `${item.dish_id} lists ${list(found)}, which the user avoids.` : `${item.dish_id} has incomplete allergen information.`);
    }
    if (code === 'dish_limit') {
      details.max_dish_price = limits.each! / 100;
      said.push(`${item.dish_id} costs INR ${item.unit_price}, above the INR ${details.max_dish_price} limit for one dish.`);
    }
    if (code === 'quantity_limit') said.push(`${item.dish_id} would have ${item.quantity} portions. A cart holds 1 to ${most} of a dish.`);
  }
  if (has('personal_budget')) said.push('Somebody in the group would pay more than their own limit.');
  const line = target && basket.items.find(i => i.dish_id === target.id);
  // With another rule broken no quantity helps, so none is offered.
  const countable = line && basket.conflicts.every(code => ['budget_exceeded', 'quantity_limit'].includes(code)) &&
    basket.items.every(i => i === line || !i.conflicts.length);
  if (has('budget_exceeded') && (party || plan)) {
    Object.assign(details, { limit: basket.budget, total: basket.total, excess: basket.excess });
    said.push(party ? `The group's food costs INR ${basket.total}, INR ${basket.excess} over the group's limit of INR ${basket.budget}.`
      : `The whole plan would be INR ${basket.excess} over its limit. The other kitchens leave INR ${basket.budget} for this one, which costs INR ${basket.total}.`);
  } else if (has('budget_exceeded') && !has('restaurant_conflict')) {
    const saved = paise(basket.budget) === profile.budgetPaise;
    Object.assign(details, { limit: basket.budget, limit_source: saved ? 'profile' : 'order', total: basket.total, excess: basket.excess });
    said.push(`The total would be INR ${basket.total}, INR ${basket.excess} over the ${saved ? 'saved budget' : 'limit for this order'} of INR ${basket.budget}.`);
  }
  if (countable) {
    const price = paise(line.unit_price);
    const others = paise(basket.total) - price * line.quantity;
    const fits = Math.min(most, Math.max(0, Math.floor((paise(basket.budget) - others) / price)));
    const more = Math.max(0, fits - target.before);
    Object.assign(details, { dish_id: line.dish_id, unit_price: line.unit_price, resulting_quantity: line.quantity,
      max_total_quantity: fits, max_additional_quantity: more });
    said.push(fits ? `At most ${fits} of ${line.dish_id} fit in total, ${more ? `${more} more than the cart has now` : 'so no more can be added'}. Ask the user before changing the quantity.`
      : `Not even one ${line.dish_id} fits with the rest of the cart.`);
  }
  return { error: said.join(' '), details };
}

const again = 'Call preview_order, show the user the result and ask again.';
const checkout: Record<string, string> = {
  not_found: 'It was not found.', not_locked: 'Lock the group first, so nobody changes it while it is ordered.', group_closed: 'This group is over. Nothing more is ordered from it.',
  already_ordered: 'This kitchen of the plan was ordered already.', plan_closed: 'This kitchen is not part of the plan any more.',
  empty_cart: 'The cart is empty. Add a dish first.',
  address_city: 'The saved address names another city than the delivery city. The user has to correct the address or the delivery city on the Nivaala website. Confirming it as it is does not help. Do not guess it and do not order.',
  address_missing: 'There is no delivery address yet. The user has to add one on the Nivaala website. Do not guess it and do not order.',
  invalid_confirmation: `This is not the latest confirmation reference for this user. ${again}`,
  expired_confirmation: `The confirmation reference is older than five minutes. ${again}`,
  changed_cart: `The cart changed after this preview, so the approval no longer counts. ${again}`,
  changed_profile: `The user's profile changed after this preview, so the approval no longer counts. ${again}`,
  changed_snapshot: `A price, dish or limit changed after this preview, so the approval no longer counts. ${again}`
};
/** "This request", because an earlier one with another reference may well have placed an order. */
export const unplaced = (code: string, placing: boolean, reason = checkout[code]) => ({ code,
  error: `${placing ? 'This request placed no order.' : 'The cart cannot be ordered yet.'} ${reason}` });
