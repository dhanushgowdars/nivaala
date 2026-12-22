import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { mentionsAvoidance, mentionsPrice, stricter, tighten } from './restrictions.js';
import type { ConversationState, Diet, Dish } from './types.js';

export type ModelTool = { type: 'function', function: { name: string, description?: string, parameters: Record<string, any> } };

// What the model may see of each MCP tool. place_order and cancel_order are absent on purpose.
// Controller-owned fields (limits, versions, order IDs) are left out, and so is search_restaurants.query,
// which cannot tell a dish from a restaurant name.
const offered: Record<string, string[]> = {
  search_restaurants: ['dish', 'restaurant', 'cuisine', 'exclude_dish', 'exclude_cuisine', 'exclude_restaurants', 'exclude_dishes',
    'allergens', 'diet', 'max_price', 'min_rating', 'min_spice', 'max_spice', 'max_eta_minutes', 'mode'],
  get_menu: ['restaurant_id', 'dish', 'max_price', 'min_spice', 'max_spice', 'mode', 'offset'],
  add_to_cart: ['operation', 'dish_id', 'quantity', 'replacement_dish_id', 'less_spicy'],
  view_cart: [], preview_order: [], track_order: []
};
const descriptions: Record<string, string> = {
  search_restaurants: 'Find dishes that fit the user. Use dish for food such as biryani, and restaurant only for a named restaurant.',
  get_menu: 'Read the dishes at one restaurant by its ID.',
  add_to_cart: 'Change the cart. add increases a dish, set replaces its quantity, swap exchanges it, remove deletes it, clear empties the cart. Use only dish IDs from search, menu or cart.',
  view_cart: 'Read the cart.',
  preview_order: 'Show the user the final order and ask for approval. Use when they want to order or check out. It does not place an order.',
  track_order: 'Read the status of the order placed in this conversation.'
};

// Size limits the server enforces anyway. Every model call pays for them in tokens.
function compact({ default: _, minLength, maxLength, maxItems, multipleOf, ...schema }: Record<string, any>) {
  if (schema.maximum > 1000) delete schema.maximum;
  return schema;
}

export function modelTools(published: Tool[]): ModelTool[] {
  return Object.entries(offered).map(([name, fields]) => {
    const tool = published.find(t => t.name === name);
    if (!tool) throw new Error('MCP tool missing: ' + name);
    const all = tool.inputSchema.properties as Record<string, any>;
    const properties = Object.fromEntries(fields.map(field => [field, compact(all[field])]));
    const required = (tool.inputSchema.required ?? []).filter(field => fields.includes(field));
    return { type: 'function', function: { name, description: descriptions[name],
      parameters: { type: 'object', properties, ...(required.length ? { required } : {}) } } };
  });
}

const looking = /\b(find|show|search|browse|list|see|suggest|recommend|what|which|dikha\w*|dekh\w*|batao|kya|kaun\w*)\b/i;
const changing = /\b(add|order|buy|get|give|want|need|have|take|swap|replace|change|remove|delete|clear|empty|set|make|book|checkout|preview|yes|chahiye|daal\w*|dal|karo|kar|kardo|hata\w*|nikal\w*|badl\w*|mangwa\w*|mangao|lelo|lena|le|do|de)\b/i;
/** "Show me dosas" must not fill the cart, even if the model tries. */
export const onlyLooking = (message: string) => looking.test(message) && !changing.test(message);

const hot = /\b(spicy|teekha|teekhi|tikha|tikhi|hot)\b/g;
const mild = /\b(mild|less spicy|kam teekha|kam teekhi|kam tikha)\b/g;
// A lone food word is a dish, even though some restaurants are named after food.
const foods = new Set(['biryani', 'biriyani', 'dosa', 'chaat', 'dessert', 'desserts', 'sweet', 'sweets', 'curry', 'paneer',
  'pizza', 'thali', 'noodles', 'rice', 'chicken', 'prawn', 'prawns']);

/** Moves descriptive words into their own filters and applies every limit stated so far. */
export function searchArguments(args: Record<string, any>, state: ConversationState, message: string) {
  const out: Record<string, any> = { ...args };
  if (out.restaurant && foods.has(out.restaurant.trim().toLowerCase())) {
    out.dish ??= out.restaurant;
    delete out.restaurant;
  }
  if (out.dish) {
    let dish = out.dish.toLowerCase();
    if (mild.test(dish)) out.max_spice ??= 2;
    dish = dish.replace(mild, ' ');
    if (hot.test(dish)) out.min_spice ??= 3;
    dish = dish.replace(hot, ' ').replace(/\s+/g, ' ').trim();
    mild.lastIndex = hot.lastIndex = 0;
    if (dish) out.dish = dish; else delete out.dish;
  }
  // The model may understand wording the reader missed. Keep that only when the user's message supports it.
  const said = new RegExp(`(^|\\D)${out.max_price}(\\D|$)|hundred|sau`, 'i').test(message.replaceAll(',', ''));
  const each = said && mentionsPrice(message) && out.max_price ? { cap: Math.round(out.max_price * 100) } : {};
  const more = mentionsAvoidance(message) && out.allergens ? { allergens: out.allergens as string[] } : {};
  state.restrictions = tighten(state.restrictions, { ...each, ...more });
  const { allergens, diet, cap } = state.restrictions;
  out.allergens = [...new Set([...allergens, ...out.allergens ?? []])];
  if (diet || out.diet) out.diet = stricter(diet, out.diet as Diet | undefined);
  if (cap !== undefined) out.max_price = Math.min(cap / 100, out.max_price ?? Infinity);
  return out;
}

export const fromMatch = ({ dish, restaurant, evidence }: any): Dish => ({
  id: dish.id, name: dish.name, restaurant_id: restaurant.id, restaurant: restaurant.name, price: dish.price,
  spice: dish.spice_level, veg_type: dish.veg_type, jain_friendly: dish.jain_friendly, allergens: dish.allergens,
  minutes: evidence.eta.minutes
});

/** The newest dishes win. Only these may be added, so an invented ID never reaches the cart. */
export function remember(state: ConversationState, dishes: Dish[]) {
  const fresh = new Set(dishes.map(d => d.id));
  state.dishes = [...state.dishes.filter(d => !fresh.has(d.id)), ...dishes].slice(-40);
}

export const brief = (d: Dish) => ({ id: d.id, name: d.name, restaurant: d.restaurant, restaurant_id: d.restaurant_id,
  price: d.price, spice: d.spice, minutes: d.minutes, allergens: d.allergens });

/** The lines a cart edit would leave, so stated limits can be checked before anything is written. */
export function afterEdit(lines: any[], args: Record<string, any>, target?: Dish) {
  const rest = lines.filter(line => line.dish_id !== args.dish_id);
  const current = lines.find(line => line.dish_id === args.dish_id);
  const line = (source: any, price: number, quantity: number) => ({ ...source, unit_price: price, quantity });
  if (args.operation === 'clear') return [];
  if (args.operation === 'remove') return rest;
  if (args.operation === 'swap') return target ? [...rest, line(target, target.price, current?.quantity ?? 1)] : rest;
  const source = current ?? target;
  const price = current?.unit_price ?? target?.price ?? 0;
  const quantity = args.operation === 'set' ? args.quantity ?? 1 : (current?.quantity ?? 0) + (args.quantity ?? 1);
  return source ? [...rest, line(source, price, quantity)] : rest;
}
