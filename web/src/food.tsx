import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { getFood, type Dish, type Food } from './api.ts';
import { Mark } from './art.tsx';
import { label, reasons, sentence, tradeoff, wins, type Asked } from './logic.ts';
import { useCart, useLimits, useOrdering } from './state.tsx';
import { Dialog, DietMark, Heat, Icon, Loading, Photo, Rating, useUi } from './ui.tsx';
import { dishLink, inr, listed, slug } from './words.ts';

export function Stepper({ dish, small }: { dish: Pick<Dish, 'id' | 'name' | 'price' | 'restaurant'>, small?: boolean }) {
  const quantity = useCart()?.items.find(l => l.dish_id === dish.id)?.quantity ?? 0;
  const { add, set, busy } = useOrdering();
  const cls = small ? ' sm' : '';
  const root = useRef<HTMLSpanElement>(null), used = useRef(false), some = quantity > 0;
  // The pressed button is replaced by another control, so keyboard focus moves on to that one.
  useEffect(() => { if (!used.current) return; used.current = false; if (document.activeElement === document.body) root.current?.querySelector<HTMLElement>('button:last-of-type')?.focus({ preventScroll: true }); }, [some]);
  if (!quantity) return <span className="qty" ref={root}><button className={'add' + cls} aria-busy={busy} onClick={() => { used.current = true; add(dish); }} aria-label={`Add ${dish.name}, ${inr(dish.price)}`}><Icon name="plus" size={16} />Add</button></span>;
  return <span className="qty" ref={root}><div className={'stepper' + cls} role="group" aria-label={`Quantity of ${dish.name}`}>
    <button onClick={() => { used.current = quantity === 1; set(dish.id, quantity - 1, dish.name); }} aria-label={quantity === 1 ? `Remove ${dish.name}` : `One fewer ${dish.name}`}><Icon name={quantity === 1 ? 'trash' : 'minus'} size={18} /></button>
    <b aria-live="polite"><span key={quantity}>{quantity}</span></b>
    <button onClick={() => set(dish.id, quantity + 1, dish.name)} aria-label={`One more ${dish.name}`}><Icon name="plus" size={18} /></button></div></span>;
}

export const Minutes = ({ of }: { of?: number }) => of === undefined ? null : <span className="mins"><Icon name="clock" size={16} />{of} min</span>;
export const Lists = ({ dish }: { dish: Pick<Dish, 'allergens'> }) => <p className="lists">{dish.allergens.length ? <><Icon name="alert" size={16} />Lists {listed(dish.allergens)}</> : 'No allergens listed'}</p>;
export const Tags = ({ of }: { of?: string[] }) => of?.length ? <span className="tags">{of.map(t => <em key={t}><Icon name={t === 'Fastest' ? 'clock' : t === 'Highest rated' ? 'star' : 'rupee'} size={14} />{t}</em>)}</span> : null;

/** One tap adds a dish that has one version. With several, the person chooses first. Nothing is added by pointing at it. */
function QuickAdd({ food }: { food: Food }) {
  const ui = useUi();
  const some = useCart()?.items.reduce((n, l) => slug(l.name) === food.slug ? n + l.quantity : n, 0) ?? 0;
  if (food.versions === 1) return <span className={'qa' + (some ? ' has' : '')}><Stepper dish={food.best} /></span>;
  return <span className={'qa' + (some ? ' has' : '')}><button className="add" aria-haspopup="dialog" aria-label={`${some ? `${some} added, ` : 'Add '}${food.name}, choose from ${food.versions} versions`} onClick={() => ui.show(<Picker food={food} />)}>
    {some ? <><Icon name="check" size={16} /><span key={some}>{some} added</span></> : <><Icon name="plus" size={16} />Add</>}</button></span>;
}
/** The dish named here is the best match. Its price, time and rating belong together. */
export const FoodCard = ({ food }: { food: Food }) => <article className="card">
  <div className="ph"><Link to={dishLink(food.best)} tabIndex={-1} aria-hidden="true"><Photo name={food.name} sizes="(max-width: 600px) 50vw, 320px" /></Link><QuickAdd food={food} /></div>
  <div className="cb"><h3><Link to={dishLink(food.best)}>{food.name}</Link></h3><p className="from">{food.best.restaurant}</p>
    <p className="facts"><b>{inr(food.best.price)}</b><Minutes of={food.best.minutes} /><Rating of={food.best.rating} what="Dish rated" /></p>
    <p className="more"><DietMark type={food.best.veg_type} />{food.versions === 1 ? 'One version' : `${food.versions} versions from ${inr(food.from)}`}</p></div></article>;

const Choice = ({ dish, tags, best }: { dish: Dish, tags?: string[], best?: boolean }) => <li><div><p className="cv"><Link to={dishLink(dish)}>{label(dish)}</Link>{best && <em className="best">Best match</em>}<Tags of={tags} /></p>
  <p className="facts"><b>{inr(dish.price)}</b><Minutes of={dish.minutes} /><Rating of={dish.rating} what="Dish rated" /><Heat level={dish.spice} /></p></div><Stepper dish={dish} small /></li>;
function Picker({ food }: { food: Food }) {
  const ui = useUi();
  const cart = useCart();
  const home = cart?.items[0]?.restaurant_id;
  const { data, error } = useQuery({ queryKey: ['food', food.slug, food.best.id], queryFn: () => getFood(food.slug, food.best.id) });
  const [all, setAll] = useState(false);
  const items = data?.items ?? [], won = wins(items);
  const rank = (d: Dish) => d.restaurant_id === home ? 0 : d.id === food.best.id ? 1 : 2;
  const sorted = [...items].sort((a, b) => rank(a) - rank(b));
  // The best match and every winner are in the short list, so nothing better hides behind the button.
  const keep = all || sorted.length <= 6 ? sorted : sorted.filter((d, i) => i < 3 || won.has(d.id) && won.get(d.id)!.some(t => [...items].find(x => won.get(x.id)?.includes(t)) === d));
  const kitchens = [...new Set(keep.map(d => d.restaurant_id))].map(id => keep.filter(d => d.restaurant_id === id));
  return <Dialog title={`Choose your ${food.name}`} onClose={ui.close}>{error ? <p>We could not read the versions. Close this and try again.</p> : !data ? <Loading what="Reading versions" /> : <>
    <p className="soft">Portion sizes are not listed, so versions may differ in size.</p>
    {kitchens.map(list => <section className="pk" key={list[0]!.restaurant_id}><h3><Mark cuisine={list[0]!.cuisine ?? ''} size={32} />{list[0]!.restaurant}<Rating of={list[0]!.restaurant_rating} what="Kitchen rated" /></h3>
      {home && <p className="soft small">{list[0]!.restaurant_id === home ? 'Your order is from this kitchen.' : 'Choosing this would start a new order.'}</p>}<ul>{list.map(d => <Choice key={d.id} dish={d} best={d.id === food.best.id} tags={won.get(d.id)} />)}</ul></section>)}
    {keep.length < items.length && <button className="btn line wide" onClick={() => setAll(true)}>Show all {items.length} versions</button>}
    <button className="btn deep wide" onClick={ui.close}>Done</button></>}</Dialog>;
}

export const DishRow = ({ dish, children, more }: { dish: Dish, children?: ReactNode, more?: ReactNode }) => <article className="row">
  <Link to={dishLink(dish)} tabIndex={-1} aria-hidden="true"><Photo name={dish.name} sizes="96px" /></Link>
  <div><h3><Link to={dishLink(dish)}>{dish.name}</Link></h3><p className="soft">{dish.restaurant}</p>
    <p className="facts"><DietMark type={dish.veg_type} /><b>{inr(dish.price)}</b><Minutes of={dish.minutes} /><Rating of={dish.rating} what="Dish rated" />{children}</p><Lists dish={dish} /></div>
  <Stepper dish={dish} small />{more}</article>;

/** Only what answers the request, from the same facts the server checked. The parts open on request. */
export function Why({ dish, asked, group, open }: { dish: Dish, asked?: Asked, group?: Dish[], open?: boolean }) {
  const { data } = useLimits();
  const list = reasons(dish, data, asked, group);
  if (!list.length) return null;
  const all = <ul className="why">{list.map(r => <li key={r.what}><Icon name={r.icon} size={18} /><b>{r.what}</b>{r.why && <span>{r.why}</span>}</li>)}</ul>;
  return open ? all : <details className="wm"><summary><b>Why this fits</b><span>{list.slice(0, 3).map(r => r.short).join(', ')}</span></summary>{all}</details>;
}

/** Kitchens or dishes side by side. Each line of a card sits level with the same line of the others. */
export function Versus({ dishes, same, plain }: { dishes: Dish[], same?: boolean, plain?: boolean }) {
  const won = wins(dishes), said = plain ? undefined : tradeoff(dishes);
  const least = Math.min(...dishes.map(d => d.price)), soonest = Math.min(...dishes.map(d => d.minutes ?? Infinity));
  const who = (d: Dish) => same ? d.restaurant : d.name;
  return <div className="versus">{said && <p className="verdict"><b>{sentence(said.gains)}</b> <span>with {who(said.pick)} instead of {who(said.rival)}.{said.costs.length > 0 && ` You would ${said.costs.join(' and ')}.`}</span></p>}
    <div className="vs" role="list">{dishes.map(d => { const tags = won.get(d.id) ?? [], best = (t: string) => tags.includes(t) ? ' win' : ''; return <article key={d.id} role="listitem" className={said?.pick === d ? 'top' : ''}>
      <header>{same ? <Mark cuisine={d.cuisine ?? ''} size={44} /> : <Photo name={d.name} sizes="120px" />}<h3><Link to={dishLink(d)}>{who(d)}</Link></h3><p className="soft">{same ? label(d) : d.restaurant}</p></header>
      <div className="tr0"><Tags of={tags} /></div>
      <p className={'vp' + best('Lowest price')}><b>{inr(d.price)}</b>{d.price > least && <small>{inr(+(d.price - least).toFixed(2))} more</small>}</p>
      <p className={'vt' + best('Fastest')}><Icon name="clock" size={18} /><b>{d.minutes === undefined ? 'Not known' : `${d.minutes} min`}</b>{d.minutes !== undefined && d.minutes > soonest && <small>{d.minutes - soonest} min later</small>}</p>
      <p className={'vr' + best('Highest rated')}><Rating of={d.rating} what="Dish rated" /><small>dish</small><Rating of={d.restaurant_rating} what="Kitchen rated" /><small>kitchen</small></p>
      <p className="vh"><DietMark type={d.veg_type} /><Heat level={d.spice} /></p><Lists dish={d} /><Stepper dish={d} /></article>; })}</div></div>;
}
/** The best version of a food at each kitchen, so a comparison never sets a kitchen against itself. */
export function perKitchen(items: Dish[], most: number) {
  const out: Dish[] = [];
  for (const d of [...items].sort((a, b) => a.price - b.price || (b.rating ?? 0) - (a.rating ?? 0))) if (!out.some(x => x.restaurant_id === d.restaurant_id)) out.push(d);
  return out.slice(0, most);
}
