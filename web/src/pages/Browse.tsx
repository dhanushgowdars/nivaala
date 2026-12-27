import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ComponentProps, type CSSProperties } from 'react';
import { Link, useLocation, useNavigationType, useParams, useSearchParams } from 'react-router';
import { ApiError, getFood, getFoods, getKitchens, getMenu, type Dish } from '../api.ts';
import { Mark, wall, Window } from '../art.tsx';
import { byKitchen, Deltas, DishRow, FoodCard, KitchenGroup, Minutes, perKitchen, SortBy, Stepper, Tags, Version, Versus, Why, type Order } from '../food.tsx';
import { LimitsDialog, LimitsLine } from '../limits.tsx';
import { best, better, label, unlike } from '../logic.ts';
import { see } from '../prompts.ts';
import { Shopfront, Sign } from '../sign.tsx';
import { useFoods, useProfile, useUser } from '../state.tsx';
import { Back, useAddress } from '../trail.tsx';
import { DietMark, Failed, Heat, Icon, Photo, Rating, reveal, Skeleton, useMarker, useTitle, useUi, type IconName } from '../ui.tsx';
import { CATEGORIES, CUISINES, dishLink, filterName, foodName, HEAT, inr, isKind, listed, plural, slug, SORTS, SUITS, whyNot } from '../words.ts';
import { useAskAnd } from './Genie.tsx';
import { KitchenCard } from './Home.tsx';

const spiceName = (choice: string) => { const [key = '', value = ''] = choice.split('='); return filterName(key, value); };
const filters: [string, string, IconName, [string, string][]][] = [
  ['Price', 'max_price', 'rupee', [['', 'Any price'], ['100', 'Up to ₹100'], ['150', 'Up to ₹150'], ['300', 'Up to ₹300']]],
  ['Time', 'max_eta_minutes', 'clock', [['', 'Any time'], ['25', 'Within 25 min'], ['30', 'Within 30 min'], ['45', 'Within 45 min']]],
  ['Spice', 'spice', 'chilli', [['', 'Any spice'], ...['max_spice=0', 'max_spice=1', 'max_spice=2', 'min_spice=3', 'min_spice=4'].map((v): [string, string] => [v, spiceName(v)])]],
  ['Meal', 'suits', 'pot', [['', 'Any meal'], ...Object.entries(SUITS)]],
  ['Kitchen rating', 'min_rating', 'star', [['', 'Any kitchen rating'], ...['3.5', '4', '4.5', '4.7', '4.9'].map((v): [string, string] => [v, filterName('min_rating', v)])]]];
const keys = ['max_price', 'max_eta_minutes', 'min_spice', 'max_spice', 'suits', 'min_rating'];

export function Explore() {
  const [q, edit] = useAddress();
  const { data: profile } = useProfile();
  const ask = useAskAnd();
  const ui = useUi();
  const kitchens = q.get('show') === 'kitchens', words = q.get('query') ?? '', mode = q.get('mode') ?? 'best_match', chosen = q.get('cuisine') ?? '', cuisine = kitchens && !CUISINES.includes(chosen) ? '' : chosen;
  // Dishes are looked up by what they are, kitchens by what they call themselves. A thali from a seafood kitchen is no seafood.
  const search = Object.fromEntries([...['query', 'mode', ...keys].flatMap(k => q.get(k) ? [[k, q.get(k)!]] : []), ...(cuisine ? [[kitchens ? 'cuisine' : 'category', cuisine]] : [])]);
  const foods = useQuery({ queryKey: ['food', 'all', search], queryFn: ({ signal }) => getFoods(search, signal), enabled: !kitchens || !!words, placeholderData: keepPreviousData });
  // One search finds dishes and kitchens by name, each by its own. Without words, kitchens have a list of their own.
  const places = useQuery({ queryKey: ['food', 'kitchens', search], queryFn: () => getKitchens(search), enabled: kitchens && !words, placeholderData: keepPreviousData });
  const shown = kitchens && !words ? places : foods;
  const found = shown.data?.kitchens ?? [], dishes = foods.data?.foods ?? [];
  const count = !shown.data ? undefined : kitchens ? found.length : dishes.length;
  const city = profile?.city ?? 'your city';
  const title = words ? `Results for “${words}”` : cuisine ? kitchens ? `${cuisine} kitchens` : cuisine : kitchens ? `Kitchens in ${city}` : `Dishes in ${city}`;
  useTitle(title);
  const change = (changes: Record<string, string>) => edit(now => { for (const [k, v] of Object.entries(changes)) if (v) now.set(k, v); else now.delete(k); });
  const on = keys.filter(k => q.get(k)).length;
  const spice = ['max_spice', 'min_spice'].flatMap(k => q.get(k) ? [`${k}=${q.get(k)}`] : [])[0] ?? '';
  const seg = useMarker<HTMLDivElement>('[aria-pressed=true]'), row = useMarker<HTMLElement>('[aria-pressed=true]');
  // When a cuisine has nothing, the others that do are one press away.
  const nearby = useQuery({ queryKey: ['food', 'kitchens', {}], queryFn: () => getKitchens({}), enabled: kitchens && !!cuisine && count === 0 });
  const cooking = useFoods();
  const instead = CUISINES.filter(c => c !== cuisine && (kitchens ? nearby.data?.kitchens.some(k => k.cuisine === c) : cooking?.some(f => isKind(f.best, c))));
  const status = !shown.data ? '\u00a0' : shown.isPlaceholderData ? 'Searching' : words ? [dishes.length && plural(dishes.length, 'dish', 'dishes'), found.length && plural(found.length, 'kitchen')].filter(Boolean).join(' and ') || 'Nothing found' : !count ? 'Nothing found' : kitchens ? `${plural(count ?? 0, 'kitchen')} open with food that fits` : `${plural(count ?? 0, 'dish', 'dishes')}, ${SORTS[mode]?.toLowerCase() ?? 'best match'} first`;
  return <><header className={'xh' + (cuisine ? ' lit' : '')} style={cuisine ? { '--wall': wall(cuisine) } as CSSProperties : undefined}><div><h1>{title}</h1><p role="status">{status}</p></div>{cuisine && <Window key={cuisine} cuisine={cuisine} closed={count === 0} />}</header>
    <nav className="cuis" aria-label={kitchens ? 'Kinds of kitchen' : 'Kinds of dish'} ref={row}><button aria-pressed={!cuisine} onClick={e => { change({ cuisine: '' }); reveal(e.currentTarget); }}><span className="cm all"><Icon name="grid" size={24} /></span>All</button>{(kitchens ? CUISINES : CATEGORIES).map(c => <button key={c} aria-pressed={cuisine === c} onClick={e => { change({ cuisine: c }); reveal(e.currentTarget); }}><Mark cuisine={c} size={56} />{c}</button>)}</nav>
    <div className="ebar"><div className="seg" role="group" aria-label="Show" ref={seg}><button aria-pressed={!kitchens} onClick={() => change({ show: '' })}>Dishes</button><button aria-pressed={kitchens} onClick={() => change({ show: 'kitchens' })}>Kitchens</button></div>
      <div className="fils" role="group" aria-label="Filters">{filters.map(([name, key, icon, list]) => { const value = key === 'spice' ? spice : q.get(key) ?? ''; return <label key={key} className={'fil' + (value ? ' on' : '')}><Icon name={icon} size={17} />
        <select aria-label={name} value={value} onChange={e => key === 'spice' ? change({ min_spice: '', max_spice: '', ...Object.fromEntries([e.target.value.split('=')].filter(p => p[1])) }) : change({ [key]: e.target.value })}>{list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}{!list.some(([v]) => v === value) && <option value={value}>{key === 'spice' ? spiceName(value) : filterName(key, value)}</option>}</select></label>; })}
        {on > 0 && <button className="link" onClick={() => change(Object.fromEntries(keys.map(k => [k, ''])))}>Clear {plural(on, 'filter')}</button>}</div>
      {!kitchens && <label className="srt"><span>Sort by</span><select value={mode} onChange={e => change({ mode: e.target.value === 'best_match' ? '' : e.target.value })}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}</div>
    <LimitsLine />
    <div className={'found' + (shown.isPlaceholderData ? ' old' : '')} aria-busy={shown.isPlaceholderData}>{shown.error && !shown.data ? <Failed retry={shown.refetch} /> : !shown.data ? <Skeleton of="cards" n={8} what="Reading menus" /> : count ? kitchens ? <div className={'kits' + (cuisine ? ' one' : '')}>{found.map(k => <KitchenCard key={k.id} kitchen={k} />)}</div> : <>{words && foods.data?.matched === 'cuisine' && <p className="soft note">No dish is called “{words}”. These come from {listed([...new Set(dishes.map(f => f.best.cuisine ?? ''))])} kitchens.</p>}<div className="grid">{dishes.map(f => <FoodCard key={f.slug} food={f} />)}</div>{words && <Called list={found} words={words} all={() => change({ show: 'kitchens' })} />}</>
      : <>{!kitchens && found.length > 0 ? <><p className="soft note">No dish{on || cuisine ? ' within these filters' : ''} is called “{words}”.</p><Called list={found} words={words} all={() => change({ show: 'kitchens' })} /></> : nothing()}
        {instead.length > 0 && !words && <div className="insted"><h3>Cooking now</h3><ul>{instead.map(c => <li key={c}><button onClick={() => change({ cuisine: c })}><Mark cuisine={c} size={40} />{c}</button></li>)}</ul></div>}
        {!found.length && shown.data.suggestions.length > 0 && <div className="sugs"><h3>Other dishes that fit all your limits</h3><div className="rows">{shown.data.suggestions.map(d => <DishRow key={d.id} dish={d} />)}</div></div>}</>}</div></>;

  /** Says which of four things is true: no such name, filters in the way, a limit that stays on, or closed kitchens. */
  function nothing() {
    const why = shown.data?.why, named = words && `“${words}”`, clear = (why?.clear ?? []).map(k => k === 'category' ? 'cuisine' : k), rule = whyNot(why), closed = !!why?.limits.length && why.limits.every(l => l.limit === 'closed');
    const names = clear.map(k => filterName(k, q.get(k) ?? ''));
    const everything = <button className="btn line" onClick={() => edit(now => { for (const k of [...now.keys()]) if (k !== 'show') now.delete(k); })}>Clear everything</button>;
    const [head, text, ways] = kitchens && words && dishes.length ? [`No kitchen is called ${named}`, `${plural(dishes.length, 'dish has', 'dishes have')} that name.`, <button className="btn go" onClick={() => change({ show: '' })}>See {plural(dishes.length, 'dish', 'dishes')}</button>]
      : clear.length ? [named ? `${named} is not in these filters` : 'Nothing matches all of that', `${(why?.examples ?? []).join(', ')} can be ordered now, but not with ${names.join(' and ')}.`,
        <><button className="btn go" onClick={() => change(Object.fromEntries(clear.map(k => [k, ''])))}>Remove {names.join(' and ')}</button>{everything}</>]
      : rule ? [closed ? named ? `${named} is not being cooked right now` : 'Closed right now' : `${named || 'This'} does not fit your limits`, `${rule}${closed ? '' : ' Your limits stay on.'}`,
        <>{!closed && <button className="btn line" onClick={() => ui.show(<LimitsDialog />)}>See my limits</button>}<button className="btn line" onClick={() => change({ query: '', cuisine: '' })}>See what can be ordered</button></>]
      : named ? [`Nothing is called ${named} in ${city}`, 'No dish or kitchen here has that name. Check the spelling, or describe it to Genie.', <><button className="btn go" onClick={() => change({ query: '' })}>Clear the search</button><button className="btn line" onClick={() => ask(words)}>Ask Genie for it</button></>]
      : cuisine && !on ? [kitchens ? `No ${cuisine} kitchens in ${city}` : `No ${cuisine} dishes in ${city}`, kitchens ? `${city} has none on Nivaala. Dishes of this kind may still be on other menus.` : `No kitchen in ${city} lists any.`, <button className="btn go" onClick={() => change({ cuisine: '' })}>See everything open</button>]
      : ['Nothing matches all of that', 'Remove a filter to see more.', <>{on > 0 && <button className="btn go" onClick={() => change(Object.fromEntries(keys.map(k => [k, ''])))}>Clear {plural(on, 'filter')}</button>}{everything}</>];
    return <div className="none">{!cuisine && <Window cuisine="North Indian" closed />}<div><h2>{head}</h2><p className="soft">{text}</p><div className="two">{ways}</div></div></div>;
  }
}
/** Kitchens whose own name holds the words, kept apart from dishes of that name. */
const Called = ({ list, words, all }: { list: ComponentProps<typeof KitchenCard>['kitchen'][], words: string, all: () => void }) => !list.length ? null : <section className="called" aria-labelledby="hcalled"><div className="sh"><h2 id="hcalled">Kitchens called “{words}”</h2>{list.length > 4 && <button className="link" onClick={all}>See all {list.length}</button>}</div>
  <p className="soft note">Their names match. Their menus have other dishes too.</p><div className="kits">{list.slice(0, 4).map(k => <KitchenCard key={k.id} kitchen={k} />)}</div></section>;

/** What choosing another version would change, from the listed prices, times and ratings. */
function Trade({ dish, all }: { dish: Dish, all: Dish[] }) {
  const list = better(dish, all);
  if (!list.length) return <p className="soft">No other version is cheaper, faster or better rated.</p>;
  return <ul className="trade">{list.map(({ to, ...diff }) => <li key={to.id}><Link to={dishLink(to)}><Deltas of={diff} /><span className="who"><Sign id={to.restaurant_id} name={to.restaurant} size={36} /><b>{label(to)}</b> from {to.restaurant}</span>
    <span className="facts"><b>{inr(to.price)}</b><Minutes of={to.minutes} /><Rating of={to.rating} what="Dish rated" /></span></Link></li>)}</ul>;
}
const groups = <T,>(list: T[], by: (item: T) => string) => { const out = new Map<string, T[]>(); for (const item of list) out.set(by(item), [...out.get(by(item)) ?? [], item]); return [...out.values()]; };

export function DishPage() {
  const { name = '' } = useParams();
  const [q] = useSearchParams();
  const chosen = q.get('d') ?? undefined;
  const { hash, key } = useLocation(), how = useNavigationType();
  const { data, error, refetch } = useQuery({ queryKey: ['food', name, chosen], queryFn: () => getFood(name, chosen && /^D\d{4}$/.test(chosen) ? chosen : undefined), placeholderData: (old, last) => last?.queryKey[1] === name ? old : undefined });
  const [sort, setSort] = useState<Order>('price');
  const d = data?.chosen, there = !!data;
  const me = useUser().data?.id;
  useEffect(() => { if (data) see(data, me); }, [data, me]);
  // "Compare all versions" arrives at the comparison itself, not at the top of a page that looks like another dish.
  useEffect(() => { if (!there || hash !== '#compare' || how === 'POP') return; const s = document.getElementById('compare'); s?.scrollIntoView({ block: 'start' }); s?.focus({ preventScroll: true }); }, [there, hash, key, how]);
  useTitle(data?.name ?? 'Dish');
  // An address that names no dish is no lost connection.
  if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return <div className="mid"><h1>Dish not found</h1><Link className="btn line" to="/explore">See all dishes</Link></div>;
  if (error && !data) return <Failed retry={refetch} />;
  if (!data) return <Skeleton of="rows" n={4} what="Reading the dish" />;
  const back = <Back to="/explore">All dishes</Back>;
  if (!d) return <>{back}<div className="dt"><div className="pic"><Photo name={data.name} sizes="560px" eager /></div><div className="di"><h1>{data.name}</h1><p>{data.why?.message ?? 'No version of this fits your limits right now.'}</p>{data.allergens.length > 0 && <p className="soft">It lists {listed(data.allergens)}.</p>}
    {data.suggestions.length > 0 && <><h2>Close to it, and within your limits</h2><div className="rows">{data.suggestions.map(x => <DishRow key={x.id} dish={x} />)}</div></>}</div></div></>;
  // One dish that is cheaper and also milder is one suggestion with two reasons.
  const others = new Map<string, { dish: Dish, why: string[] }>();
  for (const [why, a] of [['Cheaper', data.cheaper], ['Milder', data.milder], ['Faster', data.faster]] as const) if (a && slug(foodName(a.name)) !== name) others.set(a.id, { dish: a, why: [...others.get(a.id)?.why ?? [], why] });
  for (const o of others.values()) { const a = o.dish; o.why = [a.price < d.price && 'Cheaper', a.spice < d.spice && 'Milder', (a.minutes ?? 999) < (d.minutes ?? 0) && 'Faster'].filter((x): x is string => !!x); }
  const won = best(data.items);
  const kitchens = byKitchen(data.items, sort), rivals = perKitchen(data.items, 4);
  return <>{back}<div className="dt"><div className="pic"><Photo name={data.name} sizes="(max-width: 600px) 100vw, 640px" eager /></div><div className="di"><h1>{foodName(d.name)}</h1>
    <p className="facts big"><span className="vname">{label(d)} version</span><DietMark type={d.veg_type} /><Minutes of={d.minutes} /><Rating of={d.rating} what="Dish rated" /><Heat level={d.spice} /><span>{HEAT[d.spice]}</span></p><Tags of={won.get(d.id)} />
    <div className="price">{inr(d.price)} <Stepper dish={d} /></div>
    <div className="maker"><Sign id={d.restaurant_id} name={d.restaurant} size={64} /><div><h2>{d.restaurant}</h2><p className="facts"><Rating of={d.restaurant_rating} what="Kitchen rated" /><span>{d.cuisine}</span><span className="mins"><Icon name="scooter" size={17} />{d.travel} min away</span></p></div><Link className="btn line" to={'/restaurant/' + d.restaurant_id}>View restaurant</Link></div>
    <ul className="known"><li><Icon name="scooter" size={20} /><span><b>Estimated {d.minutes} minutes</b>{d.prep} to cook and {d.travel} to travel{d.origin === 'city_reference' && ', measured from the city centre'}</span></li>
      <li className={d.allergens.length ? 'warn' : ''}><Icon name={'alert'} size={20} /><span><b>{d.allergens.length ? `Lists ${listed(d.allergens)}` : 'No allergens listed by the kitchen'}</b>Nivaala cannot check for traces.</span></li></ul>
    <Why dish={d} /></div></div>
    {data.items.length > 1 && <section className="panel"><h2>Is another version better for you?</h2><Trade dish={d} all={data.items} />
      {rivals.length > 1 && <><h3 className="sub">The lowest-priced version at each kitchen</h3><Versus dishes={rivals} same plain /></>}<p className="soft small">Kitchens choose their own names and portions. Portion sizes are not listed, so a lower price may mean less food.</p></section>}
    <section id="compare" tabIndex={-1} aria-labelledby="hcmp"><div className="sh"><h2 id="hcmp">{kitchens.length === 1 ? `All versions of ${data.name}` : `${data.name} from ${kitchens.length} kitchens`}</h2>{data.items.length > 1 && <SortBy value={sort} onChange={setSort} />}</div>
      <div className="kvs" key={sort}>{kitchens.map(list => <KitchenGroup key={list[0]!.restaurant_id} list={list} won={won} current={d.id} best={data.items[0]?.id} />)}</div></section>
    {others.size > 0 && <section><h2>A different dish instead</h2><div className="alts">{[...others.values()].map(({ dish: a, why }) => <div key={a.id}><h3>{why.join(', ').replace(/, (\w+)$/, ' and $1').replace(/(?!^)[A-Z]/g, x => x.toLowerCase())}</h3><DishRow dish={a}><Heat level={a.spice} /></DishRow></div>)}</div></section>}</>;
}

export function Kitchen() {
  const { id = '' } = useParams();
  const ui = useUi();
  // Kept in the address, so coming back from a dish finds the menu as it was left.
  const [q, edit] = useAddress(), words = q.get('find') ?? '';
  const setWords = (next: string) => edit(now => { if (next) now.set('find', next); else now.delete('find'); });
  const { data, error, refetch } = useQuery({ queryKey: ['food', 'menu', id], queryFn: () => getMenu(id) });
  useTitle(data?.restaurant.name ?? 'Kitchen');
  if (error instanceof ApiError && error.status < 500) return <div className="mid"><h1>Kitchen not found</h1><Link className="btn line" to="/explore?show=kitchens">See all kitchens</Link></div>;
  if (error && !data) return <Failed retry={refetch} />;
  if (!data) return <Skeleton of="rows" what="Reading the menu" />;
  const k = data.restaurant;
  const menu = groups(data.dishes, d => foodName(d.name)), shown = menu.filter(g => g[0]!.name.toLowerCase().includes(words.trim().toLowerCase()));
  return <><Back to="/explore?show=kitchens">All kitchens</Back>
    <header className="rh" style={{ '--wall': wall(k.cuisine) } as CSSProperties}><Shopfront id={k.id} name={k.name} cuisine={k.cuisine} /><div><h1>{k.name}</h1><p className="lede">{k.cuisine} in {k.city}</p><p className="facts big"><Rating of={k.rating} what="Kitchen rated" />{data.dishes[0]?.travel !== undefined && <span className="mins"><Icon name="scooter" size={18} />{data.dishes[0].travel} min away</span>}<span className={k.is_open ? 'yes' : 'no'}><Icon name={k.is_open ? 'check' : 'x'} size={17} />{k.is_open ? 'Open now' : 'Closed now'}</span></p>
      {menu.length > 0 && <p>{plural(menu.length, 'dish', 'dishes')} that fit your limits, from {inr(Math.min(...data.dishes.map(d => d.price)))}</p>}{k.is_open && menu.length > 0 && <Link className="link" to={'/group/new?kitchen=' + k.id}>Order from here with friends</Link>}</div>
      {menu.length > 1 && <div className="rm" aria-hidden="true">{menu.slice(0, 2).map(g => <Photo key={g[0]!.id} name={g[0]!.name} sizes="260px" eager />)}</div>}</header>
    {data.notice && <p className="alert">{data.notice}</p>}
    <div className="mbar">{menu.length > 0 && <label className="msearch"><span className="sr">Search this menu</span><Icon name="search" size={18} /><input value={words} onChange={e => setWords(e.target.value)} placeholder="Search this menu" /></label>}<LimitsLine /></div>
    <div className="mgs">{shown.map(g => { const won = best(g), apart = unlike(g); return <section className="mg" key={g[0]!.id}><Link className="mp" to={`/dish/${slug(g[0]!.name)}`} tabIndex={-1} aria-hidden="true"><Photo name={g[0]!.name} sizes="(max-width: 600px) 100vw, 200px" /></Link><div><h2><Link to={dishLink(g[0]!)}>{foodName(g[0]!.name)}</Link> <DietMark type={g[0]!.veg_type} /></h2>
      <p className="lists">{g[0]!.allergens.length ? <><Icon name="alert" size={16} />Lists {listed(g[0]!.allergens)}</> : 'No allergens listed'}</p><ul>{g.map(d => <Version key={d.id} dish={d} tags={won.get(d.id)} apart={apart.get(d.id)} />)}</ul></div></section>; })}</div>
    {!shown.length && <div className="none"><Window cuisine={k.cuisine} closed /><div><h2>{words ? 'No dish by that name here' : k.is_open ? 'Nothing here fits your limits' : 'This kitchen is closed right now'}</h2>{words ? <button className="btn line" onClick={() => setWords('')}>Show the whole menu</button> : <><p className="soft">{data.why?.message}</p><Link className="btn line" to="/explore?show=kitchens">See open kitchens</Link></>}</div></div>}
    {menu.length > 0 && <p className="soft">Dishes that break your limits are not shown. <button className="link" onClick={() => ui.show(<LimitsDialog />)}>See your limits</button></p>}</>;
}
