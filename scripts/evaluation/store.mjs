// One append-only file per run. A crash loses at most the line being written. Complete lines are never changed.
import { appendFileSync, existsSync, mkdirSync, readFileSync, truncateSync } from 'node:fs';

export function openRun(folder, manifest) {
  const file = folder + '/events.jsonl';
  const saved = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const events = saved.split('\n').filter(Boolean).flatMap((line, i, all) => {
    try { return [JSON.parse(line)]; } catch {
      // Only the last line can be cut short by a crash. Damage anywhere else is a real problem.
      if (i < all.length - 1) throw Error('Damaged run file: line ' + (i + 1));
      // Dropped here, or the next event would be written after it and the file could not be read again.
      truncateSync(file, Buffer.byteLength(saved.slice(0, saved.lastIndexOf('\n'))));
      return [];
    }
  });
  const write = event => { events.push(event); appendFileSync(file, '\n' + JSON.stringify(event)); };
  const started = events.find(e => e.type === 'run');
  if (started) {
    // Results from different code, data or models must never be added together.
    const changed = Object.keys(manifest).filter(key => JSON.stringify(manifest[key]) !== JSON.stringify(started.manifest[key]));
    if (changed.length) throw Error(`This run was started with a different ${changed.join(', ')}. Use a new --label`);
  } else { mkdirSync(folder, { recursive: true }); write({ type: 'run', at: new Date().toISOString(), manifest }); }
  return { events, write, manifest,
    /** A graded answer is final, right or wrong. Only tasks that an outage or our own quota guard ended may run again. */
    finished: id => events.some(e => e.type === 'attempt' && e.id === id && e.status === 'graded') };
}
export const readRun = folder => openRun(folder, JSON.parse(readFileSync(folder + '/events.jsonl', 'utf8').split('\n').find(Boolean)).manifest);
