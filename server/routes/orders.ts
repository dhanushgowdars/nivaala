import {setTimeout as sleep} from 'node:timers/promises';
import express from 'express';
import {z} from 'zod';
import type {NodePgDatabase} from 'drizzle-orm/node-postgres';
import {accounts} from '../auth/service.js';
import {identity} from './catalogue.js';
import {orderService} from '../orders/service.js';
import {report,route} from '../log.js';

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
      res.json(await orderService(db,user.id).list_orders(query.data));
      return;
    }
    if(Object.keys(req.query).length) return invalid();
    if(action!=='track') {
      if(req.get('authorization')==null && req.get('X-Nivaala')!=='1')
        return fail(403,'missing_header','Missing request header');
      if(!req.is('application/json')) return fail(415,'media_type','Expected JSON');
      if(action!=='place' && !empty.safeParse(req.body).success) return invalid();
    }
    const service = orderService(db,user.id);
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
    res.status(failed?(result.code==='not_found'?404:409):200).json(result);
  };
  const json=express.json({limit:'16kb'});
  router.post('/preview',json,handle('preview'));
  router.post('/',json,handle('place'));
  router.get('/',handle('list'));
  router.get('/:id',handle('track'));
  /** Pushes each status as it happens. Reading only, so a reconnect can never repeat an order. */
  router.get('/:id/events',async(req,res)=>{
    res.set('Cache-Control','private, no-store, no-transform');
    if(!db) { res.status(503).json({code:'unavailable',error:'Database unavailable'}); return; }
    const {user} = await identity(req,accounts(db));
    if(!user) { res.status(401).json({code:'unauthorized',error:'Authentication required'}); return; }
    const id = z.uuid().safeParse(req.params.id);
    const service = orderService(db,user.id);
    const read = async()=>{const result=id.success?await service.track_order(id.data):undefined;return result && 'order' in result?result.order:undefined;};
    let order = await read();
    if(!order) { res.status(404).json({code:'not_found',error:'Order not found'}); return; }
    res.status(200).set({'Content-Type':'text/event-stream; charset=utf-8','X-Accel-Buffering':'no'});
    res.flushHeaders();
    res.on('error',()=>{});
    let sent = '';
    // An order finishes within 90 seconds, so this loop always ends.
    while(order && !res.destroyed) {
      if(order.status!==sent) { sent=order.status; res.write(`event: status\ndata: ${JSON.stringify({order})}\n\n`); }
      if(['DELIVERED','CANCELLED'].includes(order.status)) break;
      await sleep(1500);
      if(!res.destroyed) order = await read().catch(()=>undefined);
    }
    if(!res.destroyed) res.end();
  });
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
