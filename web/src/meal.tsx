import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Combination } from './api.ts';
import { Lists, Minutes } from './food.tsx';
import { Sign } from './sign.tsx';
import { DietMark, Heat, Photo, Rating } from './ui.tsx';
import { dishLink, inr } from './words.ts';

/** Several dishes of one kitchen that make a meal, in Genie and on the page of a group. part: what can be done with one dish. children: what can be done with the meal.
    flat: the page around it is about this kitchen already, and a link would lead away from what is being chosen. */
export function MealCard({ of: m, label, lead, left, part, flat, sum, children }: { of: Combination, label: string, lead?: string, left: string, part?: (dish: Combination['items'][number]) => ReactNode, flat?: boolean, /** What the amount is of, where it is not a whole order. */ sum?: string, children?: ReactNode }) {
  return <section className="meal" aria-label={label}>
    <header>{!flat && <Sign id={m.restaurant_id} name={m.restaurant} size={40} />}<div><h3>{lead}{!flat && <Link to={'/restaurant/' + m.restaurant_id}>{m.restaurant}</Link>}</h3><p className="facts"><Minutes of={m.minutes} />{!flat && <Rating of={m.rating} what="Kitchen rated" />}</p></div></header>
    <ul>{m.items.map(d => { const name = <>{d.quantity > 1 && `${d.quantity} × `}{d.name}</>; return <li key={d.id}>{flat ? <Photo name={d.name} sizes="64px" /> : <Link to={dishLink(d)} tabIndex={-1} aria-hidden="true"><Photo name={d.name} sizes="64px" /></Link>}
      <div><h4>{flat ? name : <Link to={dishLink(d)}>{name}</Link>}</h4><p className="facts"><DietMark type={d.veg_type} /><b>{inr(+(d.price * d.quantity).toFixed(2))}</b>{d.quantity > 1 && <span>{inr(d.price)} each</span>}<Heat level={d.spice} /></p><Lists dish={d} />{part?.(d)}</div></li>; })}</ul>
    <p className="sum"><span>{sum ?? (m.items.length === 1 && m.items[0]!.quantity === 1 ? 'Item total' : 'Order total')}</span><b>{inr(m.total)}</b></p>
    <p className="spare">{left}</p>
    {m.why.length > 0 && <p className="soft small why"><b>Why it fits:</b> {m.why.join(', ')}.</p>}
    {children}</section>;
}
