import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getFood, type Cart, type Dish, type Line } from './api.ts';
import { Minutes, Stepper } from './food.tsx';
import { useGenie } from './genie.tsx';
import { By, Sign } from './sign.tsx';
import { LimitsDialog } from './limits.tsx';
import { useCart, useOrdering, useOrders, useUser } from './state.tsx';
import { Art, Dialog, Heat, Icon, Loading, Photo, Roll, useUi } from './ui.tsx';
import { foodName, inr, plural, problem, room, slug, strict, together, upTo, whole } from './words.ts';

export const over = (cart: Pick<Cart, 'total' | 'budget'>) => strict(cart.budget) ? `${inr(cart.total)} is not under ${inr(whole(cart.budget))}` : `${inr(+(cart.total - cart.budget).toFixed(2))} over`;
export function Budget({ cart }: { cart: Cart }) {
  const said = cart.order_limits?.max_total !== undefined && cart.order_limits.max_total <= cart.budget;
  const used = Math.min(100, cart.total / Math.max(cart.budget, .01) * 100);
  return <div className="budget"><p><span>{said ? 'Your limit for this order' : 'Your saved limit'}: {upTo(cart.budget).toLowerCase()}</span><b>{cart.excess ? over(cart) : <Roll>{room(cart.budget, cart.total)}</Roll>}</b></p>
    <div className="track" role="img" aria-label={`${inr(cart.total)} used, ${upTo(cart.budget).toLowerCase()} allowed`}><i style={{ width: used + '%' }} className={cart.excess ? 'over' : ''} /></div></div>;
}
export const asDish = (l: Line) => ({ id: l.dish_id, name: l.name, price: l.unit_price, restaurant: l.restaurant_name, restaurant_id: l.restaurant_id });
/** Genie has checked this exact order and waits for a yes. Any change to the cart since then ends that. */
export function useWaiting() {
  const { turns } = useGenie();
  const cart = useCart();
  const last = turns.at(-1)?.result;
  return !!last?.awaiting_approval && !!cart && (last.cart === undefined || last.cart.version === cart.version);
}
/** Which kitchen the order is from, large enough to notice before anything is added. */
export const OrderFrom = ({ line: l, onLeave }: { line: Line, onLeave?: () => void }) => <div className="ofrom"><Sign id={l.restaurant_id} name={l.restaurant_name} size={52} /><div><h3><Link to={`/restaurant/${l.restaurant_id}`} onClick={onLeave}>{l.restaurant_name}</Link></h3><p className="soft small">One order, one kitchen</p></div></div>;
export function OrderPanel({ onLeave, chat, onAsk }: { onLeave?: () => void, chat?: boolean, onAsk?: (words: string) => void }) {
  const cart = useCart();
  const waiting = useWaiting() && chat;
  const ui = useUi();
  const { data: user } = useUser();
  if (!cart) return user ? <Loading what="Reading your order" /> : null;
  if (!cart.items.length) return <EmptyOrder onAsk={onAsk} />;
  return <><OrderFrom line={cart.items[0]!} onLeave={onLeave} />
    <Conflicts cart={cart} />
    <ul className="lines">{cart.items.map(l => <li key={l.dish_id} className={l.conflicts.length ? 'bad' : ''}><Photo name={l.name} sizes="64px" />
      <div><b>{l.name}</b>{!cart.group && <button className="link" onClick={() => ui.show(<SwapDialog line={l} />)}>Replace<span className="sr"> {l.name}</span></button>}</div>
      <span className="lp"><Roll>{inr(l.line_total)}</Roll></span><Stepper dish={asDish(l)} small /></li>)}</ul>
    {cart.group && <GroupNote group={cart.group} onLeave={onLeave} />}<Budget cart={cart} /><p className="sum"><span>Total</span><b><Roll>{inr(cart.total)}</Roll></b></p>
    {waiting ? <><p className="wait"><Icon name="clock" size={18} /><span><b>Waiting for your answer</b>Approve or change this order in the conversation.</span></p>
        <button className="btn line wide" onClick={() => { onLeave?.(); const b = document.querySelector<HTMLElement>('main .bill .go'); b?.scrollIntoView({ block: 'center' }); b?.focus({ preventScroll: true }); }}>Go to the approval</button></>
      : cart.valid ? <Link className="btn go wide" to="/checkout" onClick={onLeave}>Check the order</Link> : <button className="btn go wide" disabled>Check the order</button>}
    <p className="soft small">Nothing is placed until you approve it.</p></>;
}
/** The dishes of a group are fixed here. It can be opened, or taken out of the order as a whole. */
function GroupNote({ group, onLeave }: { group: NonNullable<Cart['group']>, onLeave?: () => void }) {
  const { letGo, busy } = useOrdering();
  return <div className="gnote"><p><b>Group order, {plural(group.people, 'person', 'people')}.</b> The food changes only in the group.</p><Link className="link" to={'/group/' + group.id} onClick={onLeave}>Open the group</Link><button className="link" disabled={busy} onClick={() => void letGo()}>Take it out of my order</button></div>;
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
/** What is wrong with the order, and the changes that would put it right. Nothing is changed until one is pressed. */
/** `told` is for a page that already lists what is wrong, so only the ways out are left to show. */
export function Conflicts({ cart, told }: { cart: Cart, told?: boolean }) {
  const { set } = useOrdering();
  const ui = useUi();
  if (cart.valid) return null;
  if (cart.group) return <div className="alert" role="alert">{!told && cart.conflicts.map(c => <b key={c}>{together(c)}</b>)}<p>Friends chose this food, so it changes only in the group. Reopen it there and check out again.</p><Link className="btn line" to={'/group/' + cart.group.id} onClick={ui.close}>Open the group</Link></div>;
  const bad = cart.items.filter(l => l.conflicts.length), broke = cart.conflicts.includes('budget_exceeded');
  const dear = [...cart.items].sort((a, b) => b.line_total - a.line_total)[0];
  const fewer = broke ? cart.items.find(l => l.quantity > 1 && cart.total - l.unit_price <= cart.budget) : undefined;
  return <div className="alert" role="alert">{!told && <>{bad.flatMap(l => l.conflicts.map(c => <b key={l.dish_id + c}>{problem(c, l.name)}</b>))}{broke && <b>This order goes over your limit. {over(cart)}.</b>}{cart.conflicts.includes('restaurant_conflict') && <b>{problem('restaurant_conflict')}</b>}</>}
    <p>You decide what changes. Nothing is removed for you.</p>
    <div className="fix">{bad.map(l => <button key={l.dish_id} onClick={() => ui.show(<SwapDialog line={l} />)}>Replace {foodName(l.name)}</button>)}{bad.map(l => <button key={'r' + l.dish_id} onClick={() => set(l.dish_id, 0, l.name)}>Remove {foodName(l.name)}</button>)}
      {fewer && <button onClick={() => set(fewer.dish_id, fewer.quantity - 1, fewer.name)}>One fewer {foodName(fewer.name)}</button>}
      {broke && !bad.length && dear && <button onClick={() => ui.show(<SwapDialog line={dear} />)}>Replace {foodName(dear.name)}</button>}
      {(broke || bad.length > 0) && <button onClick={() => ui.show(<LimitsDialog />)}>See my limits</button>}</div></div>;
}
export const OrderDialog = ({ chat }: { chat?: boolean }) => { const ui = useUi(); return <Dialog title="Your order" side onClose={ui.close}><OrderPanel onLeave={ui.close} chat={chat} /></Dialog>; };

export function SwapDialog({ line }: { line: Line }) {
  const ui = useUi();
  const { swap, busy } = useOrdering();
  const cart = useCart();
  const { data, isPending } = useQuery({ queryKey: ['food', slug(line.name), line.dish_id], queryFn: () => getFood(slug(line.name), line.dish_id) });
  // One order comes from one kitchen, so with other dishes in it only that kitchen's food can replace this one.
  const fits = (d?: Dish) => d && (cart?.items.length === 1 || d.restaurant_id === line.restaurant_id) ? d : undefined;
  const same = data?.items.filter(d => d.id !== line.dish_id && fits(d)) ?? [];
  const near = data?.suggestions.filter(d => fits(d)) ?? [];
  const found = data ? ([['Cheaper', fits(data.cheaper) ?? same.filter(d => d.price < line.unit_price)[0]], ['Milder', fits(data.milder) ?? same.filter(d => d.spice < line.spice_level)[0]],
    ['Faster', fits(data.faster)], ['Another version', same[0]], ['Close to it', near[0]]] as [string, Dish | undefined][]).filter((o): o is [string, Dish] => !!o[1]) : [];
  // One dish that wins in two ways is one choice with both reasons, not two choices.
  const options = found.filter((o, i) => found.findIndex(x => x[1].id === o[1].id) === i).map(([name, d]) => [found.filter(x => x[1].id === d.id && (x[0] === name || !/version|Close/.test(x[0]))).map((x, i) => i ? x[0].toLowerCase() : x[0]).join(' and '), d] as const);
  return <Dialog title={`Replace ${foodName(line.name)}`} onClose={ui.close}>{isPending ? <Loading what="Looking for close matches" /> : options.length ? <>
    <p className="soft">Your current dish stays until the new one is accepted.</p>
    {options.map(([name, d]) => <div className="sw" key={name}><h3>{name}</h3><article className="row"><Photo name={d.name} sizes="84px" /><div><b>{d.name}</b><By id={d.restaurant_id} name={d.restaurant} size={24} />
      <p className="facts"><b>{inr(d.price)}</b><Minutes of={d.minutes} /><Heat level={d.spice} /></p></div><button className="btn line" disabled={busy} onClick={() => swap(line.dish_id, d)}>Replace</button></article></div>)}</>
    : <><p>No closer match fits this order right now.</p><Link className="btn line" to={`/restaurant/${line.restaurant_id}`} onClick={ui.close}>See the kitchen’s menu</Link></>}</Dialog>;
}
export const Bill = ({ items }: { items: Line[] }) => <ul className="bl">{items.map(l => <li key={l.dish_id}><span>{l.quantity} × {l.name}</span><b>{inr(l.line_total)}</b></li>)}</ul>;
