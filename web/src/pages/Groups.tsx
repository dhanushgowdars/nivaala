import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { GroupBrief } from '../api.ts';
import { Sign } from '../sign.tsx';
import { useGroups, useUser } from '../state.tsx';
import { Failed, Icon, Loading, useTitle, type IconName } from '../ui.tsx';
import { day, plural } from '../words.ts';

const SAID = { open: 'Choosing food', locked: 'Locked, not ordered yet', ordered: 'Ordered', cancelled: 'Cancelled' };
const Row = ({ of: g }: { of: GroupBrief }) => <li><Link to={'/group/' + g.id}><Sign id={g.restaurant.id} name={g.restaurant.name} size={48} /><span><b>{g.title ?? g.restaurant.name}</b><span className="soft">{g.host ? 'You host' : 'You joined'}, {plural(g.people, 'person', 'people')}, {g.restaurant.name}</span></span><span className={'gtag ' + g.status}>{SAID[g.status]}<small>{day(g.updated_at)}</small></span></Link></li>;
const STEPS: [IconName, string, string][] = [['store', 'Start and invite', 'Pick a kitchen and a limit for everybody. You get a link to send.'], ['pot', 'Everybody chooses', 'Each person sees only food that fits them, and picks their own. Friends need no account.'],
  ['star', 'Genie can plan it', 'Ask for a plan, and each person gets a meal suggested. They take it or choose something else.'], ['check', 'You review and approve', 'Lock the group, check every dish and part, and place one order. Nothing is ordered before.']];

/** Every group this person may open, and the two ways into a new one. */
export function GroupsPage() {
  useTitle('Group orders');
  const { data, error, refetch } = useGroups(), { data: user } = useUser(), go = useNavigate(), [wrong, setWrong] = useState(false);
  const join = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const secret = /(?:^|#)([\w-]{43})$/.exec(String(new FormData(e.currentTarget).get('link')).trim())?.[1];
    setWrong(!secret);
    // The part after # stays in this browser. The page behind it asks the server what it leads to.
    if (secret) void go('/join#' + secret);
  };
  const all = data?.groups ?? [], open = all.filter(g => g.status === 'open' || g.status === 'locked'), past = all.filter(g => !open.includes(g));
  return <><header className="phead"><h1>Order with friends</h1><p className="lede">One kitchen, one order, and everybody chooses for themselves.</p></header>
    <div className="gways"><section><h2>Start a group</h2><p>You choose the kitchen, invite people and approve the order.{user && !user.email && ' Hosting needs an account. Joining does not.'}</p><Link className="btn go" to="/group/new">Start a group order</Link></section>
      <section><h2>Join with a link</h2><form onSubmit={join}><label className="fl">Invitation link<input name="link" autoComplete="off" required placeholder="Paste the link from your host" aria-invalid={wrong} /></label>{wrong && <p className="no" role="alert">That is not an invitation link. It ends with # and a long code.</p>}<button className="btn line">Open the invitation</button></form></section></div>
    {error && !data ? <Failed retry={refetch} /> : !data ? <Loading what="Reading your groups" /> : <>
      <section className="glist" aria-labelledby="hopen"><h2 id="hopen" className="oh">Going on now</h2>{open.length ? <ul>{open.map(g => <Row key={g.id} of={g} />)}</ul> : <p className="soft">No group is open. A group you start or join stays here until it is ordered.</p>}</section>
      {past.length > 0 && <section className="glist" aria-labelledby="hpast"><h2 id="hpast" className="oh">Earlier groups</h2><ul>{past.map(g => <Row key={g.id} of={g} />)}</ul></section>}</>}
    <section className="ghow" aria-labelledby="hhow"><h2 id="hhow" className="oh">How it works</h2><ol>{STEPS.map(([icon, name, text]) => <li key={name}><span><Icon name={icon} size={22} /></span><b>{name}</b><p>{text}</p></li>)}</ol></section></>;
}
