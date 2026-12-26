import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { repeatable, SafetyReceipt, useAgain } from '../again.tsx';
import { api, ApiError, type Order, type Status } from '../api.ts';
import { Scene, type Stage } from '../art.tsx';
import { Simulated } from '../checked.tsx';
import { put, useOrder } from '../live.ts';
import { ended } from '../logic.ts';
import { Bill } from '../order.tsx';
import { By, Sign } from '../sign.tsx';
import { Shares } from '../shares.tsx';
import { useGroups, useOrders, useRefresh } from '../state.tsx';
import { Art, Failed, Icon, Loading, Photo, Skeleton, useTitle, useUi, type IconName } from '../ui.tsx';
import { day, inr, plural } from '../words.ts';
import { useAddress } from '../trail.tsx';
import { GroupTable } from './Groups.tsx';
import { PlanList, PlanProgress } from '../planlist.tsx';
import { useAskAnd } from './Genie.tsx';

const steps: [Status, string, IconName][] = [['PLACED', 'Placed', 'list'], ['ACCEPTED', 'Accepted', 'store'], ['PREPARING', 'Cooking', 'pot'], ['OUT_FOR_DELIVERY', 'On the way', 'scooter'], ['DELIVERED', 'Delivered', 'home']];
/** The logo's arch with a tick that draws itself once, when an order has just gone through. */
const Tick = () => <svg className="tick" width="60" height="67" viewBox="0 0 34 38" aria-hidden="true"><path d="M2 37V15.500C2 12 3.700 10.300 6.300 9.700 6.500 7 8.500 5.200 11.500 5 12.500 3 14.500 2.200 17 1c2.500 1.200 4.500 2 5.500 4 3 .2 5 2 5.200 4.700 2.600.6 4.300 2.300 4.300 5.800V37Z" fill="var(--good)" /><path className="draw" pathLength="1" d="m10 23 5 5 9.500-11" fill="none" stroke="#fff" strokeWidth="3.200" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const clock = (at: string) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const titles: Record<Status, string> = { PLACED: 'Your order is placed', ACCEPTED: 'The kitchen has your order', PREPARING: 'Being cooked now', OUT_FOR_DELIVERY: 'On the way to you', DELIVERED: 'Delivered', CANCELLED: 'Order cancelled' };
const scenes: Record<Status, Stage> = { PLACED: 'paper', ACCEPTED: 'accept', PREPARING: 'cook', OUT_FOR_DELIVERY: 'ride', DELIVERED: 'home', CANCELLED: 'paper' };
const named: Record<Status, string> = { PLACED: 'Placed', ACCEPTED: 'Accepted by the kitchen', PREPARING: 'Cooking started', OUT_FOR_DELIVERY: 'Left the kitchen', DELIVERED: 'Delivered', CANCELLED: 'Cancelled' };
const next: Partial<Record<Status, string>> = { PLACED: 'Waiting for the kitchen to accept it.', ACCEPTED: 'Cooking starts next.', PREPARING: 'It leaves the kitchen when it is ready.', OUT_FOR_DELIVERY: 'Your door is the next stop.', DELIVERED: 'Every step of the simulation is done.' };
const at = (o: Order) => steps.findIndex(([s]) => s === o.status);

/** When it arrived or was called off, as the order itself recorded it. */
const ENDED = [['DELIVERED', 'Delivered'], ['CANCELLED', 'Cancelled']] as const;
const ended_ = (o: Order, s: Status) => o.history.find(h => h.status === s)?.at;

function Cancel({ order }: { order: Order }) {
  const refresh = useRefresh();
  const ui = useUi();
  const [busy, setBusy] = useState(false);
  if (!order.can_cancel) return null;
  return <button className="btn line" disabled={busy} onClick={async () => {
    setBusy(true);
    try { const done = await api<{ order: Order }>(`orders/${order.order_id}/cancel`, {}); put(done.order); ui.say('Cancelled. Nothing will be delivered.'); }
    catch (error) { if (error instanceof ApiError && error.body.order) put(error.body.order as Order); ui.warn(error instanceof ApiError && error.code === 'cancellation_unavailable' ? 'Cooking has started, so it can no longer be cancelled.' : 'We could not cancel it. Try again.'); }
    finally { setBusy(false); void refresh('orders'); }
  }}>Cancel this order</button>;
}
const Bar = ({ order }: { order: Order }) => order.status === 'CANCELLED' ? null : <div className="mini" aria-hidden="true">{steps.map((s, i) => <i key={s[0]} className={i <= at(order) ? 'on' : ''} />)}</div>;

/** One order inside the conversation. The server pushes every step, so nothing has to be asked again. `past`: the talk has moved on,
 * so an order that has ended takes one line. */
export function OrderStrip({ id, past }: { id: string, past?: boolean }) {
  const { data: o, error } = useOrder(id);
  if (!o) return error ? <p className="soft">This order cannot be read just now. <Link className="link" to="/orders">See your orders</Link></p> : <Loading what="Reading the order" />;
  if (past && ended(o.status)) return <p className="soft small ocp"><Icon name={o.status === 'CANCELLED' ? 'x' : 'check'} size={16} />{titles[o.status]}, {o.restaurant.name}, {inr(o.total)} <Link className="link" to={'/orders/' + id}>Open order</Link></p>;
  return <section className="oc" aria-label={`Order from ${o.restaurant.name}`}>{o.status !== 'CANCELLED' && <Tick />}<div><b role="status">{titles[o.status]}</b><By id={o.restaurant.id} name={o.restaurant.name} size={24}><span className="soft">{inr(o.total)}, order {o.order_id.slice(0, 8)}, simulated</span></By></div><Bar order={o} /><Link className="link" to={'/orders/' + id}>Open order</Link>
    <div className="more"><Bill items={o.items} /><p className="sum"><span>Total</span><b>{inr(o.total)}</b></p>{next[o.status] && <p>{next[o.status]}</p>}{o.can_cancel && <p className="canc"><Cancel order={o} /><span className="soft">Possible until cooking starts.</span></p>}
      <Simulated>{o.status === 'CANCELLED' ? 'No kitchen was cooking and nothing was on its way.' : `The steps play in about 90 seconds in all. A real trip was estimated at ${o.eta.minutes} minutes.`}</Simulated></div></section>;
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
  if (!o) return <Skeleton of="rows" n={3} what="Reading your order" />;
  const now = at(o), done = o.status === 'DELIVERED';
  return <><Link className="link back" to="/orders"><Icon name="left" size={18} /> All orders</Link>
    <div className={'tr' + (celebrate ? ' cel' : '')}><div className={'stage' + (o.status === 'CANCELLED' ? ' off' : '')}><Scene of={scenes[o.status]} /></div><div className="trh">{celebrate && now === 0 && <Tick />}<h1>{titles[o.status]}</h1><p className="sr" role="status">{titles[o.status]}</p>{next[o.status] && <p className="lede">{next[o.status]}</p>}
      {o.status === 'CANCELLED' ? <><div className="alert"><b>This order was cancelled.</b><p>Nothing will be delivered.</p></div><ol className="past" aria-label="What happened">{o.history.map(h => <li key={h.status}>{named[h.status]}, {day(h.at).toLowerCase()} at {clock(h.at)}</li>)}</ol></> : <><ol className="steps" style={{ '--at': Math.max(now, 0) / (steps.length - 1) } as React.CSSProperties}>{steps.map(([s, name, icon], i) => {
        const when = o.history.find(h => h.status === s)?.at;
        return <li key={s} className={i < now || done ? 'done' : i === now ? 'now' : ''} aria-current={i === now ? 'step' : undefined}><span><Icon name={icon} size={20} /></span><b>{name}</b>
          <small>{when && new Date(when).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</small></li>;
      })}</ol>{o.can_cancel ? <p className="canc"><Cancel order={o} /><span className="soft">Possible until cooking starts.</span></p> : !done && <p className="soft">Cooking has started, so this order can no longer be cancelled.</p>}
</>}
      <Simulated>{o.status === 'CANCELLED' ? 'No kitchen was cooking and nothing was on its way.' : `The times above are when each step played, about 90 seconds in all. A real trip was estimated at ${o.eta.minutes} minutes.`}</Simulated></div></div>
    <div className="tcols"><div className="tmain">
      <section className="what"><div className="ofrom"><Sign id={o.restaurant.id} name={o.restaurant.name} size={52} /><div><h2><Link to={'/restaurant/' + o.restaurant.id}>{o.restaurant.name}</Link></h2><p className="soft small">{plural(o.items.reduce((n, l) => n + l.quantity, 0), 'item')} ordered</p></div></div>
        <ul className="olines">{o.items.map(l => <li key={l.dish_id}><Photo name={l.name} sizes="64px" /><div><b>{l.name}</b><span className="soft">{l.quantity} × {inr(l.unit_price)} each</span></div><b>{inr(l.line_total)}</b></li>)}</ul><p className="sum"><span>Total</span><b>{inr(o.total)}</b></p></section>
      {o.group && <Shares id={o.group.id} people={o.group.people} />}
      <SafetyReceipt id={o.order_id} /></div>
      <aside className="tside" aria-label="About this order">{o.plan && <PlanProgress id={o.plan.id} order={o.order_id} />}
      <dl className="facts2"><div><dt>Order number</dt><dd>{o.order_id.slice(0, 8)}</dd></div><div><dt>Placed</dt><dd>{day(o.placed_at)}, {clock(o.placed_at)}</dd></div><div><dt>Delivering to</dt><dd>{o.destination.city}</dd></div><div><dt>Delivery estimate when ordered</dt><dd>{o.eta.minutes} min: {o.eta.prep_minutes} to cook, {o.eta.travel_minutes} to travel</dd></div>{ENDED.map(([s, name]) => { const when = ended_(o, s); return when && <div key={s}><dt>{name}</dt><dd>{day(when)}, {clock(when)}</dd></div>; })}</dl>
      <div className="tdo">{repeatable(o) && <button className="btn line wide" onClick={() => again(o)}><Icon name="repeat" size={18} />Order again</button>}{!done && o.status !== 'CANCELLED' && <button className="btn line wide" onClick={() => ask(`Where is my order ${o.order_id.slice(0, 8)}?`)}>Ask Genie about it</button>}<Link className="btn line wide" to={'/restaurant/' + o.restaurant.id}>See the menu</Link></div></aside></div></>;
}

/** Groups that still need somebody, and those a friend ordered. An order this person hosted is in the list of orders itself. */
function Groups() {
  const all = (useGroups().data?.groups ?? []).filter(g => g.status !== 'cancelled' && !(g.host && g.status === 'ordered'));
  return <section className="glist" aria-labelledby="hgroups"><div className="sh"><h2 id="hgroups" className="oh">Group orders</h2><Link className="link" to="/groups">All your groups</Link></div>
    {all.length ? <GroupTable of={all.slice(0, 4)} /> : <p className="soft">Friends choose their own food from one kitchen, and one person approves the order. <Link className="link" to="/group/new">Start a group order</Link></p>}</section>;
}
const KINDS = { all: 'All', own: 'Just me', group: 'Group', plan: 'Several kitchens', done: 'Delivered', off: 'Cancelled' };
const kind = (o: Order) => o.group ? 'group' : o.plan ? 'plan' : 'own';
const TYPE = { own: 'Personal order', group: 'Group order', plan: 'Several kitchens' };
const keeps = (o: Order, show: keyof typeof KINDS) => show === 'all' || (show === 'done' ? o.status === 'DELIVERED' : show === 'off' ? o.status === 'CANCELLED' : kind(o) === show);
/** One earlier order with everything that tells it from the others. n is its place in the list, and has nothing to do with its number. */
function Past({ of: o, n }: { of: Order, n: number }) {
  const again = useAgain(), end = ended_(o, o.status), more = o.items.length - 3;
  return <article><span className="gno" aria-hidden="true">{n}</span><div className={'hph n' + Math.min(o.items.length, 3)} aria-hidden="true">{o.items.slice(0, 3).map(l => <Photo key={l.dish_id} name={l.name} sizes="84px" />)}</div>
    <div className="hmain"><h2><Link to={'/orders/' + o.order_id}>{o.items.slice(0, 3).map(l => `${l.quantity} × ${l.name}`).join(', ')}{more > 0 && ` and ${plural(more, 'other dish', 'other dishes')}`}</Link></h2>
      <By id={o.restaurant.id} name={o.restaurant.name}><span className="soft">{o.destination.city}</span></By>
      <p className="hkind"><em className="gtag">{TYPE[kind(o)]}{o.group && `, ${plural(o.group.people, 'person', 'people')}`}{o.plan && `, ${o.plan.position} of ${o.plan.kitchens}`}</em><span className="soft small">Order {o.order_id.slice(0, 8)}</span></p></div>
    <dl className="hwhen"><div><dt>Placed</dt><dd>{day(o.placed_at)}, {clock(o.placed_at)}</dd></div>{end && <div className={o.status === 'DELIVERED' ? 'yes' : 'no'}><dt><Icon name={o.status === 'DELIVERED' ? 'check' : 'x'} size={16} />{o.status === 'DELIVERED' ? 'Delivered' : 'Cancelled'}</dt><dd>{day(end)}, {clock(end)}</dd></div>}</dl>
    <b className="hsum">{inr(o.total)}</b><div className="hdo"><Link className="btn line" to={'/orders/' + o.order_id}>View details<span className="sr"> of the order from {o.restaurant.name}, {day(o.placed_at)}</span></Link>{repeatable(o) && <button className="btn line" onClick={() => again(o)}>Order again</button>}</div></article>;
}
export function Orders() {
  useTitle('Your orders');
  const { data, error, refetch } = useOrders(), [q, edit] = useAddress(), chosen = q.get('show') ?? 'all', show = (chosen in KINDS ? chosen : 'all') as keyof typeof KINDS;
  const older = useInfiniteQuery({ queryKey: ['older orders'], enabled: false, initialPageParam: 50, queryFn: ({ pageParam }) => api<{ orders: Order[], next_offset: number | null }>('orders?limit=50&offset=' + pageParam), getNextPageParam: p => p.next_offset ?? undefined });
  if (error) return <Failed retry={refetch} />;
  if (!data) return <Skeleton of="rows" n={4} what="Reading your orders" />;
  // The newest fifty are read again after every change. Older ones do not change any more, and come when asked for.
  const orders = [...data.orders, ...(older.data?.pages.flatMap(p => p.orders) ?? []).filter(o => !data.orders.some(x => x.order_id === o.order_id))];
  const open = orders.filter(o => !ended(o.status)), past = orders.filter(o => ended(o.status)), list = past.map((o, i) => ({ o, n: i + 1 })).filter(x => keeps(x.o, show));
  const more = older.data ? older.hasNextPage : data.total > data.orders.length;
  if (!data.orders.length) return <div className="mid start"><Art of="receipt" /><h1>No orders yet</h1><p>Orders you place appear here, with live tracking and one tap to order again.</p><div className="two"><Link className="btn go" to="/genie">Ask Genie for food</Link><Link className="btn line" to="/explore">Browse dishes</Link></div><PlanList /><Groups /></div>;
  return <><h1>Your orders</h1><p className="soft">Orders and deliveries are simulated. Tracking plays in about 90 seconds, whatever the delivery estimate was.</p><PlanList />{open.length > 0 && <section aria-labelledby="hopen"><h2 id="hopen" className="oh">On the way</h2><div className="acts">{open.map(o => <OpenOrder key={o.order_id} id={o.order_id} />)}</div></section>}<Groups />
    {past.length > 0 && <section aria-labelledby="hpast"><h2 id="hpast" className="oh">Earlier</h2><p className="soft small">Newest first, from every city you ordered in.</p>
      <div className="opts hfil" role="group" aria-label="Show">{(Object.keys(KINDS) as (keyof typeof KINDS)[]).map(k => { const n = past.filter(o => keeps(o, k)).length; return (k === 'all' || n > 0 || k === show) && <label key={k}><input type="radio" name="show" checked={show === k} onChange={() => edit(now => { if (k === 'all') now.delete('show'); else now.set('show', k); })} /><span>{KINDS[k]}<small aria-hidden="true">{n}{more && '+'}</small></span></label>; })}</div>
      <div className="hist">{list.map(({ o, n }) => <Past key={o.order_id} of={o} n={n} />)}</div>{!list.length && <p>None of these orders is one of those.</p>}</section>}
    {more && <button className="btn line" disabled={older.isFetching} onClick={() => void older.fetchNextPage()}>Show older orders</button>}</>;
}
function OpenOrder({ id }: { id: string }) {
  const { data: o } = useOrder(id);
  return o ? <Link className="act" to={'/orders/' + id}><Scene of={scenes[o.status]} /><div><h2>{titles[o.status]}</h2><p className="by"><Sign id={o.restaurant.id} name={o.restaurant.name} size={32} />{o.restaurant.name}, {inr(o.total)}</p><Bar order={o} /><span className="go2">Track order<Icon name="right" size={18} /></span></div></Link> : null;
}
