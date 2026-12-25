import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { getFood, type Dish, type Food, type Reply } from './api.ts';
import { deltas, label, reasons, tradeoff, unlike, wins, best as marks, type Asked } from './logic.ts';
import { By, Sign } from './sign.tsx';
import { useCart, useLimits, useOrdering } from './state.tsx';
import { Dialog, DietMark, Heat, Icon, Loading, Photo, Rating, Roll, useMarker, useUi } from './ui.tsx';
import { capital, dishLink, foodName, inr, listed, plural, slug } from './words.ts';

/** The amount a list was found under. Adding from that list makes it the limit of the order, as telling Genie to add it does. */
export const Under = createContext<Reply['looking']>(undefined);
export function Stepper({ dish, small }: { dish: Pick<Dish, 'id' | 'name' | 'price' | 'restaurant'> & { restaurant_id?: string }, small?: boolean }) {
  const cart = useCart(), quantity = cart?.items.find(l => l.dish_id === dish.id)?.quantity ?? 0;
  const { add, set, busy } = useOrdering(), under = useContext(Under);
  const cls = small ? ' sm' : '';
  const root = useRef<HTMLSpanElement>(null), used = useRef(false), some = quantity > 0;
  // The pressed button is replaced by another control, so keyboard focus moves on to that one.
  useEffect(() => { if (!used.current) return; used.current = false; if (document.activeElement === document.body) root.current?.querySelector<HTMLElement>('button:last-of-type')?.focus({ preventScroll: true }); }, [some]);
  // Friends chose this. It changes on the group's page and nowhere else.
  if (quantity && cart?.group) return <span className="qty fixed">{quantity} for the group</span>;
  if (!quantity) return <span className="qty" ref={root}><button className={'add' + cls} aria-busy={busy} onClick={() => { used.current = true; void add(dish, under); }} aria-label={`Add ${dish.name}, ${inr(dish.price)}`}><Icon name="plus" size={16} />Add</button></span>;
  return <span className="qty" ref={root}><div className={'stepper' + cls} role="group" aria-label={`Quantity of ${dish.name}`}>
    <button onClick={() => { used.current = quantity === 1; set(dish.id, quantity - 1, dish.name); }} aria-label={quantity === 1 ? `Remove ${dish.name}` : `One fewer ${dish.name}`}><Icon name={quantity === 1 ? 'trash' : 'minus'} size={18} /></button>
    <b aria-live="polite"><Roll>{quantity}</Roll></b>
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
  <div className="cb"><h3><DietMark type={food.best.veg_type} /><Link to={dishLink(food.best)}>{food.name}</Link></h3>
    <p className="facts"><b>{inr(food.best.price)}</b><Minutes of={food.best.minutes} /><Rating of={food.best.rating} what="Dish rated" /></p>
    <By id={food.best.restaurant_id} name={food.best.restaurant} />
    <p className="more">{food.versions === 1 ? 'One version' : `${food.versions} versions${food.kitchens > 1 ? ` in ${food.kitchens} kitchens` : ''}, from ${inr(food.from)}`}</p></div></article>;

export type Order = 'match' | 'price' | 'time' | 'rating';
const by: Record<Order, (a: Dish, b: Dish) => number> = { match: () => 0, price: (a, b) => a.price - b.price, time: (a, b) => (a.minutes ?? 999) - (b.minutes ?? 999), rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) };
/** Kitchens in the order of their best version, each with its versions in the same order. */
export function byKitchen(items: Dish[], order: Order, first?: (d: Dish) => number) {
  const out = new Map<string, Dish[]>();
  for (const d of [...items].sort((a, b) => (first ? first(a) - first(b) : 0) || by[order](a, b))) out.set(d.restaurant_id, [...out.get(d.restaurant_id) ?? [], d]);
  return [...out.values()];
}
export function SortBy({ value, onChange }: { value: Order, onChange: (o: Order) => void }) {
  const row = useMarker<HTMLDivElement>('[aria-pressed=true]');
  return <div className="seg sort" role="group" aria-label="Sort versions" ref={row}>{([['match', 'Best match'], ['price', 'Price'], ['time', 'Time'], ['rating', 'Rating']] as const).map(([k, n]) => <button key={k} aria-pressed={value === k} onClick={() => onChange(k)}>{n}</button>)}</div>;
}
/** One version of a dish. The price stands beside the button that spends it. */
export const Version = ({ dish, tags, best, current, apart, allergens }: { dish: Dish, tags?: string[], best?: boolean, current?: boolean, apart?: string, allergens?: boolean }) => <li className={current ? 'cur' : ''}><div><p className="cv"><Link to={dishLink(dish)} aria-current={current ? 'true' : undefined}>{label(dish)}</Link>{best && <em className="best">Best match</em>}<Tags of={tags?.slice(0, best ? 1 : 2)} /></p>
  <p className="facts"><Minutes of={dish.minutes} /><Rating of={dish.rating} what="Dish rated" /><Heat level={dish.spice} /></p>{apart && <p className="apart">{apart}</p>}{allergens && <Lists dish={dish} />}</div><b className="vpr">{inr(dish.price)}</b><Stepper dish={dish} small /></li>;
/** Everything one kitchen makes of a dish, on its own ground, so it is clear where the next kitchen begins. */
export function KitchenGroup({ list, won, best, current, note, onLeave }: { list: Dish[], won: Map<string, string[]>, best?: string, current?: string, note?: ReactNode, onLeave?: () => void }) {
  const k = list[0]!, apart = unlike(list), alike = list.every(d => d.allergens.join() === k.allergens.join());
  return <section className={'kv' + (note ? ' noted' : '')} aria-label={k.restaurant}><header><Sign id={k.restaurant_id} name={k.restaurant} size={52} /><h3><Link to={'/restaurant/' + k.restaurant_id} onClick={onLeave}>{k.restaurant}</Link></h3>
    <p className="facts"><Rating of={k.restaurant_rating} what="Kitchen rated" /><span>{k.cuisine}</span>{k.travel !== undefined && <span className="mins"><Icon name="scooter" size={17} />{k.travel} min away</span>}</p></header>
    {note && <p className="kn">{note}</p>}<ul onClick={e => { if ((e.target as HTMLElement).closest('a')) onLeave?.(); }}>{list.map(d => <Version key={d.id} dish={d} best={d.id === best} current={d.id === current} tags={won.get(d.id)} apart={apart.get(d.id)} allergens={!alike} />)}</ul>
    {alike && <div className="kf0"><DietMark type={k.veg_type} /><Lists dish={k} /></div>}</section>;
}

function Picker({ food }: { food: Food }) {
  const ui = useUi();
  const cart = useCart();
  // Where the order came from when the choice was opened. Adding a dish must not move the list under the pointer.
  const [home] = useState(cart?.items[0]?.restaurant_id);
  const now = cart?.items[0]?.restaurant_id;
  const { data, error } = useQuery({ queryKey: ['food', food.slug, food.best.id], queryFn: () => getFood(food.slug, food.best.id) });
  const [all, setAll] = useState(false);
  const [order, setOrder] = useState<Order>('match');
  const items = data?.items ?? [], won = marks(items);
  const rank = (d: Dish) => order !== 'match' ? 0 : d.restaurant_id === home ? 0 : d.id === food.best.id ? 1 : 2;
  const kitchens = byKitchen(items, order, rank);
  // Whole kitchens are left out, never single versions, so a group always shows all that kitchen makes. Every winner stays in sight.
  const keep = all || kitchens.length <= 3 ? kitchens : kitchens.filter((list, i) => i < 2 || list.some(d => won.get(d.id)?.length));
  const added = cart?.items.filter(l => slug(l.name) === food.slug).reduce((n, l) => n + l.quantity, 0) ?? 0;
  return <Dialog wide title={`Choose your ${food.name}`} onClose={ui.close} tools={!!data && items.length > 2 && <SortBy value={order} onChange={setOrder} />}>{error ? <p>We could not read the versions. Close this and try again.</p> : !data ? <Loading what="Reading versions" /> : <>
    <p className="soft">{plural(items.length, 'version')} from {plural(kitchens.length, 'kitchen')}. Portion sizes are not listed, so versions may differ in size.</p>
    <div className="pk" key={order}>{keep.map(list => <KitchenGroup key={list[0]!.restaurant_id} list={list} won={won} best={food.best.id} onLeave={ui.close} note={!now ? undefined : list[0]!.restaurant_id === now ? <><Icon name="bag" size={16} />Your order is from this kitchen</> : <>Choosing from here would start a new order. We ask first.</>} />)}</div>
    {keep.length < kitchens.length && <button className="btn line wide" onClick={() => setAll(true)}>Show {plural(kitchens.length - keep.length, 'more kitchen')}</button>}
    {added > 0 && cart && <div className="dfoot"><span><Icon name="check" size={20} /><b>{plural(added, food.name + ' is', food.name + ' are')} in your order</b></span><Link className="btn deep" to="/checkout" onClick={ui.close}>Check the order, {inr(cart.total)}</Link></div>}</>}</Dialog>;
}

export const DishRow = ({ dish, children, more }: { dish: Dish, children?: ReactNode, more?: ReactNode }) => <article className="row">
  <Link to={dishLink(dish)} tabIndex={-1} aria-hidden="true"><Photo name={dish.name} sizes="112px" /></Link>
  <div><h3><Link to={dishLink(dish)}>{dish.name}</Link></h3><By id={dish.restaurant_id} name={dish.restaurant} size={24} />
    <p className="facts"><DietMark type={dish.veg_type} /><b>{inr(dish.price)}</b><Minutes of={dish.minutes} /><Rating of={dish.rating} what="Dish rated" />{children}</p><Lists dish={dish} /></div>
  <Stepper dish={dish} small />{more}</article>;

/** Only what answers the request, from the same facts the server checked. The parts open on request. */
export function Why({ dish, asked, group, open, before }: { dish: Dish, asked?: Asked, group?: Dish[], open?: boolean, before?: Dish }) {
  const { data } = useLimits();
  const list = reasons(dish, data, asked, group, before);
  if (!list.length) return null;
  const all = <ul className="why">{list.map(r => <li key={r.what}><Icon name={r.icon} size={18} /><b>{r.what}</b>{r.why && <span>{r.why}</span>}</li>)}</ul>;
  return open ? all : <details className="wm"><summary><b>Why this fits</b><span className="ws">{list.slice(0, 3).map(r => <span key={r.what}><Icon name={r.icon} size={16} />{capital(r.short)}</span>)}</span></summary>{all}</details>;
}

/** What changes between two choices, as marks that can be read at a glance. */
export const Deltas = ({ of }: { of: { price: number, time: number, rated: number } }) => <ul className="deltas">{deltas(of).map(d => <li key={d.icon} className={d.good ? 'up' : 'down'}><Icon name={d.icon} size={17} />{d.text}</li>)}</ul>;
/** Kitchens or dishes side by side. Each line of a card sits level with the same line of the others. */
export function Versus({ dishes, same, plain, against }: { dishes: Dish[], same?: boolean, plain?: boolean, against?: Dish }) {
  const won = wins(dishes), said = plain ? undefined : tradeoff(dishes, against);
  const least = Math.min(...dishes.map(d => d.price)), soonest = Math.min(...dishes.map(d => d.minutes ?? Infinity));
  const who = (d: Dish) => same ? d.restaurant : d.name;
  return <div className="versus">{said && <div className="verdict"><p><b>{who(said.pick)}</b> <span>compared with {who(said.rival)}</span></p><Deltas of={said} /></div>}
    <div className="vs" role="list">{dishes.map(d => { const tags = won.get(d.id) ?? [], best = (t: string) => tags.includes(t) ? ' win' : ''; return <article key={d.id} role="listitem" className={said?.pick === d ? 'lead0' : ''}>
      <header>{same ? <Sign id={d.restaurant_id} name={d.restaurant} size={56} /> : <Photo name={d.name} sizes="240px" />}{same ? <div><h3><Link to={'/restaurant/' + d.restaurant_id}>{d.restaurant}</Link></h3><Rating of={d.restaurant_rating} what="Kitchen rated" /></div> : <div><h3><Link to={dishLink(d)}>{d.name}</Link></h3><By id={d.restaurant_id} name={d.restaurant} size={24} /></div>}</header>
      <div className="tr0"><Tags of={tags} /></div>
      <p className={'vp' + best('Lowest price')}><b>{inr(d.price)}</b>{d.price > least && <small>{inr(+(d.price - least).toFixed(2))} more</small>}</p>
      <dl><div className={'vt' + best('Fastest')}><dt>Estimated time</dt><dd><Icon name="clock" size={18} />{d.minutes === undefined ? 'Not known' : `${d.minutes} min`}</dd>{d.minutes !== undefined && d.minutes > soonest && <dd className="dif">{d.minutes - soonest} min later</dd>}</div>
        <div className={'vr' + best('Highest rated')}><dt>Dish rating</dt><dd><Rating of={d.rating} what="Dish rated" /></dd></div></dl>
      <div className="vh">{same && <Link className="ver" to={dishLink(d)}>{label(d)}<span className="sr"> version of {foodName(d.name)}</span></Link>}<DietMark type={d.veg_type} /><Heat level={d.spice} /><Lists dish={d} /></div><Stepper dish={d} /></article>; })}</div></div>;
}
/** The best version of a food at each kitchen, so a comparison never sets a kitchen against itself. */
export function perKitchen(items: Dish[], most: number) {
  const out: Dish[] = [];
  for (const d of [...items].sort((a, b) => a.price - b.price || (b.rating ?? 0) - (a.rating ?? 0))) if (!out.some(x => x.restaurant_id === d.restaurant_id)) out.push(d);
  return out.slice(0, most);
}
