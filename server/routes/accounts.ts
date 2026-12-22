import express, { type RequestHandler } from 'express';
import { z } from 'zod';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts, lifetime } from '../auth/service.js';
import { evaluationRequest, login, patch, signup } from '../auth/input.js';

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

  router.use((req, res, next) => {
    if (!['/eval/token', '/auth/signup', '/auth/login', '/auth/logout', '/auth/me', '/profile'].includes(req.path)) {
      next('router');
      return;
    }
    res.set('Cache-Control', 'no-store');
    if (['POST', 'PATCH'].includes(req.method)) {
      if (req.path !== '/eval/token' && req.get('X-Nivaala') !== '1') {
        res.status(403).json({ error: 'Missing request header' });
        return;
      }
      if (!req.is('application/json')) {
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

  function validate<T>(schema: z.ZodType<T>, run: (data: T, res: express.Response) => Promise<void>): RequestHandler {
    return async (req, res) => {
      const result = schema.safeParse(req.body);
      if (!result.success) {
        res.status(400).json({ error: 'Invalid input' });
        return;
      }
      await run(result.data, res);
    };
  }

  router.post('/eval/token', validate(evaluationRequest, async (data, res) => {
    res.json({ token: await service!.evaluate(data) });
  }));

  const outside = (res: express.Response) => { res.status(400).json({ error: 'Location is outside the selected city' }); };
  const limit = throttle();
  router.post('/auth/signup', limit, validate(signup, async (data, res) => {
    const result = await service!.register(data);
    if (result === 'outside_city') return outside(res);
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

  const authenticated: RequestHandler = async (req, res, next) => {
    const token = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(name + '='))?.slice(name.length + 1);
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
    res.json(result);
  }));
  return router;
}
