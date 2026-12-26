import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { getFood, type Cart, type Dish } from './api.ts';
import { LimitsDialog } from './limits.tsx';
import { label } from './logic.ts';
import { Sign } from './sign.tsx';
import { Dialog, Icon, Photo, useUi } from './ui.tsx';
import { foodName, inr, plural, slug, strict, upTo, whole } from './words.ts';

type New = Pick<Dish, 'id' | 'name' | 'restaurant' | 'price'> & { restaurant_id?: string };
type Way = { close(): void };
/** Where a dialog can lose something, it opens on the choice that loses nothing. */
const first = (b: HTMLButtonElement | null) => b?.setAttribute('autofocus', '');

/** The dish comes from another kitchen. The order is kept until the person chooses to replace it. */
export function OtherKitchen({ dish, cart, close, start, add }: Way & { dish: New, cart: Cart, start(): void, add(d: Dish): void }) {
  const home = cart.items[0]!, count = cart.items.reduce((n, l) => n + l.quantity, 0);
  const { data } = useQuery({ queryKey: ['food', slug(dish.name), dish.id], queryFn: () => getFood(slug(dish.name), dish.id) });
  const here = data?.items.filter(d => d.restaurant_id === home.restaurant_id && cart.total + d.price <= cart.budget).sort((a, b) => a.price - b.price)[0];
  const full = data?.items.find(d => d.id === dish.id);
  const side = (title: string, id: string, name: string, children: ReactNode, cls: string) => <section className={'swp ' + cls}><h3>{title}</h3><p className="who"><Sign id={id} name={name} size={44} /><b>{name}</b></p>{children}</section>;
  return <Dialog wide title="Replace your order?" onClose={close}>
    <p>One order can only come from one kitchen. Nothing has changed yet.</p>
    <div className="swap">{side('Your order now', home.restaurant_id, home.restaurant_name, <><ul className="kept" aria-label="In your order now">{cart.items.map(l => <li key={l.dish_id}><span>{l.quantity} × {l.name}</span><b>{inr(l.line_total)}</b></li>)}</ul><p className="tot"><span>Total</span><b>{inr(cart.total)}</b></p></>, 'old')}
      <span className="arr" aria-hidden="true"><Icon name="left" size={22} /></span>
      {side('What you chose', full?.restaurant_id ?? dish.restaurant_id ?? dish.id, dish.restaurant, <><div className="pickd"><Photo name={dish.name} sizes="72px" /><span>{dish.name}{full?.minutes !== undefined && <small>About {full.minutes} min</small>}</span></div><p className="tot"><span>Price</span><b>{inr(dish.price)}</b></p></>, 'new')}</div>
    {here && <button className="offer" onClick={() => { close(); add(here); }}><Icon name="check" size={20} /><span><b>Add it from {home.restaurant_name} instead</b>{foodName(here.name)}, {label(here)}: {inr(here.price)}, about {here.minutes} min. Your order stays.</span></button>}
    <div className="stack duo"><button className="btn deep" ref={first} onClick={close}>Keep my order</button><button className="btn risk" onClick={start}>Replace order and add</button></div>
    <p className="soft small">Replacing takes {plural(count, 'dish', 'dishes')} out of this unplaced order. You can undo it. Orders you already placed are not touched.</p></Dialog>;
}

/** What a refusal is about, in amounts. */
export const Sums = ({ now, then, limit }: { now: number, then: number, limit: number }) => <dl className="sums"><div><dt>Your order now</dt><dd>{inr(now)}</dd></div><div><dt>With this change</dt><dd>{inr(then)}</dd></div>
  <div><dt>{strict(limit) ? 'It must stay under' : 'Your limit'}</dt><dd>{inr(whole(limit))}</dd></div><div className="over"><dt>Over by</dt><dd>{inr(+(then - whole(limit)).toFixed(2))}</dd></div></dl>;

/** The dish would take the order over a limit. Only changes that would really fit are offered. */
export function OverLimit({ dish, cart, close, swap, raise }: Way & { dish: New, cart: Cart, swap(from: string): void, raise(): void }) {
  const total = +(cart.total + dish.price).toFixed(2), cap = cart.order_limits?.max_total, stated = cap !== undefined && cap <= cart.budget;
  const room = cart.items.filter(l => cart.total - l.line_total + l.quantity * dish.price <= cart.budget).sort((a, b) => a.line_total - b.line_total).slice(0, 2);
  const ui = useUi();
  return <Dialog title="That goes over your limit" onClose={close}>
    <p>With {foodName(dish.name)} your order would come to <b>{inr(total)}</b>. {stated ? 'For this order you asked for' : 'The order limit in your profile is'} {upTo(cart.budget).toLowerCase()}{strict(cart.budget) ? '' : `, so it is ${inr(+(total - whole(cart.budget)).toFixed(2))} too much`}.</p>
    <Sums now={cart.total} then={total} limit={cart.budget} />
    {room.map(l => <button className="offer" key={l.dish_id} onClick={() => swap(l.dish_id)}><Icon name="repeat" size={20} /><span><b>Replace {l.name} with it</b>New total {inr(+(cart.total - l.line_total + l.quantity * dish.price).toFixed(2))}</span></button>)}
    {stated ? <button className="offer" onClick={raise}><Icon name="rupee" size={20} /><span><b>Drop the limit for this order and add it</b>The order limit in your profile still applies.</span></button>
      : <Link className="offer" to="/profile" onClick={close}><Icon name="user" size={20} /><span><b>Change my order limit</b>In your profile. Only you can do this.</span></Link>}
    <button className="offer" onClick={() => ui.show(<LimitsDialog />)}><Icon name="list" size={20} /><span><b>Review budget</b>See every limit that applies and where it comes from.</span></button>
    <button className="btn deep wide" ref={first} onClick={close}>Keep my order as it is</button></Dialog>;
}
