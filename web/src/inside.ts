import { useSyncExternalStore } from 'react';

// Whether this browser shows how an answer was made in technical terms: the model, the MCP tools, their arguments. Off for everybody until
// they ask. It only changes what is shown. The records are the same.
const KEY = 'nivaala.inside', heard = new Set<() => void>();
let on = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();
export function useInside(): [boolean, (next: boolean) => void] {
  const now = useSyncExternalStore(tell => { heard.add(tell); return () => heard.delete(tell); }, () => on);
  return [now, next => { on = next; try { if (next) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* private windows may refuse */ } for (const tell of heard) tell(); }];
}
