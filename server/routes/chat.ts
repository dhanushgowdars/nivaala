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

/** Server-sent events for one turn. The turn runs to the end even if the browser leaves, and a retry replays it. */
function eventStream(res: express.Response) {
  res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store, no-transform', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const write = (text: string) => { if (!res.destroyed && !res.writableEnded) res.write(text); };
  const send = (name: string, data: unknown) => write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  // Proxies close silent connections. Comments keep this one open while the model thinks.
  const beat = setInterval(() => write(': waiting\n\n'), 10_000);
  res.on('error', () => {});
  res.on('close', () => clearInterval(beat));
  const end = () => { clearInterval(beat); if (!res.destroyed) res.end(); };
  return {
    event: ({ type, ...data }: { type: string } & Record<string, unknown>) => send(type, data),
    /** Text is sent only after it was checked and saved, so nothing shown is ever taken back. */
    finish(body: { reply: string } & Record<string, unknown>) {
      for (const text of body.reply.split(/(?<=\n)/)) send('reply', { text });
      send('done', body);
      end();
    },
    fail(problem: Record<string, unknown>) { send('failed', problem); end(); }
  };
}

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
    // The same endpoint streams when asked to. Refusals before the turn starts stay plain JSON with their status.
    const wanted = req.accepts(['json', 'text/event-stream']) === 'text/event-stream' && ['replay', 'run'].includes(started.kind);
    const stream = wanted ? eventStream(res) : undefined;
    const finish = (body: { reply: string } & Record<string, unknown>) => stream ? stream.finish(body) : void res.json(body);
    if (started.kind === 'replay') return finish({ conversation_id: started.id, turn_id, ...started.result });
    if (started.kind !== 'run') {
      const [status, error] = problems[started.kind];
      return fail(status, started.kind, error, 'last_turn' in started ? { last_turn: started.last_turn } : {});
    }
    const { run } = started;
    stream?.event({ type: 'turn', conversation_id: run.id, turn_id });
    try {
      const result = await takeTurn({ db: db!, userId, turnId: turn_id, message, run, store, seals, env, send,
        endpoint: `http://127.0.0.1:${req.socket.localPort}/mcp`, spend: () => store.spend(turn_id, ceiling),
        emit: stream?.event });
      await store.finish(run, turn_id, result);
      finish({ conversation_id: run.id, turn_id, ...result });
    } catch (error) {
      // The journal decides whether a retry repeats work. Log the kind of failure only.
      console.error('Chat turn failed:', error instanceof Error ? error.name : 'unknown');
      await store.release(run).catch(() => {});
      const text = 'The message was not completed. Retry with the same turn_id';
      if (stream) stream.fail({ code: 'interrupted', error: text, conversation_id: run.id });
      else fail(503, 'interrupted', text, { conversation_id: run.id });
    }
  });

  router.get('/', signedIn, async (_req, res) => {
    res.json({ conversations: await conversationStore(db!, res.locals.user).list() });
  });

  router.get('/:id', signedIn, async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    const data = id.success ? await conversationStore(db!, res.locals.user).read(id.data) : undefined;
    if (!data) res.status(404).json({ code: 'not_found', error: 'Conversation not found' });
    else res.json(data);
  });
  return router;
}
