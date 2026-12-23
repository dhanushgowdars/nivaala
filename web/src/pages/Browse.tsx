import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ApiError, getFood, getFoods, getKitchens, getMenu, type Dish } from '../api.ts';
import { Mark, wall, Window } from '../art.tsx';
import { DishRow, FoodCard, Minutes, perKitchen, Stepper, Tags, Versus, Why } from '../food.tsx';
import { LimitsDialog, LimitsLine } from '../limits.tsx';
import { best, better, label, sentence } from '../logic.ts';
import { useProfile } from '../state.tsx';
import { DietMark, Failed, Heat, Icon, Photo, Rating, Skeleton, useTitle, useUi, type IconName } from '../ui.tsx';
import { CUISINES, dishLink, foodName, inr, listed, plural, slug, SORTS } from '../words.ts';
import { useAskAnd } from './Genie.tsx';
import { KitchenCard } from './Home.tsx';

const filters: [string, string, IconName, [string, string][]][] = [
  ['Price', 'max_price', 'rupee', [['', 'Any price'], ['100', 'Up to ₹100'], ['150', 'Up to ₹150'], ['300', 'Up to ₹300']]],
  ['Time', 'max_eta_minutes', 'clock', [['', 'Any time'], ['25', 'Within 25 min'], ['30', 'Within 30 min'], ['45', 'Within 45 min']]],
  ['Spice', 'spice', 'chilli', [['', 'Any spice'], ['max_spice=2', 'Mild, 0 to 2'], ['min_spice=3', 'Spicy, 3 to 5']]],
  ['Kitchen rating', 'min_rating', 'star', [['', 'Any kitchen'], ['4', 'Kitchen 4.0+'], ['4.5', 'Kitchen 4.5+']]]];
const keys = ['max_price', 'max_eta_minutes', 'min_spice', 'max_spice', 'min_rating'];

export function Explore() {
  const [q, setQ] = useSearchParams();
  const { data: profile } = useProfile();
  const ask = useAskAnd();
  const kitchens = q.get('show') === 'kitchens', words = q.get('query') ?? '', mode = q.get('mode') ?? 'best_match', cuisine = q.get('cuisine') ?? '';
  const search = Object.fromEntries(['query', 'cuisine', 'mode', ...keys].flatMap(k => q.get(k) ? [[k, q.get(k)!]] : []));
  const foods = useQuery({ queryKey: ['food', 'all', search], queryFn: () => getFoods(search), enabled: !kitchens, placeholderData: keepPreviousData });
  // Kitchens are searched by the same filters. The words may name a dish they cook.
  const { query, ...rest } = search;
  const places = useQuery({ queryKey: ['food', 'kitchens', search], queryFn: () => getKitchens({ ...rest, ...(query ? { restaurant: query } : {}) }), enabled: kitchens, placeholderData: keepPreviousData });
  const shown = kitchens ? places : foods;
  const count = kitchens ? places.data?.kitchens.length : foods.data?.foods.length;
  const city = profile?.city ?? 'your city';
  const title = words ? `Results for “${words}”` : cuisine ? kitchens ? `${cuisine} kitchens` : cuisine : kitchens ? `Kitchens in ${city}` : `Dishes in ${city}`;
  useTitle(title);
  const change = (changes: Record<string, string>) => setQ(old => { for (const [k, v] of Object.entries(changes)) if (v) old.set(k, v); else old.delete(k); return old; }, { replace: true });
  const on = keys.filter(k => q.get(k)).length;
  const spice = ['max_spice', 'min_spice'].flatMap(k => q.get(k) ? [`${k}=${q.get(k)}`] : [])[0] ?? '';
  const status = !shown.data ? '\u00a0' : !count ? 'Nothing found' : kitchens ? `${plural(count ?? 0, 'kitchen')} open with food that fits` : `${plural(count ?? 0, 'dish', 'dishes')}, ${SORTS[mode]?.toLowerCase() ?? 'best match'} first`;
  return <><header className={'xh' + (cuisine ? ' lit' : '')} style={cuisine ? { '--wall': wall(cuisine) } as CSSProperties : undefined}><div><h1>{title}</h1><p role="status">{status}</p></div>{cuisine && <Window cuisine={cuisine} />}</header>
    <nav className="cuis" aria-label="Cuisines"><button aria-pressed={!cuisine} onClick={() => change({ cuisine: '' })}><span className="cm all"><Icon name="grid" size={24} /></span>All</button>{CUISINES.map(c => <button key={c} aria-pressed={cuisine === c} onClick={() => change({ cuisine: c })}><Mark cuisine={c} size={56} />{c}</button>)}</nav>
    <div className="ebar"><div className="seg" role="group" aria-label="Show"><button aria-pressed={!kitchens} onClick={() => change({ show: '' })}>Dishes</button><button aria-pressed={kitchens} onClick={() => change({ show: 'kitchens' })}>Kitchens</button></div>
      <div className="fils" role="group" aria-label="Filters">{filters.map(([name, key, icon, list]) => { const value = key === 'spice' ? spice : q.get(key) ?? ''; return <label key={key} className={'fil' + (value ? ' on' : '')}><Icon name={icon} size={17} />
        <select aria-label={name} value={value} onChange={e => key === 'spice' ? change({ min_spice: '', max_spice: '', ...Object.fromEntries([e.target.value.split('=')].filter(p => p[1])) }) : change({ [key]: e.target.value })}>{list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}{!list.some(([v]) => v === value) && <option value={value}>{value}</option>}</select></label>; })}
        {on > 0 && <button className="link" onClick={() => change(Object.fromEntries(keys.map(k => [k, ''])))}>Clear {plural(on, 'filter')}</button>}</div>
      {!kitchens && <label className="srt"><span>Sort by</span><select value={mode} onChange={e => change({ mode: e.target.value === 'best_match' ? '' : e.target.value })}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}</div>
    <LimitsLine />
    <div className={'found' + (shown.isPlaceholderData ? ' old' : '')} aria-busy={shown.isPlaceholderData}>{shown.error && !shown.data ? <Failed retry={shown.refetch} /> : !shown.data ? <Skeleton of="cards" n={8} what="Reading menus" /> : count ? kitchens ? <div className={'kits' + (cuisine ? ' one' : '')}>{places.data!.kitchens.map(k => <KitchenCard key={k.id} kitchen={k} />)}</div> : <div className="grid">{foods.data!.foods.map(f => <FoodCard key={f.slug} food={f} />)}</div>
      : <div className="none"><Window cuisine={cuisine || 'North Indian'} className="shut" /><div><h2>Nothing matches all of that</h2><p className="soft">{shown.data.why?.reason === 'not_listed' ? words ? `No kitchen in ${city} lists “${words}”. Check the spelling, or describe it to Genie.` : 'Try loosening a filter.' : shown.data.why?.message ?? 'Try loosening a filter.'}</p>
        <div className="two"><button className="btn go" onClick={() => setQ({}, { replace: true })}>Clear everything</button>{words && <button className="btn line" onClick={() => ask(words)}>Ask Genie for it</button>}</div></div>
        {shown.data.suggestions.length > 0 && <div className="sugs"><h3>These fit all your limits</h3><div className="rows">{shown.data.suggestions.map(d => <DishRow key={d.id} dish={d} />)}</div></div>}</div>}</div></>;
}

const Version = ({ dish, current, tags }: { dish: Dish, current?: boolean, tags?: string[] }) => <li className={current ? 'cur' : ''}><div><p className="cv"><Link to={dishLink(dish)} aria-current={current ? 'true' : undefined}>{label(dish)}</Link><Tags of={tags} /></p>
  <p className="facts"><b>{inr(dish.price)}</b><Minutes of={dish.minutes} /><Rating of={dish.rating} what="Dish rated" /><Heat level={dish.spice} /></p></div><Stepper dish={dish} small /></li>;
/** What choosing another version would change, from the listed prices, times and ratings. */
function Trade({ dish, all }: { dish: Dish, all: Dish[] }) {
  const list = better(dish, all);
  if (!list.length) return <p className="soft">No other version is cheaper, faster or better rated.</p>;
  return <ul className="trade">{list.map(({ to, gains, costs }) => <li key={to.id}><Link to={dishLink(to)}><b>{sentence(gains)}</b>{costs.length > 0 && <span className="but">You would {costs.join(' and ')}.</span>}
    <span className="facts">{label(to)} from {to.restaurant}<b>{inr(to.price)}</b><Minutes of={to.minutes} /><Rating of={to.rating} what="Dish rated" /></span></Link></li>)}</ul>;
}
const groups = <T,>(list: T[], by: (item: T) => string) => { const out = new Map<string, T[]>(); for (const item of list) out.set(by(item), [...out.get(by(item)) ?? [], item]); return [...out.values()]; };
const Back = ({ to, children }: { to: string, children: ReactNode }) => <Link className="link back" to={to}><Icon name="left" size={18} /> {children}</Link>;

export function DishPage() {
  const { name = '' } = useParams();
  const [q] = useSearchParams();
  const chosen = q.get('d') ?? undefined;
  const { data, error, refetch } = useQuery({ queryKey: ['food', name, chosen], queryFn: () => getFood(name, chosen && /^D\d{4}$/.test(chosen) ? chosen : undefined), placeholderData: (old, last) => last?.queryKey[1] === name ? old : undefined });
  const [sort, setSort] = useState('price');
  const d = data?.chosen;
  useTitle(data?.name ?? 'Dish');
  if (error instanceof ApiError && error.status === 404) return <div className="mid"><h1>Dish not found</h1><Link className="btn line" to="/explore">See all dishes</Link></div>;
  if (error && !data) return <Failed retry={refetch} />;
  if (!data) return <Skeleton of="rows" n={4} what="Reading the dish" />;
  const back = <Back to="/explore">All dishes</Back>;
  if (!d) return <>{back}<div className="dt"><div className="pic"><Photo name={data.name} sizes="560px" eager /></div><div className="di"><h1>{data.name}</h1><p>{data.why?.message ?? 'No version of this fits your limits right now.'}</p>{data.allergens.length > 0 && <p className="soft">It lists {listed(data.allergens)}.</p>}
    {data.suggestions.length > 0 && <><h2>Close to it, and within your limits</h2><div className="rows">{data.suggestions.map(x => <DishRow key={x.id} dish={x} />)}</div></>}</div></div></>;
  const others = ([['Cheaper', data.cheaper], ['Milder', data.milder], ['Faster', data.faster]] as const).filter(x => x[1] && slug(foodName(x[1].name)) !== name);
  const order: Record<string, (a: Dish, b: Dish) => number> = { price: (a, b) => a.price - b.price, time: (a, b) => a.minutes! - b.minutes!, rating: (a, b) => b.rating! - a.rating! };
  const won = best(data.items);
  const kitchens = groups([...data.items].sort(order[sort]), x => x.restaurant_id), rivals = perKitchen(data.items, 4);
  return <>{back}<div className="dt"><div className="pic"><Photo name={data.name} sizes="(max-width: 600px) 100vw, 640px" eager /></div><div className="di"><h1>{foodName(d.name)}</h1><p className="lede">{label(d)} version from <Link to={'/restaurant/' + d.restaurant_id}>{d.restaurant}</Link></p>
    <p className="facts big"><DietMark type={d.veg_type} /><Minutes of={d.minutes} /><Rating of={d.rating} what="Dish rated" /><Heat level={d.spice} /></p><Tags of={won.get(d.id)} />
    <div className="price">{inr(d.price)} <Stepper dish={d} /></div>
    <ul className="known"><li><Icon name="scooter" size={20} /><span><b>{d.prep} min to cook, {d.travel} min to travel</b>{d.restaurant_rating !== undefined && `Kitchen rated ${d.restaurant_rating.toFixed(1)}`}</span></li>
      <li className={d.allergens.length ? 'warn' : ''}><Icon name={d.allergens.length ? 'alert' : 'check'} size={20} /><span><b>{d.allergens.length ? `Lists ${listed(d.allergens)}` : 'No allergens listed by the kitchen'}</b>Nivaala cannot check for traces.</span></li></ul>
    <Why dish={d} /></div></div>
    {data.items.length > 1 && <section className="panel"><h2>Is another version better for you?</h2><Trade dish={d} all={data.items} />
      {rivals.length > 1 && <><h3 className="sub">The lowest-priced version at each kitchen</h3><Versus dishes={rivals} same plain /></>}<p className="soft small">Kitchens choose their own names and portions. Portion sizes are not listed, so a lower price may mean less food.</p></section>}
    <section><div className="sh"><h2>{kitchens.length === 1 ? 'All versions' : `Choose from ${kitchens.length} kitchens`}</h2><label className="srt"><span>Sort by</span> <select value={sort} onChange={e => setSort(e.target.value)}><option value="price">Lowest price</option><option value="time">Fastest</option><option value="rating">Highest rated</option></select></label></div>
      <div className="kvs">{kitchens.map(list => <div className="kv" key={list[0]!.restaurant_id}><header><Mark cuisine={list[0]!.cuisine ?? ''} size={44} /><h3><Link to={'/restaurant/' + list[0]!.restaurant_id}>{list[0]!.restaurant}</Link></h3><p className="facts"><Rating of={list[0]!.restaurant_rating} what="Kitchen rated" /><span className="mins"><Icon name="scooter" size={17} />{list[0]!.travel} min away</span></p></header><ul>{list.map(x => <Version key={x.id} dish={x} current={x.id === d.id} tags={won.get(x.id)} />)}</ul></div>)}</div></section>
    {others.length > 0 && <section><h2>A different dish instead</h2><div className="alts">{others.map(([n, a]) => <div key={n}><h3>{n}</h3><DishRow dish={a!}><Heat level={a!.spice} /></DishRow></div>)}</div></section>}</>;
}

export function Kitchen() {
  const { id = '' } = useParams();
  const ui = useUi();
  const [words, setWords] = useState('');
  const { data, error, refetch } = useQuery({ queryKey: ['food', 'menu', id], queryFn: () => getMenu(id) });
  useTitle(data?.restaurant.name ?? 'Kitchen');
  if (error instanceof ApiError && error.status < 500) return <div className="mid"><h1>Kitchen not found</h1><Link className="btn line" to="/explore?show=kitchens">See all kitchens</Link></div>;
  if (error && !data) return <Failed retry={refetch} />;
  if (!data) return <Skeleton of="rows" what="Reading the menu" />;
  const k = data.restaurant;
  const menu = groups(data.dishes, d => foodName(d.name)), shown = menu.filter(g => g[0]!.name.toLowerCase().includes(words.trim().toLowerCase()));
  return <><Back to="/explore?show=kitchens">All kitchens</Back>
    <header className="rh" style={{ '--wall': wall(k.cuisine) } as CSSProperties}><Window cuisine={k.cuisine} /><div><h1>{k.name}</h1><p className="lede">{k.cuisine} in {k.city}</p><p className="facts big"><Rating of={k.rating} what="Kitchen rated" />{data.dishes[0]?.travel !== undefined && <span className="mins"><Icon name="scooter" size={18} />{data.dishes[0].travel} min away</span>}<span className={k.is_open ? 'yes' : 'no'}><Icon name={k.is_open ? 'check' : 'x'} size={17} />{k.is_open ? 'Open now' : 'Closed now'}</span></p>
      {menu.length > 0 && <p>{plural(menu.length, 'dish', 'dishes')} that fit your limits, from {inr(Math.min(...data.dishes.map(d => d.price)))}</p>}</div>
      {menu.length > 1 && <div className="rm" aria-hidden="true">{menu.slice(0, 2).map(g => <Photo key={g[0]!.id} name={g[0]!.name} sizes="260px" eager />)}</div>}</header>
    {data.notice && <p className="alert">{data.notice}</p>}
    <div className="mbar">{menu.length > 0 && <label className="msearch"><span className="sr">Search this menu</span><Icon name="search" size={18} /><input value={words} onChange={e => setWords(e.target.value)} placeholder="Search this menu" /></label>}<LimitsLine /></div>
    <div className="mgs">{shown.map(g => { const won = best(g); return <section className="mg" key={g[0]!.id}><Link className="mp" to={`/dish/${slug(g[0]!.name)}`} tabIndex={-1} aria-hidden="true"><Photo name={g[0]!.name} sizes="(max-width: 600px) 100vw, 200px" /></Link><div><h2><Link to={dishLink(g[0]!)}>{foodName(g[0]!.name)}</Link> <DietMark type={g[0]!.veg_type} /></h2>
      <p className="lists">{g[0]!.allergens.length ? <><Icon name="alert" size={16} />Lists {listed(g[0]!.allergens)}</> : 'No allergens listed'}</p><ul>{g.map(d => <Version key={d.id} dish={d} tags={won.get(d.id)} />)}</ul></div></section>; })}</div>
    {!shown.length && <div className="none"><Window cuisine={k.cuisine} className="shut" /><div><h2>{words ? 'No dish by that name here' : k.is_open ? 'Nothing here fits your limits' : 'This kitchen is closed right now'}</h2>{words ? <button className="btn line" onClick={() => setWords('')}>Show the whole menu</button> : <><p className="soft">{data.why?.message}</p><Link className="btn line" to="/explore?show=kitchens">See open kitchens</Link></>}</div></div>}
    {menu.length > 0 && <p className="soft">Dishes that break your limits are not shown. <button className="link" onClick={() => ui.show(<LimitsDialog />)}>See your limits</button></p>}</>;
}
