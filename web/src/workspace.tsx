import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Group, GroupLine } from './api.ts';
import { Lists } from './food.tsx';
import { STATE } from './planning.tsx';
import { DietMark, Icon, Roll } from './ui.tsx';
import { Settled, Split } from './sharing.tsx';
import type { useGrouping } from './group.ts';
import { inr, plural, together } from './words.ts';

// The parts of a group's page that show everybody (9B). What a person chose, what it costs and whether they are done is everybody's to see.
// What they may not eat, how much they can pay and what was suggested to them never is, and none of it reaches this file.
type Person = Group['people'][number];
const letter = (name: string) => [...name][0]!.toUpperCase();
/** Each name keeps one of five colours, so a glance tells who wrote. */
const tint = (name: string) => [...name].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 997, 7) % 5;
export const Face = ({ of: p }: { of: Pick<Person, 'name' | 'host'> }) => <span className={'face' + (p.host ? ' h' : ' t' + tint(p.name))} aria-hidden="true">{letter(p.name)}</span>;
export const State = ({ of: p }: { of: Person }) => p.state && !p.host ? <span className={'gstate ' + p.state}><Icon name={STATE[p.state][0]} size={15} />{p.state === 'ready' && !p.items.length ? 'Done, no food of their own' : STATE[p.state][1]}</span>
  : p.state && p.host ? <span className={'gstate ' + (p.items.length ? 'ready' : '')}><Icon name={p.items.length ? 'check' : 'clock'} size={15} />{p.items.length ? 'Has chosen, approves at the end' : 'Approves at the end'}</span> : null;

/** Two different things: friends say that they are done, and the host chooses food and approves at the end. Everybody is ready only with both. */
export function readiness(g: Group) {
  const friends = g.people.filter(p => !p.host), done = friends.filter(p => p.state === 'ready').length, host = g.people.some(p => p.host && (p.items.length > 0 || g.shared.some(l => l.eat.includes(p.id)))), me = g.host ? 'You have' : 'The host has';
  return { friends: friends.length, done, host, says: done < friends.length ? `${done} of ${plural(friends.length, 'friend is', 'friends are')} done` : host ? 'Everybody is done' : `${friends.length === 1 ? 'Your friend is' : `All ${friends.length} friends are`} done. ${me} no food yet` };
}
const Row = ({ of: l, bad = [] }: { of: GroupLine, bad?: string[] }) => <tr className={bad.length ? 'bad' : ''}><th scope="row"><DietMark type={l.veg_type} /> {l.quantity} × {l.name}{bad.map(c => <small className="no" key={c}>{together(c, 'This dish')}</small>)}</th><td>{inr(l.unit_price)}<span className="sr"> each</span></td><td>{inr(l.line_total)}</td></tr>;
/** One person's food as a small bill: dish and version, number, price of one, and what it comes to. */
function Bill({ g, p }: { g: Group, p: Person }) {
  if (!p.items.length && !p.shared) return <p className="soft small">{g.shared.some(l => l.eat.includes(p.id)) ? 'Eats what is shared' : g.status === 'open' && p.state !== 'ready' ? 'No food yet' : 'Nothing of their own'}{p.total > 0 && `, pays ${inr(p.total)}`}</p>;
  return <table className="gbill"><caption className="sr">Food of {p.name}</caption><thead className="sr"><tr><th scope="col">Dish</th><th scope="col">Price of one</th><th scope="col">Sum</th></tr></thead><tbody>{p.items.map(l => <Row key={l.dish_id} of={l} bad={p.id === g.me && g.status !== 'ordered' ? g.mine.conflicts[l.dish_id] : []} />)}
    {p.shared > 0 && <tr><th scope="row" colSpan={2}>Part of what is shared</th><td>{inr(p.shared)}</td></tr>}
    {g.settle.mode !== 'individual' && <tr className="gpays"><th scope="row" colSpan={2}>Pays, as the bill is split</th><td>{inr(p.total)}</td></tr>}</tbody></table>;
}
/** Everybody in the group with their food. remove: for the host, while people still choose. */
export function Roster({ g, remove }: { g: Group, remove?: (p: Person) => ReactNode }) {
  const all = readiness(g);
  return <section aria-labelledby="hroster"><h2 id="hroster">{plural(g.people.length, 'person', 'people')} in this group</h2>
    <p className="soft">{g.people.length === 1 ? 'Nobody has joined yet. Send the invitation link.' : g.status !== 'open' ? 'What everybody chose.' : all.says + '.'}</p>
    <ul className="gpeople groster">{g.people.map(p => <li key={p.id}><header><Face of={p} /><div><b>{p.name}{p.id === g.me && ' (you)'}</b>{p.host && p.name !== 'Host' && <em className="best">Host</em>}<State of={p} /></div><b className="lp">{g.settle.mode !== 'individual' && <small>Pays </small>}<Roll>{inr(p.total)}</Roll></b></header>
      <Bill g={g} p={p} />{p.attention && <p className="no"><Icon name="alert" size={16} />Something here has to change</p>}{remove?.(p)}</li>)}</ul></section>;
}
/** The whole order before it is locked and approved: each person, what is shared and how, and what it comes to. */
export function FinalReview({ g, open, act, busy }: { g: Group, open: (tab: string) => void, act: ReturnType<typeof useGrouping>['act'], busy: boolean }) {
  const friends = g.people.filter(p => !p.host), done = friends.filter(p => p.state === 'ready').length, count = g.people.reduce((n, p) => n + p.items.reduce((m, l) => m + l.quantity, 0), 0) + g.shared.reduce((n, l) => n + l.quantity, 0);
  const checks: [boolean, string][] = [[g.total > 0, g.total > 0 ? `${plural(count, 'dish', 'dishes')} chosen` : 'No food chosen yet'], [g.valid, g.valid ? 'Fits the limits of everybody it is for' : 'Something has to change before it can be ordered'],
    ...(friends.length ? [[done === friends.length, `${done} of ${plural(friends.length, 'friend', 'friends')} done`] as [boolean, string]] : []), [readiness(g).host, readiness(g).host ? g.host ? 'You have chosen your food' : 'The host has chosen food' : g.host ? 'You have no food of your own' : 'The host has no food of their own'], [g.restaurant.is_open, g.restaurant.is_open ? `${g.restaurant.name} is open` : `${g.restaurant.name} is closed now`]];
  return <section className="gfinal" aria-labelledby="hfinal"><h2 id="hfinal">The whole order</h2><p className="soft">{g.restaurant.name}, {g.city}. {g.status === 'open' ? 'Nothing is locked or ordered yet.' : g.status === 'locked' ? 'Locked. Nothing is ordered yet.' : ''}</p>
    {(g.status === 'open' || g.status === 'locked') && <ul className="gchecks">{checks.map(([ok, text]) => <li key={text} className={ok ? 'ok' : ''}><Icon name={ok ? 'check' : 'clock'} size={18} /><span className="sr">{ok ? 'Yes: ' : 'Not yet: '}</span>{text}</li>)}</ul>}
    <Settled g={g} act={act} busy={busy} />
    <div className="gsheets">{g.people.map(p => <section key={p.id} aria-label={'Bill of ' + p.name}><header><Face of={p} /><h3>{p.name}{p.id === g.me && ' (you)'}</h3><b>{inr(p.total)}</b></header><Bill g={g} p={p} /></section>)}</div>
    {g.shared.length > 0 && <section className="gsheets one" aria-label="Shared food"><section><header><h3>Shared food</h3><b>{inr(+g.shared.reduce((n, l) => n + l.line_total, 0).toFixed(2))}</b></header><table className="gbill"><tbody>{g.shared.map(l => <Row key={l.dish_id} of={l} bad={g.status === 'ordered' ? [] : l.conflicts} />)}</tbody></table>
      {g.shared.map(l => <div key={l.dish_id} className="gsp"><b>{l.name}</b><Split g={g} line={l} />{l.allergens.length > 0 && <Lists dish={l} />}</div>)}<p className="soft small">Parts of shared food: {g.people.filter(p => p.shared > 0).map(p => `${p.name} ${inr(p.shared)}`).join(', ') || 'nobody'}.</p></section></section>}
    <p className="sum"><span>Order total</span><b>{inr(g.total)}</b></p>{g.status === 'open' && !g.total && <button className="btn line" onClick={() => open('menu')}>Choose food</button>}
    <p className="soft small">Nivaala collects no money. These parts are for you to settle. <Link className="link" to={'/restaurant/' + g.restaurant.id}>About {g.restaurant.name}</Link></p></section>;
}
/** What became of a plan that was sent round. It is read from the group itself, so it stays true after a reload. */
export function Answers({ g }: { g: Group }) {
  const friends = g.people.filter(p => !p.host), waiting = friends.filter(p => p.state === 'proposed'), mine = !!g.mine.proposal?.items.length;
  if (!waiting.length && !mine) return null;
  return <div className="ganswers" role="status"><h3>Suggestions are out</h3><p>{waiting.length ? `${plural(waiting.length, 'friend has', 'friends have')} a meal to look at. It is their choice, and nothing is added before they take it.` : 'Your friends have answered. Yours still waits under “My food”.'}</p>
    <ul>{g.people.map(p => <li key={p.id}><Face of={p} /><span>{p.name}</span><span className={'gstate ' + (p.state ?? '')}>{p.id === g.me && mine ? 'Yours waits under “My food”' : p.state === 'proposed' ? 'Waiting for an answer' : p.state === 'ready' ? 'Done' : p.items.length ? 'Has food' : 'No food, and nothing to look at'}</span></li>)}</ul></div>;
}
