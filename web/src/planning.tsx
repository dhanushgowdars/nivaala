import { useState, type ReactNode } from 'react';
import type { Group, GroupLine, GroupPlan, Offered, Plans } from './api.ts';
import { Lists } from './food.tsx';
import type { useGrouping } from './group.ts';
import { Sign } from './sign.tsx';
import { Dialog, DietMark, Heat, Icon, Photo, Rating, useUi } from './ui.tsx';
import { inr, plural } from './words.ts';
import { Answers, readiness } from './workspace.tsx';

// Planning a group order (8E.4B): what the host compares, what each person is offered, and who is done. The server works everything out by
// fixed rules, and nothing here chooses food: every button sends a person's own answer.
type Act = ReturnType<typeof useGrouping>['act'];
export function Sure({ title, children, yes, no = 'Go back', onYes, onNo }: { title: string, children: ReactNode, yes: string, no?: string, onYes: () => void, onNo?: () => void }) {
  const ui = useUi();
  return <Dialog title={title} onClose={ui.close}>{children}<div className="two"><button className="btn deep" onClick={() => { ui.close(); onYes(); }}>{yes}</button><button className="btn line" onClick={() => { ui.close(); onNo?.(); }}>{no}</button></div></Dialog>;
}

const KIND: Record<GroupPlan['kind'], string> = { best: 'Best balance', cheaper: 'Costs less', faster: 'Arrives sooner', stay: 'Keeps your kitchen', other: 'Another kitchen', closest: 'Comes closest' };
const differs = (n: number, more: string, less: string, of: (n: number) => string) => n ? <span className={n < 0 ? 'less' : 'more'}>{of(Math.abs(n))} {n < 0 ? less : more}</span> : <span>the same</span>;

/** For the host: kitchens that can feed everybody, compared, and one plan to send round. */
export function Planner({ g, act, busy }: { g: Group, act: Act, busy: boolean }) {
  const ui = useUi(), [out, setOut] = useState<{ of: Plans, stamp: string }>(), [open, setOpen] = useState<string>();
  const work = async () => { const data = await act<Plans>('plans'); if (data) { setOut({ of: data, stamp: g.stamp }); setOpen(undefined); } };
  const send = (p: GroupPlan, sure = false) => {
    const lost = !p.here && (p.given_up > 0 || g.shared.length > 0);
    if (lost && !sure) return ui.show(<Sure title={`Go to ${p.kitchen.name}?`} yes="Change the kitchen" no="Stay here" onYes={() => send(p, true)}><p>One order comes from one kitchen. {p.given_up > 0 && `${plural(p.given_up, 'person has', 'people have')} already chosen food here, and it is taken out. Each of them is told what was in it. `}{g.shared.length > 0 && 'The food for everyone is taken out too.'}</p></Sure>);
    void act('plan', { expected_version: out!.of.version, plan: p.key, ...(sure ? { give_up_choices: true } : {}) }, undefined).then(done => {
      if (!done?.group) return;
      // What happened is read from the group's answer, and said also when it was little.
      const now = done.group, out_ = now.people.filter(x => !x.host && x.state === 'proposed').length, mine = !!now.mine.proposal?.items.length, kept = now.people.filter(x => x.items.length).length;
      ui.say([out_ && `${plural(out_, 'friend has', 'friends have')} a suggestion now.`, mine && 'Yours is under “My food and menu”.', kept && `${plural(kept, 'person keeps', 'people keep')} the food they chose.`, !p.here && `The kitchen is now ${p.kitchen.name}.`].filter(Boolean).join(' ') || 'Nothing changed.');
      setOut(undefined);
      document.querySelector('.gprop')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };
  const old = !!out && out.stamp !== g.stamp, first = out?.of.plans[0], rest = out?.of.plans.slice(1) ?? [], full = g.people.length;
  // With food in front of everybody the plan has nobody to suggest anything to. A button that changes nothing is not offered.
  const sendButton = (p: GroupPlan, kind: string) => !p.offered && p.here ? <p className="soft small gsame"><Icon name="check" size={16} />Everybody has food here already, so this plan has nothing to suggest.</p> : <button className={kind} disabled={busy || old} onClick={() => send(p)}>{p.offered ? `Suggest this to ${plural(p.offered, 'person', 'people')}` : `Move to ${p.kitchen.name}`}<span className="sr"> from {p.kitchen.name}, {KIND[p.kind].toLowerCase()}</span></button>;
  return <section className="gplan" aria-labelledby="hplan"><h2 id="hplan">Genie’s plan for the group</h2>
    {!out && <p className="soft">Finds a kitchen that has a meal for everybody, and suggests one to each person within their own diet, allergens and limit. Nobody’s food is chosen for them.</p>}
    <Answers g={g} />
    {first && <div className="gfirst" aria-label={`${KIND[first.kind]}: ${first.kitchen.name}`} role="group"><header><Sign id={first.kitchen.id} name={first.kitchen.name} size={52} /><div><em className="best">{KIND[first.kind]}</em><h3>{first.kitchen.name}</h3><p className="facts"><span>{first.kitchen.cuisine}</span><Rating of={first.kitchen.rating} what="Kitchen rated" />{first.here && <span>The kitchen you have now</span>}</p></div></header>
      <dl className="gnums"><div><dt>Total for {plural(full, 'person', 'people')}</dt><dd>{inr(first.total)}</dd></div><div><dt>Left in the group</dt><dd>{inr(+(g.limit - first.total).toFixed(2))}</dd></div><div><dt>Estimate</dt><dd>{first.minutes} min</dd></div></dl>
      <ul className="gwhy">{first.why.map(w => <li key={w}><Icon name={first.missing ? 'alert' : 'check'} size={17} />{w}</li>)}</ul>
      <Offers p={first} />{first.missing > 0 && <p className="no">{plural(first.missing, 'person is', 'people are')} not offered a meal in this plan.</p>}
      {sendButton(first, 'btn go wide')}</div>}
    {rest.length > 0 && <><h3 className="gh3">Other ways</h3><ul className="galts">{rest.map(p => <li key={p.key}><Sign id={p.kitchen.id} name={p.kitchen.name} size={44} /><div><b>{p.kitchen.name}</b><p className="facts"><em className="best">{KIND[p.kind]}</em><Rating of={p.kitchen.rating} what="Kitchen rated" /></p></div>
      <dl><div><dt>Total</dt><dd>{inr(p.total)} {differs(+(p.total - first!.total).toFixed(2), 'more', 'less', inr)}</dd></div><div><dt>Estimate</dt><dd>{p.minutes} min {differs(p.minutes - first!.minutes, 'slower', 'faster', n => `${n} min`)}</dd></div></dl>
      <div className="gdo"><button className="link" aria-expanded={open === p.key} onClick={() => setOpen(open === p.key ? undefined : p.key)}>{open === p.key ? 'Hide details' : 'Why and what'}<span className="sr"> of {p.kitchen.name}, {KIND[p.kind].toLowerCase()}</span></button>{sendButton(p, 'btn line')}</div>
      {open === p.key && <div className="gmore"><ul className="gwhy">{p.why.map(w => <li key={w}><Icon name="check" size={17} />{w}</li>)}</ul><Offers p={p} /></div>}</li>)}</ul></>}
    {out && !first && <Nothing out={out.of} />}
    {out?.of.problem?.why === 'limits' && <p className="alert"><b>No open kitchen has a meal for everybody.</b> {out.of.problem.fed} of {out.of.problem.people} people is the most that one can feed within what each of them eats and pays. Whoever is left out can look at their own limits. Nobody is named here.</p>}
    {old && <p className="soft" role="status"><b>The group changed since.</b> Work the plan out again before you send it.</p>}
    <button className={first && !old ? 'btn line' : 'btn go'} disabled={busy} onClick={work}>{out ? 'Work it out again' : 'Work out a plan'}</button>
    {first && <p className="soft small">Sending puts nothing into the order. Each person gets their own suggestion, sees only that, and takes it or not.{g.people.some(p => p.items.length) && ' Food that somebody chose here stays as it is.'}</p>}</section>;
}
const Offers = ({ p }: { p: GroupPlan }) => <>{p.mine && <p><b>For you:</b> {p.mine.items.map(i => `${i.quantity > 1 ? i.quantity + ' × ' : ''}${i.name}`).join(' with ')}, {inr(p.mine.total)}</p>}
  {p.shared && <p><b>Could be shared:</b> {p.shared.quantity} × {p.shared.name}, {inr(p.shared.total)} more, about {inr(p.shared.part)} each. It fits everybody, and you decide about it.</p>}</>;
function Nothing({ out: { problem } }: { out: Plans }) {
  if (problem?.why === 'group_budget') return <p className="alert"><b>The group’s limit is too low for everybody.</b> A meal for each person costs at least {inr(problem.least)} in the open kitchens. You can raise the limit, up to the one in your profile.</p>;
  if (problem) return null;
  return <p className="alert"><b>There is nothing to plan now.</b> Either everybody has what they want, or some food that was chosen has to be put right first.</p>;
}

const Item = ({ of: l }: { of: GroupLine & { was?: number } }) => <li><Photo name={l.name} sizes="64px" /><div><b>{l.quantity > 1 && `${l.quantity} × `}{l.name}</b><p className="facts"><DietMark type={l.veg_type} /><Heat level={l.spice_level} /></p><Lists dish={l} />{l.was !== undefined && <span className="soft">The price was {inr(l.was)} when this was suggested.</span>}</div><span className="lp">{inr(l.line_total)}</span></li>;
/** Food that waits for one person's answer. It costs nobody anything until it is taken. */
export function Suggested({ g, of: p, act, busy, everyone }: { g: Group, of: Offered, act: Act, busy: boolean, everyone?: boolean }) {
  const answer = (operation: 'accept' | 'dismiss', done?: string) => void act('proposal', { operation, proposal: p.id, ...(operation === 'accept' ? { expected_total: p.total } : {}) }, done);
  const why = [...p.why, ...p.usual ?? []], stale = !!p.problem || p.items.some(l => l.was !== undefined), title = everyone ? 'Suggested for everyone' : p.from === 'meal' ? 'The meal you brought along' : p.items.length ? 'Suggested for you' : 'The kitchen changed';
  return <section className="gprop" aria-label={title}><h3>{title}{stale && <em className="best old1">{p.problem ? 'Out of date' : 'Prices changed'}</em>}</h3>
    {p.lost && <p><b>Your earlier food was taken out.</b> The host changed the kitchen, and one order comes from one kitchen. It was {p.lost.join(' and ')}.</p>}
    {p.items.length > 0 && <><ul className="lines">{p.items.map(l => <Item key={l.dish_id} of={l} />)}</ul>
      {why.length > 0 && <p className="soft small"><b>Why it fits:</b> {why.join(', ')}.</p>}{everyone && <p className="soft small">Paid for by all, about {inr(Math.ceil(p.total * 100 / g.people.length) / 100)} each.</p>}
      {p.problem && <p className="no"><Icon name="alert" size={16} /> It cannot be taken any more. {p.problem.error} {g.host ? 'Work out a new plan, or choose from the menu.' : 'Choose from the menu below, or ask the host for a new plan.'}</p>}</>}
    <div className="two">{p.items.length > 0 && <button className="btn go" disabled={busy || !!p.problem} onClick={() => answer('accept', everyone ? 'Added for everyone.' : 'This is your food now.')}>{everyone ? 'Add for everyone' : 'Take this meal'}, {inr(p.total)}</button>}
      <button className="btn line" disabled={busy} onClick={() => answer('dismiss')}>{p.items.length ? 'No thanks' : 'All right'}</button></div></section>;
}

/** A guest's own word that they are done. It ends by itself when anything of their part changes, and then the page says so. */
export function Ready({ g, act, busy }: { g: Group, act: Act, busy: boolean }) {
  const { mine } = g, me = g.people.find(p => p.id === g.me)!, wrong = me.attention || g.shared.some(l => l.conflicts.some(c => c !== 'member_limits'));
  if (mine.ready) return <div className="gready on"><Icon name="check" size={22} /><div><b>You are done.</b><p>You can still change anything until the host locks. If your food, what you share or what you pay changes, you are asked again.</p></div><button className="btn line" disabled={busy} onClick={() => void act('ready', { ready: false })}>Not yet</button></div>;
  return <div className="gready">{mine.again && <p role="status"><b>Something in your part changed.</b> Look at it again before you say that you are done. Your part is {inr(me.total)} now.</p>}
    <button className={me.items.length ? 'btn go wide' : 'btn line wide'} disabled={busy || wrong} onClick={() => void act('ready', { ready: true, review: mine.review })}>{me.items.length ? `I am done, ${inr(me.total)}` : g.shared.some(l => l.eat.includes(g.me)) ? `I only eat what is shared, ${inr(me.total)}` : 'I want nothing this time'}</button>
    {wrong && <p className="no small">Something in your part has to change first.</p>}</div>;
}

export const STATE = { ready: ['check', 'Done'], chosen: ['clock', 'Has chosen, not done yet'], proposed: ['clock', 'Has a suggestion to look at'], choosing: ['clock', 'Still choosing'] } as const;
/** How many friends are done, in words and as one part of the bar for each friend. Only a friend who is done fills a part, and those come first, so the bar
    never says more than the sentence. The host approves at the end and does not have to say so here. */
export function Progress({ g }: { g: Group }) {
  const friends = g.people.filter(p => !p.host);
  if (!friends.length) return null;
  return <div className="gprog"><p><b>{readiness(g).says}</b></p><div className="segs" aria-hidden="true">{[...friends].sort((a, b) => +(b.state === 'ready') - +(a.state === 'ready')).map(p => <i key={p.id} className={p.state === 'ready' ? 'ready' : ''} />)}</div></div>;
}
