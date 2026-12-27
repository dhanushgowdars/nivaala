import express from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts } from '../auth/service.js';
import type { WeatherService } from '../weather.js';
import { identity } from './catalogue.js';

/** The weather of the person's own delivery city, for the line on the site. Unknown weather is an ordinary answer. */
export function weatherRoutes(db: NodePgDatabase | undefined, service: WeatherService) {
  const router = express.Router();
  router.get('/', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!db) return void res.status(503).json({ code: 'unavailable', error: 'Database unavailable' });
    if (Object.keys(req.query).length) return void res.status(400).json({ code: 'invalid_input', error: 'No parameters. The city is that of the profile' });
    const auth = accounts(db), { user } = await identity(req, auth);
    if (!user) return void res.status(401).json({ code: 'unauthorized', error: 'Authentication required' });
    const { city } = await auth.read(user.id) as { city: string };
    res.json({ city, weather: await service.read(city) ?? null });
  });
  return router;
}
