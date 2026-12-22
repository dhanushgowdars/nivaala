export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

/** Limits the user stated in this conversation. They only ever tighten the stored profile. */
export type Restrictions = {
  allergens: string[];
  diet?: Diet;
  /** Inclusive basket ceiling in paise. */
  cap?: number;
  /** Allergens the user named that the catalogue does not record. */
  untracked: string[];
};

export type Dish = {
  id: string, name: string, restaurant_id: string, restaurant: string, price: number,
  spice: number, veg_type: string, jain_friendly: boolean, allergens: string[], minutes?: number
};

export type ConversationState = { restrictions: Restrictions, dishes: Dish[], order?: string };

export type PendingApproval = { sealed: string, stage: number, version: number, expires: string, placing?: boolean };

export type Trace = { tool: string, args?: Record<string, unknown>, ok: boolean, code?: string, ms: number };

export type Usage = {
  provider?: string, model?: string, model_calls: number, model_ms: number,
  input: number | null, output: number | null,
  arguments: { raw_valid: number, normalized: number, rejected: number }, failures: string[]
};

export type TurnResult = {
  reply: string, awaiting_approval: boolean,
  approval?: { stage: number, expires_at: string, total: number },
  cart?: unknown, order?: unknown, trace: Trace[], usage: Usage
};
