import { keepPreviousData, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, ApiError, getFood, getFoods, getKitchens, getMenu, offline, type Dish, type MealPlan, type Profile } from './api.ts';
import { AmountField } from './amount.tsx';
import { Lists, Minutes } from './food.tsx';
import { label } from './logic.ts';
import { Sure } from './planning.tsx';
import { Sign } from './sign.tsx';
import { useCart, useOrdering } from './state.tsx';
import { Dialog, DietMark, Failed, Heat, Icon, Loading, Photo, Rating, Roll, useUi } from './ui.tsx';
import { CATEGORIES, foodName, inr, plural, version } from './words.ts';

// A meal of a person's own choice in the Meal Planner: any dish of any open kitchen, how many of each, and what all of it may cost. The
// suggestions beside it are one way to begin and never the only one. What is chosen here is only a list on this device. The server checks
// the diet, the allergens, the prices and the budget when it goes into the order or becomes a plan, and nothing is ordered without a review.

type Item = { dish_id: string, quantity: number, expected_price: number };
type Whole = { restaurant_id: string, restaurant: string, items: Item[] };
/** The way of a whole meal into the order, or for several kitchens into a plan. The same for a suggestion and for a meal of one's own. */
export function Take({ parts, total, limit, own, saved, people, blocked }: { parts: Whole[], total: number, /** What the meal may cost. */ limit: number, /** That is only the limit of the profile, so the order needs none of its own. */ saved: boolean, people: number, /** It was put together by the person, who may come back to it. */ own?: boolean, blocked?: boolean }) {
  const cart = useCart(), ui = useUi(), go = useNavigate(), q = useQueryClient(), { meal, busy } = useOrdering(), [making, setMaking] = useState(false), [added, setAdded] = useState(false);
  const several = parts.length > 1, one = parts[0]!, there = !!cart?.items.length, away = there && cart.items[0]!.restaurant_id !== one.restaurant_id;
  /** Food of the same kitchen that waits in the order. The amount of this meal is the limit of the whole order. */ const crowded = !several && !away && there && cart.total + total > limit + 1e-9;
  const put = async (operation: 'add_meal' | 'replace_with_meal') => { if (cart && await meal({ operation, restaurant_id: one.restaurant_id, items: one.items, expected_version: cart.version, ...(saved ? {} : { cap: { mode: 'up_to', amount: limit } }) }, 'The meal is in your order.')) setAdded(true); };
  const make = async () => {
    setMaking(true);
    try {
      const { plan } = await api<{ plan: MealPlan }>('plans', { people, budget: limit, parts: parts.map(m => ({ restaurant_id: m.restaurant_id, items: m.items })) });
      q.setQueryData(['plan', plan.id], plan);
      void q.invalidateQueries({ queryKey: ['plans'] });
      await go('/plans/' + plan.id);
    } catch (e) { ui.warn(offline(e) ? 'We could not reach the server. Try again.' : (e as ApiError).body.error ?? 'This plan could not be opened. Look again.'); setMaking(false); }
  };
  const replace = () => void put('replace_with_meal');
  const press = () => away ? ui.show(<Sure title="Your order is from another kitchen" yes="Replace my order" no="Keep it" onYes={replace}><p>It holds food from {cart.items[0]!.restaurant_name}. One order comes from one kitchen, so this meal would take its place.</p></Sure>)
    : crowded ? ui.show(<Sure title={`Together that is more than ${inr(limit)}`} yes="Replace my order" no="Keep it" onYes={replace}><p>Your order already holds {inr(cart!.total)} of food from {one.restaurant}. With this meal it would cost {inr(cart!.total + total)}, {inr(+(cart!.total + total - limit).toFixed(2))} over the {inr(limit)} for this meal.</p></Sure>)
    : own && there ? ui.show(<Sure title="Your order already has food" yes="Replace it with this meal" no="Add this meal to it" onYes={replace} onNo={() => void put('add_meal')}><p>It holds {plural(cart.items.reduce((n, l) => n + l.quantity, 0), 'dish', 'dishes')} from {one.restaurant} for {inr(cart.total)}. Together with this meal it would cost {inr(cart.total + total)}.</p></Sure>)
    : void put('add_meal');
  return several ? <><button className="btn go wide" disabled={making || blocked} onClick={() => void make()}>Review and order, {inr(total)}</button><p className="soft small">You check each kitchen and approve each order by itself. Your cart stays as it is.</p></>
    : added && there ? <div className="two"><Link className="btn go" to="/checkout">Review and check out</Link><Link className="btn line" to={'/restaurant/' + one.restaurant_id}>Add more from {one.restaurant}</Link></div>
    : <><button className="btn go wide" disabled={busy || !cart || blocked} onClick={press}>Add to my order, {inr(total)}</button>
      {!blocked && <Link className="btn line wide" to={`/group/new?kitchen=${one.restaurant_id}&meal=${one.items.map(i => `${i.dish_id}*${i.quantity}`).join(',')}&limit=${limit}`}>Order it with friends</Link>}</>;
}

/** The most one plan can hold, as the server counts. */
const KITCHENS = 4, DISHES = 8, PORTIONS = 99, SHOWN = 12;
export type Own = ReturnType<typeof useOwn>;
type Chosen = { dish: Dish, quantity: number };
type Kept = { people?: number, budget?: number, lines: Chosen[] };
/** What a person is putting together, kept for this visit, this account and this city. */
export function useOwn(user: string | undefined, city: string | undefined) {
  const key = user && city ? `nivaala.own.${user}.${city}` : undefined, read = (): Kept => { try { const kept = JSON.parse(sessionStorage.getItem(key!) ?? 'null') as Kept | null; return kept && Array.isArray(kept.lines) ? kept : { lines: [] }; } catch { return { lines: [] }; } };
  const [now, setNow] = useState<{ key?: string, kept: Kept }>({ kept: { lines: [] } });
  if (key && now.key !== key) setNow({ key, kept: read() });
  const kept = now.key === key ? now.kept : { lines: [] }, save = (next: Kept) => { setNow({ key, kept: next }); try { if (key) sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* private windows may refuse */ } };
  const set = (dish: Dish, quantity: number) => save({ ...kept, lines: !quantity ? kept.lines.filter(l => l.dish.id !== dish.id) : kept.lines.some(l => l.dish.id === dish.id) ? kept.lines.map(l => l.dish.id === dish.id ? { dish, quantity } : l) : [...kept.lines, { dish, quantity }] });
  return { ...kept, set, count: kept.lines.reduce((n, l) => n + l.quantity, 0), clear: () => save({ ...kept, lines: [] }), put: (next: Partial<Kept>) => save({ ...kept, ...next }) };
}

type Can = { own: Own, /** Why one more of this cannot be added, or nothing. */ stop: (d: Dish) => string | undefined };
function Count({ dish, own, stop }: { dish: Dish } & Can) {
  const n = own.lines.find(l => l.dish.id === dish.id)?.quantity ?? 0, no = stop(dish);
  return <span className="qty">{n ? <div className="stepper sm" role="group" aria-label={`Quantity of ${dish.name}`}><button onClick={() => own.set(dish, n - 1)} aria-label={n === 1 ? `Remove ${dish.name}` : `One fewer ${dish.name}`}><Icon name={n === 1 ? 'trash' : 'minus'} size={18} /></button><b aria-live="polite"><Roll>{n}</Roll></b><button disabled={!!no} title={no} onClick={() => own.set(dish, n + 1)} aria-label={`One more ${dish.name}`}><Icon name="plus" size={18} /></button></div>
    : <button className="add sm" disabled={!!no} onClick={() => own.set(dish, 1)} aria-label={`Add ${dish.name} from ${dish.restaurant}, ${inr(dish.price)}`}><Icon name="plus" size={16} />Add</button>}</span>;
}
/** Every version of one dish, at every open kitchen. The choice closes the dialog, because what is left to spend is counted anew after it. */
function Versions({ name, slug, city, own, stop }: { name: string, slug: string, city: string } & Can) {
  const ui = useUi(), { data, error, refetch } = useQuery({ queryKey: ['food', slug, 'versions'], queryFn: () => getFood(slug) });
  return <Dialog wide title={`${name} in ${city}`} onClose={ui.close}>{error ? <Failed retry={refetch} /> : !data ? <Loading what="Reading versions" /> : <><p className="soft">{plural(data.items.length, 'version')} that fit what you eat. Choose one, and it goes into your meal.</p>
    <ul className="pmore">{data.items.map(d => { const no = stop(d); return <li key={d.id}><Photo name={d.name} sizes="64px" /><div><b>{label(d)}</b><span className="soft">{d.restaurant}</span><p className="facts"><b>{inr(d.price)}</b><Minutes of={d.minutes} /><Rating of={d.rating} what="Dish rated" /></p>{no && <p className="no small">{no}</p>}</div>
      <button className="add sm" disabled={!!no} aria-label={`Add ${d.name} from ${d.restaurant}, ${inr(d.price)}`} onClick={() => { own.set(d, (own.lines.find(l => l.dish.id === d.id)?.quantity ?? 0) + 1); ui.close(); ui.say(`${d.name} from ${d.restaurant} is in your meal.`); }}><Icon name="plus" size={16} />Add</button></li>; })}</ul></>}</Dialog>;
}

/** Choose the dishes, see what they come to, and take the meal along. */
export function OwnMeal({ own, profile, onSuggest }: { own: Own, profile: Profile, /** Complete meals that hold these foods. */ onSuggest: (foods: string[], people: number, budget: number) => void }) {
  const ui = useUi(), [typed, setTyped] = useState(''), [kitchen, setKitchen] = useState(''), [kind, setKind] = useState(''), [now, setNow] = useState(false), [all, setAll] = useState(false), typing = useDeferredValue(typed.trim()), words = typing.length > 1 ? typing : '';
  const people = own.people ?? 2, budget = Math.min(own.budget ?? Math.min(profile.budget, 300 * people), profile.budget);
  const { data: places } = useQuery({ queryKey: ['food', 'kitchens', 'own'], queryFn: () => getKitchens({ mode: 'highest_rated' }) }), open = places?.kitchens.filter(k => k.is_open) ?? [];
  // All kitchens: each food once, as its best match. One kitchen: everything on its menu.
  const found = useQuery({ queryKey: ['food', 'own', kitchen, kind, words], placeholderData: keepPreviousData, queryFn: async (): Promise<{ dish: Dish, slug?: string, versions?: number, from?: number }[]> => {
    const only = { ...(kind ? { category: kind } : {}), limit: 50 };
    if (kitchen) return (await getMenu(kitchen, { ...only, ...(words ? { dish: words } : {}) })).dishes.map(dish => ({ dish }));
    return (await getFoods({ ...only, ...(words ? { query: words } : {}) })).foods.map(f => ({ dish: f.best, slug: f.slug, versions: f.versions, from: f.from }));
  } });
  // Prices and menus of today, also for what was chosen a while ago.
  const ids = [...new Set(own.lines.map(l => l.dish.restaurant_id))], menus = useQueries({ queries: ids.map(id => ({ queryKey: ['food', 'menu', id], queryFn: () => getMenu(id) })) });
  const parts = ids.map((id, i) => { const menu = menus[i]?.data, lines = own.lines.filter(l => l.dish.restaurant_id === id).map(l => { const live = menu?.dishes.find(d => d.id === l.dish.id), price = live?.price ?? l.dish.price; return { ...l, dish: { ...l.dish, ...live, price }, was: price === l.dish.price ? undefined : l.dish.price, gone: !!menu && (!live || !menu.restaurant.is_open), cost: +(price * l.quantity).toFixed(2) }; });
    return { id, name: lines[0]!.dish.restaurant, lines, total: +lines.reduce((n, l) => n + l.cost, 0).toFixed(2), minutes: Math.max(...lines.map(l => l.dish.minutes ?? 0)) }; });
  const total = +parts.reduce((n, p) => n + p.total, 0).toFixed(2), left = +(budget - total).toFixed(2), gone = parts.flatMap(p => p.lines.filter(l => l.gone));
  const stop = (d: Dish) => {
    const mine = own.lines.filter(l => l.dish.restaurant_id === d.restaurant_id), have = mine.find(l => l.dish.id === d.id);
    return d.price > left + 1e-9 ? `${inr(+(d.price - Math.max(0, left)).toFixed(2))} over what is left` : !mine.length && ids.length >= KITCHENS ? `One meal comes from at most ${KITCHENS} kitchens` : !have && mine.length >= DISHES ? `At most ${DISHES} different dishes from one kitchen` : have && have.quantity >= PORTIONS ? `At most ${PORTIONS} of a dish` : undefined;
  };
  const can = { own, stop }, list = found.data ?? [], affordable = list.filter(f => !stop(f.dish)).length, fits = now ? list.filter(f => !stop(f.dish) || own.lines.some(l => l.dish.id === f.dish.id)) : list, shown = all ? fits : fits.slice(0, SHOWN);
  const foods = [...new Set(own.lines.map(l => foodName(l.dish.name)))], reset = () => { setTyped(''); setKind(''); setKitchen(''); setNow(false); };
  return <div className="gcols own"><div className="gmain">
      <section className="ownset" aria-label="People and budget" onInput={e => { const t = e.target as HTMLInputElement, n = Number(t.value); if (!t.value.trim() || !Number.isFinite(n)) return; if (t.name === 'people' && Number.isInteger(n) && n >= 1 && n <= 20) own.put({ people: n, budget }); if (t.name === 'budget' && n >= 1 && n <= profile.budget) own.put({ people, budget: n }); }}>
        <label className="fl">People<input name="people" type="number" inputMode="numeric" min="1" max="20" defaultValue={people} /></label>
        <AmountField label="Budget for this meal" value={budget} max={profile.budget} tooMuch={`${inr(profile.budget)} is the order limit in your profile. Change it there if you want more.`} /></section>
      <section aria-labelledby="hown"><h2 id="hown">Choose your dishes</h2><p className="soft">From one kitchen or several in {profile.city}. Only food that fits your diet and allergens is shown.</p>
        <form role="search" className="ownbar" onSubmit={e => e.preventDefault()}><label className="msearch"><span className="sr">Search dishes for your meal</span><Icon name="search" size={18} /><input type="search" maxLength={60} value={typed} placeholder="Search dishes" onChange={e => { setTyped(e.target.value); setAll(false); }} /></label>
          <label className="ksort"><span className="sr">Kitchen</span><select value={kitchen} onChange={e => { setKitchen(e.target.value); setAll(false); }}><option value="">All open kitchens</option>{ids.length > 0 && <optgroup label="In your meal">{parts.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}<optgroup label={'Open in ' + profile.city}>{open.filter(k => !ids.includes(k.id)).map(k => <option key={k.id} value={k.id}>{k.name}, {k.cuisine}</option>)}</optgroup></select></label></form>
        <div className="opts gparts" role="group" aria-label="Kind of food">{(affordable > 0 && affordable < list.length || now) && <label><input type="checkbox" checked={now} onChange={() => setNow(!now)} /><span>Affordable now<small aria-hidden="true">{affordable}</small></span></label>}{CATEGORIES.map(c => <label key={c}><input type="checkbox" checked={kind === c} onChange={() => { setKind(kind === c ? '' : c); setAll(false); }} /><span>{c}</span></label>)}</div>
        {found.error && !found.data ? <Failed retry={found.refetch} /> : !found.data ? <Loading what="Reading the menus" /> : <><p className="soft small" role="status">{fits.length ? `${plural(fits.length, 'dish', 'dishes')}${kitchen ? ` at ${parts.find(p => p.id === kitchen)?.name ?? open.find(k => k.id === kitchen)?.name ?? 'this kitchen'}` : ''}` : 'Nothing here fits that.'}</p>
          <div className={'gmenu' + (found.isPlaceholderData ? ' old' : '')}>{shown.map(({ dish: d, slug, versions = 1, from }) => { const no = stop(d), mine = own.lines.some(l => l.dish.id === d.id), others = slug ? own.lines.filter(l => l.dish.id !== d.id && foodName(l.dish.name) === foodName(d.name)) : []; return <article key={d.id}><Photo name={d.name} sizes="96px" />
            <div><h3>{slug ? foodName(d.name) : d.name}</h3><p className="soft">{slug && version(d.name) ? `${version(d.name)}, ` : ''}{d.restaurant}</p><p className="facts"><DietMark type={d.veg_type} /><b>{inr(d.price)}</b><Minutes of={d.minutes} /><Rating of={d.rating} what="Dish rated" /><Heat level={d.spice} /></p><Lists dish={d} />{!mine && no && <p className="no small">{no}</p>}{others.length > 0 && <p className="soft small">Also in your meal: {others.map(l => `${l.quantity} × ${version(l.dish.name) ?? 'regular listing'} from ${l.dish.restaurant}`).join(', ')}</p>}
              {slug && versions > 1 && <button className="link" onClick={() => ui.show(<Versions name={foodName(d.name)} slug={slug} city={profile.city} {...can} />)}>All {versions} versions, from {inr(from!)}<span className="sr">: {foodName(d.name)}</span></button>}</div><Count dish={d} {...can} /></article>; })}</div>
          {!fits.length && <button className="btn line" onClick={reset}>Show every dish</button>}{fits.length > shown.length && <button className="btn line" onClick={() => setAll(true)}>Show all {fits.length}</button>}</>}</section></div>
    <aside className="gside" aria-label="My meal" id="mymeal" tabIndex={-1}><section className="rcpt"><h2>My meal</h2>
      <div className="budget"><p><span>Budget: {inr(budget)}</span><b className={left < 0 ? 'no' : ''}>{left < 0 ? `${inr(-left)} over` : `${inr(left)} left`}</b></p><div className="track" role="img" aria-label={`${inr(total)} used, up to ${inr(budget)} allowed`}><i style={{ width: Math.min(100, total / budget * 100) + '%' }} className={left < 0 ? 'over' : ''} /></div></div>
      {!own.lines.length ? <p className="soft">Nothing chosen yet. Add the dishes you want, from any kitchen, or begin with a suggested meal and customize it.</p> : <>{parts.map(p => <section key={p.id} className="ownk" aria-label={p.name}><header><Sign id={p.id} name={p.name} size={32} /><div><h3>{p.name}</h3>{p.minutes > 0 && <p className="soft small">About {p.minutes} min</p>}</div>{parts.length > 1 && <b>{inr(p.total)}</b>}</header>
          <ul>{p.lines.map(l => <li key={l.dish.id}><div><b>{l.dish.name}</b><span className="soft">{inr(l.dish.price)} each{l.was !== undefined && `, was ${inr(l.was)}`}</span>{l.gone && <span className="no">Cannot be had now. Remove it.</span>}</div><Count dish={l.dish} {...can} /><b className="lp"><Roll>{inr(l.cost)}</Roll></b></li>)}</ul><button className="link" onClick={() => { reset(); setKitchen(p.id); document.getElementById('hown')?.scrollIntoView({ block: 'center' }); }}>More from {p.name}</button></section>)}
        <p className="sum"><span>{parts.length > 1 ? 'Combined total' : 'Order total'}</span><b><Roll>{inr(total)}</Roll></b></p></>}
      {own.lines.length > 0 && <>{parts.length > 1 && <p className="soft small">{plural(parts.length, 'kitchen')}, so {parts.length} separate orders and deliveries.</p>}
        {gone.length > 0 ? <p className="alert">{gone.map(l => l.dish.name).join(' and ')} {gone.length === 1 ? 'is' : 'are'} not on the menu for you now. Remove {gone.length === 1 ? 'it' : 'them'} to go on.</p> : left < 0 && <p className="alert">This is {inr(-left)} over your budget for this meal. Take something out, or raise the budget.</p>}
        <Take key={JSON.stringify([parts.map(p => p.lines.map(l => [l.dish.id, l.quantity, l.dish.price])), budget])} own parts={parts.map(p => ({ restaurant_id: p.id, restaurant: p.name, items: p.lines.map(l => ({ dish_id: l.dish.id, quantity: l.quantity, expected_price: l.dish.price })) }))} total={total} limit={budget} saved={budget >= profile.budget} people={people} blocked={left < 0 || gone.length > 0} />
        {foods.length < 3 && <button className="link" onClick={() => onSuggest(foods, people, budget)}>Suggest complete meals with {foods.join(' and ')}</button>}<button className="link" onClick={own.clear}>Start again</button></>}</section></aside>
    {own.lines.length > 0 && <div className="gbar"><button onClick={() => { const at = document.getElementById('mymeal'); at?.scrollIntoView({ block: 'start' }); at?.focus({ preventScroll: true }); }}><span><b><Roll>{inr(total)}</Roll></b> of {inr(budget)}, {plural(own.count, 'dish', 'dishes')}</span><span>My meal</span></button></div>}</div>;
}
