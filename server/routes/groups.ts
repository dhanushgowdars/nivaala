import express, { type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts } from '../auth/service.js';
import { groupChat, message, since } from '../groups/chat.js';
import * as input from '../groups/input.js';
import { groupService, invited } from '../groups/service.js';
import { orderService } from '../orders/service.js';
import { client, pace } from '../middleware/pace.js';

/** Group orders are for people in a browser. An access key or an evaluation token of an assistant opens nothing here, so an assistant can
    neither invite anybody nor see what friends of its person chose. */
export function groupRoutes(db?: NodePgDatabase) {
  const router = express.Router();
  const name = process.env.NODE_ENV === 'production' || process.env.RENDER ? '__Host-nivaala' : 'nivaala';
  const fail = (res: Response, status: number, code: string, error: string) => { res.status(status).json({ code, error }); };
  // The page asks every few seconds. This is far above that, and keeps a script from asking without a pause.
  const calls = pace(240), tries = pace(60), plans = pace(12);
  const slow = (res: Response, seconds: number) => { res.set('Retry-After', String(seconds)); fail(res, 429, 'rate_limited', `Too many requests. Try again in ${seconds} second${seconds === 1 ? '' : 's'}.`); };

  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (!db) return fail(res, 503, 'unavailable', 'Database unavailable');
    if (req.method === 'POST') {
      if (req.get('X-Nivaala') !== '1') return fail(res, 403, 'missing_header', 'Missing request header');
      if (!req.is('application/json')) return fail(res, 415, 'media_type', 'Expected JSON');
    }
    next();
  }, express.json({ limit: '16kb' }), async (req, res, next) => {
    const token = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(name + '='))?.slice(name.length + 1);
    res.locals.user = req.get('authorization') == null ? await accounts(db!).session(token) : undefined;
    next();
  });

  const trying: RequestHandler = (req, res, next) => { const wait = tries.take(client(req.ip)); if (wait) slow(res, wait); else next(); };
  const bad = (res: Response) => fail(res, 400, 'invalid_input', 'Invalid input');
  // A person who has no visit yet may see what the link is for. Joining needs one.
  router.post('/invitation', trying, async (req, res) => {
    const data = input.look.safeParse(req.body);
    if (!data.success) return bad(res);
    const found = await invited(db!, data.data.invitation, res.locals.user?.id);
    res.status('error' in found ? 404 : 200).json(found);
  });

  router.use((_req, res, next) => {
    if (!res.locals.user) return fail(res, 401, 'unauthorized', 'Authentication required');
    const wait = calls.take(res.locals.user.id);
    if (wait) slow(res, wait); else next();
  });
  const service = (res: Response) => groupService(db!, res.locals.user.id);
  const status: Record<string, number> = { not_found: 404, invitation_invalid: 404, host_only: 403, account_needed: 403, rate_limited: 429, invalid_input: 400 };
  const send = (res: Response, result: object, good = 200) => { res.status('error' in result ? status[(result as unknown as { code: string }).code] ?? 409 : good).json(result); };

  router.get('/', async (_req, res) => { res.json(await service(res).list()); });
  const body = <T extends z.ZodType>(schema: T, run: (data: z.output<T>, res: Response) => Promise<object>, good?: number): RequestHandler => async (req, res) => {
    const data = schema.safeParse(req.body);
    if (!data.success) return bad(res);
    send(res, await run(data.data, res), good);
  };
  router.post('/', body(input.create, (data, res) => service(res).create(data), 201));
  router.post('/join', trying, body(input.join, (data, res) => service(res).join(data)));

  // An address that cannot be a group looks like one that belongs to other people.
  router.param('id', (_req, res, next, id) => { if (z.uuid().safeParse(id).success) next(); else fail(res, 404, 'not_found', 'Group not found'); });
  router.get('/:id', async (req, res) => {
    const since = z.string().max(40).optional().safeParse(req.query.since);
    if (!since.success) return bad(res);
    const found = await service(res).view(req.params.id, since.data);
    if ('group' in found && !found.group) res.sendStatus(204); else send(res, found);
  });
  router.get('/:id/menu', async (req, res) => { send(res, await service(res).menu(req.params.id)); });
  router.get('/:id/receipt', async (req, res) => { send(res, await service(res).receipt(req.params.id)); });
  // Between the people of the group. Nothing else in Nivaala reads these.
  router.get('/:id/messages', async (req, res) => {
    const data = since.safeParse(req.query);
    if (!data.success) return bad(res);
    send(res, await groupChat(db!, res.locals.user.id).list(req.params.id, data.data.after));
  });
  router.post('/:id/messages', (req, res, next) => body(message, data => groupChat(db!, res.locals.user.id).say(String(req.params.id), data), 201)(req, res, next));
  type Service = ReturnType<typeof groupService>;
  const act = <T extends z.ZodType>(path: string, schema: T, run: (service: Service, id: string, data: z.output<T>) => Promise<object>) =>
    router.post(`/:id/${path}`, (req, res, next) => body(schema, data => run(service(res), String(req.params.id), data))(req, res, next));
  act('me', input.me, (s, id, data) => s.me(id, data));
  act('items', input.edit, (s, id, data) => s.edit(id, data));
  act('leave', input.nothing, (s, id) => s.leave(id));
  act('remove', z.strictObject({ person: z.uuid() }), (s, id, { person }) => s.remove(id, person));
  act('invite', input.invite, (s, id, data) => s.invite(id, data));
  act('revoke', input.nothing, (s, id) => s.revoke(id));
  act('budget', input.budget, (s, id, data) => s.budget(id, data));
  // Working a plan out reads every menu of the city, so it is asked for by hand and not every few seconds.
  const planning: RequestHandler = (_req, res, next) => { const wait = plans.take(res.locals.user.id); if (wait) slow(res, wait); else next(); };
  router.use(['/:id/plans', '/:id/plan'], planning);
  act('plans', input.nothing, (s, id) => s.plans(id));
  act('plan', input.take, (s, id, data) => s.take(id, data));
  act('proposal', input.proposal, (s, id, data) => s.propose(id, data));
  act('ready', input.ready, (s, id, data) => s.ready(id, data));
  act('settle', input.settle, (s, id, data) => s.settle(id, data));
  act('involve', input.involve, (s, id, data) => s.involve(id, data));
  act('lock', input.lock, (s, id, data) => s.lock(id, data));
  act('unlock', input.nothing, (s, id) => s.unlock(id));
  // The host's approval. It goes through the checkout of every order, from the group itself, and no cart is read or changed by it.
  router.post('/:id/preview', (req, res, next) => body(input.nothing, () => orderService(db!, res.locals.user.id, { site: true }).preview_of({ kind: 'group', id: String(req.params.id) }))(req, res, next));
  router.post('/:id/order', (req, res, next) => body(input.placement, data => orderService(db!, res.locals.user.id, { site: true }).place_of({ kind: 'group', id: String(req.params.id) }, data.confirmation_id))(req, res, next));
  act('cancel', input.nothing, (s, id) => s.cancel(id));
  return router;
}
