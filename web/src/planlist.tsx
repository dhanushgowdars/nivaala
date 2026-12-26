import { Link } from 'react-router';
import type { MealPlan } from './api.ts';
import { PART, usePlan } from './pages/Plan.tsx';
import { Sign } from './sign.tsx';
import { usePlans } from './state.tsx';
import { Icon } from './ui.tsx';
import { day, inr } from './words.ts';

const waits = (s: string) => s === 'pending' || s === 'failed' || s === 'approving';
/** The next kitchen of a plan that waits for a yes. Nothing is ordered by itself, so somebody has to go there. */
const after = (p: MealPlan) => p.closed ? undefined : p.parts.find(x => waits(x.status));
/** All that wait can go together when none of them has to change first. */
const lot = (p: MealPlan) => { const open = p.closed ? [] : p.parts.filter(x => waits(x.status)); return open.length > 1 && open.every(x => !x.conflicts.length) ? open.length : 0; };
/** Where the next kitchen is reviewed. One that has to change first is changed on the page of the plan. */
const way = (p: MealPlan) => { const next = after(p); if (lot(p)) return `/plans/${p.id}/all`; return next && !next.conflicts.length ? `/plans/${p.id}/${next.id}` : '/plans/' + p.id; };
/** Meals from several kitchens that still wait for something. Their finished orders are in the list below. */
export function PlanList({ all }: { all?: boolean }) {
  const { data } = usePlans(), plans = data?.plans ?? [], list = [...plans.filter(after), ...(all ? plans.filter(p => !after(p)) : [])];
  return list.length > 0 && <section className="glist" aria-labelledby="hplans"><h2 id="hplans" className="oh">Meals from several kitchens</h2>
    <ul>{list.map(p => { const kept = p.parts.filter(x => x.status !== 'skipped'), done = kept.filter(x => x.status === 'placed').length, next = after(p); return <li key={p.id} className={'plrow' + (next ? ' waits' : '')}><Link to={'/plans/' + p.id}><Sign id={p.parts[0]!.restaurant.id} name={p.parts[0]!.restaurant.name} size={44} /><span><b>{p.parts.map(x => x.restaurant.name).join(' and ')}</b>
      <span className="soft">{p.closed ? 'Put away' : `${done} of ${kept.length} ordered`}, {inr(p.total)} together, {day(p.created_at).toLowerCase()}</span>{next && <><span className="pbar" aria-hidden="true">{kept.map(x => <i key={x.id} className={x.status === 'placed' ? 'on' : ''} />)}</span><span className="small">Still to order: {kept.filter(x => waits(x.status)).map(x => x.restaurant.name).join(', ')}, {inr(p.pending)}</span></>}</span></Link>{next && <Link className="btn go" to={way(p)}>{done ? 'Continue' : 'Review'}<span className="sr"> with {next.restaurant.name}</span></Link>}</li>; })}</ul></section>;
}

/** Beside an order that is one kitchen of a meal: what is ordered, what still waits, what it comes to, and the way to the next kitchen. */
export function PlanProgress({ id, order }: { id: string, order: string }) {
  const { data: p } = usePlan(id);
  if (!p) return null;
  const kept = p.parts.filter(x => x.status !== 'skipped'), done = kept.filter(x => x.status === 'placed').length, next = after(p);
  return <section className={'pnow' + (next ? '' : ' all')} aria-labelledby="hpnow"><h2 id="hpnow">{next ? `${done} of ${kept.length} kitchens ordered` : p.closed ? 'This meal plan is put away' : 'Nothing of this meal is left to order'}</h2>
    <ul>{p.parts.map(x => { const [icon, said] = PART[x.status]; return <li key={x.id} className={x.status}><Icon name={icon} size={18} /><span><b>{x.restaurant.name}</b><small>{x.order?.order_id === order ? `${said}, this order` : said.split(':')[0]}</small></span><b>{x.status === 'skipped' || x.status === 'cancelled' ? '–' : inr(x.total)}</b></li>; })}</ul>
    <dl><div><dt>Ordered so far</dt><dd>{inr(p.spent)}</dd></div>{next && <div><dt>Still to order</dt><dd>{inr(p.pending)}</dd></div>}<div><dt>{p.remaining < 0 ? 'Over the plan’s limit' : `Left of ${inr(p.limit)}`}</dt><dd>{inr(Math.abs(p.remaining))}</dd></div></dl>
    {next && <><Link className="btn go wide" to={way(p)}>{lot(p) ? `Review and order all ${lot(p)} remaining` : next.conflicts.length ? `${next.restaurant.name} needs a change` : `Continue to ${next.restaurant.name}`}</Link>{lot(p) > 0 && <Link className="btn line wide" to={`/plans/${p.id}/${next.id}`}>Continue to {next.restaurant.name} only</Link>}<p className="soft small">Nothing more is ordered until you review and approve it.</p></>}
    <Link className="link" to={'/plans/' + p.id}>Open the whole plan</Link></section>;
}
