import express from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { accounts } from '../auth/service.js';
import { commerceServer } from './tools.js';
import { report } from '../log.js';

function fail(res: express.Response, status: number, message: string, code = -32000) {
  res.status(status).json({ jsonrpc: '2.0', id: null, error: { code, message } });
}

/** Browser pages that may call this endpoint besides the site itself: exact origins from MCP_BROWSER_ORIGINS, none by default.
    Only https, or http on this computer, which is how the MCP Inspector runs. A star, a path or anything else is ignored and named in the log. */
export function browserOrigins(text = '') {
  return new Set(text.split(',').map(s => s.trim()).filter(Boolean).filter(one => {
    let url: URL | undefined;
    try { url = new URL(one); } catch { /* not an address */ }
    const fine = url?.origin === one && !one.includes('*') && (url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
    if (!fine) console.error(JSON.stringify({ level: 'error', event: 'setting_ignored', name: 'MCP_BROWSER_ORIGINS' }));
    return fine;
  }));
}

export function mcpRoutes(db?: NodePgDatabase, env: NodeJS.ProcessEnv = process.env) {
  const router = express.Router();
  const allowed = browserOrigins(env.MCP_BROWSER_ORIGINS);
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const origin = req.get('origin');
    if (allowed.size) res.vary('Origin');
    if (origin !== undefined && origin !== 'https://nivaala-ojmd.onrender.com') {
      if (!allowed.has(origin)) return fail(res, 403, 'Origin not allowed');
      // The token is still needed for every call. Cookies are never read here, so no credentials are allowed.
      res.set({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Expose-Headers': 'Mcp-Session-Id, WWW-Authenticate, X-Request-Id' });
      if (req.method === 'OPTIONS' && req.get('access-control-request-method')) {
        return void res.set({ 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-Id', 'Access-Control-Max-Age': '600' }).sendStatus(204);
      }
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
    res.locals.genie = !!user.genie;
    next();
  });
  router.post('/', express.json({ limit: '64kb', strict: false }), async (req, res) => {
    if (!db) return fail(res, 503, 'Service unavailable');
    if (!req.is('application/json')) return fail(res, 415, 'Expected application/json');
    // JSON-RPC 2.0: a batch of nothing is no request.
    if (Array.isArray(req.body) && !req.body.length) return fail(res, 400, 'Invalid Request', -32600);
    const server = commerceServer(db, res.locals.owner, res.locals.requestId, res.locals.genie);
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
