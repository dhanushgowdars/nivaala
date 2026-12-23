import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getFood, type Cart, type Dish } from './api.ts';
import { label } from './logic.ts';
import { Dialog, Icon } from './ui.tsx';
import { foodName, inr, slug, strict, upTo, whole } from './words.ts';

type New = Pick<Dish, 'id' | 'name' | 'restaurant' | 'price'>;
type Way = { close(): void };

/** The dish comes from another kitchen. The order is kept until the person chooses to replace it. */
export function OtherKitchen({ dish, cart, close, start, add }: Way & { dish: New, cart: Cart, start(): void, add(d: Dish): void }) {
  const home = cart.items[0]!;
  const { data } = useQuery({ queryKey: ['food', slug(dish.name), dish.id], queryFn: () => getFood(slug(dish.name), dish.id) });
  const here = data?.items.filter(d => d.restaurant_id === home.restaurant_id && cart.total + d.price <= cart.budget).sort((a, b) => a.price - b.price)[0];
  return <Dialog title="Start a new order?" onClose={close}>
    <p>Your order is from {home.restaurant_name}. {foodName(dish.name)} comes from {dish.restaurant}, and one order can only come from one kitchen.</p>
    <ul className="kept" aria-label="In your order now">{cart.items.map(l => <li key={l.dish_id}><span>{l.quantity} × {l.name}</span><b>{inr(l.line_total)}</b></li>)}</ul>
    {here && <button className="offer" onClick={() => { close(); add(here); }}><Icon name="check" size={20} /><span><b>Add it from {home.restaurant_name} instead</b>{foodName(here.name)}, {label(here)}: {inr(here.price)}, {here.minutes} min</span></button>}
    <div className="stack"><button className="btn go" onClick={start}>Start new order</button><button className="btn line" onClick={close}>Keep my order</button></div>
    <p className="soft small">Starting a new order removes the dishes above. You can undo it.</p></Dialog>;
}

/** The dish would take the order over a limit. Only changes that would really fit are offered. */
export function OverLimit({ dish, cart, close, swap, raise }: Way & { dish: New, cart: Cart, swap(from: string): void, raise(): void }) {
  const total = +(cart.total + dish.price).toFixed(2), cap = cart.order_limits?.max_total, stated = cap !== undefined && cap <= cart.budget;
  const room = cart.items.filter(l => cart.total - l.line_total + l.quantity * dish.price <= cart.budget).sort((a, b) => a.line_total - b.line_total).slice(0, 2);
  return <Dialog title="That goes over your limit" onClose={close}>
    <p>With {foodName(dish.name)} your order would come to {inr(total)}. {stated ? 'For this order you asked for' : 'Your saved limit is'} {upTo(cart.budget).toLowerCase()}{strict(cart.budget) ? '' : `, so it is ${inr(+(total - whole(cart.budget)).toFixed(2))} too much`}.</p>
    {room.map(l => <button className="offer" key={l.dish_id} onClick={() => swap(l.dish_id)}><Icon name="repeat" size={20} /><span><b>Replace {l.name} with it</b>New total {inr(+(cart.total - l.line_total + l.quantity * dish.price).toFixed(2))}</span></button>)}
    {stated ? <button className="offer" onClick={raise}><Icon name="rupee" size={20} /><span><b>Drop the limit for this order and add it</b>Your saved limit still applies.</span></button>
      : <Link className="offer" to="/profile" onClick={close}><Icon name="user" size={20} /><span><b>Change my saved limit</b>In your profile. Only you can do this.</span></Link>}
    <button className="btn line wide" onClick={close}>Keep my order as it is</button></Dialog>;
}
