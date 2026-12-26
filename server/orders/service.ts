import {createHash,randomBytes} from 'node:crypto';
import {and,count,desc,eq,inArray,sql} from 'drizzle-orm';
import type {NodePgDatabase as DB} from 'drizzle-orm/node-postgres';
import {approvals,carts,cartItems,groupOrders,orderLimits,orders,orderItems} from '../db/schema.js';
import {openQuestion} from '../auth/service.js';
import {lockedBasket, type assess} from '../commerce/cart.js';
import {describe,unplaced} from '../commerce/refusals.js';
import {estimate} from '../commerce/search.js';
import {agreed} from '../groups/party.js';
import {record,type Receipt} from './receipt.js';


export type OrderSummary = {
  restaurant:{id:string,name:string}, destination:{city:string,source:string},
  eta:ReturnType<typeof estimate>,
  /** Several people chose this order together. */
  group?:{id:string,people:number}
};
type Line = ReturnType<typeof assess>['items'][number];
export type ItemDetail = Omit<Line,'unit_price'|'line_total'|'quantity'|'dish_id'>;
const hash = (s:string)=>createHash('sha256').update(s).digest('hex');
async function clock(tx:DB) {
  const result = await tx.execute(sql`select clock_timestamp() as instant`);
  return new Date(result.rows[0]!.instant as string);
}

const milestones = ['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];
/** Seconds after which an order that was not cancelled has arrived. */
export const deliveredAfter = 90;
export function timeline(placed:Date,observed:Date,cancelled:Date|null) {
  const history = [0,15,35,60,deliveredAfter].map((s,i)=>({
    status:milestones[i]!,at:new Date(+placed+s*1000)
  })).filter(event=>event.at<=(cancelled??observed));
  if(cancelled) history.push({status:'CANCELLED',at:cancelled});
  return {history,status:history.at(-1)!.status,can_cancel:!cancelled && history.length<3};
}

function present({id,placed,observed,cancelled,summary,total}:typeof orders.$inferSelect,lines:(typeof orderItems.$inferSelect)[]) {
  const items = lines.map(({dishId,price,quantity,detail})=>({...detail,dish_id:dishId,quantity,
    unit_price:price/100,line_total:quantity*price/100}));
  return {order_id:id,...summary,items,total:total/100,placed_at:placed,cancelled_at:cancelled,
    ...timeline(placed,observed,cancelled)};
}

async function reconcile(tx:DB,userId:string,id:string,cancel=false) {
  const [row] = await tx.select().from(orders)
    .where(and(eq(orders.id,id),eq(orders.userId,userId))).for('update');
  if(!row) return {code:'not_found',error:'Order not found'};
  const {placed} = row;
  let {observed,cancelled} = row;
  if(!cancelled && +observed-+placed<deliveredAfter*1000) {
    const now = await clock(tx);
    if(now>observed) observed=now;
    if(cancel && timeline(placed,observed,null).can_cancel) cancelled=observed;
    await tx.update(orders).set({observed,cancelled}).where(eq(orders.id,id));
  }
  const lines = await tx.select().from(orderItems).where(eq(orderItems.orderId,id)).orderBy(orderItems.dishId);
  const order = present({...row,observed,cancelled},lines);
  if(cancel && !cancelled) return {code:'cancellation_unavailable',error:`The order is ${order.status} and was not cancelled. Cancelling is possible only before preparation starts.`,order};
  return {order};
}

export function orderService(db:DB,userId:string) {
  function checkout(reference?:string) {
    const conflict = (code:string,reason?:string)=>unplaced(code,reference!==undefined,reason);
    return db.transaction(async tx=>{
      const {current,profile,products,version,previous,limits,party} = await lockedBasket(tx,userId);
      const revision = profile.revision;
      const digest = reference===undefined ? null : hash(reference);
      let stage = 1;
      let pending:typeof approvals.$inferSelect|undefined;
      if(digest) {
        const [prior] = await tx.select({id:orders.id}).from(orders)
          .where(and(eq(orders.userId,userId),eq(orders.digest,digest)));
        if(prior) return {...await reconcile(tx,userId,prior.id),replayed:true};
        [pending] = await tx.select().from(approvals)
          .where(and(eq(approvals.userId,userId),eq(approvals.digest,digest))).for('update');
        if(!pending) return conflict('invalid_confirmation');
        if(pending.version!==version) return conflict('changed_cart');
        if(pending.revision!==revision) return conflict('changed_profile');
        stage=pending.stage;
      }
      if(!current.items.length) return conflict('empty_cart');
      if(!current.valid) {
        const {error,details} = describe(current,{profile,limits,products,party});
        return {...conflict(current.conflicts[0]!,error),details,cart:current};
      }
      // Saving asks already. This stops addresses saved before that rule, and every client that skips the website.
      if(openQuestion(profile)) return conflict('address_city');
      const selected = [...products.values()];
      const {restaurant:r} = selected[0]!;
      const eta = estimate(r,Math.max(...selected.map(p=>p.dish.prep_minutes)),{
        ...profile,budget:profile.budgetPaise/100
      });
      const summary = {restaurant:{id:r.id,name:r.name},destination:{city:profile.city,source:eta.origin},eta,
        ...(current.group?{group:current.group}:{})};
      const preview = {...current,...summary,profile_revision:revision};
      const binding = (step:number)=>hash(JSON.stringify([step,preview,profile,previous,limits,...(party?agreed(party):[])]));
      const now = await clock(tx);
      if(pending && now>=pending.expires) return conflict('expired_confirmation');
      if(pending && (pending.binding!==binding(stage) || (stage===2 && !current.additional_approval_required)))
        return conflict('changed_snapshot');

      if(!pending || (stage===1 && current.additional_approval_required)) {
        const confirmation_id = randomBytes(32).toString('hex');
        const expires = new Date(+now+300000);
        const next = pending?2:1;
        const data = {digest:hash(confirmation_id),version,revision,stage:next,binding:binding(next),created:now,expires};
        await tx.insert(approvals).values({userId,...data}).onConflictDoUpdate({target:approvals.userId,set:data});
        return {code:pending?'additional_confirmation_required':'preview',preview,
          confirmation_id,expires_at:expires,stage:next};
      }

      await tx.delete(approvals).where(eq(approvals.userId,userId));
      // Written with the order, from the values that were just checked, so it can never differ from what was judged.
      const receipt = record({current,profile,limits,cap:previous,party,stage:pending.stage,asked:pending.created,now,kitchen:r});
      const [order] = await tx.insert(orders).values({userId,version,digest:pending.digest,groupId:party?.group.id,receipt,
        total:current.items.reduce((sum,i)=>sum+i.quantity*products.get(i.dish_id)!.dish.price_paise,0),summary,placed:now,observed:now}).returning();
      await tx.insert(orderItems).values(current.items.map(({dish_id,quantity,unit_price,line_total,...detail})=>({
        orderId:order!.id,dishId:dish_id,quantity,price:products.get(dish_id)!.dish.price_paise,detail
      })));
      await tx.delete(cartItems).where(eq(cartItems.userId,userId));
      await tx.update(carts).set({version:version+1,cap:null,groupId:null,updatedAt:now}).where(eq(carts.userId,userId));
      // In the same transaction, so a group has its order or is still locked, and never both or neither.
      if(party) await tx.update(groupOrders).set({status:'ordered',version:party.group.version+1,inviteDigest:null,inviteExpires:null,updatedAt:now})
        .where(eq(groupOrders.id,party.group.id));
      // A spending limit belongs to one order. A stated diet or allergy stays until the person removes it.
      await tx.update(orderLimits).set({cap:null,each:null,updatedAt:now}).where(eq(orderLimits.userId,userId));
      return reconcile(tx,userId,order!.id);
    });
  }
  /** Newest first. Reads the current status without writing it, so listing never competes with checkout. */
  async function list_orders({limit,offset}:{limit:number,offset:number}) {
    const mine = eq(orders.userId,userId);
    return db.transaction(async tx=>{
      const [{total}] = await tx.select({total:count()}).from(orders).where(mine) as [{total:number}];
      const rows = await tx.select().from(orders).where(mine).orderBy(desc(orders.placed),desc(orders.id)).limit(limit).offset(offset);
      const lines = rows.length ? await tx.select().from(orderItems)
        .where(inArray(orderItems.orderId,rows.map(row=>row.id))).orderBy(orderItems.dishId) : [];
      const now = await clock(tx);
      const next = offset+rows.length;
      return {orders:rows.map(row=>present({...row,observed:now>row.observed?now:row.observed},lines.filter(l=>l.orderId===row.id))),
        total,limit,offset,next_offset:rows.length && next<total?next:null};
    },{isolationLevel:'repeatable read',accessMode:'read only'});
  }
  /** What was checked when this order was placed. null for an order from before receipts were kept: nothing is worked out afterwards. */
  async function receipt_of(id:string):Promise<{code:string,error:string}|{order_id:string,placed_at:Date,cancelled_at:Date|null,restaurant:{id:string,name:string},receipt:Receipt|null}> {
    const [row] = await db.select({id:orders.id,placed:orders.placed,cancelled:orders.cancelled,summary:orders.summary,receipt:orders.receipt})
      .from(orders).where(and(eq(orders.id,id),eq(orders.userId,userId)));
    if(!row) return {code:'not_found',error:'Order not found'};
    return {order_id:row.id,placed_at:row.placed,cancelled_at:row.cancelled,restaurant:row.summary.restaurant,receipt:row.receipt};
  }
  return {
    receipt:receipt_of,
    list_orders,
    preview_order:()=>checkout(),
    place_order:(confirmation_id:string)=>checkout(confirmation_id),
    track_order:(id:string)=>db.transaction(tx=>reconcile(tx,userId,id)),
    cancel_order:(id:string)=>db.transaction(tx=>reconcile(tx,userId,id,true))
  };
}
