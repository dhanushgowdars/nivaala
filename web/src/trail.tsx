import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams, type Location } from 'react-router';
import type { Prompt } from './prompts.ts';
import { Icon } from './ui.tsx';

/* Where the person came from and how far down they were, for each entry of this tab's own history. The browser's restoring
   happens before a list has been read again, so a page that is still short would leave the person somewhere else. */
type From = { to: string, steps: number };
type Entry = { y?: number, from?: From, ideas?: Prompt[], time?: string };
const KEY = 'nivaala.trail', MOST = 60;
const isDish = (path: string) => path.startsWith('/dish/');
const entries = new Map<string, Entry>(read());
function read(): [string, Entry][] {
  try {
    const all = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as [string, Entry][];
    // Only addresses inside the site, as this file writes them.
    return all.filter(([, e]) => !e.from || /^\/(?!\/)/.test(e.from.to) && Number.isInteger(e.from.steps) && e.from.steps > 0 && e.from.steps <= MOST);
  } catch { return []; }
}
function note(key: string, change: Entry) {
  const next = { ...entries.get(key), ...change };
  entries.delete(key);
  entries.set(key, next);
  for (const old of entries.keys()) { if (entries.size <= MOST) break; entries.delete(old); }
}
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify([...entries])); } catch { /* private windows may refuse */ } };

/** Someone else uses the site now. Where the last person was, and the ideas they were shown, go with them. */
export const forget = () => { entries.clear(); talk.set(); save(); };

/** From one dish to the next, the way back still leads to the list, however many dishes were opened on the way. */
function origin(a: Location, b: Location): From | undefined {
  if (!isDish(a.pathname) || !isDish(b.pathname)) return { to: a.pathname + a.search, steps: 1 };
  const from = entries.get(a.key)?.from;
  return from && from.steps < MOST ? { ...from, steps: from.steps + 1 } : undefined;
}

/** The ideas a page showed, so that coming back finds the same ones and nothing below them has moved. time: the meal it is time for. What was suggested for breakfast is not kept for lunch. */
export function useSameIdeas(now: Prompt[], time: string) {
  const { key } = useLocation(), kept = entries.get(key), before = kept?.time === time ? kept.ideas : undefined, some = now.length > 0;
  useEffect(() => { if (!before && some) note(key, { ideas: now, time }); }, [key, before, some, time]); // eslint-disable-line react-hooks/exhaustive-deps
  return before ?? now;
}

/** How far down the conversation with Genie was when it was left. Its page is one place, however it is opened again. */
const talk = { get: () => { try { const y = Number(sessionStorage.getItem('nivaala.talk') ?? NaN); return Number.isFinite(y) ? y : undefined; } catch { return undefined; } },
  set: (y?: number) => { try { if (y === undefined) sessionStorage.removeItem('nivaala.talk'); else sessionStorage.setItem('nivaala.talk', String(y)); } catch { /* private windows may refuse */ } } };
/** Whether the conversation has a place to return to. Without one it opens at its newest message. */
export const leftTalk = () => talk.get() !== undefined;
export const forgetTalk = () => talk.set();

let stop = () => {};
let restoring = false;
/** Goes to a height as soon as the page is tall enough, and lets go at once when the person scrolls or presses anything. */
function restore(y: number) {
  stop();
  const until = performance.now() + 6000, quit = new AbortController();
  let still = 0;
  restoring = true;
  stop = () => { quit.abort(); restoring = false; };
  for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(e, () => stop(), { signal: quit.signal, passive: true });
  const step = () => {
    if (quit.signal.aborted) return;
    const to = Math.min(y, document.documentElement.scrollHeight - innerHeight);
    if (Math.abs(scrollY - to) > 1) { scrollTo({ top: to, behavior: 'instant' }); still = 0; } else if (to >= y - 1 && !document.querySelector('#main :is(.sk, .loading, [aria-busy=true])')) still++;
    // Held until every part has loaded and for a few frames more, because what arrives above moves everything below it.
    if (still > 20 || performance.now() > until) return stop();
    requestAnimationFrame(step);
  };
  step();
}

/** A new page starts at the top, with focus on its content. Going back returns to where the person was. */
export function Trail() {
  const here = useLocation(), how = useNavigationType();
  const last = useRef<Location | null>(null);
  // Noted while drawing, so the page drawn in the same pass already knows its way back. Doing it twice changes nothing.
  if (last.current && last.current.key !== here.key && how !== 'POP')
    note(here.key, how === 'PUSH' ? { from: origin(last.current, here) } : { ...entries.get(last.current.key) });
  useLayoutEffect(() => {
    history.scrollRestoration = 'manual';
    const keep = () => { if (restoring || !last.current) return; const y = Math.round(scrollY); note(last.current.key, { y }); if (last.current.pathname === '/genie') talk.set(y); };
    addEventListener('scroll', keep, { passive: true });
    addEventListener('click', keep, { capture: true });
    addEventListener('popstate', keep);
    addEventListener('pagehide', save);
    return () => { removeEventListener('scroll', keep); removeEventListener('click', keep, { capture: true }); removeEventListener('popstate', keep); removeEventListener('pagehide', save); };
  }, []);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = here;
    if (!before) {
      const kind = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type;
      if (here.pathname === '/genie' && leftTalk()) restore(talk.get()!);
      else if (kind === 'reload' || kind === 'back_forward') restore(entries.get(here.key)?.y ?? 0);
      return;
    }
    if (before.key === here.key) return;
    const moved = before.pathname !== here.pathname;
    if (how === 'POP') restore(entries.get(here.key)?.y ?? 0);
    // A question that was just asked is read from its beginning. Otherwise the conversation is where it was left.
    else if (moved && here.pathname === '/genie' && leftTalk() && !document.querySelector('.doing')) restore(talk.get()!);
    else if (moved) { stop(); scrollTo({ top: 0, behavior: 'instant' }); }
    if (moved) document.getElementById('main')?.focus({ preventScroll: true });
    save();
  }, [here, how]);
  return null;
}

/** The search part of the address, and a way to change it in place. A change starts from the address as it is at that moment,
 * not as last drawn, so of two quick changes neither is lost. After leaving the page a late change does nothing. */
export function useAddress() {
  const [q] = useSearchParams(), { pathname } = useLocation(), go = useNavigate();
  const change = (edit: (q: URLSearchParams) => void) => {
    if (location.pathname !== pathname) return;
    const next = new URLSearchParams(location.search);
    edit(next);
    void go({ search: next.toString() }, { replace: true });
  };
  return [q, change] as const;
}

function called(to: string) {
  const { pathname, searchParams: q } = new URL(to, location.origin), first = pathname.split('/')[1] ?? '';
  if (first === 'explore') return q.get('query') ? 'results' : q.get('show') === 'kitchens' ? 'kitchens' : 'Explore';
  return ({ '': 'Home', dish: 'the dish', restaurant: 'restaurant', genie: 'Genie', orders: 'orders', checkout: 'checkout', profile: 'profile' } as Record<string, string>)[first] ?? 'the last page';
}
/** The way back to where this page was opened from, with its search, filters and place. Without one, the link given here. */
export function Back({ to, children }: { to: string, children: ReactNode }) {
  const { key } = useLocation(), go = useNavigate();
  const from = entries.get(key)?.from;
  if (!from) return <Link className="link back" to={to}><Icon name="left" size={18} /> {children}</Link>;
  return <Link className="link back" to={from.to} onClick={e => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void go(-from.steps);
  }}><Icon name="left" size={18} /> Back to {called(from.to)}</Link>;
}
