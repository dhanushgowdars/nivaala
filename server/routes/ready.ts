import type { RequestHandler } from 'express';

export function readiness(check?: () => Promise<boolean>): RequestHandler {
  return async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      if (await check?.()) {
        res.json({ status: 'ready' });
        return;
      }
    } catch {
      // Database errors can include private connection details.
    }
    res.status(503).json({ status: 'unavailable' });
  };
}
