import {setTimeout as sleep} from 'node:timers/promises';
import express from 'express';
import {z} from 'zod';
import type {NodePgDatabase} from 'drizzle-orm/node-postgres';
import {accounts} from '../auth/service.js';
import {identity} from './catalogue.js';
import {orderService} from '../orders/service.js';
import {history,repeatPlan} from '../orders/repeat.js';
import {report,route} from '../log.js';
import {plansOf} from '../orders/plans.js';

/** Says of an order which meal plan it belongs to. Only the site asks here, so tools and Genie see an order as it always was. */
async function placed<T extends object>(db:NodePgDatabase,userId:string,result:T):Promise<T> {
  const list = 'orders' in result ? result.orders as {order_id:string}[] : 'order' in result && result.order ? [result.order as {order_id:string}] : [];
  const plans = await plansOf(db,userId,list.map(o=>o.order_id)), tell = <O extends {order_id:string}>(o:O)=>plans.has(o.order_id)?{...o,plan:plans.get(o.order_id)}:o;
  return !plans.size ? result : 'orders' in result ? {...result,orders:list.map(tell)} : {...result,order:tell(list[0]!)};
}

const empty = z.strictObject({});
const whole = z.string().regex(/^\d{1,6}$/).transform(Number);
const page = z.strictObject({limit:whole.pipe(z.int().min(1).max(50)).default(20),offset:whole.default(0)});
const placement = z.strictObject({confirmation_id:z.string().regex(/^[a-f0-9]{64}$/)});
export function orderRoutes(db?:NodePgDatabase) {
  const router = express.Router();
  const handle = (action:'list'|'preview'|'place'|'track'|'cancel'):express.RequestHandler=>async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    const fail = (status:number,code:string,error:string)=>{res.status(status).json({code,error});};
    if(!db) return fail(503,'unavailable','Database unavailable');
    const {user} = await identity(req,accounts(db));
    if(!user) return fail(401,'unauthorized','Authentication required');
    const invalid = ()=>fail(400,'invalid_input','Invalid order request');
    if(action==='list') {
      const query = page.safeParse(req.query);
      if(!query.success) return invalid();
      res.json(await placed(db,user.id,await orderService(db,user.id).list_orders(query.data)));
      return;
    }
    if(Object.keys(req.query).length) return invalid();
    if(action!=='track') {
      if(req.get('authorization')==null && req.get('X-Nivaala')!=='1')
        return fail(403,'missing_header','Missing request header');
      if(!req.is('application/json')) return fail(415,'media_type','Expected JSON');
      if(action!=='place' && !empty.safeParse(req.body).success) return invalid();
    }
    const service = orderService(db,user.id,{site:true});
    let result;
    if(action==='preview') result=await service.preview_order();
    else if(action==='place') {
      const input = placement.safeParse(req.body);
      if(!input.success) return invalid();
      result=await service.place_order(input.data.confirmation_id);
    } else {
      const id=z.uuid().safeParse(req.params.id);
      if(!id.success) return invalid();
      result=await (action==='track'?service.track_order(id.data):service.cancel_order(id.data));
    }
    const failed = 'error' in result && result.error;
    res.status(failed?(result.code==='not_found'?404:409):200).json(await placed(db,user.id,result));
  };
  const json=express.json({limit:'16kb'});
  router.post('/preview',json,handle('preview'));
  router.post('/',json,handle('place'));
  router.get('/',handle('list'));
  router.get('/:id',handle('track'));
  /** Pushes each status as it happens, once. Reading only, so a reconnect can never repeat an order. The event ID is the
      status, so a browser that comes back says what it has seen and is sent only what is new. */
  router.get('/:id/events',async(req,res)=>{
    res.set('Cache-Control','private, no-store, no-transform');
    if(!db) { res.status(503).json({code:'unavailable',error:'Database unavailable'}); return; }
    const person = async()=>(await identity(req,accounts(db))).user?.id;
    const owner = await person();
    if(!owner) { res.status(401).json({code:'unauthorized',error:'Authentication required'}); return; }
    const id = z.uuid().safeParse(req.params.id);
    const service = orderService(db,owner);
    const read = async()=>{const result=id.success?await service.track_order(id.data):undefined;return result && 'order' in result?(await placed(db,owner,result)).order:undefined;};
    let order = await read();
    if(!order) { res.status(404).json({code:'not_found',error:'Order not found'}); return; }
    const ended = (status:string)=>['DELIVERED','CANCELLED'].includes(status);
    let sent = req.get('last-event-id') ?? '';
    // 204 tells the browser to stop coming back: the order has ended and it has seen that.
    if(ended(order.status) && sent===order.status) { res.status(204).end(); return; }
    res.status(200).set({'Content-Type':'text/event-stream; charset=utf-8','X-Accel-Buffering':'no'});
    res.on('error',()=>{});
    res.flushHeaders();
    // An order finishes within 90 seconds, so this loop always ends.
    while(order && !res.destroyed) {
      if(order.status!==sent) {
        // A session that ended meanwhile, or a token that was withdrawn, learns nothing more.
        if(await person().catch(()=>undefined)!==owner) break;
        sent=order.status;
        res.write(`id: ${sent}\nretry: 2000\nevent: status\ndata: ${JSON.stringify({order})}\n\n`);
      }
      if(ended(order.status)) break;
      await sleep(1500);
      if(!res.destroyed) order = await read().catch(()=>undefined);
    }
    if(!res.destroyed) res.end();
  });
  /** An earlier order as it would be today, and what was checked when it was placed. Both only read, and only the owner's. */
  const own = (read:(userId:string,id:string)=>Promise<object|undefined>):express.RequestHandler=>async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    if(!db) { res.status(503).json({code:'unavailable',error:'Database unavailable'}); return; }
    const {user} = await identity(req,accounts(db));
    if(!user) { res.status(401).json({code:'unauthorized',error:'Authentication required'}); return; }
    const id = z.uuid().safeParse(req.params.id);
    if(!id.success || Object.keys(req.query).length) { res.status(400).json({code:'invalid_input',error:'Invalid order request'}); return; }
    const result = await read(user.id,id.data);
    res.status(!result || 'error' in result?404:200).json(result ?? {code:'not_found',error:'No order of yours that can be repeated has this ID'});
  };
  router.get('/:id/receipt',own((userId,id)=>orderService(db!,userId).receipt(id)));
  router.get('/:id/repeat',own(async(userId,id)=>{
    const [past] = await history(db!,userId,null,id);
    return past && {plan:await repeatPlan(db!,userId,past)};
  }));
  router.post('/:id/cancel',json,handle('cancel'));
  const unavailable:express.ErrorRequestHandler = (error,req,res,next)=>{
    const code=error?.cause?.code ?? error?.code;
    if(/^(08|57P|53300|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN)/.test(code) ||
       /timeout/i.test(error?.cause?.message ?? error?.message)) {
      report('database_unavailable',error,{id:res.locals.requestId,method:req.method,path:route(req.originalUrl),started:res.locals.startedAt});
      res.status(503).json({code:'unavailable',error:'Database unavailable'});
    } else next(error);
  };
  router.use(unavailable);
  return router;
}
