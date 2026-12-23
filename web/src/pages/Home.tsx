import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { getFood, getFoods, getKitchens, type Food, type Search } from '../api.ts';
import { wall, Window } from '../art.tsx';
import { FoodCard, Minutes, perKitchen, Stepper, Versus } from '../food.tsx';
import { LimitsLine } from '../limits.tsx';
import { useOrders, useProfile } from '../state.tsx';
import { Failed, Icon, Loading, Photo, Rating, Skeleton, useTitle, type IconName } from '../ui.tsx';
import { CUISINES, dishLink, foodName, inr, meal, plural, slug } from '../words.ts';
import { Composer, useAskAnd } from './Genie.tsx';

/** The dish delivered most often, once it has arrived at least twice. Read from this person's own orders. */
function useUsual() {
  const { data } = useOrders();
  const counts = new Map<string, { times: number, name: string }>();
  for (const o of data?.orders ?? []) if (o.status === 'DELIVERED') for (const l of o.items) counts.set(l.dish_id, { times: (counts.get(l.dish_id)?.times ?? 0) + 1, name: l.name });
  const [id, top] = [...counts].sort((a, b) => b[1].times - a[1].times)[0] ?? [];
  const known = !!top && top.times > 1;
  const { data: now } = useQuery({ queryKey: ['food', known ? slug(top.name) : '', id], queryFn: () => getFood(slug(top!.name), id), enabled: known });
  return known ? { ...top, dish: now?.items.find(d => d.id === id) } : undefined;
}

type Tab = { key: string, name: string, icon: IconName, search: Search, note: string };
const place = (f: Food, order: string[]) => { const i = order.indexOf(f.slug); return i < 0 ? 99 : i; };
/** One place to look around, in five ways. Each tab is a real search, and "See all" opens that same search. */
function Discover() {
  const time = meal();
  const tabs: Tab[] = [
    { key: 'now', name: `For ${time.name}`, icon: 'pot', search: {}, note: `Usual choices for ${time.name} come first.` },
    { key: 'cheap', name: '₹150 or less', icon: 'rupee', search: { max_price: 150, mode: 'best_value' }, note: 'Every price here is ₹150 or less.' },
    { key: 'fast', name: 'Within 30 minutes', icon: 'clock', search: { max_eta_minutes: 30, mode: 'fastest' }, note: 'Cooking and travel together, soonest first.' },
    { key: 'rated', name: 'Highest rated', icon: 'star', search: { mode: 'highest_rated' }, note: 'By the rating of the dish and its kitchen.' },
    { key: 'hot', name: 'Spicy', icon: 'chilli', search: { min_spice: 3 }, note: 'Spice 3, 4 or 5 of 5.' }];
  const [on, setOn] = useState('now');
  const list = useRef<HTMLDivElement>(null);
  const tab = tabs.find(t => t.key === on)!;
  const { data, error, refetch, isPlaceholderData } = useQuery({ queryKey: ['food', 'all', tab.search], queryFn: () => getFoods(tab.search), placeholderData: keepPreviousData });
  const foods = on === 'now' ? [...data?.foods ?? []].sort((a, b) => place(a, time.foods) - place(b, time.foods)) : data?.foods ?? [];
  const query = new URLSearchParams(Object.entries(tab.search).map(([k, v]) => [k, String(v)])).toString();
  const move = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length]!;
    setOn(next.key);
    list.current?.querySelector<HTMLElement>(`[data-tab=${next.key}]`)?.focus();
  };
  return <section className="disc" aria-labelledby="hd"><div className="in"><div className="sh"><h2 id="hd">Find something good</h2><Link className="link" to={'/explore' + (query && '?' + query)}>See all</Link></div>
    <div className="pills" role="tablist" aria-label="Ways to look" ref={list} onKeyDown={move}>{tabs.map(t => <button key={t.key} role="tab" id={'t-' + t.key} data-tab={t.key} aria-controls="found" aria-selected={t.key === on} tabIndex={t.key === on ? 0 : -1} onClick={() => setOn(t.key)}><Icon name={t.icon} size={18} />{t.name}</button>)}</div>
    <div role="tabpanel" id="found" aria-labelledby={'t-' + on} aria-busy={isPlaceholderData} className={isPlaceholderData ? 'old' : ''}>{error && !data ? <Failed retry={refetch} /> : !data ? <Skeleton of="cards" n={8} what="Reading today’s menus" />
      : foods.length ? <><p className="soft note">{tab.note}</p><div className="grid">{foods.slice(0, 8).map(f => <FoodCard key={f.slug} food={f} />)}</div></>
      : <div className="none"><h3>Nothing fits this right now</h3><p className="soft">{data.why?.message}</p></div>}</div></div></section>;
}

function SameDish() {
  const { data } = useQuery({ queryKey: ['food', 'all', {}], queryFn: () => getFoods({}) });
  const [picked, setPicked] = useState<string>();
  const shared = (data?.foods ?? []).filter(f => f.kitchens > 1).sort((a, b) => b.kitchens - a.kitchens).slice(0, 5);
  const chosen = shared.find(f => f.slug === picked) ?? shared[0];
  const versions = useQuery({ queryKey: ['food', chosen?.slug, undefined], queryFn: () => getFood(chosen!.slug), enabled: !!chosen });
  if (!chosen) return null;
  const rows = perKitchen(versions.data?.items ?? [], 4);
  return <section aria-labelledby="hs" className="same"><div className="in"><div className="sh"><h2 id="hs">Same dish, different kitchens</h2><Link className="link" to={`/dish/${chosen.slug}`}>All {chosen.versions} versions</Link></div>
    <div className="pick" role="group" aria-label="Dish to compare">{shared.map(f => <button key={f.slug} aria-pressed={f === chosen} onClick={() => setPicked(f.slug)}><Photo name={f.name} sizes="48px" />{f.name}</button>)}</div>
    {rows.length ? <Versus dishes={rows} same /> : <Loading what="Comparing kitchens" />}
    <p className="soft small">The lowest-priced version at each kitchen. Portion sizes are not listed, so they may differ.</p></div></section>;
}

export function Home() {
  useTitle('Nivaala');
  const ask = useAskAnd();
  const go = useNavigate();
  const { data: profile } = useProfile();
  const places = useQuery({ queryKey: ['food', 'kitchens', {}], queryFn: () => getKitchens({}) });
  const usual = useUsual();
  const kitchens = places.data?.kitchens ?? [];
  const open = (c: string) => kitchens.filter(k => k.cuisine === c).length;
  // The nearest kitchen of each cuisine first, so the row is not four of a kind.
  const near = [...kitchens].sort((a, b) => a.travel - b.travel), kinds = near.filter((k, i) => near.findIndex(x => x.cuisine === k.cuisine) === i);
  const top = [...kinds, ...near.filter(k => !kinds.includes(k))].slice(0, 4);

  return <><section className="hero"><div className="ht"><h1>What should {meal().name} taste like?</h1>
    <Composer big placeholder="Something spicy within ₹300" onSent={() => void go('/genie')} />
    <div className="sug">{['What arrives in 20 minutes?', 'Meetha kuch, 150 tak', 'Veg biryani, not too spicy'].map(q => <button key={q} onClick={() => ask(q)}>{q}</button>)}</div></div>
    <nav className="street" aria-labelledby="hc"><h2 id="hc" className="sr">What {profile?.city ?? 'your city'} is cooking</h2><ul>{CUISINES.map(c => <li key={c}><Link to={'/explore?cuisine=' + encodeURIComponent(c)}><Window cuisine={c} /><b>{c}</b><small>{places.data ? open(c) ? `${plural(open(c), 'kitchen')} open` : 'None open now' : '\u00a0'}</small></Link></li>)}</ul></nav></section>
    <div className="in"><LimitsLine />
      {usual?.dish && <section className="usual" aria-labelledby="hu"><Link to={dishLink(usual.dish)} tabIndex={-1} aria-hidden="true"><Photo name={usual.name} sizes="148px" /></Link><div><h2 id="hu">Your usual</h2><p className="big">{usual.dish.name}</p>
        <p className="soft">{usual.dish.restaurant}. Delivered {usual.times} times.</p></div><p className="up"><b>{inr(usual.dish.price)}</b><Minutes of={usual.dish.minutes} /></p><Stepper dish={usual.dish} /></section>}</div>
    <Discover /><SameDish />
    {places.isPending ? null : top.length > 0 && <section className="near" aria-labelledby="hk"><div className="in"><div className="sh"><h2 id="hk">Kitchens open now</h2><Link className="link" to="/explore?show=kitchens">See all {kitchens.length}</Link></div><p className="soft note">Nearest first{profile?.address ? '' : ', measured from the city centre'}.</p><div className="kits">{top.map(k => <KitchenCard key={k.id} kitchen={k} />)}</div></div></section>}</>;
}

export const KitchenCard = ({ kitchen: k }: { kitchen: Awaited<ReturnType<typeof getKitchens>>['kitchens'][number] }) => <article className="kit" style={{ '--wall': wall(k.cuisine) } as React.CSSProperties}>
  <Link className="kt" to={'/restaurant/' + k.id} tabIndex={-1} aria-hidden="true"><Window cuisine={k.cuisine} /><Photo name={k.best.name} sizes="240px" /></Link>
  <div className="kb"><h3><Link to={'/restaurant/' + k.id}>{k.name}</Link></h3><p className="facts"><Rating of={k.rating} what="Kitchen rated" /><span>{k.cuisine}</span><span className="mins"><Icon name="scooter" size={17} />{k.travel} min away</span></p>
    <p className="try"><span>Try {foodName(k.best.name)}</span><b>{inr(k.best.price)}</b></p></div></article>;
