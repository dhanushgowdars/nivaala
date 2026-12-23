import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ApiError, getFood, getFoods, getKitchens, getMenu, type Dish } from '../api.ts';
import { DishRow, FoodCard, LimitsDialog, LimitsLine, Stepper, Tags, Why, wins } from '../parts.tsx';
import { useProfile } from '../state.tsx';
import { Dialog, DietMark, Failed, Heat, Icon, Photo, Rating, Skeleton, useTitle, useUi, type IconName } from '../ui.tsx';
import { CUISINES, dishLink, foodName, inr, listed, plural, slug, SORTS, version } from '../words.ts';
import { useAskAnd } from './Genie.tsx';
import { KitchenCard } from './Home.tsx';

const choices: [string, string, [string, string][]][] = [['Cuisine', 'cuisine', [['', 'All'], ...CUISINES.map((c): [string, string] => [c, c])]],
  ['Price', 'max_price', [['', 'Any'], ['150', 'Up to ₹150'], ['300', 'Up to ₹300']]], ['Time', 'max_eta_minutes', [['', 'Any'], ['25', '25 minutes'], ['30', '30 minutes'], ['45', '45 minutes']]]];
function Filters() {
  const [q, setQ] = useSearchParams();
  const set = (changes: Record<string, string>) => setQ(old => { for (const [k, v] of Object.entries(changes)) if (v) old.set(k, v); else old.delete(k); return old; }, { replace: true });
  const spice = q.get('min_spice') ? 'hot' : q.get('max_spice') ? 'mild' : '';
  return <div className="flt">{choices.map(([name, key, list]) => <fieldset key={key}><legend>{name}</legend>{list.map(([v, l]) => <button type="button" key={v} aria-pressed={(q.get(key) ?? '') === v} onClick={() => set({ [key]: v })}>{l}</button>)}</fieldset>)}
    <fieldset><legend>Spice</legend>{([['', 'Any', {}], ['mild', 'Mild, 0 to 2', { max_spice: '2' }], ['hot', 'Spicy, 3 to 5', { min_spice: '3' }]] as const).map(([v, l, to]) => <button type="button" key={v} aria-pressed={spice === v} onClick={() => set({ min_spice: '', max_spice: '', ...to })}>{l}</button>)}</fieldset></div>;
}

export function Explore() {
  const [q, setQ] = useSearchParams();
  const { data: profile } = useProfile();
  const ui = useUi();
  const ask = useAskAnd();
  const kitchens = q.get('show') === 'kitchens', words = q.get('query') ?? '', mode = q.get('mode') ?? 'best_match';
  const search = Object.fromEntries(['query', 'cuisine', 'max_price', 'max_eta_minutes', 'min_spice', 'max_spice', 'mode'].flatMap(k => q.get(k) ? [[k, q.get(k)!]] : []));
  const foods = useQuery({ queryKey: ['food', 'all', search], queryFn: () => getFoods(search), enabled: !kitchens, placeholderData: keepPreviousData });
  // Kitchens are searched by the same filters. The words may name a dish they cook.
  const { query, ...rest } = search;
  const places = useQuery({ queryKey: ['food', 'kitchens', search], queryFn: () => getKitchens({ ...rest, ...(query ? { restaurant: query } : {}) }), enabled: kitchens, placeholderData: keepPreviousData });
  const shown = kitchens ? places : foods;
  const count = kitchens ? places.data?.kitchens.length : foods.data?.foods.length;
  const title = words ? `Results for “${words}”` : q.get('cuisine') ?? (kitchens ? `Kitchens in ${profile?.city ?? 'your city'}` : `Dishes in ${profile?.city ?? 'your city'}`);
  useTitle(title);
  const filters = ['cuisine', 'max_price', 'max_eta_minutes', 'min_spice', 'max_spice'].filter(k => q.get(k)).length;
  // Quick choices for small screens, where the full list is behind a button.
  const quick = [['30 minutes', 'max_eta_minutes', '30'], ['₹150 or less', 'max_price', '150'], ['Spicy', 'min_spice', '3'], ['Mild', 'max_spice', '2']] as const;
  const change = (key: string, value: string) => setQ(old => { if (value) old.set(key, value); else old.delete(key); return old; }, { replace: true });
  return <><h1>{title}</h1><LimitsLine /><div className="ebar"><div className="tabs2" role="group" aria-label="Show"><button aria-pressed={!kitchens} onClick={() => change('show', '')}>Dishes</button><button aria-pressed={kitchens} onClick={() => change('show', 'kitchens')}>Kitchens</button></div>
    <button className="btn line fb" onClick={() => ui.show(<Dialog title="Filters" side onClose={ui.close}><Filters /><button className="btn go wide" onClick={ui.close}>Show results</button></Dialog>)}><Icon name="filter" size={18} /> Filters{filters > 0 && <span className="num"><span className="sr">, </span>{filters}<span className="sr"> on</span></span>}</button>
    {!kitchens && <label className="srt">Sort by <select value={mode} onChange={e => change('mode', e.target.value === 'best_match' ? '' : e.target.value)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}</div>
    <div className="chips" role="group" aria-label="Quick filters">{quick.map(([name, key, v]) => <button key={key} aria-pressed={q.get(key) === v} onClick={() => { change(key, q.get(key) === v ? '' : v); if (key.endsWith('spice') && q.get(key) !== v) change(key === 'min_spice' ? 'max_spice' : 'min_spice', ''); }}>{name}</button>)}</div>
    <div className="ex"><aside aria-label="Filters"><Filters /></aside><div className={shown.isPlaceholderData ? 'old' : ''} aria-busy={shown.isPlaceholderData}>{shown.error && !shown.data ? <Failed retry={shown.refetch} /> : !shown.data ? <Skeleton of="cards" what="Reading menus" /> : count ? <><p className="soft cnt" role="status">{kitchens ? `${plural(count, 'kitchen')} open with food that fits` : `${plural(count, 'dish', 'dishes')}, ${SORTS[mode]?.toLowerCase() ?? 'best match'} first`}</p>
      {kitchens ? <div className="kits">{places.data!.kitchens.map(k => <KitchenCard key={k.id} kitchen={k} />)}</div> : <div className="grid">{foods.data!.foods.map(f => <FoodCard key={f.slug} food={f} />)}</div>}</>
      : <div className="none"><h2>Nothing matches all of that</h2><p className="soft">{shown.data.why?.message ?? 'Try loosening a filter.'}</p>
        <div className="two"><button className="btn go" onClick={() => setQ({}, { replace: true })}>Clear filters</button>{words && <button className="btn line" onClick={() => ask(words)}>Ask Genie for it</button>}</div>
        {shown.data.suggestions.length > 0 && <><h3>These fit all your limits</h3><div className="rows">{shown.data.suggestions.map(d => <DishRow key={d.id} dish={d} />)}</div></>}</div>}</div></div></>;
}

const Version = ({ dish, current, tags }: { dish: Dish, current?: boolean, tags?: string[] }) => <li className={current ? 'cur' : ''}><span className="vn1"><Link to={dishLink(dish)} aria-current={current ? 'true' : undefined}>{version(dish.name) ?? 'Standard'}</Link><Tags of={tags} /></span><b>{inr(dish.price)}</b><span>{dish.minutes} min</span><Rating of={dish.rating} what="Dish rated" /><Heat level={dish.spice} /><Stepper dish={dish} small /></li>;
/** What choosing another version would change, from the listed prices, times and ratings. */
function Trade({ dish: d, all }: { dish: Dish, all: Dish[] }) {
  const best = (of: (x: Dish) => number) => all.reduce((a, b) => of(b) > of(a) ? b : a);
  const cheap = best(x => -x.price), quick = best(x => -(x.minutes ?? Infinity)), good = best(x => x.rating ?? 0);
  const found = ([
    ['rupee', cheap, d.price - cheap.price, `${inr(+(d.price - cheap.price).toFixed(2))} less`], ['clock', quick, (d.minutes ?? 0) - (quick.minutes ?? 0), `${(d.minutes ?? 0) - (quick.minutes ?? 0)} minutes sooner`],
    ['star', good, (good.rating ?? 0) - (d.rating ?? 0), `Rated ${good.rating?.toFixed(1)}, not ${d.rating?.toFixed(1)}`]] as [IconName, Dish, number, string][]).filter(([, , gain]) => gain > 0);
  // One version can win in more than one way. It is then one choice, not two.
  const choices = [...new Set(found.map(([, x]) => x))].map(x => [x, found.filter(f => f[1] === x)] as const);
  if (!found.length) return <p className="soft trade0">No other version is cheaper, faster or better rated.</p>;
  return <ul className="trade">{choices.map(([x, gains]) => <li key={x.id}><Link to={dishLink(x)}>{gains.map(([icon, , , what]) => <Fragment key={icon}><Icon name={icon} size={20} /><b>{what}</b></Fragment>)}<span>{version(x.name) ?? 'Standard'} from {x.restaurant}: {inr(x.price)}, {x.minutes} min, rated {x.rating?.toFixed(1)}</span></Link></li>)}</ul>;
}
const groups = <T,>(list: T[], by: (item: T) => string) => { const out = new Map<string, T[]>(); for (const item of list) out.set(by(item), [...out.get(by(item)) ?? [], item]); return [...out.values()]; };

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
  const back = <Link className="link back" to="/explore"><Icon name="left" size={18} /> All dishes</Link>;
  if (!d) return <>{back}<div className="dt"><div className="pic"><Photo name={data.name} sizes="560px" eager /></div><div className="di"><h1>{data.name}</h1><p>{data.why?.message ?? 'No version of this fits your limits right now.'}</p>{data.allergens.length > 0 && <p className="soft">It lists {listed(data.allergens)}.</p>}
    {data.suggestions.length > 0 && <><h2>Close to it, and within your limits</h2><div className="rows">{data.suggestions.map(x => <DishRow key={x.id} dish={x} />)}</div></>}</div></div></>;
  const others = ([['Cheaper', data.cheaper], ['Milder', data.milder], ['Faster', data.faster]] as const).filter(x => x[1]);
  const order: Record<string, (a: Dish, b: Dish) => number> = { price: (a, b) => a.price - b.price, time: (a, b) => a.minutes! - b.minutes!, rating: (a, b) => b.rating! - a.rating! };
  const won = wins(data.items);
  const kitchens = groups([...data.items].sort(order[sort]), x => x.restaurant_id);
  return <>{back}<div className="dt"><div className="pic"><Photo name={data.name} sizes="(max-width: 600px) 100vw, 560px" eager /></div><div className="di"><h1>{foodName(d.name)}</h1><p className="lede">{version(d.name) ? version(d.name) + ', from' : 'From'} <Link to={'/restaurant/' + d.restaurant_id}>{d.restaurant}</Link></p>
    <p className="price">{inr(d.price)} <Stepper dish={d} /></p><p className="facts"><DietMark type={d.veg_type} /><span>{d.minutes} min</span><Rating of={d.rating} what="Dish rated" /><Heat level={d.spice} /><Tags of={won.get(d.id)} /></p>
    <h2>Why this fits</h2><Why dish={d} /><h2>Declared allergens</h2><p>{listed(d.allergens) || 'None listed by the kitchen'}. <span className="soft">Nivaala cannot check for traces.</span></p></div></div>
    {data.items.length > 1 && <section><h2>What another version changes</h2><p className="soft">Kitchens choose their own names and portions. Portion sizes are not listed, so a lower price may mean less food.</p><Trade dish={d} all={data.items} /></section>}
    {others.length > 0 && <section><h2>A different dish instead</h2><div className="alts">{others.map(([n, a]) => <div key={n}><h3>{n}</h3><DishRow dish={a!}><Heat level={a!.spice} /></DishRow></div>)}</div></section>}
    <section><div className="sh"><h2>{kitchens.length === 1 ? 'All versions' : `Choose from ${kitchens.length} kitchens`}</h2><label className="srt"><span>Sort by</span> <select value={sort} onChange={e => setSort(e.target.value)}><option value="price">Lowest price</option><option value="time">Fastest</option><option value="rating">Highest rated</option></select></label></div>
      {kitchens.map(list => <div className="kv" key={list[0]!.restaurant_id}><h3><Link to={'/restaurant/' + list[0]!.restaurant_id}>{list[0]!.restaurant}</Link></h3><p className="soft">Kitchen rated {list[0]!.restaurant_rating?.toFixed(1)}, {list[0]!.travel} min away</p><ul>{list.map(x => <Version key={x.id} dish={x} current={x.id === d.id} tags={won.get(x.id)} />)}</ul></div>)}</section></>;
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
  return <><Link className="link back" to="/explore?show=kitchens"><Icon name="left" size={18} /> All kitchens</Link>
    <div className="rh"><div><h1>{k.name}</h1><p className="lede">{k.cuisine} in {k.city}</p><p className="facts"><Rating of={k.rating} what="Kitchen rated" />{data.dishes[0] && <span><Icon name="scooter" size={18} />{data.dishes[0].travel} min away</span>}<span className={k.is_open ? 'yes' : 'no'}>{k.is_open ? 'Open now' : 'Closed now'}</span></p>{menu.length > 0 && <p className="soft">{plural(menu.length, 'dish', 'dishes')} that fit your limits, from {inr(Math.min(...data.dishes.map(d => d.price)))}</p>}</div>
      <div className="rm">{menu.slice(0, 3).map(g => <span className="pic" key={g[0]!.id}><Photo name={g[0]!.name} sizes="240px" eager /></span>)}</div></div>
    {data.notice && <p className="alert">{data.notice}</p>}<LimitsLine />
    {menu.length > 0 && <label className="msearch"><span className="sr">Search this menu</span><Icon name="search" size={18} /><input value={words} onChange={e => setWords(e.target.value)} placeholder="Search this menu" /></label>}
    {shown.map(g => <section className="mg" key={g[0]!.id}><Link to={`/dish/${slug(g[0]!.name)}`} tabIndex={-1} aria-hidden="true"><Photo name={g[0]!.name} sizes="(max-width: 600px) 100vw, 168px" /></Link><div><h2><Link to={dishLink(g[0]!)}>{foodName(g[0]!.name)}</Link> <DietMark type={g[0]!.veg_type} /></h2>
      <p className="soft">{g[0]!.allergens.length ? 'Lists ' + listed(g[0]!.allergens) : 'No allergens listed'}</p><ul>{g.map(d => <Version key={d.id} dish={d} />)}</ul></div></section>)}
    {!shown.length && <div className="none"><h2>{words ? 'No dish by that name here' : k.is_open ? 'Nothing here fits your limits' : 'This kitchen is closed right now'}</h2>{!words && <p className="soft">{data.why?.message}</p>}</div>}
    {menu.length > 0 && <p className="soft">Dishes that break your limits are not shown. <button className="link" onClick={() => ui.show(<LimitsDialog />)}>See your limits</button></p>}</>;
}
