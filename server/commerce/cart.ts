import { z } from 'zod';
import { and, eq, inArray, getTableColumns } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { carts, cartItems, profiles, dishes, restaurants } from '../db/schema.js';
import { evaluation } from '../auth/input.js';
import { eaters, shares, type Party } from '../groups/party.js';
import { dishId, paise, restaurantId } from './input.js';
import { presentLimits, readLimits, sameLimits, stricter, writeLimits, type OrderLimits } from './limits.js';
import { describe, most, type Details } from './refusals.js';
import { available, compatible } from './search.js';

const quantity = z.int().min(1).max(most);
const revision = { expected_version: z.int32().nonnegative().optional() };
const line = { ...revision, dish_id: dishId };
const spending = z.strictObject({ mode:z.enum(['under','up_to']), amount:evaluation.shape.budget });
const from = { restaurant_id:restaurantId.optional() };
const constrained = { ...line, cap:spending.optional() };
/** Several dishes of one kitchen as one change. The version and every price are those the person saw. */
const mealItems = z.array(z.strictObject({dish_id:dishId,quantity,expected_price:evaluation.shape.budget})).min(1).max(8)
  .refine(all => new Set(all.map(i=>i.dish_id)).size===all.length,'Each dish once');
const meal = { restaurant_id:restaurantId, items:mealItems, expected_version:z.int32().nonnegative(), cap:spending.optional() };
export const mutation = z.union([
  z.strictObject({...constrained, ...from, operation:z.literal('add').default('add'), quantity:quantity.default(1)}),
  z.strictObject({...constrained, ...from, operation:z.literal('set'), quantity}),
  z.strictObject({...constrained, operation:z.literal('swap'), replacement_dish_id:dishId, quantity:quantity.optional(),
    less_spicy:z.boolean().optional()}),
  z.strictObject({...line, operation:z.literal('remove')}),
  z.strictObject({...revision, operation:z.literal('clear')}),
  // Destroys every other line, so the version is required and nothing about the new line is assumed.
  z.strictObject({...constrained, ...from, operation:z.literal('replace_cart'), quantity, expected_version:z.int32().nonnegative(),
    expected_price:evaluation.shape.budget}),
  z.strictObject({...revision, operation:z.literal('set_limit'), cap:spending.optional()}),
  z.strictObject({...meal, operation:z.literal('add_meal')}),
  // As with replace_cart, the caller first gets the person's agreement to lose the present cart.
  z.strictObject({...meal, operation:z.literal('replace_with_meal')})
]);
/** Only for the site's own route: the whole cart is exchanged in one transaction, or stays exactly as it was. */
export const siteMutation = z.union([mutation,
  // order_limit: what the order may cost from here on, null for no more than the saved budget. An undo gives back the limit that held before.
  z.strictObject({...revision, operation:z.literal('replace'), order_limit:evaluation.shape.budget.nullable().optional(), lines:z.array(z.strictObject({dish_id:dishId,quantity})).min(1).max(50)
    .refine(all => new Set(all.map(l=>l.dish_id)).size===all.length)})]);
export type Edit = z.infer<typeof siteMutation>;
// Published to MCP clients, because some model APIs reject unions at the root of a tool schema.
// mutation above still decides which fields each operation accepts.
export const editFields = z.strictObject({
  operation: z.enum(['add','set','swap','remove','clear','set_limit','replace_cart','add_meal','replace_with_meal']).default('add')
    .describe('add increases quantity, set replaces it, swap exchanges one dish for another, remove deletes a dish, clear empties the cart, set_limit replaces the spending limit the user stated and changes no dish, replace_cart deletes every dish in the cart and puts this one in, as one change that happens fully or not at all. Use replace_cart only after the user agreed to lose the current cart for this dish and quantity. add_meal adds all items of one restaurant as one change that happens fully or not at all, and replace_with_meal does the same in place of the current cart, only after the user agreed to lose it'),
  dish_id: dishId.optional().describe('Dish ID from search or menu. Required to add, set, swap, remove or replace_cart. For swap, the dish now in the cart.'),
  restaurant_id: restaurantId.optional().describe('Optional check for add, set and replace_cart: the restaurant this dish belongs to. The edit is refused if it does not match.'),
  quantity: quantity.optional().describe('add: portions to add, default 1. set: new total, required. swap: how many portions to exchange, all of them when omitted. replace_cart: portions in the new cart, required. Omit for the other operations.'),
  items: mealItems.optional().describe('Required for add_meal and replace_with_meal and not used otherwise: up to 8 different dishes of restaurant_id, each with its portions and the price of one portion in INR that the user was shown. Refused as a whole if one is unavailable, breaks a limit or changed its price.'),
  replacement_dish_id: dishId.optional().describe('swap only, required: the new dish ID. As many portions of it come in as leave.'),
  less_spicy: z.boolean().optional().describe('swap only: true rejects a replacement that is not milder'),
  cap: spending.optional().describe('Spending limit the user stated for the whole cart, in INR. under excludes the amount, up_to includes it. add, set, swap, replace_cart, add_meal and replace_with_meal can only lower it, and for a meal it stays the limit of the order. set_limit replaces it, or removes it when omitted. Use set_limit only when the user changes their own limit. The stored budget always applies.'),
  expected_version: revision.expected_version.describe('Cart version last read. The edit is refused if the cart changed since. Required for replace_cart. It protects against a changed cart and does not show that the user agreed.'),
  expected_price: evaluation.shape.budget.optional().describe('Required for replace_cart and not used otherwise: the price of one portion in INR that the user was shown. The edit is refused if it changed.')
});
type Product = { dish:typeof dishes.$inferSelect, restaurant:Omit<typeof restaurants.$inferSelect,'description'> };
type Lines = Map<string,number>;

/** party: the food is a group's. Every dish is then checked for those who eat it, and the group's own limit counts. The host's amount for one of
    their own orders is not everybody's. Above the host's saved budget the group's limit needs their explicit yes, which is authorizedPaise.
    plan: the food is one kitchen of a meal plan. limit is what the rest of the plan leaves for it, total is the whole plan. */
export function assess(lines:Lines, products:Map<string,Product>, profile:typeof profiles.$inferSelect,
                       cap:number|null, version:number, limits:OrderLimits, party?:Party, plan?:{limit:number,total:number}) {
  const limit = party ? Math.min(party.group.budgetPaise,Math.max(profile.budgetPaise,party.group.authorizedPaise ?? 0))
    : Math.min(profile.budgetPaise, cap ?? Infinity, limits.cap ?? Infinity, plan?.limit ?? Infinity);
  const diet = stricter(profile.diet,limits.diet)!;
  const avoided = [...profile.allergens,...limits.allergens];
  const stated = party ? undefined : presentLimits(limits);
  let total = 0;
  const conflicts:string[] = [];
  const places = new Set<string>();
  const items = [...lines].sort(([a],[b])=>a.localeCompare(b)).map(([dish_id,quantity])=>{
    const {dish:d,restaurant:r} = products.get(dish_id)!;
    places.add(r.id);
    const issues:string[] = [];
    const eating = party ? eaters(party,dish_id) : [{diet,allergens:avoided,each:limits.each}];
    if (!available(r)) issues.push('closed');
    if (profile.city !== r.city) issues.push('wrong_city');
    if (eating.some(p=>!compatible(d,p.diet,[]))) issues.push('diet');
    if (eating.some(p=>!compatible(d,'nonveg',p.allergens))) issues.push('allergen');
    if (eating.some(p=>p.each!==undefined && d.price_paise>p.each)) issues.push('dish_limit');
    if (!Number.isInteger(quantity) || quantity<1 || quantity>most) issues.push('quantity_limit');
    conflicts.push(...issues);
    const cost = quantity*d.price_paise;
    total += cost;
    return {dish_id,name:d.name,restaurant_id:r.id,restaurant_name:r.name,quantity,
      unit_price:d.price_paise/100,line_total:cost/100,veg_type:d.veg_type,jain_friendly:d.jain_friendly,
      spice_level:d.spice_level,allergens:d.allergens,conflicts:issues};
  });
  if (places.size>1) conflicts.unshift('restaurant_conflict');
  if (total>limit) conflicts.push('budget_exceeded');
  if (party) {
    const parts = shares(party,id=>products.get(id)!.dish.price_paise);
    if (party.people.some(p=>parts.get(p.id)!.total>p.budget)) conflicts.push('personal_budget');
  }
  return {items, version, total:total/100, budget:limit/100, remaining:(limit-total)/100,
    excess:Math.max(0,total-limit)/100, valid:!conflicts.length, conflicts:[...new Set(conflicts)],
    additional_approval_required:Math.max(total,plan?.total ?? 0)>200000, ...(stated?{order_limits:stated}:{}),
    ...(party?{group:{id:party.group.id,people:party.people.length}}:{})};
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
    if (edit?.operation==='replace') ids.push(...edit.lines.map(l=>l.dish_id));
    else if (edit && 'items' in edit) ids.push(...edit.items.map(i=>i.dish_id));
    else if (edit && edit.operation!=='clear' && edit.operation!=='set_limit') ids.push(edit.operation==='swap'?edit.replacement_dish_id:edit.dish_id);
    const {description,...restaurant} = getTableColumns(restaurants);
    const products = new Map((await tx.select({dish:dishes,restaurant}).from(dishes)
      .innerJoin(restaurants,eq(dishes.restaurant_id,restaurants.id))
      .where(inArray(dishes.id,ids)).orderBy(dishes.id).for('share')).map(p=>[p.dish.id,p]));
    const limits = await readLimits(tx,userId);
    const current = assess(lines,products,profile,previous,version,limits);
    return {current,profile,products,lines,previous,version,limits};
}

export function cart(db:NodePgDatabase,userId:string,edit?:Edit) {
  return db.transaction(async tx=>{
    const {current,profile,products,lines,previous,version,limits} = await lockedBasket(tx,userId,edit);
    const reject = (code:string,error:string,proposal?:typeof current,details?:Details)=>
      ({cart:current,code,error:'Cart unchanged. '+error,...(details && Object.keys(details).length?{details}:{}),proposal});
    if (!edit) return {cart:current};
    if (edit.expected_version!=null && edit.expected_version!==version)
      return reject('stale_version',`It is now at version ${version}. Read it again before editing.`,undefined,{version});
    const next = new Map(lines);
    let cap = previous;
    let held = limits;
    const stated = 'cap' in edit && edit.cap ? paise(edit.cap.amount)-(edit.cap.mode==='under'?1:0) : null;
    // One transaction, so a changed limit never needs the lines to be removed and added again.
    if (edit.operation==='set_limit') { cap = stated; held = {...limits,cap:stated ?? undefined}; }
    else if (stated!==null) cap = Math.min(previous ?? Infinity,stated);
    // The amount a meal was planned for is the limit of the order, and is kept where search, checkout and the receipt read it (C03).
    if (stated!==null && (edit.operation==='add_meal' || edit.operation==='replace_with_meal')) held = {...limits,cap:cap = Math.min(cap!,limits.cap ?? Infinity)};
    if (edit.operation==='replace' && edit.order_limit!==undefined) { cap = edit.order_limit===null ? null : paise(edit.order_limit); held = {...limits,cap:cap ?? undefined}; }
    if (edit.operation==='clear') next.clear();
    else if (edit.operation==='replace') {
      if (edit.lines.some(l=>!products.has(l.dish_id))) return reject('unknown_dish','A dish ID is not listed.');
      next.clear();
      for (const l of edit.lines) next.set(l.dish_id,l.quantity);
    }
    else if (edit.operation==='add_meal' || edit.operation==='replace_with_meal') {
      for (const i of edit.items) {
        const product = products.get(i.dish_id);
        if (!product) return reject('unknown_dish',`No dish has the ID ${i.dish_id}. Take IDs from search_restaurants or get_menu.`);
        if (product.restaurant.id!==edit.restaurant_id)
          return reject('restaurant_mismatch',`${i.dish_id} belongs to ${product.restaurant.id}, not ${edit.restaurant_id}.`,undefined,{dish_id:i.dish_id,restaurant_id:product.restaurant.id});
        if (paise(i.expected_price)!==product.dish.price_paise)
          return reject('changed_price',`${i.dish_id} now costs INR ${product.dish.price_paise/100}. Tell the user the new price and ask again.`,undefined,{dish_id:i.dish_id,unit_price:product.dish.price_paise/100});
      }
      if (edit.operation==='replace_with_meal') next.clear();
      for (const i of edit.items) next.set(i.dish_id,(next.get(i.dish_id) ?? 0)+i.quantity);
    }
    else if (edit.operation==='set_limit') { /* lines stay as they are */ }
    else {
      const id = edit.dish_id;
      const count = lines.get(id);
      if (edit.operation!=='add' && edit.operation!=='replace_cart' && !count) return reject('missing_line',`${id} is not in the cart. Use add for a new dish.`);
      if (edit.operation==='remove') next.delete(id);
      else {
        const target = edit.operation==='swap'?edit.replacement_dish_id:id;
        const product = products.get(target);
        if (!product) return reject('unknown_dish',`No dish has the ID ${target}. Take IDs from search_restaurants or get_menu.`);
        if ('restaurant_id' in edit && edit.restaurant_id && edit.restaurant_id!==product.restaurant.id)
          return reject('restaurant_mismatch',`${target} belongs to ${product.restaurant.id}, not ${edit.restaurant_id}.`,undefined,{dish_id:target,restaurant_id:product.restaurant.id});
        if (edit.operation==='replace_cart') {
          if (paise(edit.expected_price)!==product.dish.price_paise)
            return reject('changed_price',`${target} now costs INR ${product.dish.price_paise/100}. Tell the user the new price and ask again.`,undefined,{dish_id:target,unit_price:product.dish.price_paise/100});
          next.clear();
          next.set(id,edit.quantity);
        } else if (edit.operation==='swap') {
          // Said as a number of portions, they may join a dish that is already there. The rest of the old line stays, all in this one transaction.
          const moved = edit.quantity ?? count!;
          if (target===id || lines.has(target) && edit.quantity===undefined) return reject('duplicate_target',`${target} is already in the cart. Use set and remove instead.`);
          if (moved>count!) return reject('missing_line',`Only ${count} of ${id} are in the cart.`);
          if (edit.less_spicy && product.dish.spice_level>=products.get(id)!.dish.spice_level)
            return reject('not_milder',`${target} is not milder. Its spice level must be below ${products.get(id)!.dish.spice_level}.`);
          if (moved===count) next.delete(id); else next.set(id,count!-moved);
          next.set(target,(next.get(target) ?? 0)+moved);
        } else next.set(id,edit.operation==='add'?(count ?? 0)+edit.quantity:edit.quantity);
      }
    }
    if (!next.size) cap = null;
    const proposal = assess(next,products,profile,cap,version,held);
    if (!proposal.valid && edit.operation!=='remove' && edit.operation!=='clear') {
      const {error,details} = describe(proposal,{profile,limits:held,products},current.items[0]?.restaurant_id,
        edit.operation==='add' || edit.operation==='set'?{id:edit.dish_id,before:lines.get(edit.dish_id) ?? 0}
          :edit.operation==='replace_cart'?{id:edit.dish_id,before:0}:undefined);
      return reject(proposal.conflicts[0]!,error,proposal,details);
    }
    if (cap===previous && sameLimits(held,limits) && lines.size===next.size && [...next].every(([id,n])=>lines.get(id)===n))
      return {cart:current};

    if (!sameLimits(held,limits)) await writeLimits(tx,userId,held);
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
