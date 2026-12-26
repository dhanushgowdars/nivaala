import express, { type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts } from '../auth/service.js';
import { planMeals, planQuery } from '../genie/planner.js';
import { input, planService } from '../orders/plans.js';
import { pace } from '../middleware/pace.js';
import { identity } from './catalogue.js';
import type { WeatherService } from '../weather.js';

/** Meal plans of several kitchens, for their owner. The same people may use it as may order by REST, and it is no MCP tool. */
export function planRoutes(db?: NodePgDatabase, { weather }: { weather?: WeatherService } = {}) {
  const router = express.Router(), calls = pace(120);
  const fail = (res: Response, status: number, code: string, error: string) => { res.status(status).json({ code, error }); };
  router.use(async (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (!db) return fail(res, 503, 'unavailable', 'Database unavailable');
    const { user } = await identity(req, accounts(db));
    if (!user) return fail(res, 401, 'unauthorized', 'Authentication required');
    if (req.method === 'POST') {
      if (req.get('authorization') == null && req.get('X-Nivaala') !== '1') return fail(res, 403, 'missing_header', 'Missing request header');
      if (!req.is('application/json')) return fail(res, 415, 'media_type', 'Expected JSON');
    }
    const wait = calls.take(user.id);
    if (wait) { res.set('Retry-After', String(wait)); return fail(res, 429, 'rate_limited', `Too many requests. Try again in ${wait} seconds.`); }
    res.locals.user = user;
    next();
  }, express.json({ limit: '16kb' }));
  const send = (res: Response, result: object, good = 200) => { const no = 'error' in result && result.error; res.status(no ? (result as unknown as { code: string }).code === 'not_found' ? 404 : 409 : good).json(result); };
  const service = (res: Response) => planService(db!, res.locals.user.id);
  for (const name of ['id', 'part']) router.param(name, (_req, res, next, id) => { if (z.uuid().safeParse(id).success) next(); else fail(res, 404, 'not_found', 'Plan not found'); });
  const post = <T extends z.ZodType>(path: string, schema: T, run: (s: ReturnType<typeof planService>, data: z.output<T>, id: string, part: string) => Promise<object>, good?: number) => {
    const handle: RequestHandler = async (req, res) => {
      const data = schema.safeParse(req.body);
      if (!data.success) return fail(res, 400, 'invalid_input', 'Invalid input');
      send(res, await run(service(res), data.data, String(req.params.id), String(req.params.part)), good);
    };
    router.post(path, handle);
  };
  router.get('/', async (_req, res) => { send(res, await service(res).list()); });
  router.get('/:id', async (req, res) => { send(res, await service(res).view(req.params.id)); });
  router.post('/find', async (req, res) => {
    const data = planQuery.safeParse(req.body);
    if (!data.success) return fail(res, 400, 'invalid_input', 'Invalid input');
    res.json(await planMeals(db!, res.locals.user.id, data.data, weather));
  });
  post('/', input.create, (s, data) => s.create(data), 201);
  post('/:id/budget', input.budget, (s, data, id) => s.budget(id, data));
  post('/:id/close', input.nothing, (s, _, id) => s.close(id, true));
  post('/:id/reopen', input.nothing, (s, _, id) => s.close(id, false));
  post('/:id/preview', input.nothing, (s, _, id) => s.previewAll(id));
  post('/:id/order', input.place, (s, data, id) => s.placeAll(id, data.confirmation_id));
  post('/:id/parts/:part/items', input.edit, (s, data, id, part) => s.edit(id, part, data));
  post('/:id/parts/:part/skip', input.skip, (s, data, id, part) => s.skip(id, part, data));
  post('/:id/parts/:part/preview', input.nothing, (s, _, id, part) => s.preview(id, part));
  post('/:id/parts/:part/order', input.place, (s, data, id, part) => s.place(id, part, data.confirmation_id));
  return router;
}
