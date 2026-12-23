import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { api, ApiError, type Order, type Status } from '../api.ts';
import { Bill } from '../parts.tsx';
import { useOrdering, useOrders } from '../state.tsx';
import { Failed, Icon, Loading, Photo, useTitle, useUi } from '../ui.tsx';
import { day, inr } from '../words.ts';
import { useAskAnd } from './Genie.tsx';

const steps: [Status, string][] = [['PLACED', 'Placed'], ['ACCEPTED', 'Accepted'], ['PREPARING', 'Cooking'], ['OUT_FOR_DELIVERY', 'On the way'], ['DELIVERED', 'Delivered']];
const titles: Record<Status, string> = { PLACED: 'Your order is placed', ACCEPTED: 'The kitchen has your order', PREPARING: 'Being cooked now', OUT_FOR_DELIVERY: 'On the way to you', DELIVERED: 'Delivered', CANCELLED: 'Order cancelled' };
const ended = (s?: Status) => s === 'DELIVERED' || s === 'CANCELLED';
const at = (o: Order) => steps.findIndex(([s]) => s === o.status);

/** Status changes are pushed by the server. If the stream drops, the order is read again until it returns. */
function useOrder(id: string) {
  const q = useQueryClient();
  const [live, setLive] = useState(false);
  const order = useQuery({ queryKey: ['order', id], queryFn: async () => (await api<{ order: Order }>('orders/' + id)).order,
    refetchInterval: query => live || ended(query.state.data?.status) ? false : 4000 });
  const open = !!order.data && !ended(order.data.status);
  useEffect(() => {
    if (!open) return;
    const stream = new EventSource(`/api/orders/${id}/events`);
    stream.onopen = () => setLive(true);
    stream.addEventListener('status', e => {
      const next = (JSON.parse(e.data) as { order: Order }).order;
      q.setQueryData(['order', id], next);
      if (ended(next.status)) { stream.close(); void q.invalidateQueries({ queryKey: ['orders'] }); }
    });
    stream.onerror = () => setLive(false);
    return () => { stream.close(); setLive(false); };
  }, [id, open, q]);
  return order;
}
function Cancel({ order }: { order: Order }) {
  const q = useQueryClient();
  const ui = useUi();
  const [busy, setBusy] = useState(false);
  if (!order.can_cancel) return null;
  return <button className="btn line" disabled={busy} onClick={async () => {
    setBusy(true);
    try { const done = await api<{ order: Order }>(`orders/${order.order_id}/cancel`, {}); q.setQueryData(['order', order.order_id], done.order); ui.say('Cancelled. Nothing will be delivered.'); }
    catch (error) { if (error instanceof ApiError && error.body.order) q.setQueryData(['order', order.order_id], error.body.order); ui.say(error instanceof ApiError && error.code === 'cancellation_unavailable' ? 'Cooking has started, so it can no longer be cancelled.' : 'We could not cancel it. Try again.'); }
    finally { setBusy(false); void q.invalidateQueries({ queryKey: ['orders'] }); }
  }}>Cancel this order</button>;
}
const Bar = ({ order }: { order: Order }) => order.status === 'CANCELLED' ? null : <div className="mini" aria-hidden="true">{steps.map((s, i) => <i key={s[0]} className={i <= at(order) ? 'on' : ''} />)}</div>;

export function OrderStrip({ id }: { id: string }) {
  const { data: o } = useOrder(id);
  if (!o) return <Loading what="Reading the order" />;
  return <div className="oc"><b role="status">{titles[o.status]}</b><span className="soft">{o.restaurant.name}, {inr(o.total)}</span><Bar order={o} /><Link className="link" to={'/orders/' + id}>Open order</Link></div>;
}

export function Track() {
  const { id = '' } = useParams();
  const { data: o, error, refetch } = useOrder(id);
  const celebrate = !!useLocation().state?.placed;
  const again = useAgain();
  const ask = useAskAnd();
  useTitle(o ? titles[o.status] : 'Order');
  if (error instanceof ApiError && error.status < 500) return <div className="mid"><h1>Order not found</h1><p>It may belong to another account.</p><Link className="btn line" to="/orders">See your orders</Link></div>;
  if (error && !o) return <Failed retry={refetch} />;
  if (!o) return <Loading what="Reading your order" />;
  const now = at(o), done = o.status === 'DELIVERED';
  return <><Link className="link back" to="/orders"><Icon name="left" size={18} /> All orders</Link>
    <div className={'tr' + (celebrate ? ' cel' : '')}><div className="pic"><Photo name={o.items[0]!.name} sizes="360px" eager /></div><div><h1>{titles[o.status]}</h1><p className="sr" role="status">{titles[o.status]}</p><p className="lede">{o.restaurant.name}, {inr(o.total)}</p>
      {o.status === 'CANCELLED' ? <div className="alert"><b>This order was cancelled.</b><p>Nothing will be delivered.</p></div> : <><ol className="steps">{steps.map(([s, name], i) => {
        const when = o.history.find(h => h.status === s)?.at;
        return <li key={s} className={i < now || done ? 'done' : i === now ? 'now' : ''} aria-current={i === now ? 'step' : undefined}><span>{(i < now || done) && <Icon name="check" size={18} />}</span><b>{name}</b>
          <small>{when && new Date(when).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</small></li>;
      })}</ol>{o.can_cancel ? <p className="canc"><Cancel order={o} /><span className="soft">Possible until cooking starts.</span></p> : !done && <p className="soft">Cooking has started, so this order can no longer be cancelled.</p>}
        {!done && <p className="soft">Delivery is simulated in this project. The {o.eta.minutes}-minute trip plays out in about 90 seconds.</p>}</>}
      <h2>What you ordered</h2><Bill items={o.items} /><p className="sum"><span>Total</span><b>{inr(o.total)}</b></p>
      <div className="two"><button className="btn line" onClick={() => again(o)}>Order again</button><button className="btn line" onClick={() => ask('Where is my order?')}>Ask Genie about it</button></div></div></div></>;
}

/** Puts the same dishes in the cart at today's prices. The server checks them again, and nothing is ordered until it is approved. */
export function useAgain() {
  const { replace } = useOrdering();
  return (o: Order) => void replace(o.items.map(({ dish_id, quantity }) => ({ dish_id, quantity })), 'Added to your order at today’s prices. Check it before you place it.');
}
export function Orders() {
  useTitle('Your orders');
  const { data, error, refetch } = useOrders();
  const again = useAgain();
  if (error) return <Failed retry={refetch} />;
  if (!data) return <Loading what="Reading your orders" />;
  const open = data.orders.filter(o => !ended(o.status)), past = data.orders.filter(o => ended(o.status));
  if (!data.orders.length) return <div className="mid"><h1>No orders yet</h1><p>Orders you place appear here, with live tracking and one tap to order again.</p><div className="two"><Link className="btn go" to="/genie">Ask Genie for food</Link><Link className="btn line" to="/explore">Browse dishes</Link></div></div>;
  return <><h1>Your orders</h1>{open.map(o => <OpenOrder key={o.order_id} id={o.order_id} />)}
    <div className="hist">{past.map(o => <article key={o.order_id}><Photo name={o.items[0]!.name} sizes="84px" /><div><h2><Link to={'/orders/' + o.order_id}>{o.items.map(l => `${l.quantity} × ${l.name}`).join(', ')}</Link></h2>
      <p className="soft">{o.restaurant.name}, {o.destination.city}. {day(o.placed_at)}, {o.status === 'DELIVERED' ? 'delivered' : 'cancelled'}</p></div><b>{inr(o.total)}</b><button className="btn line" onClick={() => again(o)}>Order again</button></article>)}</div></>;
}
function OpenOrder({ id }: { id: string }) {
  const { data: o } = useOrder(id);
  return o ? <Link className="act" to={'/orders/' + id}><Photo name={o.items[0]!.name} sizes="160px" /><div><h2>{titles[o.status]}</h2><p>{o.restaurant.name}, {inr(o.total)}</p><Bar order={o} /></div></Link> : null;
}
