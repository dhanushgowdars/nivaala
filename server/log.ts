import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const identifier = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Gives every request an ID, so a failed response can be matched to its log line. */
export const correlate: RequestHandler = (req, res, next) => {
  const given = req.get('x-request-id');
  res.locals.requestId = given && identifier.test(given) ? given.toLowerCase() : randomUUID();
  res.locals.startedAt = Date.now();
  res.set('X-Request-Id', res.locals.requestId);
  next();
};

/**
 * What kind of failure this was and where, never what it said. Database and validation messages can contain
 * queries, addresses and approval references, so no message is ever logged.
 */
export function describe(error: unknown) {
  const { name, code, cause, stack } = (error && typeof error === 'object' ? error : {}) as Record<string, any>;
  const word = (value: unknown) => typeof value === 'string' && /^[\w.-]{1,60}$/.test(value) ? value : undefined;
  // Only the file and line of our own code. The first lines of a stack repeat the message.
  const at = typeof stack === 'string' ? /^\s+at .*[\\/]((?:dist|server)[\\/][\w.\\/-]+:\d+)/m.exec(stack)?.[1]?.replaceAll('\\', '/') : undefined;
  return { error: word(name) ?? 'unknown', code: word(cause?.code) ?? word(code), ...(cause ? { cause: word(cause.name) } : {}), at };
}

export function report(event: string, error: unknown, details: { id?: string, started?: number } & Record<string, string | number | undefined> = {}) {
  const { id, started, ...rest } = details;
  console.error(JSON.stringify({ level: 'error', event, request_id: id, ...rest, ...describe(error),
    ...(started === undefined ? {} : { ms: Date.now() - started }) }));
}

/** The path without IDs, which can name a person's order or conversation. */
export const route = (url: string) => url.split('?')[0]!.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id').slice(0, 80);
