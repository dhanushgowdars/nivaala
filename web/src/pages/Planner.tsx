import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, ApiError, type Combination, type Diet, type Plan } from '../api.ts';
import { AmountField } from '../amount.tsx';
import { Compared, PlanCard } from '../planview.tsx';
import { Sure } from '../planning.tsx';
import { OwnMeal, Take, useOwn } from '../ownmeal.tsx';
import { useProfile, useUser } from '../state.tsx';
import { Failed, Icon, Loading, useMarker, useTitle, useUi } from '../ui.tsx';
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
function Choice({ of: p, n, found, people, onCustomize }: { of: Plan, n: number, found: Found, people: number, onCustomize: () => void }) {
  return <PlanCard of={p} name={`Option ${n}`} why={p.why?.slice(0, 2).join(', and ')} first={n === 1 && found.options.length > 1} limit={found.limit}>
    <Take parts={p.parts.map(m => ({ restaurant_id: m.restaurant_id, restaurant: m.restaurant, items: items(m) }))} total={p.total} limit={found.limit} saved={found.limited_by === 'saved'} people={people} />
    <button className="btn line wide" onClick={onCustomize}><Icon name="edit" size={18} />Customize this meal<span className="sr">, option {n}</span></button></PlanCard>;
}

const people_ = (n: number) => plural(n, 'person', 'people');
/** The request in one line, so it can be read and changed while the plans are on screen. */
function Brief({ q, body, onChange, onFoods }: { q: URLSearchParams, body: { mode: string, meal: string, people: number, budget: number, foods: string[], cuisines: string[], dessert: boolean, side: boolean }, onChange: () => void, /** Other dishes, and everything else as it was. */ onFoods: (foods: string) => void }) {
  const either = body.cuisines.length > 1 ? q.get('match') === 'both' ? ' and ' : ' or ' : '';
  const tags = [MEALS.find(([k]) => k === body.meal)?.[1], people_(body.people), `Up to ${inr(body.budget)}`, ...body.foods, body.cuisines.join(either), body.dessert && 'Dessert', body.side && 'Side or starter', q.get('heat') === 'hot' ? 'Spicy' : q.get('heat') && 'Mild', q.get('minutes') && `Within ${q.get('minutes')} min`, MODES.find(([k]) => k === body.mode)?.[1]].filter(Boolean);
  return <div className="brief"><ul aria-label="What you asked for">{tags.map(t => <li key={String(t)}>{t}</li>)}</ul><button className="btn line" onClick={onChange}><Icon name="edit" size={18} />Change</button>
    <form className="bfood" onSubmit={e => { e.preventDefault(); onFoods(String(new FormData(e.currentTarget).get('food') ?? '').trim()); }}><label className="fl" htmlFor="bfood">Dishes you want in it</label><input id="bfood" name="food" key={body.foods.join()} maxLength={80} defaultValue={body.foods.join(', ')} placeholder="One or two, for example biryani, masala dosa" /><button className="btn line">Find again</button></form></div>;
}

export function PlannerPage() {
  useTitle('Meal planner');
  const [q, setQ] = useSearchParams(), { data: profile } = useProfile(), asked = q.has('budget'), [editing, setEditing] = useState(false), [two, setTwo] = useState(q.getAll('cuisine').length > 1);
  const { data: user } = useUser(), ui = useUi(), own = useOwn(user?.id, profile?.city), mine = q.get('view') === 'own', ways = useMarker<HTMLDivElement>('[aria-pressed=true]');
  const now = mealNow().suit, usual = MEALS.some(([k]) => k === now) ? now : 'meal', results = useRef<HTMLElement>(null);
  const foods = (q.get('food') ?? '').split(',').map(s => s.trim()).filter(s => s.length > 1).slice(0, 2), people = Number(q.get('people')) || 2, mode = MODES.some(([k]) => k === q.get('mode')) ? q.get('mode')! : 'both';
  const body = { mode, meal: q.get('meal') ?? usual, people, budget: Number(q.get('budget')), foods, cuisines: q.getAll('cuisine').slice(0, 2), match: q.get('match') === 'both' ? 'both' : 'either', dessert: q.has('dessert'), side: q.has('side'),
    ...(q.get('heat') ? { heat: q.get('heat') } : {}), ...(q.get('minutes') ? { minutes: Number(q.get('minutes')) } : {}) };
  const { data, error, refetch, isFetching } = useQuery({ queryKey: ['food', 'planner', JSON.stringify(body)], enabled: asked && !mine && !!profile, queryFn: () => api<Found>('plans/find', body), placeholderData: keepPreviousData, retry: false });
  if (!profile) return <Loading what="Reading your profile" />;
  const look = (next: URLSearchParams) => { if (next.toString() === q.toString()) void refetch(); else setQ(next); setEditing(false); setTwo(next.getAll('cuisine').length > 1); requestAnimationFrame(() => { results.current?.focus({ preventScroll: true }); scrollTo({ top: 0, behavior: 'instant' }); }); };
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const next = new URLSearchParams(); for (const [k, v] of new FormData(e.currentTarget)) if (String(v).trim()) next.append(k, String(v).trim()); look(next); };
  const turn = (to: boolean) => { const next = new URLSearchParams(q); if (to) next.set('view', 'own'); else next.delete('view'); setQ(next); setEditing(false); };
  /** A suggested meal as the beginning of one's own. What was chosen before is only given up on a yes. */
  const customize = (p: Plan) => {
    const lines = p.parts.flatMap(m => m.items.map(({ quantity, role: _, ...dish }) => ({ dish: { ...dish, restaurant_id: m.restaurant_id, restaurant: m.restaurant }, quantity }))), begin = () => { own.put({ lines, people, budget: data!.limit }); turn(true); scrollTo({ top: 0, behavior: 'instant' }); };
    const same = own.lines.length === lines.length && lines.every(l => own.lines.some(o => o.dish.id === l.dish.id && o.quantity === l.quantity));
    if (own.lines.length && !same) ui.show(<Sure title="Start from this meal?" yes="Start from this one" no="Keep mine" onYes={begin}><p>You already put a meal together with {plural(own.count, 'dish', 'dishes')}. This one would take its place.</p></Sure>); else begin();
  };
  const suggest = (wanted: string[], n: number, budget: number) => { const next = new URLSearchParams(q); next.delete('view'); for (const [k, v] of Object.entries({ people: n, budget, food: wanted.join(', ') })) next.set(k, String(v)); look(next); };
  /** One requirement changed by the person, exactly as the button says. */
  const change = ({ set }: Change) => {
    const next = new URLSearchParams(q);
    for (const [k, v] of Object.entries(set)) { const key = k === 'cuisines' ? 'cuisine' : k === 'foods' ? 'food' : k; next.delete(key); if (k === 'cuisines') for (const c of v as string[]) next.append(key, c); else if (k === 'foods') { if ((v as string[]).length) next.set(key, (v as string[]).join(', ')); } else if (v === true) next.set(key, '1'); else if (v) next.set(key, String(v)); }
    look(next);
  };
  const wrong = error instanceof ApiError && error.status === 400, open = !asked || editing || wrong, whole = data?.options.filter(p => !p.missing.length) ?? [], less = data?.options.filter(p => p.missing.length) ?? [];
  const diet = [profile.diet !== 'nonveg' && DIETS[profile.diet], profile.allergens.length > 0 && `no ${profile.allergens.map(allergen).join(', ')}`].filter(Boolean).join(', ');
  const kept = <p className="pkept"><Icon name="shield" size={20} /><span><b>Always kept:</b> {diet || 'no diet or allergens are saved'}. Open kitchens in {profile.city} only. <Link to="/profile">Change in your profile</Link></span></p>;
  const cards = (list: Plan[]) => <div className={'pgrid of' + Math.min(list.length, 4)}>{list.map(p => <Choice key={p.parts.map(m => m.items.map(x => x.id + x.quantity).join()).join('|')} of={p} n={data!.options.indexOf(p) + 1} found={data!} people={people} onCustomize={() => customize(p)} />)}</div>;
  const top = <div className="ptop"><header className="phead"><h1>Meal planner</h1>{(open || mine) && <p className="lede">{mine ? 'Choose the dishes you want and how many of each. Order them when the meal is as you like it.' : 'Say who eats, what has to be there and what it may cost. You get whole meals from today’s menus to compare, and can change any of them.'}</p>}</header>
    <div className="seg pways" role="group" aria-label="How to plan" ref={ways}><button aria-pressed={!mine} onClick={() => turn(false)}>Suggested meals</button><button aria-pressed={mine} onClick={() => turn(true)}><span>Choose <span className="long">my own </span>dishes</span>{own.count > 0 && <em className="new1">{own.count}<span className="sr"> chosen</span></em>}</button></div></div>;
  if (mine) return <>{top}<OwnMeal own={own} profile={profile} onSuggest={suggest} /></>;
  return <>{top}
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
      <div className="pgo"><button className="btn go" disabled={isFetching}><Icon name="search" size={20} />{isFetching ? 'Looking at every menu' : 'Find meals'}</button>{asked && !wrong && <button type="button" className="btn quiet" onClick={() => setEditing(false)}>Back to the plans</button>}</div></form> : <Brief q={q} body={body} onChange={() => setEditing(true)} onFoods={food => { const next = new URLSearchParams(q); if (food) next.set('food', food); else next.delete('food'); look(next); }} />}
    {(!asked || !isFetching) && <PlanList all={!asked} />}
    <section className="presults" ref={results} tabIndex={-1} aria-label="Plans" aria-busy={isFetching} hidden={editing}>
      {!asked ? null
        : error ? wrong ? <p className="alert" role="alert"><b>Those details do not work.</b> Use letters for dishes, and an amount within the order limit in your profile.</p> : <Failed retry={refetch} />
        : !data ? <Loading what="Looking at every open kitchen" />
        : <div className={isFetching ? 'old' : ''}>
          {whole.length > 0 ? <><div className="pfound" role="status"><h2>{whole.length === 1 ? 'One complete meal' : `${whole.length} complete meals`} for {people_(people)}</h2><p className="soft">Each has {listed(data.asked.map(a => a.name === 'main course from another kitchen' ? 'a second kitchen' : `${a.quantity} × ${a.name}`))}. Compared across {plural(data.checked, 'open kitchen', 'open kitchens')} in {data.kept.city}.</p></div>
              {data.weather && <p className="pnote"><Icon name={data.weather.sky === 'rainy' ? 'rain' : data.weather.sky === 'hot' ? 'sun' : 'cloud'} size={19} />{data.weather.condition} in {data.weather.city} now, so meals that suit it come a little earlier. Nothing is left out because of it.</p>}
              {[data.note, data.also].filter(Boolean).map(t => <p className="pnote" key={t}><Icon name="info" size={19} />{t}</p>)}<Compared of={whole} name={i => `Option ${i + 1}`} />{cards(whole)}</>
            : <><div className="pnone" role="status"><h2>No meal has everything you asked for</h2><p>{data.reason?.replace(/^I could not find all of it: (.)/, (_, l: string) => l.toUpperCase())}</p><p className="soft">Nothing was changed for you. Your diet, allergens and budget count as before.</p><button className="btn line" onClick={() => turn(true)}>Choose the dishes myself</button>
                {data.changes.length > 0 && <><h3>{data.changes.some(c => Object.keys(c.set).length > 1 && c.say.includes(', and ')) ? 'Change these and it works' : 'Change one thing and it works'}</h3><ul className="pchange">{data.changes.map(c => <li key={c.say}><button className="btn line" disabled={isFetching} onClick={() => change(c)}>{c.say}</button><span className="soft">Complete meals from {inr(c.from)}, {plural(c.kitchens, 'kitchen', 'kitchens')}</span></li>)}</ul></>}</div>
              {less.length > 0 && <><div className="pfound"><h2>Closest, but not complete</h2><p className="soft">Main dishes for everybody, without the rest.</p></div>{cards(less)}</>}</>}
          {data.limited_by !== 'asked' && data.limit < body.budget && <p className="soft small">{data.limited_by === 'order' ? 'Your limit for this order' : 'The order limit in your profile'}, {inr(data.limit)}, counts here.</p>}
          {data.options.length > 0 && <p className="soft small">Menus do not list portion sizes, so we count one main dish for each person. Customize a meal to change its dishes and quantities. Delivery times are estimates.</p>}</div>}</section></>;
}
