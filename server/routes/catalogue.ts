import express from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts } from '../auth/service.js';
import { filters, restaurantId } from '../commerce/input.js';
import { catalogue } from '../commerce/search.js';

export function catalogueRoutes(db?: NodePgDatabase) {
  const router = express.Router();
  router.get(['/restaurants','/dishes','/restaurants/:id','/restaurants/:id/menu'], async (req,res) => {
    res.set('Cache-Control','private, no-store');
    const id = 'id' in req.params ? String(req.params.id) : undefined;
    const menu = /\/menu\/?$/i.test(req.path);
    const query = filters.safeParse(req.query);
    if (!query.success || (id && (!restaurantId.safeParse(id).success ||
        (!menu && Object.keys(req.query).length)))) {
      res.status(400).json({ error: 'Invalid catalogue request' });
      return;
    }
    if (!db) {
      res.status(503).json({ error: 'Database unavailable' });
      return;
    }
    const auth = accounts(db);
    const {user, supplied} = await identity(req,auth);
    if (supplied && !user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const service = catalogue(db,user ? await auth.read(user.id) : undefined);
    const data = id ? (menu ? await service.get_menu(id,query.data) : await service.details(id))
      : /^\/dishes\/?$/i.test(req.path) ? await service.searchDishes(query.data)
      : await service.search_restaurants(query.data);
    if (!data) res.status(404).json({ error: 'Restaurant not found' });
    else res.json(data);
  });
  return router;
}

export async function identity(req: express.Request, auth: ReturnType<typeof accounts>) {
  const name = process.env.NODE_ENV === 'production' || process.env.RENDER ? '__Host-nivaala' : 'nivaala';
  const cookie = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(name+'='));
  const header = req.get('authorization');
  const user = header != null ? await auth.bearer(header) : await auth.session(cookie?.slice(cookie.indexOf('=')+1));
  return {user, supplied: header != null || !!cookie};
}
