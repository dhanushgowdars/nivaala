import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { getFood, getFoods, getKitchens, type Dish, type Food } from '../api.ts';
import { Compare, DishCard, DishRow, LimitsLine, Stepper, Why } from '../parts.tsx';
import { useOrders, useProfile } from '../state.tsx';
import { Failed, Loading, Photo, Rating, useTitle } from '../ui.tsx';
import { dishLink, foodName, inr, meal, plural } from '../words.ts';
import { Composer, useAskAnd } from './Genie.tsx';
import { useNavigate } from 'react-router';

const pictures: Record<string, string> = { 'South Indian': 'Masala Dosa', Desserts: 'Gulab Jamun', Chinese: 'Veg Hakka Noodles', 'North Indian': 'Dal Makhani', 'Street Food': 'Pav Bhaji', Healthy: 'Quinoa Salad', Biryani: 'Veg Dum Biryani', Seafood: 'Fish Fry' };

/** The dish delivered most often, once it has arrived at least twice. Read from this person's own orders. */
function useUsual() {
  const { data } = useOrders();
  const counts = new Map<string, { times: number, name: string }>();
  for (const o of data?.orders ?? []) if (o.status === 'DELIVERED') for (const l of o.items) counts.set(l.dish_id, { times: (counts.get(l.dish_id)?.times ?? 0) + 1, name: l.name });
  const [id, top] = [...counts].sort((a, b) => b[1].times - a[1].times)[0] ?? [];
  const known = !!top && top.times > 1;
  const slug = known ? foodName(top.name).toLowerCase().replace(/[^a-z0-9]+/g, '-') : '';
  const { data: now } = useQuery({ queryKey: ['food', slug, id], queryFn: () => getFood(slug, id), enabled: known });
  const dish = now?.items.find(d => d.id === id);
  return known ? { ...top, dish } : undefined;
}

export function Home() {
  useTitle('Nivaala');
  const ask = useAskAnd();
  const go = useNavigate();
  const { data: profile } = useProfile();
  const time = meal();
  const all = useQuery({ queryKey: ['food', 'all', {}], queryFn: () => getFoods({}) });
  const fast = useQuery({ queryKey: ['food', 'all', { max_eta_minutes: 30, mode: 'fastest' }], queryFn: () => getFoods({ max_eta_minutes: 30, mode: 'fastest' }) });
  const cheap = useQuery({ queryKey: ['food', 'all', { max_price: 150, mode: 'best_value' }], queryFn: () => getFoods({ max_price: 150, mode: 'best_value' }) });
  const places = useQuery({ queryKey: ['food', 'kitchens', {}], queryFn: () => getKitchens({}) });
  const usual = useUsual();
  const [picked, setPicked] = useState<string>();
  const foods = all.data?.foods ?? [];
  const now = [...foods].sort((a, b) => place(a, time.foods) - place(b, time.foods));
  const spicy = now.find(f => f.best.spice >= 3 && !now.slice(0, 3).includes(f))?.best;
  const shared = foods.filter(f => f.kitchens > 1).sort((a, b) => b.kitchens - a.kitchens).slice(0, 5);
  const chosen = shared.find(f => f.slug === picked) ?? shared[0];
  const versions = useQuery({ queryKey: ['food', chosen?.slug, undefined], queryFn: () => getFood(chosen!.slug), enabled: !!chosen });
  const kitchens = places.data?.kitchens ?? [];
  const cuisines = Object.entries(Object.groupBy(kitchens, k => k.cuisine)).map(([name, list]) => [name, list!.length] as const).sort((a, b) => b[1] - a[1]);
  const rows: Dish[] = [];
  for (const d of [...versions.data?.items ?? []].sort((a, b) => a.price - b.price)) if (rows.length < 4 && !rows.some(r => r.restaurant_id === d.restaurant_id)) rows.push(d);

  return <><section className="hero"><div className="in"><div className="ht"><p className="hi">{time.hello}</p><h1>What should {time.name} taste like?</h1>
    <Composer big placeholder="Something spicy within ₹300" onSent={() => void go('/genie')} />
    <div className="sug"><span>Try</span>{['What arrives in 20 minutes?', 'Meetha kuch, 150 tak', 'Veg biryani, not too spicy'].map(q => <button key={q} onClick={() => ask(q)}>{q}</button>)}</div></div>
    <div className="win">{now.slice(0, 3).map((f, i) => <Link key={f.slug} to={dishLink(f.best)} className={'w' + i}><span className="pic"><Photo name={f.name} sizes={i ? '280px' : '560px'} eager /></span><b>{f.name}</b><small>{inr(f.best.price)}, {f.best.minutes} min</small></Link>)}</div></div></section>
    <div className="in"><LimitsLine />
      {all.isPending && <Loading what="Reading today’s menus" />}{all.error && !all.data && <Failed retry={all.refetch} />}
      {all.data && !foods.length && <div className="none"><h2>Nothing fits all your limits right now</h2><p className="soft">{all.data.why?.message}</p></div>}
      {usual?.dish && <section className="usual" aria-labelledby="hu"><Link to={dishLink(usual.dish)} tabIndex={-1} aria-hidden="true"><Photo name={usual.name} sizes="148px" /></Link><div><h2 id="hu">Your usual</h2><p className="big">{usual.dish.name}</p>
        <p className="soft">{usual.dish.restaurant}. Delivered {usual.times} times.</p></div><p className="up"><b>{inr(usual.dish.price)}</b><span>{usual.dish.minutes} min, open now</span></p><Stepper dish={usual.dish} /></section>}
      {cuisines.length > 0 && <section aria-labelledby="hc"><h2 id="hc">What {profile?.city} is cooking</h2><ul className="cats">{cuisines.map(([c, n]) => <li key={c}><Link to={'/explore?cuisine=' + encodeURIComponent(c)}><span className="pic"><Photo name={pictures[c] ?? c} sizes="200px" /></span><b>{c}</b><small>{plural(n, 'kitchen')} open</small></Link></li>)}</ul></section>}
      {!!fast.data?.foods.length && <section aria-labelledby="hf"><div className="sh"><h2 id="hf">At your door in 30 minutes</h2><Link className="link" to="/explore?max_eta_minutes=30&mode=fastest">See all</Link></div>
        <div className="scroll" tabIndex={0} role="region" aria-label="Fast dishes">{fast.data.foods.slice(0, 8).map(f => <DishCard key={f.slug} dish={f.best} note={`${f.best.prep} to cook, ${f.best.travel} to travel`} />)}</div></section>}</div>
    <section className="ask" aria-labelledby="ha"><div className="in"><div><h2 id="ha">Too many conditions? Say them all.</h2><p>Genie checks taste, price, time and allergens together, then shows how each dish fits. It never orders without your approval.</p>
      <p className="q">“Kuch teekha, 300 tak, moongfali nahi, 30 minute mein”</p><button className="btn go" onClick={() => ask('Kuch teekha, 300 tak, moongfali nahi, 30 minute mein')}>Ask exactly this</button></div>
      {spicy && <div className="demo"><Photo name={spicy.name} sizes="400px" /><div><h3><Link to={dishLink(spicy)}>{spicy.name}</Link></h3><h4>Why this fits</h4><Why dish={spicy} /></div></div>}</div></section>
    <div className="in"><div className="split">{now.length > 3 && <section aria-labelledby="hb"><div className="sh"><h2 id="hb">More for {time.name}</h2></div><div className="rows">{now.slice(3, 8).map(f => <DishRow key={f.slug} dish={f.best} />)}</div></section>}
      {!!cheap.data?.foods.length && <section aria-labelledby="hp"><div className="sh"><h2 id="hp">₹150 or less</h2><Link className="link" to="/explore?max_price=150&mode=lowest_price">See all</Link></div><div className="rows">{cheap.data.foods.slice(0, 5).map(f => <DishRow key={f.slug} dish={f.best} />)}</div></section>}</div>
      {chosen && <section aria-labelledby="hs" className="same"><h2 id="hs">Same dish, different kitchens</h2><p className="soft">Compare price, time and ratings before you choose.</p><div className="pick" role="group" aria-label="Dish to compare">{shared.map(f => <button key={f.slug} aria-pressed={f === chosen} onClick={() => setPicked(f.slug)}>{f.name}</button>)}</div>
        <div className="sg"><Link className="pic" to={`/dish/${chosen.slug}`} aria-label={chosen.name}><Photo name={chosen.name} sizes="300px" /></Link>{rows.length ? <Compare dishes={rows} same /> : <Loading what="Comparing kitchens" />}</div></section>}
      {kitchens.length > 0 && <section aria-labelledby="hk"><div className="sh"><h2 id="hk">Kitchens open now</h2><Link className="link" to="/explore?show=kitchens">See all</Link></div><div className="kits">{[...kitchens].sort((a, b) => b.rating - a.rating).slice(0, 4).map(k => <KitchenCard key={k.id} kitchen={k} />)}</div></section>}</div></>;
}
const place = (f: Food, order: string[]) => { const i = order.indexOf(f.slug); return i < 0 ? 99 : i; };

export const KitchenCard = ({ kitchen: k }: { kitchen: Awaited<ReturnType<typeof getKitchens>>['kitchens'][number] }) => <article className="kit"><Link className="ph" to={'/restaurant/' + k.id} tabIndex={-1} aria-hidden="true"><Photo name={k.best.name} /></Link>
  <h3><Link to={'/restaurant/' + k.id}>{k.name}</Link></h3><p className="soft">{k.cuisine}, {k.travel} min away</p><p className="facts"><Rating of={k.rating} what="Kitchen rated" /><span>{foodName(k.best.name)}, {inr(k.best.price)}</span></p></article>;
