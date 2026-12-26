import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { api, ApiError, getMenu, offline, type MealPlan, type PlanPart, type PlanPreview } from '../api.ts';
import { AddressFirst, Late, placeless, Review, useApproval } from '../approve.tsx';
import { Checked } from '../checked.tsx';
import { PlaceDialog } from '../limits.tsx';
import { AmountField } from '../amount.tsx';
import { Lists, Minutes } from '../food.tsx';
import { Sign } from '../sign.tsx';
import { useOrder } from '../live.ts';
import { ended } from '../logic.ts';
import { useProfile, useRefresh, useUser } from '../state.tsx';
import { Dialog, DietMark, Failed, Icon, Loading, Photo, Roll, useTitle, useUi, type IconName } from '../ui.tsx';
import { inr, plural, problem, usable } from '../words.ts';
import { Countdown } from './Genie.tsx';

// A meal from several kitchens (9B). Each kitchen is its own order with its own review and yes. The page shows what the server counts and
// adds nothing up by itself. The personal cart is never read or changed here.
export const usePlan = (id: string) => { const { data: user } = useUser(); return useQuery({ queryKey: ['plan', id], enabled: !!user, staleTime: 0, retry: (n, e) => offline(e) && n < 2, queryFn: () => api<{ plan: MealPlan }>('plans/' + id).then(r => r.plan) }); };
export const PART: Record<PlanPart['status'], [IconName, string]> = { pending: ['clock', 'Not ordered yet'], approving: ['clock', 'Waiting for your second yes'], failed: ['alert', 'Not ordered: something has to change'], placed: ['check', 'Ordered'], cancelled: ['x', 'Cancelled'], skipped: ['minus', 'Left out'] };
const why = (code: string) => ({ gone: 'A dish is no longer sold here.', budget_exceeded: 'It would take the whole plan above its limit.' } as Record<string, string>)[code] ?? problem(code);

function usePlanning(id: string) {
  const q = useQueryClient(), ui = useUi(), refresh = useRefresh(), [busy, setBusy] = useState(false), running = useRef(false);
  const act = async (path: string, body: object = {}, done?: string) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    try {
      const { plan } = await api<{ plan: MealPlan }>(`plans/${id}/${path}`, body);
      q.setQueryData(['plan', id], plan);
      void refresh('plans');
      if (done) ui.say(done);
      return true;
    } catch (e) {
      const now = e instanceof ApiError ? e.body.plan as MealPlan | undefined : undefined;
      if (now) q.setQueryData(['plan', id], now); else void refresh('plan');
      ui.warn(offline(e) ? 'We could not reach the server. Look at the plan before you try again.' : (e as ApiError).body.error ?? 'That did not work. Nothing changed.');
      return false;
    } finally { running.current = false; setBusy(false); }
  };
  return { act, busy };
}
type Doing = ReturnType<typeof usePlanning>;
const asked = (p: PlanPart, change: (list: { dish_id: string, quantity: number, expected_price: number }[]) => { dish_id: string, quantity: number, expected_price: number }[]) => change(p.items.map(i => ({ dish_id: i.dish_id, quantity: i.quantity, expected_price: i.unit_price })));

/** Another dish of the same kitchen. The menu holds only what fits this person, and the server checks the sum. */
function More({ plan, part, act, busy }: { plan: MealPlan, part: PlanPart } & Doing) {
  const ui = useUi(), [words, setWords] = useState(''), { data, error, refetch } = useQuery({ queryKey: ['food', 'menu', part.restaurant.id], queryFn: () => getMenu(part.restaurant.id) });
  const list = (data?.dishes ?? []).filter(d => !part.items.some(i => i.dish_id === d.id) && d.name.toLowerCase().includes(words.trim().toLowerCase()));
  return <Dialog title={`Add from ${part.restaurant.name}`} onClose={ui.close}><p className="soft">{plan.remaining > 0 ? `${inr(plan.remaining)} left in the whole plan.` : 'Nothing is left in the plan. Take something out first, or change its limit.'}</p>
    {error ? <Failed retry={refetch} /> : !data ? <Loading what="Reading the menu" /> : <><label className="msearch"><span className="sr">Search this menu</span><Icon name="search" size={18} /><input value={words} onChange={e => setWords(e.target.value)} placeholder="Search this menu" /></label>
      <ul className="pmore">{list.map(d => <li key={d.id}><Photo name={d.name} sizes="64px" /><div><b>{d.name}</b><span className="soft"><DietMark type={d.veg_type} /> {inr(d.price)}</span></div><button className="add sm" disabled={busy || d.price > plan.remaining} aria-label={`Add ${d.name}, ${inr(d.price)}`}
        onClick={async () => { if (await act(`parts/${part.id}/items`, { expected_version: plan.version, items: asked(part, l => [...l, { dish_id: d.id, quantity: 1, expected_price: d.price }]) }, `${d.name} added to the plan.`)) ui.close(); }}><Icon name="plus" size={16} />{d.price > plan.remaining ? 'Too much' : 'Add'}</button></li>)}</ul>{!list.length && <p>No other dish fits here.</p>}</>}</Dialog>;
}
function Limit({ plan }: { plan: MealPlan }) {
  const ui = useUi(), { act, busy } = usePlanning(plan.id);
  return <Dialog title="Limit for the whole plan" onClose={ui.close}><form className="form" onSubmit={async e => { e.preventDefault(); if (await act('budget', { expected_version: plan.version, budget: Number(new FormData(e.currentTarget).get('budget')) }, 'The limit is changed.')) ui.close(); }}>
    <AmountField label="Most for all kitchens together" value={plan.budget} max={plan.saved_budget} tooMuch={`${inr(plan.saved_budget)} is the order limit in your profile.`} />
    <p className="soft small">The order limit in your profile, {inr(plan.saved_budget)}, holds for the whole plan. Splitting a meal over kitchens does not raise it. <Link className="link" to="/profile" onClick={ui.close}>Change it in your profile</Link></p><button className="btn go wide" disabled={busy}>Save</button></form></Dialog>;
}
/** How far an order of the plan is. It follows the same live steps as everywhere else. */
function Follow({ id }: { id: string }) {
  const { data: o } = useOrder(id), said = { PLACED: 'Placed', ACCEPTED: 'Accepted by the kitchen', PREPARING: 'Being cooked', OUT_FOR_DELIVERY: 'On the way', DELIVERED: 'Delivered', CANCELLED: 'Cancelled' };
  return <><p className="soft" role="status">{o ? said[o.status] : 'Reading the order'}</p><Link className="btn line wide" to={'/orders/' + id}>{o && ended(o.status) ? 'View order' : 'Track order'}</Link></>;
}
function Part({ plan, part: p, n, act, busy }: { plan: MealPlan, part: PlanPart, n: number } & Doing) {
  const ui = useUi(), open = !p.order && p.status !== 'skipped' && !plan.closed, [icon, said] = PART[p.status], bad = p.conflicts.length > 0;
  const set = (dish_id: string, quantity: number) => { const items = asked(p, l => l.flatMap(i => i.dish_id !== dish_id ? [i] : quantity ? [{ ...i, quantity }] : [])); void (items.length ? act(`parts/${p.id}/items`, { expected_version: plan.version, items }) : act(`parts/${p.id}/skip`, { expected_version: plan.version, skipped: true }, `${p.restaurant.name} is left out.`)); };
  return <section className={'ppart ' + p.status} aria-labelledby={'k' + p.id}><header><Sign id={p.restaurant.id} name={p.restaurant.name} size={48} /><div><p className="soft small">Kitchen {n} of {plan.parts.length}</p><h2 id={'k' + p.id}>{p.restaurant.name}</h2><p className="soft small">{p.restaurant.cuisine}{p.minutes !== null && !p.order && <>, <Minutes of={p.minutes} /></>}</p></div></header>
    <p className={'pstate ' + p.status} role="status"><Icon name={icon} size={18} />{said}</p>
    {open && bad && <div className="alert">{p.conflicts.map(c => <p key={c}><b>{why(c)}</b></p>)}<p>Change this kitchen, or leave it out. The others are not affected.</p></div>}
    {open && !bad && p.error && <div className="alert"><p>The last try placed nothing. {why(p.error)} It fits again now, so you can review it once more.</p></div>}
    <ul className="lines">{p.items.map(i => <li key={i.dish_id} className={open && i.conflicts.length ? 'bad' : ''}><Photo name={i.name} sizes="64px" /><div><b>{open ? '' : `${i.quantity} × `}{i.name}</b><span className="soft"><DietMark type={i.veg_type} /> {inr(i.unit_price)} each{i.was !== undefined && open && `, was ${inr(i.was)}`}</span><Lists dish={i} /></div><span className="lp"><Roll>{inr(i.line_total)}</Roll></span>
      {open && <span className="qty"><div className="stepper sm" role="group" aria-label={`Quantity of ${i.name}`}><button disabled={busy} onClick={() => set(i.dish_id, i.quantity - 1)} aria-label={i.quantity === 1 ? `Remove ${i.name}` : `One fewer ${i.name}`}><Icon name={i.quantity === 1 ? 'trash' : 'minus'} size={18} /></button><b aria-live="polite">{i.quantity}</b><button disabled={busy} onClick={() => set(i.dish_id, i.quantity + 1)} aria-label={`One more ${i.name}`}><Icon name="plus" size={18} /></button></div></span>}</li>)}</ul>
    {open && <button className="link" onClick={() => ui.show(<More plan={plan} part={p} act={act} busy={busy} />)}>Add another dish</button>}
    <p className="sum"><span>Kitchen subtotal</span><b><Roll>{inr(p.total)}</Roll></b></p>
    {p.order ? <Follow id={p.order.order_id} /> : plan.closed ? null : p.status === 'skipped' ? <button className="btn line wide" disabled={busy} onClick={() => void act(`parts/${p.id}/skip`, { expected_version: plan.version, skipped: false })}>Take it back in</button>
      : <>{bad ? <button className="btn go wide" disabled>Review and order</button> : <Link className="btn go wide" to={`/plans/${plan.id}/${p.id}`}>Review and order, {inr(p.total)}</Link>}<button className="btn quiet wide" disabled={busy} onClick={() => void act(`parts/${p.id}/skip`, { expected_version: plan.version, skipped: true }, `${p.restaurant.name} is left out.`)}>Leave this kitchen out</button></>}</section>;
}
export function PlanPage() {
  const { id = '' } = useParams(), ui = useUi(), { data: plan, error, refetch } = usePlan(id), { act, busy } = usePlanning(id), done = (useLocation().state as { placed?: number } | null)?.placed;
  useTitle('Your meal plan');
  if (error instanceof ApiError && error.status < 500 && error.status !== 429) return <div className="mid"><h1>Plan not found</h1><p>It may belong to another account.</p><Link className="btn line" to="/orders">See your orders</Link></div>;
  if (error && !plan) return <Failed retry={refetch} />;
  if (!plan) return <Loading what="Reading the plan" />;
  const of = (s: PlanPart['status']) => plan.parts.filter(p => p.status === s).length, placed = of('placed'), left = of('pending') + of('failed') + of('approving'), used = Math.min(100, plan.total / Math.max(plan.limit, .01) * 100);
  const waiting = plan.closed ? [] : plan.parts.filter(p => ['pending', 'failed', 'approving'].includes(p.status)), next = waiting[0], stuck = waiting.filter(p => p.conflicts.length);
  return <><Link className="link back" to="/orders"><Icon name="left" size={18} /> All orders</Link><header className="phead"><h1>A meal from {plural(plan.parts.length, 'kitchen', 'kitchens')}</h1><p className="lede">{!left ? placed ? `Everything you wanted is ordered, from ${plural(placed, 'kitchen', 'kitchens')}.` : 'Nothing of this plan is waiting to be ordered.' : placed ? `${placed} of ${placed + left} kitchens ordered. The rest waits for you and is not ordered by itself.` : 'Each kitchen is a separate order and delivery. Review and order all of them together, or one at a time.'}</p></header>{!!done && placed > 0 && <p className="okbar" role="status"><Icon name="check" size={20} /><span><b>{plural(done, 'order is', 'orders are')} placed.</b> Each kitchen cooks and delivers its own. Follow every one below.</span></p>}
    <div className="gcols pcols"><div className="pparts">{plan.parts.map((p, i) => <Part key={p.id} plan={plan} part={p} n={i + 1} act={act} busy={busy} />)}</div>
      <aside className="gside" aria-label="The whole plan"><section className="rcpt"><h2>The whole plan</h2><p className="soft">For {plural(plan.people, 'person', 'people')}, delivered in {plan.city}</p>
        <ul className="pbill">{plan.parts.map(p => <li key={p.id}><span>{p.restaurant.name}<small className="soft">{PART[p.status][1].split(':')[0]}</small></span><b>{p.status === 'skipped' || p.status === 'cancelled' ? '–' : inr(p.total)}</b></li>)}</ul>
        <p className="sum"><span>Combined total</span><b><Roll>{inr(plan.total)}</Roll></b></p>
        {plan.spent > 0 && <p className="psum"><span>Ordered so far</span><b>{inr(plan.spent)}</b></p>}{plan.pending > 0 && plan.spent > 0 && <p className="psum"><span>Still to order</span><b>{inr(plan.pending)}</b></p>}
        <div className="budget"><p><span>Limit for the plan: {inr(plan.limit)}</span><b>{plan.remaining < 0 ? `${inr(-plan.remaining)} over` : `${inr(plan.remaining)} left`}</b></p><div className="track" role="img" aria-label={`${inr(plan.total)} used, up to ${inr(plan.limit)} allowed`}><i style={{ width: used + '%' }} className={plan.remaining < 0 ? 'over' : ''} /></div>{left > 0 && !plan.closed && <button className="link" onClick={() => ui.show(<Limit plan={plan} />)}>Change the limit</button>}</div>
        {plan.limit < plan.budget && <p className="soft small">The order limit in your profile is lower than this plan’s {inr(plan.budget)}, so {inr(plan.limit)} counts.</p>}
        {left > 0 && plan.additional_approval_required && <p className="soft small">The whole plan is above ₹2,000, so each remaining order asks you twice.</p>}
        {waiting.length > 1 && (stuck.length ? <p className="alert">To order all of them together, first change {stuck.map(p => p.restaurant.name).join(' and ')}, or leave {stuck.length === 1 ? 'it' : 'them'} out.</p> : <Link className="btn go wide" to={`/plans/${plan.id}/all`}>Review and order {placed ? `all ${waiting.length} remaining` : waiting.length === 2 ? 'both kitchens' : `all ${waiting.length} kitchens`}, {inr(plan.pending)}</Link>)}
        {placed > 0 && next && !next.conflicts.length && <Link className={'btn wide ' + (waiting.length > 1 ? 'line' : 'go')} to={`/plans/${plan.id}/${next.id}`}>Continue to {next.restaurant.name}{waiting.length > 1 && ' only'}</Link>}
        <p className="soft small">Your own cart is separate and stays as it is. Orders are simulated.</p>
        {left > 0 && <button className="link" disabled={busy} onClick={() => void act(plan.closed ? 'reopen' : 'close', {}, plan.closed ? 'The plan is open again.' : 'Put away. Nothing more is ordered from it.')}>{plan.closed ? 'Take this plan up again' : 'Put this plan away'}</button>}</section></aside></div></>;
}

/** One kitchen of the plan, checked again right now and ordered only by this button. */
export function PlanReview() {
  const { id = '', part = '' } = useParams(), { data: plan, error, refetch } = usePlan(id), p = plan?.parts.find(x => x.id === part), { data: profile } = useProfile();
  const at = `plans/${id}/parts/${part}`, waiting = !!p && !p.order && p.status !== 'skipped' && !plan?.closed;
  const a = useApproval({ preview: at + '/preview', place: at + '/order', watch: plan?.version, ready: waiting, reread: ['plan', 'plans'] });
  const back = <Link className="link back" to={'/plans/' + id}><Icon name="left" size={18} /> Back to the whole plan</Link>;
  if (error && !plan) return error instanceof ApiError && error.status === 404 ? <div className="mid"><h1>Plan not found</h1><p>It may belong to another account.</p></div> : <Failed retry={refetch} />;
  if (!plan || !profile) return <Loading what="Reading the plan" />;
  if (!p || !waiting) return <div className="mid"><h1>{p?.order ? 'This kitchen is ordered already' : 'This kitchen is not waiting to be ordered'}</h1><p>Nothing was ordered just now.</p><Link className="btn go" to={'/plans/' + id}>Open the whole plan</Link></div>;
  const n = plan.parts.indexOf(p) + 1, others = plan.parts.filter(x => x !== p && x.status !== 'skipped' && x.status !== 'cancelled');
  return <Review a={a} title={`Check kitchen ${n} of ${plan.parts.length}`} lede={`This orders from ${p.restaurant.name} only. Nothing is placed until you press the button.`} back={back} checked="Checked with the rest of your plan" budget="for this kitchen, after the others" why={p.total > 2000 ? undefined : 'The whole plan is above ₹2,000, so each of its orders needs two approvals.'}
    receipt={<dl className="prest">{others.map(x => <div key={x.id}><dt>{x.restaurant.name}<small className="soft">{PART[x.status][1].split(':')[0]}</small></dt><dd>{inr(x.total)}</dd></div>)}<div><dt>Combined total</dt><dd>{inr(plan.total)} of {inr(plan.limit)}</dd></div></dl>} />;
}

/** All kitchens that are left, in one review with one yes (9D). They stay separate orders and deliveries. The server places all of them or none. */
export function PlanReviewAll() {
  const { id = '' } = useParams(), ui = useUi(), { data: plan, error, refetch } = usePlan(id);
  const open = plan && !plan.closed ? plan.parts.filter(p => !p.order && p.status !== 'skipped') : [], stuck = open.filter(p => p.conflicts.length);
  const a = useApproval({ preview: `plans/${id}/preview`, place: `plans/${id}/order`, watch: plan?.version, ready: open.length > 0 && !stuck.length, reread: ['plan', 'plans'] });
  useTitle(a.second ? 'Second approval' : 'Order all remaining kitchens');
  const back = <Link className="link back" to={'/plans/' + id}><Icon name="left" size={18} /> Back to the whole plan</Link>;
  if (error && !plan) return error instanceof ApiError && error.status === 404 ? <div className="mid"><h1>Plan not found</h1><p>It may belong to another account.</p></div> : <Failed retry={refetch} />;
  if (!plan || !a.profile || !a.limits) return <Loading what="Reading the plan" />;
  if (!open.length) return <div className="mid"><h1>No kitchen is waiting to be ordered</h1><p>Nothing was ordered just now.</p><Link className="btn go" to={'/plans/' + id}>Open the whole plan</Link></div>;
  if (stuck.length) return <div className="mid"><h1>One thing has to change first</h1>{stuck.map(p => <p className="alert" key={p.id}><b>{p.restaurant.name}</b>{p.conflicts.map(why).join(' ')}</p>)}<p>Change it or leave it out, then order the rest together. Nothing has been placed.</p><Link className="btn go" to={'/plans/' + id}>Open the whole plan</Link></div>;
  if (placeless(a.profile)) return <AddressFirst profile={a.profile} />;
  if (a.expired || a.error) return <>{back}<Late a={a} /></>;
  if (!a.check) return <Loading what="Checking every kitchen, price and limit" />;
  const { preview: p, expires_at } = a.check as unknown as PlanPreview, n = p.kitchens.length, all = p.kitchens.flatMap(k => k.items), second = !!a.second;
  const note = a.note && <p className="alert" role="alert"><b>{a.note}</b></p>;
  const sums = <><ul className="pbill">{p.kitchens.map(k => <li key={k.part}><span>{k.restaurant.name}<small className="soft">{plural(k.items.reduce((x, i) => x + i.quantity, 0), 'portion', 'portions')}, about {k.eta.minutes} min</small></span><b>{inr(k.total)}</b></li>)}</ul>
    <p className="sum"><span>{plural(n, 'order', 'orders')} together</span><b><Roll>{inr(p.total)}</Roll></b></p>{p.spent > 0 && <><p className="psum"><span>Ordered before</span><b>{inr(p.spent)}</b></p><p className="psum"><span>Whole plan</span><b>{inr(p.combined)}</b></p></>}<p className="psum"><span>Left of {inr(p.limit)}</span><b>{inr(p.remaining)}</b></p></>;
  if (second) return <div className="mid second"><h1>One more yes for a large meal</h1><p>The whole plan comes to {inr(p.combined)}. Above ₹2,000 we ask twice. Nothing has been placed yet.</p>{sums}<Countdown until={expires_at} onEnd={a.late} />{note}<div className="stack">{back}<button className="btn deep" disabled={a.busy} onClick={a.approve}>Yes, place {n === 1 ? 'this order' : `these ${n} orders`} for {inr(p.total)}</button></div></div>;
  return <>{back}<h1>{n === 1 ? 'Check the last kitchen' : n === 2 ? 'Check both kitchens' : `Check all ${n} kitchens`}</h1><p className="lede">{n === 1 ? 'One order.' : `${n} separate orders and deliveries, approved together.`} All of them are placed, or none is. Nothing is placed until you press the button.</p>
    <div className="co"><div>{p.kitchens.map(k => <section className="what pkit" key={k.part} aria-labelledby={'a' + k.part}><header><Sign id={k.restaurant.id} name={k.restaurant.name} size={48} /><div><p className="soft small">Kitchen {k.position} of {plan.parts.length}</p><h2 id={'a' + k.part}>{k.restaurant.name}</h2><p className="soft small">Estimated delivery: {k.eta.minutes} min, {k.eta.prep_minutes} cooking and {k.eta.travel_minutes} on the way</p></div><b className="ksum">{inr(k.total)}</b></header>
        <ul className="lines fixed">{k.items.map(l => <li key={l.dish_id}><Photo name={l.name} sizes="96px" /><div><b>{l.quantity} × {l.name}</b><span className="soft">{inr(l.unit_price)} each</span><Lists dish={l} /></div><span className="lp">{inr(l.line_total)}</span></li>)}</ul></section>)}
      <Checked cart={{ items: all, total: p.total, budget: +(p.limit - p.spent).toFixed(2), valid: true, conflicts: [] }} limits={a.limits} budget={p.spent > 0 ? 'for these kitchens, after what is ordered' : 'for the whole plan'} /></div>
      <div className="coside"><aside className="rcpt" aria-label="Receipt"><h2>Your receipt</h2>{sums}<p className="soft">No delivery fee or tax is added.</p>{note}
        <div className="place"><p className="okay"><Icon name="check" size={18} />Every kitchen was checked just now</p><button className="btn go wide" disabled={a.busy || a.isFetching} onClick={a.approve}>{p.additional_approval_required ? `Approve ${inr(p.total)}` : `Place ${plural(n, 'order', 'orders')} for ${inr(p.total)}`}</button></div>
        {p.additional_approval_required && <p className="soft small">The whole plan is above ₹2,000, so we ask once more before ordering.</p>}<Countdown until={expires_at} onEnd={a.late} /><p className="soft small">Your own cart stays as it is. Orders are simulated and nobody is charged.</p></aside>
        <section className="trip"><h2>Delivered to</h2><div className="to"><Icon name="pin" size={22} /><div><b>{a.profile.address}</b><span>{p.destination.city}</span></div><button className="btn line" onClick={() => ui.show(<PlaceDialog />)}>{usable(a.profile.address) ? 'Change address' : 'Add an address'}</button></div><p className="soft small">The kitchens deliver separately, so the food comes at different times.</p></section></div></div></>;
}
