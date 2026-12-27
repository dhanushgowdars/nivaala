import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api, ApiError, offline, type Combination, type Diet, type MealPlan, type Plan } from '../api.ts';
import { AmountField } from '../amount.tsx';
import { Compared, PlanCard } from '../planview.tsx';
import { Sure } from '../planning.tsx';
import { useCart, useOrdering, useProfile } from '../state.tsx';
import { Failed, Icon, Loading, useTitle, useUi } from '../ui.tsx';
import { allergen, DIETS, inr, listed, meal as mealNow, plural } from '../words.ts';
import { PlanList } from '../planlist.tsx';

// The Meal Planner (9B). It asks the same planner as Genie, by a form in place of a sentence. What was asked is kept in the address, so a
// reload, the way back and a shared link all lead to the same plans. Looking adds nothing and orders nothing.
const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['light', 'Something light'], ['filling', 'Something filling'], ['meal', 'Any meal']] as const;
const CUISINE = ['North Indian', 'South Indian', 'Biryani', 'Chinese', 'Street Food', 'Seafood', 'Healthy'];
const MODES = [['one', 'One kitchen', 'One order and one delivery'], ['several', 'Several kitchens', 'Each part from where it is good, as separate orders'], ['both', 'Compare both', 'See one kitchen and several next to each other']] as const;
type Change = { say: string, from: number, kitchens: number, set: Partial<Record<'match' | 'mode', string> & { cuisines: string[], foods: string[], dessert: boolean, side: boolean, budget: number, minutes: null, heat: null }> };
type Found = { limit: number, limited_by: 'asked' | 'saved' | 'order', checked: number, kept: { city: string, diet: Diet, allergens: string[] }, asked: { name: string, quantity: number }[], reason?: string, note?: string, also?: string, weather?: { sky: string, city: string, condition: string }, changes: Change[], options: Plan[] };

const items = (m: Combination) => m.items.map(i => ({ dish_id: i.id, quantity: i.quantity, expected_price: i.price }));
function Choice({ of: p, n, found, people }: { of: Plan, n: number, found: Found, people: number }) {
  const cart = useCart(), ui = useUi(), go = useNavigate(), q = useQueryClient(), { meal, busy } = useOrdering(), [making, setMaking] = useState(false), [added, setAdded] = useState(false);
  const several = p.parts.length > 1, one = p.parts[0]!, away = !!cart?.items.length && cart.items[0]!.restaurant_id !== one.restaurant_id;
  /** Food of the same kitchen that waits in the order. The amount of this meal is the limit of the whole order. */ const crowded = !several && !away && !!cart?.items.length && cart.total + p.total > found.limit + 1e-9;
  const put = async (operation: 'add_meal' | 'replace_with_meal') => { if (cart && await meal({ operation, restaurant_id: one.restaurant_id, items: items(one), expected_version: cart.version, ...(found.limited_by === 'saved' ? {} : { cap: { mode: 'up_to', amount: found.limit } }) }, 'The meal is in your order.')) setAdded(true); };
  const make = async () => {
    setMaking(true);
    try {
      const { plan } = await api<{ plan: MealPlan }>('plans', { people, budget: found.limit, parts: p.parts.map(m => ({ restaurant_id: m.restaurant_id, items: items(m) })) });
      q.setQueryData(['plan', plan.id], plan);
      void q.invalidateQueries({ queryKey: ['plans'] });
      await go('/plans/' + plan.id);
    } catch (e) { ui.warn(offline(e) ? 'We could not reach the server. Try again.' : (e as ApiError).body.error ?? 'This plan could not be opened. Look again.'); setMaking(false); }
  };
  const review = <><button className="btn go wide" disabled={making} onClick={() => void make()}>Review and order, {inr(p.total)}</button><p className="soft small">You check each kitchen and approve each order by itself. Your cart stays as it is.</p></>;
  return <PlanCard of={p} name={`Option ${n}`} why={p.why?.[0]} first={n === 1 && found.options.length > 1} limit={found.limit}>
    {several ? review : added && cart?.items.length ? <div className="two"><Link className="btn go" to="/checkout">Review and check out</Link><Link className="btn line" to={'/restaurant/' + one.restaurant_id}>Add more from {one.restaurant}</Link></div>
      : <><button className="btn go wide" disabled={busy || !cart} onClick={() => away ? ui.show(<Sure title="Your order is from another kitchen" yes="Replace my order" no="Keep it" onYes={() => void put('replace_with_meal')}><p>It holds food from {cart!.items[0]!.restaurant_name}. One order comes from one kitchen, so this meal would take its place.</p></Sure>)
        : crowded ? ui.show(<Sure title={`Together that is more than ${inr(found.limit)}`} yes="Replace my order" no="Keep it" onYes={() => void put('replace_with_meal')}><p>Your order already holds {inr(cart!.total)} of food from {one.restaurant}. With this meal it would cost {inr(cart!.total + p.total)}, {inr(+(cart!.total + p.total - found.limit).toFixed(2))} over the {inr(found.limit)} for this meal.</p></Sure>) : void put('add_meal')}>Add to my order, {inr(p.total)}</button>
        <Link className="btn line wide" to={`/group/new?kitchen=${one.restaurant_id}&meal=${one.items.map(i => `${i.id}*${i.quantity}`).join(',')}&limit=${found.limit}`}>Order it with friends</Link></>}</PlanCard>;
}

const people_ = (n: number) => plural(n, 'person', 'people');
/** The request in one line, so it can be read and changed while the plans are on screen. */
function Brief({ q, body, onChange }: { q: URLSearchParams, body: { mode: string, meal: string, people: number, budget: number, foods: string[], cuisines: string[], dessert: boolean, side: boolean }, onChange: () => void }) {
  const either = body.cuisines.length > 1 ? q.get('match') === 'both' ? ' and ' : ' or ' : '';
  const tags = [MEALS.find(([k]) => k === body.meal)?.[1], people_(body.people), `Up to ${inr(body.budget)}`, ...body.foods, body.cuisines.join(either), body.dessert && 'Dessert', body.side && 'Side or starter', q.get('heat') === 'hot' ? 'Spicy' : q.get('heat') && 'Mild', q.get('minutes') && `Within ${q.get('minutes')} min`, MODES.find(([k]) => k === body.mode)?.[1]].filter(Boolean);
  return <div className="brief"><ul aria-label="What you asked for">{tags.map(t => <li key={String(t)}>{t}</li>)}</ul><button className="btn line" onClick={onChange}><Icon name="edit" size={18} />Change</button></div>;
}

export function PlannerPage() {
  useTitle('Meal planner');
  const [q, setQ] = useSearchParams(), { data: profile } = useProfile(), asked = q.has('budget'), [editing, setEditing] = useState(false), [two, setTwo] = useState(q.getAll('cuisine').length > 1);
  const now = mealNow().suit, usual = MEALS.some(([k]) => k === now) ? now : 'meal', results = useRef<HTMLElement>(null);
  const foods = (q.get('food') ?? '').split(',').map(s => s.trim()).filter(s => s.length > 1).slice(0, 2), people = Number(q.get('people')) || 2, mode = MODES.some(([k]) => k === q.get('mode')) ? q.get('mode')! : 'both';
  const body = { mode, meal: q.get('meal') ?? usual, people, budget: Number(q.get('budget')), foods, cuisines: q.getAll('cuisine').slice(0, 2), match: q.get('match') === 'both' ? 'both' : 'either', dessert: q.has('dessert'), side: q.has('side'),
    ...(q.get('heat') ? { heat: q.get('heat') } : {}), ...(q.get('minutes') ? { minutes: Number(q.get('minutes')) } : {}) };
  const { data, error, refetch, isFetching } = useQuery({ queryKey: ['food', 'planner', JSON.stringify(body)], enabled: asked && !!profile, queryFn: () => api<Found>('plans/find', body), placeholderData: keepPreviousData, retry: false });
  if (!profile) return <Loading what="Reading your profile" />;
  const look = (next: URLSearchParams) => { if (next.toString() === q.toString()) void refetch(); else setQ(next); setEditing(false); setTwo(next.getAll('cuisine').length > 1); requestAnimationFrame(() => { results.current?.focus({ preventScroll: true }); scrollTo({ top: 0, behavior: 'instant' }); }); };
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const next = new URLSearchParams(); for (const [k, v] of new FormData(e.currentTarget)) if (String(v).trim()) next.append(k, String(v).trim()); look(next); };
  /** One requirement changed by the person, exactly as the button says. */
  const change = ({ set }: Change) => {
    const next = new URLSearchParams(q);
    for (const [k, v] of Object.entries(set)) { const key = k === 'cuisines' ? 'cuisine' : k === 'foods' ? 'food' : k; next.delete(key); if (k === 'cuisines') for (const c of v as string[]) next.append(key, c); else if (k === 'foods') { if ((v as string[]).length) next.set(key, (v as string[]).join(', ')); } else if (v === true) next.set(key, '1'); else if (v) next.set(key, String(v)); }
    look(next);
  };
  const wrong = error instanceof ApiError && error.status === 400, open = !asked || editing || wrong, whole = data?.options.filter(p => !p.missing.length) ?? [], less = data?.options.filter(p => p.missing.length) ?? [];
  const diet = [profile.diet !== 'nonveg' && DIETS[profile.diet], profile.allergens.length > 0 && `no ${profile.allergens.map(allergen).join(', ')}`].filter(Boolean).join(', ');
  const kept = <p className="pkept"><Icon name="shield" size={20} /><span><b>Always kept:</b> {diet || 'no diet or allergens are saved'}. Open kitchens in {profile.city} only. <Link to="/profile">Change in your profile</Link></span></p>;
  const cards = (list: Plan[]) => <div className={'pgrid of' + Math.min(list.length, 4)}>{list.map(p => <Choice key={p.parts.map(m => m.items.map(x => x.id + x.quantity).join()).join('|')} of={p} n={data!.options.indexOf(p) + 1} found={data!} people={people} />)}</div>;
  return <><header className="phead"><h1>Meal planner</h1>{open && <p className="lede">Say who eats, what has to be there and what it may cost. You get whole meals from today’s menus to compare.</p>}</header>
    {open ? <form className="form pform" onSubmit={submit} key={q.toString()}>
      <fieldset><legend>Which meal?</legend><div className="opts">{MEALS.map(([k, v]) => <label key={k}><input type="radio" name="meal" value={k} defaultChecked={body.meal === k} /><span>{v}</span></label>)}</div></fieldset>
      <div className="prow"><label className="fl">People<input name="people" type="number" inputMode="numeric" min="1" max="20" required defaultValue={people} /><small>One main dish each</small></label>
        <label className="fl">Delivered within<select name="minutes" defaultValue={q.get('minutes') ?? ''}><option value="">Any time</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select></label>
        <label className="fl">Spice<select name="heat" defaultValue={q.get('heat') ?? ''}><option value="">Any</option><option value="mild">Mild</option><option value="hot">Spicy</option></select></label></div>
      <AmountField label="Total budget for this meal" value={asked ? Math.min(body.budget, profile.budget) : Math.min(profile.budget, 300 * people)} max={profile.budget} tooMuch={`${inr(profile.budget)} is the order limit in your profile. Change it there if you want more.`}><p className="soft small">{asked ? 'For everybody together, this time only.' : 'Our suggestion for everybody together, this time only. Change it to what you want to spend.'} The order limit in your profile, {inr(profile.budget)}, stays as it is.</p></AmountField>
      <fieldset><legend>Where may it come from?</legend><div className="pmodes">{MODES.map(([k, name, what]) => <label key={k}><input type="radio" name="mode" value={k} defaultChecked={mode === k} /><span><b>{name}</b><small>{what}</small></span></label>)}</div></fieldset>
      <fieldset><legend>Cuisine of the main dishes <span className="soft">Up to two, or none for any</span></legend><div className="opts">{CUISINE.map(c => <label key={c}><input type="checkbox" name="cuisine" value={c} defaultChecked={body.cuisines.includes(c)} onChange={e => { const on = e.currentTarget.form!.querySelectorAll<HTMLInputElement>('[name=cuisine]:checked'); if (on.length > 2) e.currentTarget.checked = false; setTwo(on.length > 1); }} /><span>{c}</span></label>)}</div>
        {two && <div className="pmatch" role="radiogroup" aria-label="With two cuisines"><label><input type="radio" name="match" value="either" defaultChecked={body.match === 'either'} />Either one is fine</label><label><input type="radio" name="match" value="both" defaultChecked={body.match === 'both'} />I want main dishes of both</label></div>}</fieldset>
      <div className="prow must"><label className="fl"><span>Must include these dishes</span><input name="food" maxLength={80} defaultValue={foods.join(', ')} placeholder="For example biryani, masala dosa" /><small>One or two, with a comma. Leave empty for our choice</small></label>
        <fieldset><legend>Must also have</legend><div className="opts"><label><input type="checkbox" name="dessert" value="1" defaultChecked={body.dessert} /><span>Dessert</span></label><label><input type="checkbox" name="side" value="1" defaultChecked={body.side} /><span>Side or starter</span></label></div></fieldset></div>
      {kept}
      <div className="pgo"><button className="btn go" disabled={isFetching}><Icon name="search" size={20} />{isFetching ? 'Looking at every menu' : 'Find meals'}</button>{asked && !wrong && <button type="button" className="btn quiet" onClick={() => setEditing(false)}>Back to the plans</button>}</div></form> : <Brief q={q} body={body} onChange={() => setEditing(true)} />}
    {(!asked || !isFetching) && <PlanList all={!asked} />}
    <section className="presults" ref={results} tabIndex={-1} aria-label="Plans" aria-busy={isFetching} hidden={editing}>
      {!asked ? null
        : error ? wrong ? <p className="alert" role="alert"><b>Those details do not work.</b> Use letters for dishes, and an amount within the order limit in your profile.</p> : <Failed retry={refetch} />
        : !data ? <Loading what="Looking at every open kitchen" />
        : <div className={isFetching ? 'old' : ''}>
          {whole.length > 0 ? <><div className="pfound" role="status"><h2>{whole.length === 1 ? 'One complete meal' : `${whole.length} complete meals`} for {people_(people)}</h2><p className="soft">Each has {listed(data.asked.map(a => a.name === 'main course from another kitchen' ? 'a second kitchen' : `${a.quantity} × ${a.name}`))}. Compared across {plural(data.checked, 'open kitchen', 'open kitchens')} in {data.kept.city}.</p></div>
              {data.weather && <p className="pnote"><Icon name={data.weather.sky === 'rainy' ? 'rain' : data.weather.sky === 'hot' ? 'sun' : 'cloud'} size={19} />{data.weather.condition} in {data.weather.city} now, so meals that suit it come a little earlier. Nothing is left out because of it.</p>}
              {[data.note, data.also].filter(Boolean).map(t => <p className="pnote" key={t}><Icon name="info" size={19} />{t}</p>)}<Compared of={whole} name={i => `Option ${i + 1}`} />{cards(whole)}</>
            : <><div className="pnone" role="status"><h2>No meal has everything you asked for</h2><p>{data.reason?.replace(/^I could not find all of it: (.)/, (_, l: string) => l.toUpperCase())}</p><p className="soft">Nothing was changed for you. Your diet, allergens and budget count as before.</p>
                {data.changes.length > 0 && <><h3>{data.changes.some(c => Object.keys(c.set).length > 1 && c.say.includes(', and ')) ? 'Change these and it works' : 'Change one thing and it works'}</h3><ul className="pchange">{data.changes.map(c => <li key={c.say}><button className="btn line" disabled={isFetching} onClick={() => change(c)}>{c.say}</button><span className="soft">Complete meals from {inr(c.from)}, {plural(c.kitchens, 'kitchen', 'kitchens')}</span></li>)}</ul></>}</div>
              {less.length > 0 && <><div className="pfound"><h2>Closest, but not complete</h2><p className="soft">Main dishes for everybody, without the rest.</p></div>{cards(less)}</>}</>}
          {data.limited_by !== 'asked' && data.limit < body.budget && <p className="soft small">{data.limited_by === 'order' ? 'Your limit for this order' : 'The order limit in your profile'}, {inr(data.limit)}, counts here.</p>}
          {data.options.length > 0 && <p className="soft small">Menus do not list portion sizes, so we count one main dish for each person. You can change every quantity before you order. Delivery times are estimates.</p>}</div>}</section></>;
}
