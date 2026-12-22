import type { RequestHandler } from 'express';
import { report } from '../log.js';

export function readiness(check?: () => Promise<boolean>): RequestHandler {
  return async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      if (await check?.()) {
        res.json({ status: 'ready' });
        return;
      }
    } catch (error) {
      // Database errors can include private connection details, so only their kind is logged.
      report('readiness_failed', error, { id: res.locals.requestId, started: res.locals.startedAt });
    }
    res.status(503).json({ status: 'unavailable' });
  };
}
