import express, { type RequestHandler } from 'express';
import { z } from 'zod';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts } from '../auth/service.js';
import { isApproval } from '../genie/consent.js';
import { conversationStore } from '../genie/conversations.js';
import { takeTurn } from '../genie/controller.js';
import { sealer } from '../genie/seal.js';
import { identity } from './catalogue.js';

const incoming = z.strictObject({
  conversation_id: z.uuid().optional(), turn_id: z.uuid(), reply_to: z.uuid().optional(),
  message: z.string().trim().min(1).max(500).regex(/^[^\x00]+$/)
}).refine(body => body.conversation_id || !body.reply_to);

const problems = {
  not_found: [404, 'Conversation not found'],
  busy: [409, 'The previous message is still being handled. Retry with the same turn_id'],
  turn_conflict: [409, 'This turn_id was already used for another message'],
  stale_reply: [409, 'Read the latest reply before answering']
} as const;

type Options = { env?: NodeJS.ProcessEnv, send?: typeof fetch };
export function chatRoutes(db?: NodePgDatabase, { env = process.env, send }: Options = {}) {
  const router = express.Router();
  const seals = sealer(env.GENIE_STATE_KEY);
  const recent = new Map<string, number>();
  setInterval(() => recent.clear(), 60_000).unref();
  const ceiling = Number(env.AI_DAILY_CALLS) || 500;

  const signedIn: RequestHandler = async (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const fail = (status: number, code: string, error: string) => { res.status(status).json({ code, error }); };
    if (!db) return fail(503, 'unavailable', 'Database unavailable');
    const { user } = await identity(req, accounts(db));
    if (!user) return fail(401, 'unauthorized', 'Authentication required');
    if (req.method === 'POST') {
      if (req.get('authorization') == null && req.get('X-Nivaala') !== '1')
        return fail(403, 'missing_header', 'Missing request header');
      if (!req.is('application/json')) return fail(415, 'media_type', 'Expected JSON');
    }
    res.locals.user = user.id;
    next();
  };

  router.post('/', signedIn, express.json({ limit: '8kb' }), async (req, res) => {
    const fail = (status: number, code: string, error: string, extra = {}) => { res.status(status).json({ code, error, ...extra }); };
    const input = incoming.safeParse(req.body);
    if (!input.success || Object.keys(req.query).length) return fail(400, 'invalid_input', 'Invalid chat message');
    const userId: string = res.locals.user;
    const count = recent.get(userId) ?? 0;
    if (count >= 20) return fail(429, 'rate_limited', 'Too many messages. Try again in a minute');
    recent.set(userId, count + 1);

    const store = conversationStore(db!, userId);
    const started = await store.begin(input.data, isApproval(input.data.message));
    const { turn_id, message } = input.data;
    if (started.kind === 'replay') return void res.json({ conversation_id: started.id, turn_id, ...started.result });
    if (started.kind !== 'run') {
      const [status, error] = problems[started.kind];
      return fail(status, started.kind, error, 'last_turn' in started ? { last_turn: started.last_turn } : {});
    }
    const { run } = started;
    try {
      const result = await takeTurn({ db: db!, userId, turnId: turn_id, message, run, store, seals, env, send,
        endpoint: `http://127.0.0.1:${req.socket.localPort}/mcp`,
        modelAllowed: await store.modelCallsToday() < ceiling });
      await store.finish(run, turn_id, result);
      res.json({ conversation_id: run.id, turn_id, ...result });
    } catch (error) {
      // The journal decides whether a retry repeats work. Log the kind of failure only.
      console.error('Chat turn failed:', error instanceof Error ? error.name : 'unknown');
      await store.release(run).catch(() => {});
      fail(503, 'interrupted', 'The message was not completed. Retry with the same turn_id', { conversation_id: run.id });
    }
  });

  router.get('/:id', signedIn, async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    const data = id.success ? await conversationStore(db!, res.locals.user).read(id.data) : undefined;
    if (!data) res.status(404).json({ code: 'not_found', error: 'Conversation not found' });
    else res.json(data);
  });
  return router;
}
