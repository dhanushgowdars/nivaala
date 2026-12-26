import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api, ApiError, offline, type Combination, type MealPlan, type Plan } from '../api.ts';
import { MealCard } from '../meal.tsx';
import { Sure } from '../planning.tsx';
import { Sign } from '../sign.tsx';
import { useCart, useOrdering, useProfile } from '../state.tsx';
import { Art, Failed, Icon, Loading, useTitle, useUi } from '../ui.tsx';
import { inr, listed, meal as mealNow, plural } from '../words.ts';
import { PlanList } from '../planlist.tsx';

// The Meal Planner (9B). It asks the same planner as Genie, by a form in place of a sentence. What was asked is kept in the address, so a
// reload, the way back and a shared link all lead to the same plans. Looking adds nothing and orders nothing.
const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['light', 'Something light'], ['filling', 'Something filling'], ['meal', 'Any meal']] as const;
const CUISINE = ['North Indian', 'South Indian', 'Biryani', 'Chinese', 'Street Food', 'Seafood', 'Healthy'];
const NAMES: Record<Plan['kind'], string> = { recommended: 'Recommended', one: 'All from one kitchen', cheaper: 'Costs less', faster: 'Arrives sooner', other: 'Something different', partial: 'Not everything you asked for', alternative: 'Closest alternative' };
type Found = { limit: number, limited_by: 'asked' | 'saved' | 'order', checked: number, reason?: string, options: Plan[] };

const items = (m: Combination) => m.items.map(i => ({ dish_id: i.id, quantity: i.quantity, expected_price: i.price }));
function Choice({ of: p, n, found, people }: { of: Plan, n: number, found: Found, people: number }) {
  const cart = useCart(), ui = useUi(), go = useNavigate(), q = useQueryClient(), { meal, busy } = useOrdering(), [making, setMaking] = useState(false), [added, setAdded] = useState(false);
  const several = p.parts.length > 1, one = p.parts[0]!, away = !!cart?.items.length && cart.items[0]!.restaurant_id !== one.restaurant_id;
  const put = async (operation: 'add_meal' | 'replace_with_meal') => { if (cart && await meal({ operation, restaurant_id: one.restaurant_id, items: items(one), expected_version: cart.version }, 'The meal is in your order.')) setAdded(true); };
  const make = async () => {
    setMaking(true);
    try {
      const { plan } = await api<{ plan: MealPlan }>('plans', { people, budget: found.limit, parts: p.parts.map(m => ({ restaurant_id: m.restaurant_id, items: items(m) })) });
      q.setQueryData(['plan', plan.id], plan);
      void q.invalidateQueries({ queryKey: ['plans'] });
      await go('/plans/' + plan.id);
    } catch (e) { ui.warn(offline(e) ? 'We could not reach the server. Try again.' : (e as ApiError).body.error ?? 'This plan could not be opened. Look again.'); setMaking(false); }
  };
  const why = p.missing.length ? p.why.filter(w => !/^without /i.test(w)) : p.why;
  return <section className={'pchoice' + (p.missing.length ? ' less' : '')} aria-label={`Plan ${n}, ${NAMES[p.kind]}`}><header><div><em className="best">{NAMES[p.kind]}</em>{several && <h3>{p.parts.length} kitchens, {p.parts.length} separate orders</h3>}</div>
      <p className="ptotal"><b>{inr(p.total)}</b><span className="soft">{several ? 'combined total' : 'order total'}</span></p></header>
    <p className="soft">{plural(people, 'person', 'people')}, about {p.minutes} min{several && ' until the last delivery'}, {inr(p.left)} left of {inr(found.limit)}</p>
    {p.missing.length > 0 && <p className="no"><Icon name="alert" size={17} />Without {listed(p.missing)}{!!p.instead?.length && `. It has ${listed(p.instead)} in its place`}</p>}
    {why.length > 0 && <ul className="gwhy">{why.map(w => <li key={w}><Icon name="check" size={17} />{w[0]!.toUpperCase() + w.slice(1)}</li>)}</ul>}
    <div className="meals">{p.parts.map((m, i) => <MealCard key={m.restaurant_id} of={m} sum={several ? 'Kitchen subtotal' : undefined} label={`${m.restaurant}, plan ${n}`} lead={several ? `${i + 1}. ` : undefined} left={`About ${m.minutes} min for this delivery, an estimate`} />)}</div>
    {several ? <><button className="btn go wide" disabled={making} onClick={() => void make()}>Review and order this plan, {inr(p.total)}</button><p className="soft small">Opens the plan. You check each kitchen and approve each order by itself. Your cart stays as it is.</p></>
      : added && cart?.items.length ? <div className="two"><Link className="btn go" to="/checkout">Review and check out</Link><Link className="btn line" to={'/restaurant/' + one.restaurant_id}>Add more from {one.restaurant}</Link></div>
      : <div className="two"><button className="btn go" disabled={busy || !cart} onClick={() => away ? ui.show(<Sure title="Your order is from another kitchen" yes="Replace my order" no="Keep it" onYes={() => void put('replace_with_meal')}><p>It holds food from {cart!.items[0]!.restaurant_name}. One order comes from one kitchen, so this meal would take its place.</p></Sure>) : void put('add_meal')}>Add this meal, {inr(p.total)}</button>
        <Link className="btn line" to={`/group/new?kitchen=${one.restaurant_id}&meal=${one.items.map(i => `${i.id}*${i.quantity}`).join(',')}`}>Order it with friends</Link></div>}</section>;
}
/** The plans side by side, in the three things that differ. */
const Compared = ({ of }: { of: Plan[] }) => <div className="ptable"><table><caption className="sr">The plans compared</caption><thead><tr><th scope="col">Plan</th><th scope="col">Total</th><th scope="col">Last delivery</th><th scope="col">Kitchens</th></tr></thead>
  <tbody>{of.map((p, i) => <tr key={i}><th scope="row">{i + 1}. {NAMES[p.kind]}</th><td>{inr(p.total)}{p.total === Math.min(...of.map(x => x.total)) && <em>lowest of these</em>}</td><td>{p.minutes} min{p.minutes === Math.min(...of.map(x => x.minutes)) && <em>soonest of these</em>}</td><td>{p.parts.map(m => <span className="pk" key={m.restaurant_id}><Sign id={m.restaurant_id} name={m.restaurant} size={22} />{m.restaurant}</span>)}</td></tr>)}</tbody></table></div>;

export function PlannerPage() {
  useTitle('Meal planner');
  const [q, setQ] = useSearchParams(), { data: profile } = useProfile(), several = q.get('mode') === 'several', asked = q.has('budget');
  const now = mealNow().suit, usual = MEALS.some(([k]) => k === now) ? now : 'meal';
  const foods = (q.get('food') ?? '').split(',').map(s => s.trim()).filter(s => s.length > 1).slice(0, 2), people = Number(q.get('people')) || 2;
  const body = { mode: several ? 'several' : 'one', meal: q.get('meal') ?? usual, people, budget: Number(q.get('budget')), foods, cuisines: q.getAll('cuisine').slice(0, 2), dessert: q.has('dessert'), side: q.has('side'),
    ...(q.get('heat') ? { heat: q.get('heat') } : {}), ...(q.get('minutes') ? { minutes: Number(q.get('minutes')) } : {}) };
  const { data, error, refetch, isFetching } = useQuery({ queryKey: ['food', 'planner', JSON.stringify(body)], enabled: asked && !!profile, queryFn: () => api<Found>('plans/find', body), placeholderData: keepPreviousData, retry: false });
  if (!profile) return <Loading what="Reading your profile" />;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), next = new URLSearchParams({ mode: several ? 'several' : 'one' });
    for (const [k, v] of f) if (String(v).trim()) next.append(k, String(v).trim());
    if (next.toString() === q.toString()) void refetch(); else setQ(next);
    if (matchMedia('(max-width: 1020px)').matches) requestAnimationFrame(() => document.querySelector('.presults')?.scrollIntoView({ behavior: 'smooth' }));
  };
  const turn = (mode: string) => { const next = new URLSearchParams(q); next.set('mode', mode); setQ(next); };
  const wrong = error instanceof ApiError && error.status === 400;
  return <><header className="phead"><h1>Meal planner</h1><p className="lede">Say who eats and what it may cost. You get whole meals from today’s menus, within your diet and allergens, to compare and change.</p></header>
    <div className="pcolumns"><form className="form pform" onSubmit={submit} key={several ? 'several' : 'one'}>
      <div className="seg" role="group" aria-label="How many kitchens"><button type="button" aria-pressed={!several} onClick={() => turn('one')}>One kitchen</button><button type="button" aria-pressed={several} onClick={() => turn('several')}>Several kitchens</button></div>
      <p className="soft small">{several ? 'Each part comes from the kitchen that suits it best. Every kitchen is its own order and delivery.' : 'One order and one delivery. It goes into your cart.'}</p>
      <div className="pair"><label className="fl">Meal<select name="meal" defaultValue={body.meal}>{MEALS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label><label className="fl">People<input name="people" type="number" min="1" max="20" required defaultValue={people} /></label></div>
      <label className="fl"><span>Most for everything together</span><span className="rs"><span aria-hidden="true">₹</span><input name="budget" type="number" inputMode="decimal" min="1" step="0.01" max={profile.budget} required defaultValue={asked ? Math.min(body.budget, profile.budget) : Math.min(profile.budget, 300 * people)} /></span><small>Up to your saved limit, {inr(profile.budget)}.</small></label>
      <fieldset><legend>Have with it</legend><div className="opts"><label><input type="checkbox" name="dessert" value="1" defaultChecked={asked ? body.dessert : several} /><span>Dessert</span></label><label><input type="checkbox" name="side" value="1" defaultChecked={body.side} /><span>A side or starter</span></label></div></fieldset>
      <fieldset><legend>Cuisine <span className="soft">Optional, up to two</span></legend><div className="opts">{CUISINE.map(c => <label key={c}><input type="checkbox" name="cuisine" value={c} defaultChecked={body.cuisines.includes(c)} onChange={e => { const on = e.currentTarget.form!.querySelectorAll<HTMLInputElement>('[name=cuisine]:checked'); if (on.length > 2) e.currentTarget.checked = false; }} /><span>{c}</span></label>)}</div></fieldset>
      <label className="fl"><span>Dishes you want <span className="soft">Optional</span></span><input name="food" maxLength={80} defaultValue={foods.join(', ')} placeholder={several ? 'biryani, masala dosa' : 'paneer'} /><small>One or two, with a comma between them.</small></label>
      <div className="pair"><label className="fl">Spice<select name="heat" defaultValue={q.get('heat') ?? ''}><option value="">Any</option><option value="mild">Mild</option><option value="hot">Spicy</option></select></label><label className="fl">Delivered within<select name="minutes" defaultValue={q.get('minutes') ?? ''}><option value="">Any time</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select></label></div>
      <button className="btn go wide" disabled={isFetching}>{isFetching ? 'Looking at every menu' : asked ? 'Plan again' : 'Plan this meal'}</button></form>
      <section className="presults" aria-label="Plans" aria-busy={isFetching}>
        {!asked ? <div className="pempty"><Art of="plate" /><h2>Your plans appear here</h2><p className="soft">Up to three whole meals, compared by price and time. Nothing is added or ordered until you say so.</p><PlanList all /></div>
          : error ? wrong ? <p className="alert" role="alert"><b>Those details do not work.</b> Use letters for dishes, and an amount within your saved limit.</p> : <Failed retry={refetch} />
          : !data ? <Loading what="Looking at every open kitchen" />
          : <div className={isFetching ? 'old' : ''}><p role="status"><b>{data.options.length ? plural(data.options.length, 'plan', 'plans') : 'No plan fits'}</b> <span className="soft">from {plural(data.checked, 'open kitchen', 'open kitchens')} in {profile.city}{data.limited_by === 'order' && `. Your limit for this order, ${inr(data.limit)}, counts`}{data.limited_by === 'saved' && data.limit < body.budget && `. Your saved limit, ${inr(data.limit)}, counts`}</span></p>
            {data.reason && <p className="alert">{data.reason} Your diet, allergens and limit are as they were.{!several && !data.options.length && <> <button className="link" onClick={() => turn('several')}>Try several kitchens</button></>}</p>}
            {data.options.length > 1 && <Compared of={data.options} />}
            <div className={several ? '' : 'pgrid'}>{data.options.map((p, i) => <Choice key={p.parts.map(m => m.items.map(x => x.id + x.quantity).join()).join('|')} of={p} n={i + 1} found={data} people={people} />)}</div>
            {data.options.length > 0 && <p className="soft small">Portion sizes are not listed. The count is one main dish for each person, and you can change every quantity. Times are estimates.</p>}</div>}</section></div></>;
}
