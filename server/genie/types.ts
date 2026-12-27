import type { Weather } from '../weather.js';
import type { Adding, RepeatPlan } from '../orders/repeat.js';
import type { Receipt } from '../orders/receipt.js';
import type { Marked, Said } from './sky.js';
import type { Suit } from '../commerce/taxonomy.js';
import type { Meal } from './daytime.js';
import type { Meal as Combination, Offer } from './meals.js';
import type { Plan, PlanAsk } from './plan.js';
import type { OpenTradeoff, Tradeoff } from './tradeoffs.js';

export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

/** Limits the user stated in this conversation. They only ever tighten the stored profile. */
export type Restrictions = {
  allergens: string[];
  diet?: Diet;
  /** Inclusive basket ceiling in paise. */
  cap?: number;
  /** The user gave an amount without saying whether it is for one dish or the order. It limits the order until they do. */
  unclear?: boolean;
  /** Inclusive ceiling for one dish in paise. */
  each?: number;
  /** Allergens the user named that the catalogue does not record. */
  untracked: string[];
};

export type Dish = {
  id: string, name: string, restaurant_id: string, restaurant: string, price: number,
  spice: number, veg_type: string, jain_friendly: boolean, allergens: string[], minutes?: number,
  /** For display. Older conversations do not have them. */
  prep?: number, travel?: number, rating?: number, cuisine?: string, restaurant_rating?: number
};

export type Edit = { operation: 'add' | 'set' | 'swap' | 'remove' | 'clear' | 'set_limit' | 'replace_cart', dish_id?: string, quantity?: number, replacement_dish_id?: string,
  restaurant_id?: string, expected_version?: number, expected_price?: number };

/** What Genie last asked. It applies to the next message only. It can never stand for approval of an order. */
export type Asked =
  /** Something they may not eat was perhaps meant. foods: what, none when an allergy was named without its food. want: the message it was in, which
      is taken up again after the answer. Until then no food is chosen and no cart changed. */
  { kind: 'avoid', foods: { said: string, as: string }[], want: string, again?: true } | { kind: 'craving' } | { kind: 'checkout' } |
  { kind: 'quantity' | 'change' | 'more' | 'previous', dish_id: string } |
  { kind: 'portions', dish_id: string, order?: boolean } |
  { kind: 'which', ids: string[], edit: Edit, order?: boolean } |
  { kind: 'scope', edit: Edit, order?: boolean } |
  /** Which dish of the cart gives way, or how many portions of it. want: what is to come instead, in their words. to: the dish, when it is known. */
  { kind: 'exchange', ids: string[], quantity?: number, want: string, to?: string } |
  /** version is the cart the user would give up, price what one plate cost when asked. A yes counts for exactly these. */
  { kind: 'replace', edit: Edit, order?: boolean, version?: number, price?: number } |
  { kind: 'cancel', ids: string[] } | { kind: 'restaurant', ids: string[] } |
  /** Which limit gives way. Only naming one of the choices answers it. */
  { kind: 'tradeoff' } & OpenTradeoff |
  /** The meals in `state.meals`. Only a yes to one of them, or its number with a word for adding, puts it in the cart. */
  { kind: 'meal' } |
  /** One meal in place of the cart as it was at this version. A yes counts for exactly these. */
  { kind: 'meal_replace', version: number, order?: boolean } |
  /** The earlier order in `state.repeat`. Only a yes, or words for adding its dishes, puts any of them in the cart. */
  { kind: 'repeat', order?: boolean };

// Fields after dishes are optional because older conversations do not have them.
export type ConversationState = {
  /** Limits are shared with the cart since P7. Older conversations bring theirs along once. */
  shared?: boolean,
  restrictions: Restrictions, dishes: Dish[], order?: string,
  /** An amount said while looking for food ("something under 150"). It belongs to this conversation, is replaced by the next amount, and
      is no limit of the order until food found under it is added. See restrictions.ts. */
  search?: Pick<Restrictions, 'cap' | 'each' | 'unclear'>,
  /** Foods the person does not want to see in the name of a dish: "no onion", "without paneer". No menu lists ingredients. See allergies.ts. */
  leave?: string[],
  /** The delivery city this conversation last searched in. */
  city?: string,
  /** What the person is hungry for, until they name something else. See craving.ts. */
  craving?: Suit[],
  /** The foods the last wish could mean, so a new wish can be told from a closer look at the old one. */
  topic?: string[],
  /** Kinds of food already shown in this conversation, oldest first. */
  families?: string[],
  orders?: string[], language?: 'en' | 'hi', asked?: Asked,
  /** The last list the user saw, in that order, and every dish shown for the same search. */
  shown?: string[], seen?: string[],
  /** The last turn ended with a list, or with a placed order. */
  listed?: boolean, bought?: boolean,
  query?: { name: string, args: Record<string, any>, subject: string },
  /** The dish "it" refers to, the one it replaced, and the dish a new pick would replace. */
  focus?: string, replaced?: string, swap?: string,
  /** Only so many portions of that dish leave the cart. Without it all do. */
  part?: { dish_id: string, quantity: number },
  /** How hot the food of the cart was allowed to be when it was looked for, so what replaces it is held to the same. */
  heat?: Record<string, { min_spice?: number, max_spice?: number }>,
  rejected?: { id: string, name: string }[],
  /** "For two" says who eats, not how many plates. Kept until a quantity is settled. */
  people?: number,
  /** How many plates of the last wish were asked for, "do plate biryani". Kept until one of its dishes is added or another food is meant. */
  plates?: number,
  /** The meals offered last. They are looked up again before anything is added. See meals.ts. */
  meals?: Offer,
  /** The plans compared last (8G). known: the orders that were there before, so later ones count against limit. chosen: the plan whose food was added. */
  plans?: { list: Plan[], ask: PlanAsk, limit: number, known: string[], chosen?: number, until: string },
  /** The meals and plans shown before, oldest first, so one can still be named by its kitchen or its price. See refer.ts. */
  offers?: { meals?: Offer, plans?: NonNullable<ConversationState['plans']> }[],
  /** The earlier order offered last. seen: how it looked then, so a yes counts for what was shown. told: that adding would replace the cart. */
  repeat?: { order_id: string, dishes: string[], usual: boolean, replacements: boolean, seen: string, told: boolean, until: string,
    /** The amount said with the request, in rupees, and whether what was shown costs more than it may. */ most?: number, over?: true },
  /** The list on screen was a surprise, so "another" and "cheaper" ask for a surprise again. */
  surprise?: true,
  /** What the person said of the weather, and until when it counts. It comes before the provider's report. */
  sky?: { said: Exclude<Said, 'this'>, until: string },
  /** Time, rating and loose price wishes the user put a number on. See support.ts. */
  wishes?: { minutes?: number, rating?: number, price?: number, diet?: 'veg' }
};

export type PendingApproval = { sealed: string, stage: number, version: number, expires: string, placing?: boolean };

export type Trace = { tool: string, args?: Record<string, unknown>, ok: boolean, code?: string, ms: number,
  /** Asked only to compare what a limit costs. It is not the search the person is looking at. */
  compared?: true,
  /** Looked for more dishes that past orders speak for. The person's limits are the same as in the search before it. */
  remembered?: true,
  /** Looked for more dishes that suit the time of day, within the same limits. */
  timed?: true,
  /** Looked for more dishes that suit the weather, within the same limits. */
  weather?: true };

export type Usage = {
  provider?: string, model?: string, model_calls: number, model_ms: number,
  /** Null as soon as one request came back without a count. Then `known` holds what was counted and `uncounted` how many requests were not. */
  input: number | null, output: number | null,
  known?: { input: number, output: number }, uncounted?: number,
  /** Requests that were not sent because the provider's tokens of the minute were used up, and the time spent waiting for them. */
  held?: number, waited_ms?: number,
  arguments: { raw_valid: number, normalized: number, rejected: number }, failures: string[],
  /** The first choice did not answer and another provider did the rest of the turn. */
  switched?: { from: string, reason: string },
  /** No model answered, and the code looked the food up. Never counted as a result of the model. */
  unaided?: true,
  /** Dishes from which the code put whole meals together by calculation. The model has no part in that. */
  combined?: number,
  /** Tool and reason for each rejected call. Never the arguments. */
  rejections?: string[]
};

export type TurnEvent = { type: 'thinking' } |
  /** Checked text of the reply, before the reply is complete. The saved reply always begins with it. */
  { type: 'reply', text: string } | { type: 'tool', tool: string, state: 'started' | 'done', label: string, ok?: boolean, code?: string, ms?: number };

export type TurnResult = {
  /** What the reply is, so a client can choose how to show it without reading the text. */
  kind: 'options' | 'question' | 'refusal' | 'cart' | 'preview' | 'order' | 'cancelled' | 'unavailable' | 'answer',
  language: 'en' | 'hi',
  /** The model's answer broke off. What it had said was checked and kept, and the reply says that it is not complete. */
  partial?: true,
  /** The delivery city at that time. Older replies do not have it. */
  city?: string,
  /** The amount this conversation is looking under. It limits the search and not the order. */
  looking?: { max_price: number, max_total?: number, max_dish_price?: number },
  /** A dish was refused because of money. Every amount is the server's. source says which limit it was, and only the person can move it. */
  over?: { total: number, proposed: number, limit: number, excess: number, source: 'order' | 'saved' },
  /** Dishes the reply lists, in the same order. */
  options?: Dish[],
  /** The dishes listed are offered in place of this one of the cart. A page must not offer to add them beside it. */
  exchange?: { dish_id: string, name: string, quantity: number, /** Portions that stay. */ left: number },
  /** On a question, what it is about, so a client can offer the answers as buttons. */
  asks?: string,
  /** The parts of the text around cards, so a page can set them apart without reading them. lead: above the cards. reason: what could not be had.
      notes: what is good to know. ask: the question at the end. */
  said?: { lead?: string, reason?: string, notes: string[], /** Which limits these were held against. */ checked?: string, ask?: string },
  /** The part of the text that only says how the answer was made, for example that no model was there. A page shows it small. */
  aside?: string,
  /** Whole meals from one kitchen each. limit is what the order may cost, left what remains of it with everything else in the cart. */
  meals?: (Combination & { limit: number, left: number, why: string[], /** Against the first of them, as for compared plans. */ versus?: { rupees: number, minutes: number }, cheapest?: boolean, soonest?: boolean, rated?: number })[],
  /** Meals compared across kitchens. text is the part of the reply that says the same as these, so a page that draws them can leave it out.
      spent: what orders of this plan have cost already. */
  plans?: { text: string, /** Why no plan has all of it. */ reason?: string, limit: number, spent: number, /** The shared limit is counted until then. */ until: string, options: (Omit<Plan, 'parts'> & { left: number, why: string[], parts: (Combination & { limit: number, left: number, why: string[], ordered?: boolean })[] })[] },
  /** The limits exclude each other. What each way out costs, and what never changes. */
  tradeoff?: Tradeoff,
  /** outside: the message was not about food, so nothing was done. mixed: only its food part was handled. */
  scope?: 'outside' | 'mixed',
  /** The person wants to order together with others. That happens on its own page, where everybody chooses for themselves. */
  group?: true, /** The group it is about. */ group_id?: string,
  /** Past orders moved these listed dishes up, or were asked about. says is the sentence in the reply that explains it. */
  memory?: { says: string, dishes: string[] },
  /** The meal it is time for, or that was named, moved these listed dishes up. says is the sentence in the reply that explains it. */
  daytime?: { meal: Meal, says: string, dishes: string[] },
  /** The weather moved these listed dishes up, or the person asked for food by it. by: who says what the weather is. report is the provider's own, with
      its source and times, and only there when it was used. says is the sentence in the reply that explains it. */
  weather?: { by: 'person' | 'provider', sky?: Marked, says: string, dishes: string[], report?: Weather },
  /** An earlier order as it is today. add: what a yes would put in the cart, at these prices. */
  /** The meal plan that was made of a compared plan. It is reviewed and ordered on its own page. */ plan_id?: string,
  repeat?: RepeatPlan & { chosen: string[], add: Adding[] },
  /** What was recorded when an order was placed. */
  receipt?: { order_id: string, placed_at: string, cancelled: boolean, restaurant: { id: string, name: string }, receipt: Receipt | null },
  /** Why these dishes are something new. says is the text in the reply that explains it. */
  surprise?: { says: string, dishes: string[] },
  reply: string, awaiting_approval: boolean,
  approval?: { stage: number, expires_at: string, total: number },
  /** How many plates of a listed dish the person asked for. */
  plates?: number,
  /** Every order this reply is about, in the order of its text. `order` is the last of them. */
  orders?: unknown[],
  cart?: unknown, order?: unknown, trace: Trace[], usage: Usage
};
