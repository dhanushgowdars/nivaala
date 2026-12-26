import {createHash,randomBytes} from 'node:crypto';
import {and,count,desc,eq,inArray,sql} from 'drizzle-orm';
import type {NodePgDatabase as DB} from 'drizzle-orm/node-postgres';
import {approvals,carts,cartItems,groupOrders,mealPlanParts,mealPlans,orderLimits,orders,orderItems,sourceApprovals,users} from '../db/schema.js';
import {openQuestion} from '../auth/service.js';
import {usable} from '../auth/place.js';
import type {assess} from '../commerce/cart.js';
import {describe,unplaced} from '../commerce/refusals.js';
import {estimate} from '../commerce/search.js';
import {agreed} from '../groups/party.js';
import {record,type Receipt} from './receipt.js';
import {basketOf,type Source} from './source.js';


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
// An order that exists was placed, also when the clock that reads it is behind the database's that wrote it.
export function timeline(placed:Date,observed:Date,cancelled:Date|null) {
  const history = [0,15,35,60,deliveredAfter].map((s,i)=>({
    status:milestones[i]!,at:new Date(+placed+s*1000)
  })).filter((event,i)=>!i||event.at<=(cancelled??observed));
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

/** site: the order comes from Nivaala's own pages, their API or Genie. Those need a street address. An assistant connected by MCP and an
    evaluation user have a contract without one, so for them the city is enough. */
export function orderService(db:DB,userId:string,{site=false}:{site?:boolean}={}) {
  /** The one way to an order, for the personal cart, a group and a kitchen of a plan. Each has its own open question, so none ends another. */
  function checkout(reference?:string,source:Source={kind:'cart'}) {
    const conflict = (code:string,reason?:string)=>unplaced(code,reference!==undefined,reason);
    const own = source.kind==='cart' ? undefined : source.kind==='group' ? eq(sourceApprovals.groupId,source.id) : eq(sourceApprovals.partId,source.part);
    return db.transaction(async tx=>{
      const basket = await basketOf(tx,userId,source);
      if(typeof basket==='string') {
        // The same yes sent twice finds the order it placed, also when its group or its kitchen of the plan is over by that.
        const [prior] = reference===undefined || basket==='not_found' ? [] : await tx.select({id:orders.id}).from(orders).where(and(eq(orders.userId,userId),eq(orders.digest,hash(reference))));
        return prior ? {...await reconcile(tx,userId,prior.id),replayed:true} : conflict(basket);
      }
      const {current,profile,products,version,previous,limits,party,plan} = basket;
      const revision = profile.revision;
      const digest = reference===undefined ? null : hash(reference);
      let stage = 1;
      let pending:Omit<typeof approvals.$inferSelect,'userId'>|undefined;
      if(digest) {
        const [prior] = await tx.select({id:orders.id}).from(orders)
          .where(and(eq(orders.userId,userId),eq(orders.digest,digest)));
        if(prior) return {...await reconcile(tx,userId,prior.id),replayed:true};
        [pending] = own ? await tx.select().from(sourceApprovals).where(and(eq(sourceApprovals.userId,userId),eq(sourceApprovals.digest,digest),own)).for('update')
          : await tx.select().from(approvals).where(and(eq(approvals.userId,userId),eq(approvals.digest,digest))).for('update');
        if(!pending) return conflict('invalid_confirmation');
        if(pending.version!==version) return conflict('changed_cart');
        if(pending.revision!==revision) return conflict('changed_profile');
        stage=pending.stage;
      }
      if(!current.items.length) return conflict('empty_cart');
      if(!current.valid) {
        const {error,details} = describe(current,{profile,limits,products,party,plan});
        return {...conflict(current.conflicts[0]!,error),details,cart:current};
      }
      // Saving asks already. This stops addresses saved before that rule, and every client that skips the website.
      if(openQuestion(profile)) return conflict('address_city');
      if(site && !usable(profile.address)) {
        const [who] = await tx.select({evaluation:users.evaluationUntil}).from(users).where(eq(users.id,userId));
        if(!who?.evaluation) return conflict('address_missing');
      }
      const selected = [...products.values()];
      const {restaurant:r} = selected[0]!;
      const eta = estimate(r,Math.max(...selected.map(p=>p.dish.prep_minutes)),{
        ...profile,budget:profile.budgetPaise/100
      });
      const summary = {restaurant:{id:r.id,name:r.name},destination:{city:profile.city,source:eta.origin},eta,
        ...(current.group?{group:current.group}:{})};
      const preview = {...current,...summary,profile_revision:revision};
      const binding = (step:number)=>hash(JSON.stringify([step,preview,profile,previous,limits,...(party?agreed(party):[]),
        // The rest of a plan counts too: what it holds and what of it was ordered.
        ...(plan?[plan.plan.id,plan.plan.budgetPaise,plan.parts.map(p=>[p.id,p.items,p.skipped]),[...plan.placed.values()].map(o=>[o.id,!!o.cancelled])]:[])]));
      const now = await clock(tx);
      if(pending && now>=pending.expires) return conflict('expired_confirmation');
      if(pending && (pending.binding!==binding(stage) || (stage===2 && !current.additional_approval_required)))
        return conflict('changed_snapshot');

      if(!pending || (stage===1 && current.additional_approval_required)) {
        const confirmation_id = randomBytes(32).toString('hex');
        const expires = new Date(+now+300000);
        const next = pending?2:1;
        const data = {digest:hash(confirmation_id),version,revision,stage:next,binding:binding(next),created:now,expires};
        if(source.kind==='cart') await tx.insert(approvals).values({userId,...data}).onConflictDoUpdate({target:approvals.userId,set:data});
        else {
          await tx.delete(sourceApprovals).where(own);
          await tx.insert(sourceApprovals).values({userId,...(source.kind==='group'?{groupId:source.id}:{partId:source.part}),...data});
        }
        return {code:pending?'additional_confirmation_required':'preview',preview,
          confirmation_id,expires_at:expires,stage:next};
      }

      if(own) await tx.delete(sourceApprovals).where(own); else await tx.delete(approvals).where(eq(approvals.userId,userId));
      // Written with the order, from the values that were just checked, so it can never differ from what was judged.
      const receipt = record({current,profile,limits,party,plan,stage:pending.stage,asked:pending.created,now,kitchen:r});
      const [order] = await tx.insert(orders).values({userId,version,source:source.kind,digest:pending.digest,groupId:party?.group.id,planPartId:source.kind==='plan'?source.part:undefined,receipt,
        total:current.items.reduce((sum,i)=>sum+i.quantity*products.get(i.dish_id)!.dish.price_paise,0),summary,placed:now,observed:now}).returning();
      await tx.insert(orderItems).values(current.items.map(({dish_id,quantity,unit_price,line_total,...detail})=>({
        orderId:order!.id,dishId:dish_id,quantity,price:products.get(dish_id)!.dish.price_paise,detail
      })));
      if(source.kind==='cart') {
        await tx.delete(cartItems).where(eq(cartItems.userId,userId));
        await tx.update(carts).set({version:version+1,cap:null,updatedAt:now}).where(eq(carts.userId,userId));
        // A spending limit belongs to one order. A stated diet or allergy stays until the person removes it.
        await tx.update(orderLimits).set({cap:null,each:null,updatedAt:now}).where(eq(orderLimits.userId,userId));
      }
      if(plan && source.kind==='plan') {
        await tx.update(mealPlanParts).set({error:null}).where(eq(mealPlanParts.id,source.part));
        await tx.update(mealPlans).set({version:plan.plan.version+1,updatedAt:now}).where(eq(mealPlans.id,plan.plan.id));
      }
      // In the same transaction, so a group has its order or is still locked, and never both or neither.
      if(party) await tx.update(groupOrders).set({status:'ordered',version:party.group.version+1,inviteDigest:null,inviteExpires:null,updatedAt:now})
        .where(eq(groupOrders.id,party.group.id));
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
    // MCP and Genie reach these two, which only ever know the personal cart.
    preview_order:()=>checkout(),
    place_order:(confirmation_id:string)=>checkout(confirmation_id),
    /** A group or one kitchen of a plan, for the site's own routes. */
    preview_of:(source:Exclude<Source,{kind:'cart'}>)=>checkout(undefined,source),
    place_of:(source:Exclude<Source,{kind:'cart'}>,confirmation_id:string)=>checkout(confirmation_id,source),
    track_order:(id:string)=>db.transaction(tx=>reconcile(tx,userId,id)),
    cancel_order:(id:string)=>db.transaction(tx=>reconcile(tx,userId,id,true))
  };
}
