import express from 'express';
import {z} from 'zod';
import type {NodePgDatabase} from 'drizzle-orm/node-postgres';
import {accounts} from '../auth/service.js';
import {identity} from './catalogue.js';
import {orderService} from '../orders/service.js';

const empty = z.strictObject({});
const placement = z.strictObject({confirmation_id:z.string().regex(/^[a-f0-9]{64}$/)});
export function orderRoutes(db?:NodePgDatabase) {
  const router = express.Router();
  const handle = (action:'preview'|'place'|'track'|'cancel'):express.RequestHandler=>async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    const fail = (status:number,code:string,error:string)=>{res.status(status).json({code,error});};
    if(!db) return fail(503,'unavailable','Database unavailable');
    const {user} = await identity(req,accounts(db));
    if(!user) return fail(401,'unauthorized','Authentication required');
    const invalid = ()=>fail(400,'invalid_input','Invalid order request');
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
  router.get('/:id',handle('track'));
  router.post('/:id/cancel',json,handle('cancel'));
  const unavailable:express.ErrorRequestHandler = (error,_req,res,next)=>{
    const code=error?.cause?.code ?? error?.code;
    if(/^(08|57P|53300|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN)/.test(code) ||
       /timeout/i.test(error?.cause?.message ?? error?.message))
      res.status(503).json({code:'unavailable',error:'Database unavailable'});
    else next(error);
  };
  router.use(unavailable);
  return router;
}
