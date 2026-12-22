// Stops development runs before they use quota that production needs. Limits belong to the provider account, not the key.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function readLimits(headers) {
  const number = name => headers.has(name) ? Number(headers.get(name)) : undefined;
  return { requests: number('x-ratelimit-remaining-requests'), left: number('x-ratelimit-remaining-tokens'), limit: number('x-ratelimit-limit-tokens') };
}

/** One tiny request, because providers report what is left only in a response. */
export async function remaining({ url, key, model }, send = fetch) {
  let res;
  try { res = await send(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    body: JSON.stringify({ model, max_tokens: 16, messages: [{ role: 'user', content: 'hi' }] }) }); }
  catch { return { status: 'no_response' }; }
  await res.body?.cancel();
  return { status: res.status, ...readLimits(res.headers) };
}

/** Why a run must not start or continue. Empty when it may. */
export function blocked({ status = 200, requests }, reserve) {
  if (status === 'no_response') return 'the provider did not answer the quota check, so its limits are unknown';
  if (status === 429) return 'the provider is already refusing requests';
  return requests !== undefined && requests < reserve ? `${requests} requests left, ${reserve} are kept for production` : '';
}

/** Ends a run that must not start. Closing sockets first avoids a Node crash on Windows. */
export async function decline(reason) {
  console.error('Not started: ' + reason);
  await new Promise(resolve => setTimeout(resolve, 250));
  process.exit(3);
}

/** Cloudflare reports no remaining amount, so today's own use is added up across runs. Its day starts at 00:00 UTC. */
export function ledger(file, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  return {
    used: provider => all[day]?.[provider] ?? 0,
    add(provider, amount) {
      (all[day] ??= {})[provider] = (all[day][provider] ?? 0) + amount;
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(all));
    }
  };
}
