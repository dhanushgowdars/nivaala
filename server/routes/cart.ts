import express from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts } from '../auth/service.js';
import { identity } from './catalogue.js';
import { cart, siteMutation } from '../commerce/cart.js';

export function cartRoutes(db?:NodePgDatabase) {
  const router = express.Router();
  const handle:express.RequestHandler = async (req,res)=>{
    res.set('Cache-Control','private, no-store');
    const fail = (status:number,code:string,error:string)=>{ res.status(status).json({code,error}); };
    if (!db) return fail(503,'unavailable','Database unavailable');
    const {user} = await identity(req,accounts(db));
    if (!user) return fail(401,'unauthorized','Authentication required');
    if (Object.keys(req.query).length) return fail(400,'invalid_input','Unexpected query');
    if (req.method==='POST') {
      if (req.get('authorization')==null && req.get('X-Nivaala')!=='1')
        return fail(403,'missing_header','Missing request header');
      if (!req.is('application/json')) return fail(415,'media_type','Expected JSON');
      const input = siteMutation.safeParse(req.body);
      if (!input.success) return fail(400,'invalid_input','Invalid cart edit');
      const result = await cart(db,user.id,input.data);
      res.status('error' in result?409:200).json(result);
    } else res.json(await cart(db,user.id));
  };
  router.get('/',handle);
  router.post('/items',express.json({limit:'16kb'}),handle);
  return router;
}
