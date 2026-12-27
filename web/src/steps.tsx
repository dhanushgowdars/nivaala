import { useQuery } from '@tanstack/react-query';
import { ReceiptFacts } from './again.tsx';
import { api, type Group, type Receipt, type Status } from './api.ts';
import { Icon, type IconName } from './ui.tsx';
import { day } from './words.ts';

// How far an order is, for whoever may follow it: the person who placed it, and everybody in the group it feeds.
export const steps: [Status, string, IconName][] = [['PLACED', 'Placed', 'list'], ['ACCEPTED', 'Accepted', 'store'], ['PREPARING', 'Cooking', 'pot'], ['OUT_FOR_DELIVERY', 'On the way', 'scooter'], ['DELIVERED', 'Delivered', 'home']];
export const clock = (at: string) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const named: Record<Status, string> = { PLACED: 'Placed', ACCEPTED: 'Accepted by the kitchen', PREPARING: 'Cooking started', OUT_FOR_DELIVERY: 'Left the kitchen', DELIVERED: 'Delivered', CANCELLED: 'Cancelled' };
type Followed = { status: Status, history: { status: Status, at: string }[] };
export const at = (o: Pick<Followed, 'status'>) => steps.findIndex(([s]) => s === o.status);
/** The five steps with the time of each, or what happened before the order was cancelled. */
export function Steps({ of: o }: { of: Followed }) {
  const now = at(o), done = o.status === 'DELIVERED';
  if (o.status === 'CANCELLED') return <ol className="past" aria-label="What happened">{o.history.map(h => <li key={h.status}>{named[h.status]}, {day(h.at).toLowerCase()} at {clock(h.at)}</li>)}</ol>;
  return <ol className="steps" style={{ '--at': Math.max(now, 0) / (steps.length - 1) } as React.CSSProperties}>{steps.map(([s, name, icon], i) => {
    const when = o.history.find(h => h.status === s)?.at;
    return <li key={s} className={i < now || done ? 'done' : i === now ? 'now' : ''} aria-current={i === now ? 'step' : undefined}><span><Icon name={icon} size={20} /></span><b>{name}</b>
      <small>{when && new Date(when).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</small></li>;
  })}</ol>;
}
/** The same words for everybody in a group. Only the last leg differs, because the food goes to the host. */
const says = (g: Group): Record<Status, [string, string]> => ({ PLACED: ['The order is placed', 'Waiting for the kitchen to accept it.'], ACCEPTED: ['The kitchen has the order', 'Cooking starts next.'], PREPARING: ['Being cooked now', 'It leaves the kitchen when it is ready.'],
  OUT_FOR_DELIVERY: [`On the way to ${g.host ? 'you' : 'the host'}`, `${g.host ? 'Your' : 'The host’s'} door is the next stop.`], DELIVERED: ['Delivered', `The food is with ${g.host ? 'you' : 'the host'}.`], CANCELLED: ['The order was cancelled', 'Nothing will be delivered.'] });
export function GroupTrack({ g, children }: { g: Group, children?: React.ReactNode }) {
  const o = g.order;
  if (!o) return null;
  const [title, next] = says(g)[o.status];
  return <section className={'gtrack' + (o.status === 'CANCELLED' ? ' off' : '')} aria-labelledby="htrack"><div className="gth"><div><h2 id="htrack">{title}</h2><p className="sr" role="status">{title}</p><p>{o.status === 'CANCELLED' ? '' : 'The host approved this order. '}{next}</p></div>{children}</div>
    <Steps of={o} /><p className="soft small">The order is simulated and the steps play in about 90 seconds. No kitchen cooks and no one delivers.</p></section>;
}
/** What was checked for the order of a group, for everybody in it. */
export function GroupReceipt({ g }: { g: Group }) {
  const { data, error, refetch } = useQuery({ queryKey: ['receipt', 'group', g.id], enabled: g.status === 'ordered', queryFn: () => api<{ receipt: Receipt | null }>(`groups/${g.id}/receipt`) }), o = g.order;
  if (!o) return null;
  return <><section className="gfactsb" aria-labelledby="hfacts"><h2 id="hfacts">Order details</h2><dl className="facts2"><div><dt>Order number</dt><dd>{o.number}</dd></div><div><dt>Placed</dt><dd>{day(o.placed_at)}, {clock(o.placed_at)}</dd></div><div><dt>Delivering to</dt><dd>{g.host ? 'You' : 'The host'}, {o.city}</dd></div>
    {o.history.filter(h => h.status === 'DELIVERED' || h.status === 'CANCELLED').map(h => <div key={h.status}><dt>{named[h.status]}</dt><dd>{day(h.at)}, {clock(h.at)}</dd></div>)}</dl></section>
    {error && !data ? <p className="soft small">The safety receipt cannot be read now. <button className="link" onClick={() => void refetch()}>Try again</button></p> : data && <details className="receipt" open><summary><Icon name="shield" size={26} /><span><h2>Safety receipt</h2><small>{data.receipt ? 'What was checked before this order was placed' : 'Not recorded for this order'}</small></span><Icon name="down" size={20} /></summary>
      {data.receipt ? <ReceiptFacts of={data.receipt} guest={!g.host} /> : <p className="soft">No checks were recorded for this order.</p>}</details>}</>;
}
