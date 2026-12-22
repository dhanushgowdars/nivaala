import type { ErrorRequestHandler, RequestHandler } from 'express';
import { report, route } from '../log.js';

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: 'Not found' });
};

export const handleError: ErrorRequestHandler = (error, req, res, next) => {
  const expected = ['entity.parse.failed', 'entity.too.large', 'encoding.unsupported', 'charset.unsupported'].includes(error?.type);
  if (!expected) report('request_failed', error, { id: res.locals.requestId, method: req.method, path: route(req.originalUrl), started: res.locals.startedAt });
  if (res.headersSent) {
    next(error);
    return;
  }
  if (expected) {
    res.status(error.status).json({ error: 'Invalid input' });
    return;
  }
  res.status(500).json({ error: 'Internal server error' });
};
