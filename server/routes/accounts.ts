import express, { type RequestHandler } from 'express';
import { z } from 'zod';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts, lifetime } from '../auth/service.js';
import { memoryService } from '../genie/memory.js';
import { limitChange, limitService, presentLimits } from '../commerce/limits.js';
import { paise } from '../commerce/input.js';
import { client, pace, setting } from '../middleware/pace.js';
import { evaluationIssues, evaluationRequest, guestProfile, keyLabel, login, patch, signup } from '../auth/input.js';

function throttle(): RequestHandler {
  const attempts = new Map<string, number>();
  let active = 0;
  setInterval(() => attempts.clear(), 60_000).unref();
  return (req, res, next) => {
    if (active >= 4) {
      res.status(429).json({ error: 'Try again later' });
      return;
    }
    const key = login.shape.email.safeParse(req.body?.email);
    if (key.success) {
      const count = attempts.get(key.data) ?? 0;
      if (count >= 5 || (!count && attempts.size >= 10000)) {
        res.status(429).json({ error: 'Try again later' });
        return;
      }
      attempts.set(key.data, count + 1);
    }
    active++;
    res.once('close', () => { active--; });
    next();
  };
}

export function accountRoutes(db?: NodePgDatabase) {
  const router = express.Router();
  const service = db && accounts(db);
  const secure = process.env.NODE_ENV === 'production' || !!process.env.RENDER;
  const name = secure ? '__Host-nivaala' : 'nivaala';
  const cookie = { httpOnly: true, secure, sameSite: 'lax' as const, path: '/' };

  const sessionToken = (req: express.Request) => req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(name + '='))?.slice(name.length + 1);

  router.use((req, res, next) => {
    if (!['/eval/token', '/auth/signup', '/auth/login', '/auth/logout', '/auth/me', '/auth/guest', '/profile', '/limits', '/memory', '/keys'].includes(req.path) && !/^\/keys\/[^/]+$/.test(req.path)) {
      next('router');
      return;
    }
    res.set('Cache-Control', 'no-store');
    if (['POST', 'PATCH', 'DELETE'].includes(req.method)) {
      if (req.path !== '/eval/token' && req.get('X-Nivaala') !== '1') {
        res.status(403).json({ error: 'Missing request header' });
        return;
      }
      if (req.method !== 'DELETE' && !req.is('application/json')) {
        res.status(415).json({ error: 'Expected JSON' });
        return;
      }
    }
    if (!service) {
      res.status(503).json({ error: 'Database unavailable' });
      return;
    }
    next();
  }, express.json({ limit: '16kb' }));

  function validate<T>(schema: z.ZodType<T>, run: (data: T, res: express.Response) => Promise<void>,
                       refusal: (error: z.ZodError) => object = () => ({ error: 'Invalid input' })): RequestHandler {
    return async (req, res) => {
      const result = schema.safeParse(req.body);
      if (!result.success) {
        res.status(400).json(refusal(result.error));
        return;
      }
      await run(result.data, res);
    };
  }

  // Open to everybody, as the challenge asks. These limits are far above one run of all 40 sample intents, and keep a script from
  // filling the database. Each can be raised on the host without a new release. See docs/API.md.
  const [each, all, daily] = [setting('EVAL_TOKENS_PER_MINUTE', 120), setting('EVAL_TOKENS_PER_MINUTE_TOTAL', 300), setting('EVAL_USERS_PER_DAY', 5000)];
  const mine = pace(each), everyone = pace(all);
  let told = 0;
  const slow = (res: express.Response, seconds: number, scope: 'client' | 'service' | 'day') => {
    // One line a minute at most. How many proxies forwarded the request, never which address it came from.
    if (Date.now() - told > 60_000) { told = Date.now(); console.warn(JSON.stringify({ level: 'warn', event: 'evaluation_limited', scope, forwarded: res.req.get('x-forwarded-for')?.split(',').length ?? 0, request_id: res.locals.requestId })); }
    res.set('Retry-After', String(seconds)).status(429).json({ code: 'rate_limited', retry_after: seconds,
      error: `No token was issued, because ${scope === 'day' ? 'as many evaluation users as allowed were created in the last 24 hours' : 'too many were asked for in a short time'}. Try again in ${seconds} second${seconds === 1 ? '' : 's'}. A token already issued works for 24 hours.` });
  };
  const paced: RequestHandler = (req, res, next) => {
    const key = client(req.ip);
    const own = mine.take(key);
    if (own) return slow(res, own, 'client');
    const shared = everyone.take('');
    if (shared) { mine.undo(key); return slow(res, shared, 'service'); }
    next();
  };
  router.post('/eval/token', paced, validate(evaluationRequest, async (data, res) => {
    const token = await service!.evaluate(data, daily);
    if (token) res.json({ token });
    else slow(res, 3600, 'day');
  }, error => {
    const issues = evaluationIssues(error);
    return { code: 'invalid_input', error: `No token was issued. Correct ${issues.map(i => i.field).join(', ')}.`, issues };
  }));

  const elsewhere = (res: express.Response, city: string, { name, served }: { name: string, served: boolean }) => { res.status(409).json({ code: 'address_city', names: name, served,
    error: `Nothing was saved. The address names ${name}, and the delivery city is ${city}. Correct the address or choose the other city. A confirmation alone does not settle it.` }); };
  const outside = (res: express.Response) => { res.status(400).json({ error: 'Location is outside the selected city' }); };
  const limit = throttle();
  router.post('/auth/signup', limit, validate(signup, async (data, res) => {
    // Signing up while visiting keeps what the visitor already did.
    const visitor = await service!.session(sessionToken(res.req));
    const result = await service!.register(data, visitor && !visitor.email ? visitor.id : undefined);
    if (result === 'outside_city') return outside(res);
    if (result && 'names' in result) return elsewhere(res, data.profile.city, result.names);
    if (!result) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }
    res.cookie(name, result.token, { ...cookie, maxAge: lifetime }).status(201).json(result.user);
  }));
  router.post('/auth/login', limit, validate(login, async (data, res) => {
    const result = await service!.authenticate(data);
    if (!result) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }
    res.cookie(name, result.token, { ...cookie, maxAge: lifetime }).json(result.user);
  }));

  let visitors = 0;
  setInterval(() => { visitors = 0; }, 60_000).unref();
  router.post('/auth/guest', validate(guestProfile, async (data, res) => {
    if (visitors >= 60) { res.status(429).json({ error: 'Try again later' }); return; }
    visitors++;
    const { user, token } = await service!.guest(data);
    res.cookie(name, token, { ...cookie, maxAge: lifetime }).status(201).json(user);
  }));

  const authenticated: RequestHandler = async (req, res, next) => {
    const token = sessionToken(req);
    const user = await service!.session(token);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    res.locals.user = user;
    res.locals.token = token;
    next();
  };
  router.get('/auth/me', authenticated, (_, res) => { res.json(res.locals.user); });
  router.post('/auth/logout', authenticated, validate(z.strictObject({}), async (_, res) => {
    await service!.logout(res.locals.token);
    res.clearCookie(name, cookie).sendStatus(204);
  }));
  router.get('/profile', authenticated, async (_, res) => {
    res.json(await service!.read(res.locals.user.id));
  });
  router.patch('/profile', authenticated, validate(patch, async (data, res) => {
    const result = await service!.update(res.locals.user.id, data);
    if (result === 'outside_city') return outside(res);
    if ('names' in result) return elsewhere(res, data.city ?? (await service!.read(res.locals.user.id)).city, result.names);
    res.json(result);
  }));
  // Only the signed-in browser may loosen a stated diet or allergy. MCP clients can replace the stated spending limit
  // through set_limit, as before, and never above the profile budget.
  const shown = async (id: string) => {
    const saved = await service!.read(id);
    return { saved: { city: saved.city, diet: saved.diet, allergens: saved.allergens, budget: saved.budget, ...(saved.budget_from ? { budget_from: saved.budget_from } : {}) },
      order: presentLimits(await limitService(db!, id).read()) ?? { allergens: [] } };
  };
  router.get('/limits', authenticated, async (_, res) => { res.json(await shown(res.locals.user.id)); });
  router.patch('/limits', authenticated, validate(limitChange, async (data, res) => {
    const money = (value?: number | null) => value == null ? value : paise(value);
    await limitService(db!, res.locals.user.id).change({ allergens: data.allergens, diet: data.diet, cap: money(data.max_total), each: money(data.max_dish_price) });
    res.json(await shown(res.locals.user.id));
  }));

  // Only the signed-in person sees or changes what is remembered about them. There is no MCP tool for it.
  router.get('/memory', authenticated, async (_, res) => { res.json(await memoryService(db!, res.locals.user.id).read()); });
  router.patch('/memory', authenticated, validate(z.strictObject({ enabled: z.boolean() }), async ({ enabled }, res) => {
    res.json(await memoryService(db!, res.locals.user.id).enable(enabled));
  }));
  router.delete('/memory', authenticated, async (_, res) => { res.json(await memoryService(db!, res.locals.user.id).reset()); });

  router.get('/keys', authenticated, async (_, res) => { res.json({ keys: await service!.keys.list(res.locals.user.id) }); });
  router.post('/keys', authenticated, validate(keyLabel, async ({ label }, res) => {
    const key = await service!.keys.create(res.locals.user.id, label);
    if (key) res.status(201).json(key);
    else res.status(409).json({ error: 'You already have five keys. Remove one first' });
  }));
  router.delete('/keys/:id', authenticated, async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (id.success && await service!.keys.revoke(res.locals.user.id, id.data)) res.sendStatus(204);
    else res.status(404).json({ error: 'Key not found' });
  });
  return router;
}
