import { report } from '../log.js';

/** A bucket for each key that refills evenly, so a burst is fine and the wait can be told exactly. In memory: Nivaala runs as
 * one process, and a restart only makes it more generous. */
export function pace(perMinute: number, now = Date.now) {
  const buckets = new Map<string, { left: number, at: number }>();
  return {
    /** Seconds to wait, or 0 when this request may pass. */
    take(key: string) {
      const at = now();
      const old = buckets.get(key);
      const left = Math.min(perMinute, old ? old.left + (at - old.at) * perMinute / 60_000 : perMinute);
      if (!old && buckets.size >= 10_000) for (const [k, b] of buckets) if (at - b.at >= 60_000) buckets.delete(k);
      // Too many different clients in one minute is an attack by itself. The limit for everybody still counts.
      if (!old && buckets.size >= 10_000) return 60;
      buckets.set(key, { left: left >= 1 ? left - 1 : left, at });
      return left >= 1 ? 0 : Math.max(1, Math.ceil((1 - left) * 60 / perMinute));
    },
    /** Gives a request back that another limit refused. */
    undo(key: string) { const b = buckets.get(key); if (b) b.left = Math.min(perMinute, b.left + 1); }
  };
}

/** One client. A network usually hands out a whole /64 of IPv6, so that counts as one. */
export function client(ip = '') {
  const plain = ip.replace(/^::ffff:(?=\d+\.)/i, '');
  if (!plain.includes(':')) return plain;
  const [head = '', tail] = plain.split('%')[0]!.split('::');
  const left = head.split(':').filter(Boolean), right = tail?.split(':').filter(Boolean) ?? [];
  const all = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, 4).map(part => part.toLowerCase().replace(/^0+(?=.)/, '')).join(':');
}

/** Whole numbers from the environment. Anything else keeps the safe default and is named in the log, without its value. */
export function setting(name: string, otherwise: number, env: NodeJS.ProcessEnv = process.env) {
  const text = env[name]?.trim();
  if (!text) return otherwise;
  if (/^[1-9]\d{0,6}$/.test(text)) return Number(text);
  report('setting_ignored', undefined, { name });
  return otherwise;
}
