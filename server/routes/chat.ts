import express, { type RequestHandler } from 'express';
import { z } from 'zod';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts } from '../auth/service.js';
import { acknowledges, isApproval } from '../genie/consent.js';
import { conversationStore } from '../genie/conversations.js';
import { takeTurn, turnCalls, type Pace } from '../genie/controller.js';
import { configured } from '../genie/provider.mjs';
import { sealer, type Sealer } from '../genie/seal.js';
import { report } from '../log.js';
import { client } from '../middleware/pace.js';
import type { WeatherService } from '../weather.js';
import { identity } from './catalogue.js';

const incoming = z.strictObject({
  conversation_id: z.uuid().optional(), turn_id: z.uuid(), reply_to: z.uuid().optional(),
  message: z.string().trim().min(1).max(500).regex(/^[^\x00]+$/),
  /** The words come from speech and the browser was not sure of them, or heard only a part. Such words never agree to anything. */
  unsure: z.literal(true).optional()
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
  let shown = '';
  const end = () => { clearInterval(beat); if (!res.destroyed) res.end(); };
  return {
    event: ({ type, ...data }: { type: string } & Record<string, unknown>) => { if (type === 'reply') shown += data.text; send(type, data); },
    /** Sentences that were checked early are already out, and the saved reply begins with them. The rest follows once it is saved.
     *  `done` always carries the whole reply, so a client that missed something still ends with the right text. */
    finish(body: { reply: string } & Record<string, unknown>) {
      if (body.reply.startsWith(shown)) for (const text of body.reply.slice(shown.length).split(/(?<=\n)/)) { if (text) send('reply', { text }); }
      else console.error(JSON.stringify({ level: 'error', event: 'reply_prefix_mismatch' }));
      send('done', body);
      end();
    },
    fail(problem: Record<string, unknown>) { send('failed', problem); end(); }
  };
}

type Options = { env?: NodeJS.ProcessEnv, send?: typeof fetch, clock?: () => Date,
  /** The weather by city. Without it Genie knows only what people say about it, which is how tests and evaluations run. */ weather?: WeatherService };
export function chatRoutes(db?: NodePgDatabase, { env = process.env, send, clock, weather }: Options = {}) {
  const router = express.Router();
  // A wrong setting turns the assistant off. It must never take the store, REST or MCP down with it.
  const { list: providers, problems: wrong } = configured(env);
  let seals: Sealer;
  try { seals = sealer(env.GENIE_STATE_KEY); } catch { seals = sealer(); wrong.push('GENIE_STATE_KEY:invalid'); }
  const ceiling = (key: 'AI_DAILY_CALLS' | 'AI_FALLBACK_DAILY_CALLS' | 'AI_PERSON_DAILY_CALLS' | 'AI_EVALUATION_CALLS', otherwise: number) => {
    const text = env[key]?.trim();
    if (!text) return otherwise;
    if (/^\d{1,7}$/.test(text)) return Number(text);
    wrong.push(key + ':invalid');
    return otherwise;
  };
  const ceilings = [ceiling('AI_DAILY_CALLS', 500), ceiling('AI_FALLBACK_DAILY_CALLS', 100)];
  const models = providers.map(use => ({ use, ceiling: use.provider === env.AI_PROVIDER?.trim() ? ceilings[0]! : ceilings[1]! }));
  // One person gets a third of the calls, and a fifth of all is left for evaluation users. A setting replaces either number for every provider.
  const fairly = (most: number) => ({ share: ceiling('AI_PERSON_DAILY_CALLS', Math.max(turnCalls, Math.floor(most / 3))), kept: ceiling('AI_EVALUATION_CALLS', Math.floor(most / 5)) });
  const fair = new Map(models.map(m => [m.use.provider as string, fairly(m.ceiling)]));
  /** Calls of guests by network in the last 24 hours, so a new guest is not a new share at once. In memory only: no address is stored,
      and a restart forgets them. Several people behind one network share it, so it is two shares, and signed-in accounts do not count. */
  const networks = new Map<string, number[]>();
  const byNetwork = (key: string, share: number) => {
    const since = Date.now() - 24 * 60 * 60_000, calls = (networks.get(key) ?? []).filter(at => at > since);
    if (!networks.has(key) && networks.size >= 10_000) for (const [k, list] of networks) if (list.at(-1)! <= since) networks.delete(k);
    if (calls.length >= 2 * share) return;
    return () => { if (networks.has(key) || networks.size < 10_000) networks.set(key, [...calls, Date.now()]); };
  };
  if (db && wrong.length) console.error(JSON.stringify({ level: 'error', event: 'assistant_settings', problems: wrong }));
  /** Providers that just refused for quota or access, so later messages do not wait for them again. */
  const resting = new Map<string, number>(), paces = new Map<string, Pace>();
  // Fewer requests in one turn than the code would make, for a check with a fixed number of them. Retries count.
  const attempts = Math.min(turnCalls, Math.max(1, Number(env.AI_TURN_CALLS?.trim()) || turnCalls));
  const recent = new Map<string, number>();
  setInterval(() => recent.clear(), 60_000).unref();

  const signedIn: RequestHandler = async (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const fail = (status: number, code: string, error: string) => { res.status(status).json({ code, error }); };
    if (!db) return fail(503, 'unavailable', 'Database unavailable');
    const { user } = await identity(req, accounts(db));
    if (!user) return fail(401, 'unauthorized', 'Authentication required');
    if (req.method !== 'GET' && req.get('authorization') == null && req.get('X-Nivaala') !== '1')
      return fail(403, 'missing_header', 'Missing request header');
    if (req.method === 'POST') {
      if (!req.is('application/json')) return fail(415, 'media_type', 'Expected JSON');
    }
    res.locals.user = user.id;
    // A visitor without an account, known by a cookie alone.
    res.locals.guest = user.email === null && req.get('authorization') == null;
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
    const started = await store.begin(input.data, isApproval(input.data.message) || acknowledges(input.data.message));
    const { turn_id, message, unsure = false } = input.data;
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
      const result = await takeTurn({ db: db!, userId, turnId: turn_id, message, unsure, run, store, seals, models, resting, paces, attempts, send, clock, weather, requestId: res.locals.requestId,
        endpoint: `http://127.0.0.1:${req.socket.localPort}/mcp`, spend: async (provider, most) => {
          const limits = fair.get(provider)!, count = res.locals.guest ? byNetwork(client(req.ip), limits.share) : () => {};
          if (!count) return 'share';
          const spent = await store.spend(turn_id, most, provider, limits);
          if (spent === true) count();
          return spent;
        },
        emit: stream?.event });
      await store.finish(run, turn_id, result);
      finish({ conversation_id: run.id, turn_id, ...result });
    } catch (error) {
      // The journal decides whether a retry repeats work. Log the kind of failure only.
      report('chat_turn_failed', error, { id: res.locals.requestId, started: res.locals.startedAt });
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

  /** For the signed-in person's own conversation. One of somebody else is as unknown as one that never was. */
  router.delete('/:id', signedIn, async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    const done = id.success ? await conversationStore(db!, res.locals.user).remove(id.data) : 'not_found';
    if (done === 'deleted') res.sendStatus(204);
    else res.status(problems[done][0]).json({ code: done, error: done === 'busy' ? 'Genie is still answering in this conversation' : problems.not_found[1] });
  });
  return router;
}
