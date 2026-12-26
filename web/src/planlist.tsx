import { Link } from 'react-router';
import { Sign } from './sign.tsx';
import { usePlans } from './state.tsx';
import { inr } from './words.ts';

/** Meals from several kitchens that still wait for something. Their finished orders are in the list below. */
export function PlanList({ all }: { all?: boolean }) {
  const { data } = usePlans(), waits = (s: string) => s === 'pending' || s === 'failed' || s === 'approving', list = (data?.plans ?? []).filter(p => all || !p.closed && p.parts.some(x => waits(x.status)));
  return list.length > 0 && <section className="glist" aria-labelledby="hplans"><h2 id="hplans" className="oh">Meals from several kitchens</h2>
    <ul>{list.map(p => { const kept = p.parts.filter(x => x.status !== 'skipped'), done = kept.filter(x => x.status === 'placed').length; return <li key={p.id}><Link to={'/plans/' + p.id}><Sign id={p.parts[0]!.restaurant.id} name={p.parts[0]!.restaurant.name} size={44} /><span><b>{p.parts.map(x => x.restaurant.name).join(' and ')}</b><span className="soft">{p.closed ? 'Put away' : `${done} of ${kept.length} ordered`}, {inr(p.total)} together</span></span></Link></li>; })}</ul></section>;
}
