import express from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts } from '../auth/service.js';
import { discoveryFilters, dishId, filters, restaurantId } from '../commerce/input.js';
import { limitService } from '../commerce/limits.js';
import { catalogue } from '../commerce/search.js';

export function catalogueRoutes(db?: NodePgDatabase) {
  const router = express.Router();
  async function open(req: express.Request, res: express.Response) {
    if (!db) return void res.status(503).json({ error: 'Database unavailable' });
    const auth = accounts(db);
    const { user, supplied } = await identity(req,auth);
    if (supplied && !user) return void res.status(401).json({ error: 'Authentication required' });
    return user ? catalogue(db,await auth.read(user.id),await limitService(db,user.id).read()) : catalogue(db);
  }
  router.get(['/foods','/foods/:slug'], async (req,res) => {
    res.set('Cache-Control','private, no-store');
    const slug = 'slug' in req.params ? String(req.params.slug) : undefined;
    const { dish, ...rest } = req.query;
    const chosen = dishId.optional().safeParse(dish);
    const query = discoveryFilters.safeParse(req.query);
    if (slug === undefined ? !query.success : !chosen.success || Object.keys(rest).length || !/^[a-z0-9-]{1,80}$/.test(slug)) {
      res.status(400).json({ error: 'Invalid catalogue request' });
      return;
    }
    const service = await open(req,res);
    if (!service) return;
    const data = slug === undefined ? await service.foods(query.data!) : await service.food(slug,chosen.data);
    if (!data) res.status(404).json({ error: 'Dish not found' });
    else res.json(data);
  });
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
    const service = await open(req,res);
    if (!service) return;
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
