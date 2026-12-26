import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { CSSProperties, KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { lastTime, useAgain } from '../again.tsx';
import { getFood, getFoods, getKitchens, type Food, type Search } from '../api.ts';
import { wall, Window } from '../art.tsx';
import { useGenie } from '../genie.tsx';
import { FoodCard, Minutes, perKitchen, Stepper, Versus } from '../food.tsx';
import { LimitsLine } from '../limits.tsx';
import { Sky } from '../sky.tsx';
import { By, Shopfront } from '../sign.tsx';
import { useFoods, useLimits, useMemory, useOrders, useProfile, useRemembered, useWeather } from '../state.tsx';
import { Failed, GenieMark, Icon, Loading, Photo, Rating, reveal, Skeleton, useMarker, useTitle, type IconName } from '../ui.tsx';
import { useAddress, useSameIdeas } from '../trail.tsx';
import { CUISINES, dishLink, foodName, forNow, inr, isKind, meal, plural, slug } from '../words.ts';
import { Composer, useAskAnd, useStarters } from './Genie.tsx';

/** What is chosen on this page is kept in its address, so going back, a reload or a shared link all return to the same choice. */
function useChoice(name: string) {
  const [q, edit] = useAddress();
  return [q.get(name) ?? '', (value: string) => edit(now => { if (value) now.set(name, value); else now.delete(name); })] as const;
}
/** Arrow keys, Home and End move along a row of tabs, as in any tab list. */
const along = <T,>(list: T[], now: T, choose: (next: T) => void, row: React.RefObject<HTMLElement | null>) => (e: KeyboardEvent) => {
  const at = list.indexOf(now), next = { ArrowRight: (at + 1) % list.length, ArrowLeft: (at - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  choose(list[next]!);
  const tab = row.current?.querySelectorAll<HTMLElement>('[role=tab]')[next];
  tab?.focus({ preventScroll: true });
  if (tab) reveal(tab);
};

/** The dish delivered most often, once it has arrived at least twice. Read from this person's own orders. */
function useUsual() {
  const orders = useRemembered();
  const counts = new Map<string, { times: number, name: string }>();
  for (const o of orders) for (const l of o.items) counts.set(l.dish_id, { times: (counts.get(l.dish_id)?.times ?? 0) + 1, name: l.name });
  const [id, top] = [...counts].sort((a, b) => b[1].times - a[1].times)[0] ?? [];
  const known = !!top && top.times > 1;
  const { data: now } = useQuery({ queryKey: ['food', known ? slug(top.name) : '', id], queryFn: () => getFood(slug(top!.name), id), enabled: known });
  return known ? { ...top, dish: now?.items.find(d => d.id === id) } : undefined;
}

type Tab = { key: string, name: string, icon: IconName, search: Search, note: string };
/** One place to look around, in five ways. Each tab is a real search, and "See all" opens that same search. */
function Discover() {
  const time = meal();
  const tabs: Tab[] = [
    { key: 'now', name: `For ${time.name}`, icon: 'pot', search: {}, note: `Usual choices for ${time.name} come first.` },
    { key: 'cheap', name: '₹150 or less', icon: 'rupee', search: { max_price: 150, mode: 'best_value' }, note: 'Every price here is ₹150 or less.' },
    { key: 'fast', name: 'Within 30 minutes', icon: 'clock', search: { max_eta_minutes: 30, mode: 'fastest' }, note: 'Cooking and travel together, soonest first.' },
    { key: 'rated', name: 'Highest rated', icon: 'star', search: { mode: 'highest_rated' }, note: 'By the rating of the dish and its kitchen.' },
    { key: 'hot', name: 'Spicy', icon: 'chilli', search: { min_spice: 3 }, note: 'Spice 3, 4 or 5 of 5.' },
    { key: 'sweet', name: 'Sweets and desserts', icon: 'pot', search: { category: 'Desserts' }, note: 'Sweet dishes, whichever kitchen makes them.' }];
  const [look, setLook] = useChoice('look');
  const list = useMarker<HTMLDivElement>('[aria-selected=true]');
  const tab = tabs.find(t => t.key === look) ?? tabs[0]!, on = tab.key;
  const setOn = (key: string) => setLook(key === 'now' ? '' : key);
  const { data, error, refetch, isPlaceholderData } = useQuery({ queryKey: ['food', 'all', tab.search], queryFn: () => getFoods(tab.search), placeholderData: keepPreviousData });
  const sky = useWeather()?.sky, taste = useMemory().data;
  const now = on === 'now' ? forNow(data?.foods ?? [], { sky, taste }) : undefined, foods = now?.foods ?? data?.foods ?? [];
  const note = !now ? tab.note : tab.note + (now.weather.length ? ` ${now.weather.slice(0, 2).join(' and ')} ${now.weather.length > 1 ? 'are' : 'is'} higher ${{ rainy: 'because it is raining', cool: 'because it is cool', hot: 'because it is hot' }[sky as 'hot']}.` : '') + (now.taste.length ? ' What you often order counts a little too.' : '');
  const query = new URLSearchParams(Object.entries(tab.search).map(([k, v]) => [k === 'category' ? 'cuisine' : k, String(v)])).toString();
  return <section className="disc" aria-labelledby="hd"><div className="in"><div className="sh"><h2 id="hd">Find something good</h2><Link className="link" to={'/explore' + (query && '?' + query)}>See all</Link></div>
    <div className="pills" role="tablist" aria-label="Ways to look" ref={list} onKeyDown={along(tabs, tab, t => setOn(t.key), list)}>{tabs.map(t => <button key={t.key} role="tab" id={'t-' + t.key} data-tab={t.key} aria-controls="found" aria-selected={t.key === on} tabIndex={t.key === on ? 0 : -1} onClick={e => { setOn(t.key); reveal(e.currentTarget); }}><Icon name={t.icon} size={18} />{t.name}</button>)}</div>
    <div role="tabpanel" id="found" aria-labelledby={'t-' + on} aria-busy={isPlaceholderData} className={isPlaceholderData ? 'old' : ''}>{error && !data ? <Failed retry={refetch} /> : !data ? <Skeleton of="cards" n={8} what="Reading today’s menus" />
      : foods.length ? <><p className="soft note">{note}</p><div className="grid" key={isPlaceholderData ? undefined : on}>{foods.slice(0, 8).map(f => <FoodCard key={f.slug} food={f} />)}</div></>
      : <div className="none"><h3>Nothing fits this right now</h3><p className="soft">{data.why?.message}</p></div>}</div></div></section>;
}

function SameDish() {
  const foods = useFoods();
  const [picked, setPicked] = useChoice('compare');
  const shared = (foods ?? []).filter(f => f.kitchens > 1).sort((a, b) => b.kitchens - a.kitchens);
  // A dish named in the address stays in the row even when others have more kitchens.
  const five = shared.slice(0, 5), named = shared.find(f => f.slug === picked);
  const row = named && !five.includes(named) ? [...five.slice(0, 4), named] : five;
  const chosen = named ?? row[0];
  const tabs = useMarker<HTMLDivElement>('[aria-selected=true]');
  const versions = useQuery({ queryKey: ['food', chosen?.slug, undefined], queryFn: () => getFood(chosen!.slug), enabled: !!chosen, placeholderData: keepPreviousData });
  const ready = versions.data?.slug === chosen?.slug;
  if (!chosen) return null;
  const rows = perKitchen(versions.data?.items ?? [], 4);
  const choose = (f: Food) => setPicked(f === row[0] ? '' : f.slug);
  return <section aria-labelledby="hs" className="same"><div className="in"><div className="sh"><h2 id="hs">Same dish, different kitchens</h2></div>
    <div className="pick" role="tablist" aria-label="Dish to compare" ref={tabs} onKeyDown={along(row, chosen, choose, tabs)}>{row.map(f => <button key={f.slug} role="tab" id={'c-' + f.slug} aria-controls="versus" aria-selected={f === chosen} tabIndex={f === chosen ? 0 : -1} onClick={e => { choose(f); reveal(e.currentTarget); }}><Photo name={f.name} sizes="56px" />{f.name}</button>)}</div>
    <div role="tabpanel" id="versus" aria-labelledby={'c-' + chosen.slug} aria-busy={!ready} className={ready ? '' : 'old'}>{rows.length ? <div className="swapin" key={versions.data!.slug}><Versus dishes={rows} same /></div> : <Loading what="Comparing kitchens" />}</div>
    <div className="after"><p className="soft small">The lowest-priced version at each kitchen. Portion sizes are not listed, so they may differ.</p>
      <div className="two"><Link className="btn line" to={dishLink(chosen.best)}>View {chosen.name}</Link><Link className="btn deep" to={`/dish/${chosen.slug}#compare`}>Compare all {chosen.versions} versions</Link></div></div></div></section>;
}

export function Home() {
  useTitle('Nivaala');
  const ask = useAskAnd();
  const go = useNavigate();
  const { working } = useGenie();
  const { data: profile } = useProfile();
  const { data: limits } = useLimits();
  const places = useQuery({ queryKey: ['food', 'kitchens', {}], queryFn: () => getKitchens({}) });
  const usual = useUsual();
  const again = useAgain();
  const last = lastTime(useOrders().data?.orders);
  const ideas = useSameIdeas(useStarters(3).list);
  const kitchens = places.data?.kitchens ?? [];
  // Dishes are counted by what they are, not by the kitchen that makes them. The page behind each link lists the same ones.
  const foods = useFoods(), some = (c: string) => (foods ?? []).filter(f => isKind(f.best, c)).length;
  // A cuisine can be missing because no kitchen here has it, because those are closed or because nothing fits. The page behind the link says which.
  const strict = !!limits && (limits.saved.diet !== 'nonveg' || limits.saved.allergens.length > 0 || Object.keys(limits.order).length > 1 || limits.order.allergens.length > 0);
  // The nearest kitchen of each cuisine first, so the row is not four of a kind.
  const near = [...kitchens].sort((a, b) => a.travel - b.travel), kinds = near.filter((k, i) => near.findIndex(x => x.cuisine === k.cuisine) === i);
  const top = [...kinds, ...near.filter(k => !kinds.includes(k))].slice(0, 4);

  return <><section className="hero"><div className="ht"><p className="hi">{meal().hello}{profile?.name && `, ${profile.name}`}</p><h1>What should {meal().name} taste like?</h1>
    <p className="askai"><GenieMark size={26} /><span><b>Ask Genie, our AI assistant.</b> It reads your whole sentence and asks before it orders.</span></p>
    <Composer big placeholder="Something spicy within ₹300" onSent={() => void go('/genie')} />
    <div className="sug" aria-label="Ideas to ask Genie" role="group">{ideas.map(s => <button key={s.text} disabled={working} onClick={() => ask(s.text)}><Icon name={s.icon} size={17} />{s.text}</button>)}</div><Sky /></div>
    <nav className="street" aria-labelledby="hc"><h2 id="hc" className="sr">What {profile?.city ?? 'your city'} is cooking</h2><ul>{CUISINES.map(c => { const none = !!foods && !some(c); return <li key={c} className={none ? 'off' : ''}><Link to={'/explore?cuisine=' + encodeURIComponent(c)}><Window cuisine={c} closed={none} /><b>{c}</b><small>{!foods ? '\u00a0' : none ? strict ? 'Nothing fits now' : 'None right now' : plural(some(c), 'dish', 'dishes')}</small></Link></li>; })}</ul></nav></section>
    <div className="in"><LimitsLine />
      <div className="quick">{last && <button className="btn line" onClick={() => again(last)}><Icon name="repeat" size={18} />Repeat last order</button>}<button className="btn line" disabled={working} onClick={() => ask('Surprise me')}><Icon name="star" size={18} />Surprise me</button></div>
      {usual?.dish && <section className="usual" aria-labelledby="hu"><Link to={dishLink(usual.dish)} tabIndex={-1} aria-hidden="true"><Photo name={usual.name} sizes="148px" /></Link><div><h2 id="hu">Your usual</h2><p className="big">{usual.dish.name}</p>
        <By id={usual.dish.restaurant_id} name={usual.dish.restaurant}><span className="soft">Delivered {usual.times} times</span></By></div><p className="up"><b>{inr(usual.dish.price)}</b><Minutes of={usual.dish.minutes} /></p><Stepper dish={usual.dish} /></section>}</div>
    <Discover /><SameDish />
    {places.isPending ? null : top.length > 0 && <section className="near" aria-labelledby="hk"><div className="in"><div className="sh"><h2 id="hk">Kitchens open now</h2><Link className="link" to="/explore?show=kitchens">See all {kitchens.length}</Link></div><p className="soft note">Nearest first{kitchens.some(k => k.best.origin === 'city_reference') && ', measured from the city centre'}.</p><div className="kits">{top.map(k => <KitchenCard key={k.id} kitchen={k} />)}</div></div></section>}</>;
}

/** A kitchen is known by its own front, a dish by its photo, so the two lists never look alike. */
export const KitchenCard = ({ kitchen: k }: { kitchen: Awaited<ReturnType<typeof getKitchens>>['kitchens'][number] }) => <article className="kit" style={{ '--wall': wall(k.cuisine) } as CSSProperties}>
  <Link className="kt" to={'/restaurant/' + k.id} tabIndex={-1} aria-hidden="true"><Shopfront id={k.id} name={k.name} cuisine={k.cuisine} /></Link>
  <div className="kb"><h3><Link to={'/restaurant/' + k.id}>{k.name}</Link></h3><p className="facts"><Rating of={k.rating} what="Kitchen rated" /><span>{k.cuisine}</span><span className="mins"><Icon name="scooter" size={17} />{k.travel} min away</span></p>
    {k.menu && <p className="fit"><span>{plural(k.menu.dishes, 'dish fits', 'dishes fit')}</span><span>from <b>{inr(k.menu.from)}</b></span></p>}
    <p className="try"><Photo name={k.best.name} sizes="48px" /><span>Try <Link to={dishLink(k.best)}>{foodName(k.best.name)}</Link></span><b>{inr(k.best.price)}</b></p></div></article>;
