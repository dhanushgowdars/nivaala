import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api, type Cart, type Dish, type Food, type Limits, type Line } from './api.ts';
import { useQuery } from '@tanstack/react-query';
import { getFood } from './api.ts';
import { useGenie } from './genie.tsx';
import { useCart, useLimits, useOrdering, useOrders, useProfile, useRefresh, useUser } from './state.tsx';
import { Art, Dialog, DietMark, Heat, Icon, Loading, Photo, Rating, useUi } from './ui.tsx';
import { allergen, capital, CITIES, DIETS, dishLink, foodName, inr, listed, plural, problem, slug, version } from './words.ts';

/* Dishes */
export function Stepper({ dish, small }: { dish: Pick<Dish, 'id' | 'name' | 'price' | 'restaurant'>, small?: boolean }) {
  const quantity = useCart()?.items.find(l => l.dish_id === dish.id)?.quantity ?? 0;
  const { add, set, busy } = useOrdering();
  const cls = small ? ' sm' : '';
  const root = useRef<HTMLSpanElement>(null), used = useRef(false), some = quantity > 0;
  // The pressed button is replaced by another control, so keyboard focus moves on to that one.
  useEffect(() => { if (!used.current) return; used.current = false; if (document.activeElement === document.body) root.current?.querySelector<HTMLElement>('button:last-of-type')?.focus({ preventScroll: true }); }, [some]);
  if (!quantity) return <span className="qty" ref={root}><button className={'add' + cls} aria-busy={busy} onClick={() => { used.current = true; add(dish); }} aria-label={`Add ${dish.name}, ${inr(dish.price)}`}>Add</button></span>;
  return <span className="qty" ref={root}><div className={'stepper' + cls} role="group" aria-label={`Quantity of ${dish.name}`}>
    <button onClick={() => { used.current = quantity === 1; set(dish.id, quantity - 1, dish.name); }} aria-label={quantity === 1 ? `Remove ${dish.name}` : `One fewer ${dish.name}`}><Icon name={quantity === 1 ? 'trash' : 'minus'} size={18} /></button>
    <b aria-live="polite"><span key={quantity}>{quantity}</span></b>
    <button onClick={() => set(dish.id, quantity + 1, dish.name)} aria-label={`One more ${dish.name}`}><Icon name="plus" size={18} /></button></div></span>;
}
const Minutes = ({ dish }: { dish: Dish }) => dish.minutes === undefined ? null : <span>{dish.minutes} min</span>;

export const DishCard = ({ dish, note }: { dish: Dish, note?: ReactNode }) => <article className="card">
  <Link className="ph" to={dishLink(dish)} tabIndex={-1} aria-hidden="true"><Photo name={dish.name} /></Link>
  <h3><Link to={dishLink(dish)}>{foodName(dish.name)}</Link></h3>
  <p className="soft">{dish.restaurant}</p>
  <p className="facts"><DietMark type={dish.veg_type} /><Minutes dish={dish} /><Rating of={dish.rating} what="Dish rated" /></p>
  {note && <p className="note">{note}</p>}<div className="buy"><b>{inr(dish.price)}</b><Stepper dish={dish} /></div></article>;

export const DishRow = ({ dish, children, more }: { dish: Dish, children?: ReactNode, more?: ReactNode }) => <article className="row">
  <Link to={dishLink(dish)} tabIndex={-1} aria-hidden="true"><Photo name={dish.name} sizes="84px" /></Link>
  <div><h3><Link to={dishLink(dish)}>{dish.name}</Link></h3><p className="soft">{dish.restaurant}</p>
    <p className="facts"><DietMark type={dish.veg_type} /><b>{inr(dish.price)}</b><Minutes dish={dish} />{children}</p></div>
  <Stepper dish={dish} small />{more}</article>;

export const FoodCard = ({ food }: { food: Food }) => <article className="card g">
  <Link className="ph" to={`/dish/${food.slug}`} tabIndex={-1} aria-hidden="true"><Photo name={food.name} /></Link>
  <h3><Link to={`/dish/${food.slug}`}>{food.name}</Link></h3>
  <p className="facts"><DietMark type={food.best.veg_type} /><b>from {inr(food.from)}</b><span>{food.fastest}+ min</span></p>
  <p className="soft">{plural(food.kitchens, 'kitchen')}, {plural(food.versions, 'version')}</p></article>;

/** The reasons come from the same facts the server checked. */
export function reasons(dish: Dish, limits?: Limits) {
  const order = limits?.order;
  const most = Math.min(order?.max_dish_price ?? Infinity, order?.max_total ?? Infinity);
  const avoided = [...new Set([...limits?.saved.allergens ?? [], ...order?.allergens ?? []])];
  const diet = order?.diet ?? limits?.saved.diet;
  return [
    ...(Number.isFinite(most) ? [{ icon: 'rupee' as const, short: `${inr(+(most - dish.price).toFixed(2))} under your\u00a0limit`, what: `${inr(dish.price)}, within your ${inr(most)}`, why: `Leaves ${inr(+(most - dish.price).toFixed(2))} of what you asked for` }] : []),
    ...(dish.minutes === undefined ? [] : [{ icon: 'clock' as const, short: `${dish.minutes} min`, what: `${dish.minutes} minutes`, why: dish.prep === undefined ? '' : `${dish.prep} to cook and ${dish.travel} to travel` }]),
    ...(avoided.length ? [{ icon: 'check' as const, short: `no ${avoided.map(allergen).join(' or ')} listed`, what: `No ${avoided.map(allergen).join(' or ')} listed`, why: dish.allergens.length ? `The kitchen lists ${listed(dish.allergens)}` : 'The kitchen lists no allergens' }]
      : dish.allergens.length ? [{ icon: 'alert' as const, short: `lists ${listed(dish.allergens)}`, what: `Lists ${listed(dish.allergens)}`, why: 'You have not asked to avoid this' }] : []),
    ...(diet && diet !== 'nonveg' ? [{ icon: 'check' as const, short: DIETS[diet].toLowerCase(), what: DIETS[diet], why: 'Fits what you eat' }] : []),
    { icon: 'chilli' as const, short: `spice\u00a0${dish.spice}\u00a0of\u00a05`, what: `Spice ${dish.spice} of 5`, why: dish.spice >= 3 ? 'On the hot side' : 'On the mild side' }
  ];
}
export function Why({ dish }: { dish: Dish }) {
  const { data } = useLimits();
  return <ul className="why">{reasons(dish, data).map(r => <li key={r.what}><Icon name={r.icon} size={18} /><b>{r.what}</b><span>{r.why}</span></li>)}</ul>;
}
/** The short answer first. Opening it shows each checked fact. */
export function WhyMore({ dish }: { dish: Dish }) {
  const { data } = useLimits();
  return <details className="wm"><summary><b>Why this fits</b><span>{reasons(dish, data).slice(0, 3).map(r => r.short).join(', ')}</span></summary><Why dish={dish} /></details>;
}

/** Which of these is cheapest, fastest or best rated. Nothing is marked when they are all equal. */
export function wins(dishes: Dish[]) {
  const out = new Map<string, string[]>();
  for (const [label, read] of [['Lowest price', d => -d.price], ['Fastest', d => d.minutes === undefined ? undefined : -d.minutes], ['Highest rated', d => d.rating]] as [string, (d: Dish) => number | undefined][]) {
    const known = dishes.map(read).filter(v => v !== undefined), best = Math.max(...known);
    if (new Set(known).size > 1) for (const d of dishes) if (read(d) === best) out.set(d.id, [...out.get(d.id) ?? [], label]);
  }
  return out;
}
export const Tags = ({ of }: { of?: string[] }) => of?.length ? <span className="tags">{of.map(t => <em key={t}>{t}</em>)}</span> : null;

export function Compare({ dishes, same }: { dishes: Dish[], same?: boolean }) {
  const facts: [string, (d: Dish) => number | undefined, (n: number) => string, -1 | 0 | 1][] = [
    ['Price', d => d.price, inr, -1], ['Time', d => d.minutes, n => n + ' min', -1], ['Dish rating', d => d.rating, n => n.toFixed(1), 1],
    ['Kitchen rating', d => d.restaurant_rating, n => n.toFixed(1), 1], ['Spice', d => d.spice, n => n + ' of 5', 0]];
  const won = wins(dishes);
  return <div className="cmpw" tabIndex={0} role="region" aria-label="Comparison"><table className="cmp">
    <thead><tr><th scope="col"><span className="sr">Fact</span></th>{dishes.map(d => <th scope="col" key={d.id}>{same ? <>{d.restaurant}<small>{version(d.name) ?? 'Standard'}</small></>
      : <><Photo name={d.name} />{d.name}<small>{d.restaurant}</small></>}<Tags of={won.get(d.id)} /></th>)}</tr></thead>
    <tbody>{facts.map(([name, read, show, better]) => {
      const values = dishes.map(read), known = values.filter(v => v !== undefined);
      const best = better && new Set(known).size > 1 ? (better > 0 ? Math.max(...known) : Math.min(...known)) : undefined;
      return known.length ? <tr key={name}><th scope="row">{name}</th>{values.map((v, i) => <td key={dishes[i]!.id} className={v !== undefined && v === best ? 'best' : ''}>
        {v === undefined ? 'Not known' : name === 'Spice' ? <Heat level={v} /> : show(v)}{v !== undefined && v === best && <span className="sr"> best</span>}{better < 0 && v !== undefined && best !== undefined && v !== best && <small>+{show(+(v - best).toFixed(2))}</small>}</td>)}</tr> : null;
    })}
      <tr><th scope="row">Lists</th>{dishes.map(d => <td key={d.id}>{listed(d.allergens) || 'no allergens'}</td>)}</tr>
      <tr><th scope="row"><span className="sr">Order</span></th>{dishes.map(d => <td key={d.id}><Stepper dish={d} small /></td>)}</tr></tbody></table></div>;
}

/* Limits: always in words, always with where they came from. The saved budget is shown with the order, not on every page. */
export function LimitsLine({ taste = [] }: { taste?: string[] }) {
  const { data } = useLimits();
  const ui = useUi();
  const refresh = useRefresh();
  if (!data) return null;
  const { saved, order } = data;
  const change = async (patch: object, done: string, undo?: object) => {
    try { await api('limits', patch, 'PATCH'); await refresh('limits', 'cart', 'food'); ui.say(done, undo && (() => void change(undo, 'Back as it was.'))); }
    catch { ui.warn('That was not saved. Try again.'); }
  };
  const said: [string, object, object][] = [
    ...(order.diet ? [[DIETS[order.diet], { diet: null }, { diet: order.diet }] as [string, object, object]] : []),
    ...order.allergens.filter(a => !saved.allergens.includes(a)).map((a): [string, object, object] => [`No ${allergen(a)}`, { allergens: order.allergens.filter(x => x !== a) }, { allergens: order.allergens }]),
    ...(order.max_total !== undefined ? [[`Up to ${inr(order.max_total)} in total`, { max_total: null }, { max_total: order.max_total }] as [string, object, object]] : []),
    ...(order.max_dish_price !== undefined ? [[`Up to ${inr(order.max_dish_price)} a dish`, { max_dish_price: null }, { max_dish_price: order.max_dish_price }] as [string, object, object]] : [])];
  const lasting = [...(saved.diet === 'nonveg' ? [] : [DIETS[saved.diet]]), ...saved.allergens.map(a => `No ${allergen(a)}`)];
  const limited = said.length + lasting.length > 0;
  if (!limited && !taste.length) return null;
  return <div className="lbar">{taste.length > 0 && <div className="taste"><p>Looking for</p><ul>{taste.map(t => <li key={t}>{t}</li>)}</ul></div>}
    {limited && <div className="limits"><p>Only food that fits</p><ul>{lasting.map(l => <li key={l}>{l}</li>)}
      {said.map(([l, patch, undo]) => <li className="chat" key={'o' + l}>{l} <em className="sr">for this order</em><button onClick={() => change(patch, `${l}: removed.`, undo)} aria-label={`Remove the limit: ${l}`}><Icon name="x" size={15} /></button></li>)}</ul>
      <button className="link" onClick={() => ui.show(<LimitsDialog />)}>Change</button></div>}</div>;
}
export function LimitsDialog() {
  const { data } = useLimits();
  const { data: profile } = useProfile();
  const ui = useUi();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  if (!data || !profile) return <Dialog title="Your food limits" onClose={ui.close}><Loading /></Dialog>;
  const { saved, order } = data;
  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await work(); await refresh(); ui.say(done); } catch { ui.warn('That was not saved. Try again.'); } finally { setBusy(false); }
  };
  const remove = (patch: object) => act(() => api('limits', patch, 'PATCH'), 'Removed.');
  const row = (key: string, name: string, patch: object, keep?: object) => <li className="chat" key={key}><b>{name}</b><span>For this order</span><div>
    {keep && <button className="btn line" disabled={busy} onClick={() => act(async () => { await api('profile', keep, 'PATCH'); await api('limits', patch, 'PATCH'); }, 'Saved to your profile.')}>Always apply</button>}
    <button className="link" disabled={busy} onClick={() => remove(patch)}>Remove</button></div></li>;
  return <Dialog title="Your food limits" onClose={ui.close}><p className="soft">These apply on every page, to Genie, to connected assistants and at checkout.</p>
    <ul className="lims"><li><b>{DIETS[saved.diet]}</b><span>From your profile</span></li>
      {saved.allergens.map(a => <li key={a}><b>No {allergen(a)}</b><span>From your profile</span></li>)}
      <li><b>{inr(saved.budget)} an order</b><span>From your profile. Nothing can go above it.</span></li>
      {order.allergens.filter(a => !saved.allergens.includes(a)).map(a => row(a, `No ${allergen(a)}`, { allergens: order.allergens.filter(x => x !== a) }, { allergens: [...profile.allergens, a] }))}
      {order.diet && row('diet', DIETS[order.diet], { diet: null }, { diet: order.diet })}
      {order.max_total !== undefined && row('total', `Up to ${inr(order.max_total)} in total`, { max_total: null })}
      {order.max_dish_price !== undefined && row('each', `Up to ${inr(order.max_dish_price)} a dish`, { max_dish_price: null })}</ul>
    <Link className="btn line wide" to="/profile" onClick={ui.close}>Edit profile</Link></Dialog>;
}

export function PlaceDialog() {
  const { data: profile } = useProfile();
  const ui = useUi();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  return <Dialog title="Where should we deliver?" onClose={ui.close}>{profile ? <form className="form" onSubmit={async e => {
    e.preventDefault();
    const { city, address } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    try { await api('profile', { city, address }, 'PATCH'); await refresh(); ui.close(); ui.say(`Delivering in ${city}.`); }
    catch { ui.warn('That was not saved. Check the address and try again.'); setBusy(false); }
  }}><label className="fl">City<select name="city" defaultValue={profile.city}>{CITIES.map(c => <option key={c}>{c}</option>)}</select></label>
    <label className="fl">Address<input name="address" required maxLength={500} autoComplete="street-address" defaultValue={profile.address ?? ''} /></label>
    <p className="soft">Times are measured from the city centre.</p><button className="btn go wide" disabled={busy}>Deliver here</button></form> : <Loading />}</Dialog>;
}

/* The order */
export function Budget({ cart }: { cart: Cart }) {
  const said = cart.order_limits?.max_total !== undefined && cart.order_limits.max_total <= cart.budget;
  const used = Math.min(100, cart.total / Math.max(cart.budget, .01) * 100);
  return <div className="budget"><p><span>{said ? 'Your limit for this order' : 'Your budget'}, {inr(cart.budget)}</span><b>{cart.excess ? `${inr(cart.excess)} over` : `${inr(cart.remaining)} left`}</b></p>
    <div className="track" role="img" aria-label={`${inr(cart.total)} of ${inr(cart.budget)} used`}><i style={{ width: used + '%' }} className={cart.excess ? 'over' : ''} /></div></div>;
}
export const asDish = (l: Line) => ({ id: l.dish_id, name: l.name, price: l.unit_price, restaurant: l.restaurant_name });
/** Genie has checked this exact order and waits for a yes. Any change to the cart since then ends that. */
export function useWaiting() {
  const { turns } = useGenie();
  const cart = useCart();
  const last = turns.at(-1)?.result;
  return !!last?.awaiting_approval && !!cart && (last.cart === undefined || last.cart.version === cart.version);
}
export function OrderPanel({ onLeave, chat, onAsk }: { onLeave?: () => void, chat?: boolean, onAsk?: (words: string) => void }) {
  const cart = useCart();
  const waiting = useWaiting() && chat;
  const ui = useUi();
  const { data: user } = useUser();
  if (!cart) return user ? <Loading what="Reading your order" /> : null;
  if (!cart.items.length) return <EmptyOrder onAsk={onAsk} />;
  return <><p className="from">From <Link to={`/restaurant/${cart.items[0]!.restaurant_id}`} onClick={onLeave}>{cart.items[0]!.restaurant_name}</Link></p>
    <Conflicts cart={cart} />
    <ul className="lines">{cart.items.map(l => <li key={l.dish_id} className={l.conflicts.length ? 'bad' : ''}><Photo name={l.name} sizes="58px" />
      <div><b>{l.name}</b><button className="link" onClick={() => ui.show(<SwapDialog line={l} />)}>Replace<span className="sr"> {l.name}</span></button></div>
      <span className="lp">{inr(l.line_total)}</span><Stepper dish={asDish(l)} small /></li>)}</ul>
    <Budget cart={cart} /><p className="sum"><span>Total</span><b>{inr(cart.total)}</b></p>
    {waiting ? <><p className="wait"><Icon name="clock" size={18} /><span><b>Waiting for your answer</b>Approve or change this order in the conversation.</span></p>
        <button className="btn line wide" onClick={() => { onLeave?.(); const b = document.querySelector<HTMLElement>('main .bill .go'); b?.scrollIntoView({ block: 'center' }); b?.focus({ preventScroll: true }); }}>Go to the approval</button></>
      : cart.valid ? <Link className="btn go wide" to="/checkout" onClick={onLeave}>Check the order</Link> : <button className="btn go wide" disabled>Check the order</button>}
    <p className="soft small">Nothing is placed until you approve it.</p></>;
}
/** An empty order offers a way to start: something from before, if there is a before, or words for Genie. */
function EmptyOrder({ onAsk }: { onAsk?: (words: string) => void }) {
  const { data } = useOrders();
  const { replace } = useOrdering();
  const last = data?.orders.find(o => o.status === 'DELIVERED');
  return <div className="empty"><Art of="plate" /><h3>Nothing here yet</h3><p className="soft">Add a dish, or tell Genie what you feel like.</p>
    {last && <div className="before"><h4>From {last.restaurant.name}, last time</h4><p className="soft">{last.items.map(l => `${l.quantity} × ${l.name}`).join(', ')}</p>
      <button className="btn line wide" onClick={() => void replace(last.items.map(({ dish_id, quantity }) => ({ dish_id, quantity })), 'Added at today’s prices. Check it before you place it.')}><Icon name="repeat" size={18} /> Order again</button></div>}
    {onAsk && <div className="before"><h4>Or start with words</h4>{['Something spicy under ₹300', 'Meetha kuch, 150 tak', 'What arrives fastest?'].map(q => <button className="say-it" key={q} onClick={() => onAsk(q)}>{q}<Icon name="send" size={16} /></button>)}</div>}</div>;
}
export function Conflicts({ cart }: { cart: Cart }) {
  if (cart.valid) return null;
  const lines = cart.items.flatMap(l => l.conflicts.map(c => problem(c, l.name)));
  const whole = cart.conflicts.filter(c => ['budget_exceeded', 'restaurant_conflict'].includes(c));
  return <div className="alert" role="alert">{lines.map(t => <b key={t}>{t}</b>)}{whole.map(c => <b key={c}>{c === 'budget_exceeded' ? `This order is ${inr(cart.excess)} over your limit.` : problem(c)}</b>)}
    <p>Remove or replace it before you check out.</p></div>;
}
export const OrderDialog = ({ chat }: { chat?: boolean }) => { const ui = useUi(); return <Dialog title="Your order" side onClose={ui.close}><OrderPanel onLeave={ui.close} chat={chat} /></Dialog>; };

function SwapDialog({ line }: { line: Line }) {
  const ui = useUi();
  const { swap, busy } = useOrdering();
  const cart = useCart();
  const { data, isPending } = useQuery({ queryKey: ['food', slug(line.name), line.dish_id], queryFn: () => getFood(slug(line.name), line.dish_id) });
  // One order comes from one kitchen, so with other dishes in it only that kitchen's food can replace this one.
  const fits = (d?: Dish) => d && (cart?.items.length === 1 || d.restaurant_id === line.restaurant_id) ? d : undefined;
  const same = data?.items.filter(d => d.id !== line.dish_id && fits(d)) ?? [];
  const options = data ? ([['Cheaper', fits(data.cheaper) ?? same.filter(d => d.price < line.unit_price)[0]], ['Milder', fits(data.milder) ?? same.filter(d => d.spice < line.spice_level)[0]],
    ['Faster', fits(data.faster)], ['Another version', same[0]]] as [string, Dish | undefined][]).filter((o, i, all): o is [string, Dish] => !!o[1] && all.findIndex(x => x[1]?.id === o[1]!.id) === i) : [];
  return <Dialog title={`Replace ${foodName(line.name)}`} onClose={ui.close}>{isPending ? <Loading what="Looking for close matches" /> : options.length ? <>
    <p className="soft">Your current dish stays until the new one is accepted.</p>
    {options.map(([name, d]) => <div className="sw" key={name}><h3>{name}</h3><article className="row"><Photo name={d.name} sizes="84px" /><div><b>{d.name}</b><p className="soft">{d.restaurant}</p>
      <p className="facts"><b>{inr(d.price)}</b><Minutes dish={d} /><Heat level={d.spice} /></p></div><button className="btn line" disabled={busy} onClick={() => swap(line.dish_id, d)}>Replace</button></article></div>)}</>
    : <><p>No closer match fits this order right now.</p><Link className="btn line" to={`/restaurant/${line.restaurant_id}`} onClick={ui.close}>See the kitchen’s menu</Link></>}</Dialog>;
}
export const Bill = ({ items }: { items: Line[] }) => <ul className="bl">{items.map(l => <li key={l.dish_id}><span>{l.quantity} × {l.name}</span><b>{inr(l.line_total)}</b></li>)}</ul>;

/** Diet, allergens and budget. Nothing is chosen for a new person. */
export function LimitFields({ from }: { from?: Pick<Limits['saved'], 'diet' | 'allergens' | 'budget'> }) {
  return <><fieldset><legend>I eat</legend><div className="opts">{Object.entries(DIETS).map(([k, v]) => <label key={k}><input type="radio" name="diet" value={k} required defaultChecked={from?.diet === k} /><span>{v}</span></label>)}</div></fieldset>
    <fieldset><legend>Leave out anything that lists</legend><div className="opts">{Object.keys({ peanut: 1, tree_nut: 1, dairy: 1, gluten: 1, soy: 1, egg: 1, shellfish: 1 }).map(k => <label key={k}><input type="checkbox" name="allergens" value={k} defaultChecked={from?.allergens.includes(k)} /><span>{capital(allergen(k))}</span></label>)}</div></fieldset>
    <label className="fl">The most I would spend on one order, in rupees<input name="budget" type="number" inputMode="numeric" min={50} max={20000} step="0.01" required defaultValue={from?.budget} /></label></>;
}
export const readLimits = (form: FormData) => ({ diet: form.get('diet') as Limits['saved']['diet'], allergens: form.getAll('allergens') as string[], budget: Number(form.get('budget')) });
