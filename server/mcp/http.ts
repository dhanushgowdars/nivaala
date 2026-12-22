import express from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { accounts } from '../auth/service.js';
import { commerceServer } from './tools.js';
import { report } from '../log.js';

function fail(res: express.Response, status: number, message: string, code = -32000) {
  res.status(status).json({ jsonrpc: '2.0', id: null, error: { code, message } });
}

export function mcpRoutes(db?: NodePgDatabase) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const origin = req.get('origin');
    if (origin !== undefined && origin !== 'https://nivaala-ojmd.onrender.com') {
      return fail(res, 403, 'Origin not allowed');
    }
    next();
  });
  router.all('/', async (req, res, next) => {
    const header = req.get('authorization');
    const deny = () => {
      res.set('WWW-Authenticate', 'Bearer realm="nivaala"');
      fail(res, 401, 'Authentication required');
    };
    if (!header) return deny();
    if (!db) return fail(res, 503, 'Service unavailable');
    const user = await accounts(db).bearer(header);
    if (!user) return deny();
    res.locals.owner = user.id;
    next();
  });
  router.post('/', express.json({ limit: '64kb', strict: false }), async (req, res) => {
    if (!db) return fail(res, 503, 'Service unavailable');
    if (!req.is('application/json')) return fail(res, 415, 'Expected application/json');
    const server = commerceServer(db, res.locals.owner, res.locals.requestId);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, enableJsonResponse: true
    });
    res.once('close', () => { void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  router.all('/', (_req, res) => {
    res.set('Allow', 'POST');
    fail(res, 405, 'Method not allowed');
  });
  const handleError: express.ErrorRequestHandler = (error, req, res, _next) => {
    const expected = error?.type === 'entity.parse.failed' || error?.status === 413 || error?.status === 415;
    if (!expected) report('mcp_failed', error, { id: res.locals.requestId, method: req.method, started: res.locals.startedAt });
    if (res.headersSent) {
      res.destroy();
      return;
    }
    if (error?.type === 'entity.parse.failed') return fail(res, 400, 'Malformed JSON', -32700);
    if (error?.status === 413 || error?.status === 415) return fail(res, error.status, 'Invalid request body');
    fail(res, 500, 'Internal server error', -32603);
  };
  router.use(handleError);
  return router;
}
