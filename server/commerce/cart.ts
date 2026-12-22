import { z } from 'zod';
import { and, eq, inArray, getTableColumns } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { carts, cartItems, profiles, dishes, restaurants } from '../db/schema.js';
import { evaluation } from '../auth/input.js';
import { dishId, paise } from './input.js';
import { available, compatible } from './search.js';

const quantity = z.int().min(1).max(99);
const revision = { expected_version: z.int32().nonnegative().optional() };
const line = { ...revision, dish_id: dishId };
const spending = z.strictObject({ mode:z.enum(['under','up_to']), amount:evaluation.shape.budget });
const constrained = { ...line, cap:spending.optional() };
export const mutation = z.union([
  z.strictObject({...constrained, operation:z.literal('add').default('add'), quantity:quantity.default(1)}),
  z.strictObject({...constrained, operation:z.literal('set'), quantity}),
  z.strictObject({...constrained, operation:z.literal('swap'), replacement_dish_id:dishId,
    less_spicy:z.boolean().optional()}),
  z.strictObject({...line, operation:z.literal('remove')}),
  z.strictObject({...revision, operation:z.literal('clear')})
]);
export type Edit = z.infer<typeof mutation>;
// Published to MCP clients, because some model APIs reject unions at the root of a tool schema.
// mutation above still decides which fields each operation accepts.
export const editFields = z.strictObject({
  operation: z.enum(['add','set','swap','remove','clear']).default('add')
    .describe('add increases quantity, set replaces it, swap exchanges one dish for another, remove deletes a dish, clear empties the cart'),
  dish_id: dishId.optional().describe('Dish ID from search or menu. Required except for clear. For swap, the dish now in the cart.'),
  quantity: quantity.optional().describe('add: portions to add, default 1. set: new total, required. Omit for swap, remove and clear.'),
  replacement_dish_id: dishId.optional().describe('swap only, required: the new dish ID. Quantity is kept.'),
  less_spicy: z.boolean().optional().describe('swap only: true rejects a replacement that is not milder'),
  cap: spending.optional().describe('add, set or swap: spending limit the user stated for the whole cart, in INR. under excludes the amount, up_to includes it.'),
  expected_version: revision.expected_version.describe('Cart version last read. The edit is refused if the cart changed since.')
});
type Product = { dish:typeof dishes.$inferSelect, restaurant:Omit<typeof restaurants.$inferSelect,'description'> };
type Lines = Map<string,number>;

export function assess(lines:Lines, products:Map<string,Product>, profile:typeof profiles.$inferSelect,
                       cap:number|null, version:number) {
  const limit = Math.min(profile.budgetPaise, cap ?? Infinity);
  let total = 0;
  const conflicts:string[] = [];
  const places = new Set<string>();
  const items = [...lines].sort(([a],[b])=>a.localeCompare(b)).map(([dish_id,quantity])=>{
    const {dish:d,restaurant:r} = products.get(dish_id)!;
    places.add(r.id);
    const issues:string[] = [];
    if (!available(r)) issues.push('closed');
    if (profile.city !== r.city) issues.push('wrong_city');
    if (!compatible(d,profile.diet,[])) issues.push('diet');
    if (!compatible(d,'nonveg',profile.allergens)) issues.push('allergen');
    if (!Number.isInteger(quantity) || quantity<1 || quantity>99) issues.push('quantity_limit');
    conflicts.push(...issues);
    const cost = quantity*d.price_paise;
    total += cost;
    return {dish_id,name:d.name,restaurant_id:r.id,restaurant_name:r.name,quantity,
      unit_price:d.price_paise/100,line_total:cost/100,veg_type:d.veg_type,jain_friendly:d.jain_friendly,
      spice_level:d.spice_level,allergens:d.allergens,conflicts:issues};
  });
  if (places.size>1) conflicts.unshift('restaurant_conflict');
  if (total>limit) conflicts.push('budget_exceeded');
  return {items, version, total:total/100, budget:limit/100, remaining:(limit-total)/100,
    excess:Math.max(0,total-limit)/100, valid:!conflicts.length, conflicts:[...new Set(conflicts)],
    additional_approval_required:total>200000};
}

export async function lockedBasket(tx:NodePgDatabase,userId:string,edit?:Edit) {
    // A profile exists even before the first cart. PATCH takes the same row lock.
    const [profile] = await tx.select().from(profiles).where(eq(profiles.userId,userId)).for('update');
    if (!profile) throw Error('Missing profile');
    const [saved] = await tx.select().from(carts).where(eq(carts.userId,userId));
    const version = saved?.version ?? 0;
    const previous = saved?.cap ?? null;
    const rows = await tx.select().from(cartItems).where(eq(cartItems.userId,userId));
    const lines:Lines = new Map(rows.map(row=>[row.dishId,row.quantity]));
    const ids = [...lines.keys()];
    if (edit && edit.operation!=='clear') ids.push(edit.operation==='swap'?edit.replacement_dish_id:edit.dish_id);
    const {description,...restaurant} = getTableColumns(restaurants);
    const products = new Map((await tx.select({dish:dishes,restaurant}).from(dishes)
      .innerJoin(restaurants,eq(dishes.restaurant_id,restaurants.id))
      .where(inArray(dishes.id,ids)).orderBy(dishes.id).for('share')).map(p=>[p.dish.id,p]));
    const current = assess(lines,products,profile,previous,version);
    return {current,profile,products,lines,previous,version};
}

export function cart(db:NodePgDatabase,userId:string,edit?:Edit) {
  return db.transaction(async tx=>{
    const {current,profile,products,lines,previous,version} = await lockedBasket(tx,userId,edit);
    const reject = (code:string,error:string,proposal?:typeof current)=>({cart:current,code,error,proposal});
    if (!edit) return {cart:current};
    if (edit.expected_version!=null && edit.expected_version!==version)
      return reject('stale_version','Refresh cart before editing');
    const next = new Map(lines);
    let cap = previous;
    if ('cap' in edit && edit.cap) {
      cap = Math.min(previous ?? Infinity,paise(edit.cap.amount)-(edit.cap.mode==='under'?1:0));
    }
    if (edit.operation==='clear') next.clear();
    else {
      const id = edit.dish_id;
      const count = lines.get(id);
      if (edit.operation!=='add' && !count) return reject('missing_line','Select an existing cart item');
      if (edit.operation==='remove') next.delete(id);
      else {
        const target = edit.operation==='swap'?edit.replacement_dish_id:id;
        const product = products.get(target);
        if (!product) return reject('unknown_dish','Choose a listed dish');
        if (edit.operation==='swap') {
          if (lines.has(target)) return reject('duplicate_target','Choose a different dish outside the cart');
          if (edit.less_spicy && product.dish.spice_level>=products.get(id)!.dish.spice_level)
            return reject('not_milder','Choose a strictly milder dish');
          next.delete(id);
          next.set(target,count!);
        } else next.set(id,edit.operation==='add'?(count ?? 0)+edit.quantity:edit.quantity);
      }
    }
    if (!next.size) cap = null;
    const proposal = assess(next,products,profile,cap,version);
    if (!proposal.valid && edit.operation!=='remove' && edit.operation!=='clear')
      return reject(proposal.conflicts[0]!, 'Cart unchanged. Resolve listed conflicts before editing',proposal);
    if (cap===previous && lines.size===next.size && [...next].every(([id,n])=>lines.get(id)===n))
      return {cart:current};

    const updatedAt = new Date();
    const change = {version:version+1,cap,updatedAt};
    await tx.insert(carts).values({userId,...change}).onConflictDoUpdate({target:carts.userId,set:change});
    for (const dishId of lines.keys()) {
      if (!next.has(dishId)) await tx.delete(cartItems)
        .where(and(eq(cartItems.userId,userId),eq(cartItems.dishId,dishId)));
    }
    for (const [dishId,quantity] of next) {
      if (lines.get(dishId)!==quantity) await tx.insert(cartItems).values({userId,dishId,quantity})
        .onConflictDoUpdate({target:[cartItems.userId,cartItems.dishId],set:{quantity,updatedAt}});
    }
    return {cart:{...proposal,version:change.version}};
  });
}
