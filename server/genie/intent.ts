import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { spokenOf } from './craving.js';
import { cuisinesSaid } from './meals.js';
import type { PlanAsk } from './plan.js';
import type { ModelTool } from './tools.js';
import { people } from './understand.js';

// How wording that no rule knows reaches the planners of 8E to 8G: the model says which kind of answer is wanted, and code
// builds it as it builds one asked for in known words. This is no MCP tool. It adds, changes and orders nothing: every answer
// of a planner is an offer that needs the person's own yes. Arguments are checked against this schema like any tool call, and
// a food or a cuisine counts only when the person named it.

export function planTool(published: Tool[]): ModelTool {
  const search = published.find(t => t.name === 'search_restaurants')!.inputSchema.properties as Record<string, any>;
  const pick = ({ type, items, enum: of }: Record<string, any>) => ({ type, ...(items ? { items: { type: items.type, ...(items.enum ? { enum: items.enum } : {}) } } : {}), ...(of ? { enum: of } : {}) });
  // As in every model tool, the schema carries no size limits. Code keeps at most three foods.
  const list = { type: 'array', items: { type: 'string' } };
  return { type: 'function', function: { name: 'plan_food',
    description: 'Use instead of search when the user wants more than a list of dishes. meal: a whole meal for one or more people, with dessert, or from several kitchens. surprise: something they have not had. repeat: an earlier order again. Offers only, adds and orders nothing.',
    parameters: { type: 'object', required: ['kind'], properties: {
      kind: { type: 'string', enum: ['meal', 'surprise', 'repeat'] },
      people: { type: 'integer', minimum: 1, maximum: 20 }, foods: list,
      meal_time: { type: 'string', enum: ['breakfast', 'lunch', 'dinner'] }, size: { type: 'string', enum: ['filling', 'light'] },
      dessert: { type: 'boolean' }, spice: { type: 'string', enum: ['hot', 'mild'] }, separate_kitchens: { type: 'boolean' },
      usual: { type: 'boolean', description: 'repeat: what they order most' },
      max_price: { type: 'number', minimum: 1, maximum: 100000, description: 'Only when the user said the amount' },
      diet: pick(search.diet), allergens: pick(search.allergens)
    } } } };
}

export type Intent = { kind: 'meal', ask: PlanAsk, /** Parts may have to come from different kitchens. */ compare: boolean,
  /** More than one dish is wanted. Otherwise a list of dishes is the better answer, as for known words: "biryani for two" is one dish. */ whole: boolean } | { kind: 'surprise' } | { kind: 'repeat', usual: boolean };

export function readIntent(args: Record<string, any>, message: string): Intent {
  if (args.kind === 'surprise') return { kind: 'surprise' };
  if (args.kind === 'repeat') return { kind: 'repeat', usual: !!args.usual };
  const foods = [...new Set((args.foods ?? []).map((f: string) => f.trim().toLowerCase().slice(0, 60)).filter((f: string) => spokenOf(message, f)))].slice(0, 3) as string[];
  const cuisines = cuisinesSaid(message);
  // Digits and number words are read by code. Only when it reads none does the model's count stand, and the reply names it.
  const count = people(message) ?? args.people ?? 1;
  const apart = !!args.separate_kitchens, sweet = args.dessert;
  const extras = count > 1 || apart || !!sweet || foods.length > 1 || cuisines.length > 1;
  const ask: PlanAsk = { people: count, suits: [...(args.size ? [args.size] : []), ...(args.meal_time ? [args.meal_time] : args.size ? [] : ['meal'])],
    ...(extras ? {} : { loose: true }), ...(sweet === undefined ? {} : { sweet: sweet ? 'yes' : 'no' }), ...(args.spice ? { heat: args.spice } : {}),
    ...(foods.length ? { foods } : {}), ...(cuisines.length === 1 ? { cuisine: cuisines[0] } : cuisines.length ? { cuisines } : {}), ...(apart ? { apart } : {}) };
  const compare = apart || !!sweet || foods.length > 1 || cuisines.length > 1;
  return { kind: 'meal', ask, compare, whole: compare || !foods.length && (count > 1 || args.size === 'filling' && !!args.meal_time) };
}
