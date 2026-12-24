import { useQuery } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { api, ApiError, type Order } from './api.ts';
import { ended, later } from './logic.ts';
import { client, useUser } from './state.tsx';

// The state of an order as the server pushes it. Everything on the page that shows one order shares one connection and one copy.
type Stream = { users: number, live: boolean, stop(): void };
const streams = new Map<string, Stream>();
const watchers = new Set<() => void>();
const subscribe = (tell: () => void) => { watchers.add(tell); return () => { watchers.delete(tell); }; };
const mark = (s: Stream, live: boolean) => { if (s.live !== live) { s.live = live; watchers.forEach(tell => tell()); } };

/** Of what is known and what just arrived, the state that is further on. The list of orders is read again once, when an order ends. */
function newest(next: Order) {
  const old = client.getQueryData<Order>(['order', next.order_id]), order = later(old, next);
  if (old && !ended(old.status) && ended(order.status)) for (const key of ['orders', 'memory']) void client.invalidateQueries({ queryKey: [key] });
  return order;
}
/** Takes over an order the server sent, from an event, a reply of Genie or a button. An older or repeated one changes nothing. */
export const put = (next: Order) => { client.setQueryData(['order', next.order_id], newest(next)); };

function connect(id: string, s: Stream) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const source = new EventSource(`/api/orders/${id}/events`);
  s.stop = () => { clearTimeout(timer); source.close(); mark(s, false); };
  source.onopen = () => mark(s, true);
  source.addEventListener('status', e => {
    const { order } = JSON.parse(e.data) as { order: Order };
    put(order);
    if (ended(order.status)) s.stop();
  });
  // The browser comes back by itself after a lost connection. After an error answer it does not, so that is done here.
  source.onerror = () => { mark(s, false); if (source.readyState === EventSource.CLOSED) timer = setTimeout(() => connect(id, s), 5000); };
}
function join(id: string) {
  const s = streams.get(id) ?? { users: 0, live: false, stop() {} };
  if (!s.users++) { streams.set(id, s); connect(id, s); }
  return () => { if (!--s.users) { s.stop(); streams.delete(id); } };
}
const refused = (error: unknown) => error instanceof ApiError && error.status < 500;

/** One order as it is now. While its connection is down it is read every few seconds. Once it has ended, or belongs to someone else, nothing more is asked. */
export function useOrder(id?: string) {
  const { data: user } = useUser();
  const live = useSyncExternalStore(subscribe, () => !!id && !!streams.get(id)?.live);
  const order = useQuery({ queryKey: ['order', id], enabled: !!id, queryFn: async () => newest((await api<{ order: Order }>('orders/' + id)).order),
    refetchInterval: query => live || ended(query.state.data?.status) || refused(query.state.error) ? false : 4000 });
  const open = !!order.data && !ended(order.data.status) && !refused(order.error);
  // Another person means another connection, because the old one was opened with the old session.
  useEffect(() => id && open ? join(id) : undefined, [id, open, user?.id]);
  return order;
}
