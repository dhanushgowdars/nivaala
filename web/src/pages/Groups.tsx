import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { GroupBrief, Status } from '../api.ts';
import { Sign } from '../sign.tsx';
import { useGroups, useUser } from '../state.tsx';
import { Failed, Icon, Loading, useTitle, type IconName } from '../ui.tsx';
import { inr, plural } from '../words.ts';

const SAID = { open: 'Choosing food', locked: 'Locked, not ordered yet', ordered: 'Ordered', cancelled: 'Cancelled' };
const ON: Partial<Record<Status, string>> = { PLACED: 'Order placed', ACCEPTED: 'Order accepted', PREPARING: 'Cooking', OUT_FOR_DELIVERY: 'On the way', DELIVERED: 'Delivered', CANCELLED: 'Order cancelled' };
const date = (at: string) => `${new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}, ${new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
const SHOW = { all: 'All', host: 'You host', joined: 'You joined', ordered: 'Ordered', cancelled: 'Cancelled' };
const keeps = (g: GroupBrief, show: keyof typeof SHOW) => show === 'all' || (show === 'host' ? g.host : show === 'joined' ? !g.host : g.status === show);
/** One group on one line: which, when, how many, how far and what it came to. */
const Row = ({ of: g, n }: { of: GroupBrief, n: number }) => <li><Link to={'/group/' + g.id}><span className="gno" aria-hidden="true">{n}</span><Sign id={g.restaurant.id} name={g.restaurant.name} size={48} /><span className="gname"><b>{g.title ?? 'Group order'}</b><span className="soft">{g.restaurant.name}, {g.city}</span></span>
  <span className="gfacts"><span><Icon name="clock" size={16} /><span className="sr">Started </span>{date(g.created_at)}</span><span><Icon name="people" size={16} />{plural(g.people, 'person', 'people')}, {g.host ? 'you host' : 'you joined'}</span></span><span className={'gtag ' + (g.order_status === 'CANCELLED' ? 'cancelled' : g.status)}>{g.order_status && ON[g.order_status] || SAID[g.status]}</span><b className="gsum">{g.total > 0 ? inr(g.total) : <span className="soft">No food</span>}</b></Link></li>;
export const GroupTable = ({ of: all }: { of: GroupBrief[] }) => <ol className="ghist">{all.map((g, i) => <Row key={g.id} of={g} n={i + 1} />)}</ol>;
const STEPS: [IconName, string, string][] = [['store', 'Start and invite', 'Pick a kitchen and a limit for everybody. You get a link to send.'], ['pot', 'Everybody chooses', 'Each person sees only food that fits them, and picks their own. Friends need no account.'],
  ['star', 'Genie can plan it', 'Ask for a plan, and each person gets a meal suggested. They take it or choose something else.'], ['check', 'You review and approve', 'Lock the group, check every dish and part, and place one order. Nothing is ordered before.']];

/** Every group this person may open, and the two ways into a new one. */
export function GroupsPage() {
  useTitle('Group orders');
  const { data, error, refetch } = useGroups(), { data: user } = useUser(), go = useNavigate(), [wrong, setWrong] = useState(false), [show, setShow] = useState<keyof typeof SHOW>('all');
  const join = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const secret = /(?:^|#)([\w-]{43})$/.exec(String(new FormData(e.currentTarget).get('link')).trim())?.[1];
    setWrong(!secret);
    // The part after # stays in this browser. The page behind it asks the server what it leads to.
    if (secret) void go('/join#' + secret);
  };
  const all = [...data?.groups ?? []].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)), open = all.filter(g => g.status === 'open' || g.status === 'locked'), past = all.filter(g => !open.includes(g));
  return <><header className="phead"><h1>Order with friends</h1><p className="lede">One kitchen, one order, and everybody chooses for themselves.</p></header>
    <div className="gways"><section><h2>Start a group</h2><p>You choose the kitchen, invite people and approve the order.{user && !user.email && ' Hosting needs an account. Joining does not.'}</p><Link className="btn go" to="/group/new">Start a group order</Link></section>
      <section><h2>Join with a link</h2><form onSubmit={join}><label className="fl">Invitation link<input name="link" autoComplete="off" required placeholder="Paste the link from your host" aria-invalid={wrong} /></label>{wrong && <p className="no" role="alert">That is not an invitation link. It ends with # and a long code.</p>}<button className="btn line">Open the invitation</button></form></section></div>
    {error && !data ? <Failed retry={refetch} /> : !data ? <Loading what="Reading your groups" /> : <>
      <section className="glist" aria-labelledby="hopen"><h2 id="hopen" className="oh">Going on now</h2>{open.length ? <GroupTable of={open} /> : <p className="soft">No group is open. A group you start or join stays here until it is ordered.</p>}</section>
      {past.length > 0 && <section className="glist" aria-labelledby="hpast"><h2 id="hpast" className="oh">Earlier groups</h2>
        <div className="opts hfil" role="group" aria-label="Show">{(Object.keys(SHOW) as (keyof typeof SHOW)[]).map(k => { const n = past.filter(g => keeps(g, k)).length; return (k === 'all' || n > 0 || k === show) && <label key={k}><input type="radio" name="show" checked={show === k} onChange={() => setShow(k)} /><span>{SHOW[k]}<small aria-hidden="true">{n}</small></span></label>; })}</div><GroupTable of={past.filter(g => keeps(g, show))} /></section>}</>}
    <section className="ghow" aria-labelledby="hhow"><h2 id="hhow" className="oh">How it works</h2><ol>{STEPS.map(([icon, name, text]) => <li key={name}><span><Icon name={icon} size={22} /></span><b>{name}</b><p>{text}</p></li>)}</ol></section></>;
}
