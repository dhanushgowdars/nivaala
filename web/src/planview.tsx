import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Combination, Plan } from './api.ts';
import { Lists, Minutes } from './food.tsx';
import { Sign } from './sign.tsx';
import { DietMark, Heat, Icon, Photo, Rating } from './ui.tsx';
import { dishLink, foodName, inr, listed } from './words.ts';

// One way to show a meal that was put together, on the Meal Planner and in Genie (9B.2). Every amount, time and difference comes from the server.

type Item = Combination['items'][number];
const of = (p: { parts: { items: Item[] }[] }) => p.parts.flatMap(m => m.items);
/** What is eaten, without the sizes: the main dishes first, then a dessert. */
export const titled = (p: { parts: { items: Item[] }[] }) => {
  const rank = (i: Item) => ['whole', 'curry'].includes(i.role) ? 0 : i.role === 'base' ? 1 : i.role === 'side' ? 2 : 3, names = [...new Set([...of(p)].sort((a, b) => rank(a) - rank(b)).map(i => foodName(i.name)))];
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
};
/** Less or more than the first choice, in rupees and minutes. */
export function against({ versus: v }: Pick<Plan, 'versus'>, name = 'option 1') {
  if (!v) return '';
  const money = v.rupees && `${inr(Math.abs(v.rupees))} ${v.rupees < 0 ? 'less' : 'more'}`, time = v.minutes && `${Math.abs(v.minutes)} min ${v.minutes < 0 ? 'sooner' : 'later'}`;
  return money || time ? `${[money, time].filter(Boolean).join(', ')} than ${name}` : `Same total and time as ${name}`;
}
export const Badges = ({ of: p, first }: { of: Plan, first?: boolean }) => <>{first && <em className="best">Recommended</em>}{p.cheapest && <em className="best low">Lowest total</em>}{p.soonest && <em className="best low">Arrives soonest</em>}</>;

/** One dish with everything the menu says about it. past: it is only kept to read, so it leads nowhere. */
export function Line({ of: d, past, children }: { of: Item, past?: boolean, children?: ReactNode }) {
  const name = <>{d.quantity > 1 && <><b className="qty">{d.quantity} ×</b>{' '}</>}{d.name}</>, photo = <Photo name={d.name} sizes="72px" />;
  return <li>{past ? photo : <Link to={dishLink(d)} tabIndex={-1} aria-hidden="true">{photo}</Link>}<div><h4>{past ? name : <Link to={dishLink(d)}>{name}</Link>}</h4>
    <p className="facts"><DietMark type={d.veg_type} /><b>{inr(+(d.price * d.quantity).toFixed(2))}</b>{d.quantity > 1 && <span className="soft">{inr(d.price)} each</span>}<Rating of={d.rating} what="Dish rated" /><Heat level={d.spice} /></p><Lists dish={d} />{children}</div></li>;
}
/** What one kitchen cooks of a plan. n: its number where several cook. */
export function KitchenPart({ of: m, n, past, part, children }: { of: Combination & { ordered?: boolean }, n?: number, past?: boolean, part?: (d: Item) => ReactNode, children?: ReactNode }) {
  return <section className="kpart" aria-label={`${n ? `Kitchen ${n}, ` : ''}${m.restaurant}`}><header><Sign id={m.restaurant_id} name={m.restaurant} size={40} /><div>{n !== undefined && <small>Kitchen {n}</small>}<h4>{past ? m.restaurant : <Link to={'/restaurant/' + m.restaurant_id}>{m.restaurant}</Link>}</h4><p className="facts soft"><span>{m.cuisine}</span><Rating of={m.rating} what="Kitchen rated" /><Minutes of={m.minutes} /></p></div>{n !== undefined && <b className="ksum">{inr(m.total)}</b>}</header>
    <ul>{m.items.map(d => <Line key={d.id} of={d} past={past}>{part?.(d)}</Line>)}</ul>{children}</section>;
}
/** A whole plan. name: what it is called, so words and buttons can point at it. */
export function PlanCard({ of: p, name, label = name, why, first, limit, spent = 0, past, base, part, inside, children }: { of: Plan, name: string, /** For those who hear the page. */ label?: string, /** Reasons that no label gives. */ why?: string, first?: boolean, limit: number, spent?: number, past?: boolean, /** What it is measured against. */ base?: string, part?: (d: Item, kitchen: number) => ReactNode, /** Under one kitchen. */ inside?: (m: Plan['parts'][number], i: number) => ReactNode, children?: ReactNode }) {
  const several = p.parts.length > 1, diff = against(p, base);
  return <section className={'pcard' + (several ? ' multi' : '') + (p.missing.length ? ' less' : first ? ' lead1' : '')} aria-label={label}>
    <header><p className="ptags"><span>{name}</span>{!past && <Badges of={p} first={first && !p.missing.length} />}</p><h3>{titled(p)}</h3>
      <p className="pprice"><b>{inr(p.total)}</b><span>{several ? `for ${p.parts.length} orders together` : 'for the whole order'}</span></p>{diff && !past && <p className="pdiff">{diff}</p>}
      <p className="facts soft"><span><Icon name="clock" size={16} /> About {p.minutes} min{several && ', the later delivery'}</span><span><Icon name="bag" size={16} /> {several ? `${p.parts.length} kitchens, ${p.parts.length} deliveries` : '1 kitchen, 1 delivery'}</span>{p.left >= 0 && <span><Icon name="rupee" size={16} /> {inr(p.left)} left of {inr(Math.ceil(limit))}{spent > 0 && `, after ${inr(spent)} ordered`}</span>}</p>
      {p.missing.length > 0 && <p className="pmiss"><Icon name="alert" size={18} /><span><b>Does not have:</b> {listed(p.missing)}{!!p.instead?.length && `. It has a ${listed(p.instead)} instead`}</span></p>}
      {why && <p className="pwhy"><b>Why:</b> {why}.</p>}</header>
    <div className="kparts">{p.parts.map((m, i) => <KitchenPart key={m.restaurant_id} of={m} n={several ? i + 1 : undefined} past={past} part={part && (d => part(d, i))}>{inside?.(m, i)}</KitchenPart>)}</div>
    {children && <div className="pdo">{children}</div>}</section>;
}
/** The choices in the few things that differ. */
export function Compared({ of: list, name }: { of: Plan[], name: (i: number) => string }) {
  if (list.length < 2) return null;
  return <div className="ptable"><table><caption className="sr">The choices compared</caption><thead><tr><th scope="col">Choice</th><th scope="col">Total</th><th scope="col">{list.some(p => p.parts.length > 1) ? 'Last delivery' : 'Delivery'}</th><th scope="col" className="ex">Kitchens</th><th scope="col" className="ex">Dishes rated</th></tr></thead>
    <tbody>{list.map((p, i) => <tr key={i}><th scope="row"><small>{name(i)}</small>{titled(p)}{p.missing.length > 0 && <small>Without {listed(p.missing)}</small>}</th><td><b>{inr(p.total)}</b>{!!p.versus?.rupees && <small className={p.versus.rupees < 0 ? 'gain' : ''}>{inr(Math.abs(p.versus.rupees))} {p.versus.rupees < 0 ? 'less' : 'more'}</small>}</td>
      <td><b>{p.minutes} min</b>{p.versus && p.versus.minutes !== 0 && <small className={p.versus.minutes <= -5 ? 'gain' : ''}>{Math.abs(p.versus.minutes)} min {p.versus.minutes < 0 ? 'sooner' : 'later'}</small>}</td><td className="ex">{p.parts.length}</td><td className="ex">{p.rated?.toFixed(1) ?? 'Not listed'}</td></tr>)}</tbody></table></div>;
}
