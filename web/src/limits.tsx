import { useState } from 'react';
import { Link } from 'react-router';
import { api, type Limits } from './api.ts';
import { useLimits, useProfile, useRefresh } from './state.tsx';
import { Dialog, Icon, Loading, useUi } from './ui.tsx';
import { allergen, ALLERGENS, capital, CITIES, DIETS, inr, upTo } from './words.ts';

/* Always in words, always with where they came from. The saved budget is shown with the order, not on every page. */
export function LimitsLine({ taste = [] }: { taste?: string[] }) {
  const { data } = useLimits();
  const ui = useUi();
  const refresh = useRefresh();
  if (!data) return null;
  const { saved, order } = data;
  const change = async (patch: object, done: string, undo?: object) => {
    try { await api('limits', patch, 'PATCH'); await refresh('limits', 'cart', 'food'); ui.say(done, undo && (() => void change(undo, 'Back as it was.'))); }
    catch { ui.warn('That was not saved. Try again.'); }
  };
  const said: [string, object, object][] = [
    ...(order.diet ? [[DIETS[order.diet], { diet: null }, { diet: order.diet }] as [string, object, object]] : []),
    ...order.allergens.filter(a => !saved.allergens.includes(a)).map((a): [string, object, object] => [`No ${allergen(a)}`, { allergens: order.allergens.filter(x => x !== a) }, { allergens: order.allergens }]),
    ...(order.max_total !== undefined ? [[`${upTo(order.max_total)} in total`, { max_total: null }, { max_total: order.max_total }] as [string, object, object]] : []),
    ...(order.max_dish_price !== undefined ? [[`${upTo(order.max_dish_price)} a dish`, { max_dish_price: null }, { max_dish_price: order.max_dish_price }] as [string, object, object]] : [])];
  const lasting = [...(saved.diet === 'nonveg' ? [] : [DIETS[saved.diet]]), ...saved.allergens.map(a => `No ${allergen(a)}`)];
  const limited = said.length + lasting.length > 0;
  if (!limited && !taste.length) return null;
  return <div className="lbar">{taste.length > 0 && <div className="taste"><p>Looking for</p><ul>{taste.map(t => <li key={t}>{t}</li>)}</ul></div>}
    {limited && <div className="limits"><p>Only food that fits</p><ul>{lasting.map(l => <li key={l}>{l}</li>)}
      {said.map(([l, patch, undo]) => <li className="chat" key={'o' + l}>{l} <em className="sr">for this order</em><button onClick={() => change(patch, `${l}: removed.`, undo)} aria-label={`Remove the limit: ${l}`}><Icon name="x" size={15} /></button></li>)}</ul>
      <button className="link" onClick={() => ui.show(<LimitsDialog />)}>Change</button></div>}</div>;
}
export function LimitsDialog() {
  const { data } = useLimits();
  const { data: profile } = useProfile();
  const ui = useUi();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  if (!data || !profile) return <Dialog title="Your food limits" onClose={ui.close}><Loading /></Dialog>;
  const { saved, order } = data;
  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await work(); await refresh(); ui.say(done); } catch { ui.warn('That was not saved. Try again.'); } finally { setBusy(false); }
  };
  const remove = (patch: object) => act(() => api('limits', patch, 'PATCH'), 'Removed.');
  const row = (key: string, name: string, patch: object, keep?: object) => <li className="chat" key={key}><b>{name}</b><span>For this order</span><div>
    {keep && <button className="btn line" disabled={busy} onClick={() => act(async () => { await api('profile', keep, 'PATCH'); await api('limits', patch, 'PATCH'); }, 'Saved to your profile.')}>Always apply</button>}
    <button className="link" disabled={busy} onClick={() => remove(patch)}>Remove</button></div></li>;
  return <Dialog title="Your food limits" onClose={ui.close}><p className="soft">These apply on every page, to Genie, to connected assistants and at checkout.</p>
    <ul className="lims">
      {order.max_total !== undefined && row('total', `${upTo(order.max_total)} in total`, { max_total: null })}
      {order.max_dish_price !== undefined && row('each', `${upTo(order.max_dish_price)} a dish`, { max_dish_price: null })}
      {order.allergens.filter(a => !saved.allergens.includes(a)).map(a => row(a, `No ${allergen(a)}`, { allergens: order.allergens.filter(x => x !== a) }, { allergens: [...profile.allergens, a] }))}
      {order.diet && row('diet', DIETS[order.diet], { diet: null }, { diet: order.diet })}
      <li><b>{DIETS[saved.diet]}</b><span>From your profile</span></li>
      {saved.allergens.map(a => <li key={a}><b>No {allergen(a)}</b><span>From your profile</span></li>)}
      <li><b>{upTo(saved.budget)} an order</b><span>From your profile. No order can go above it, whatever you tell Genie.</span></li></ul>
    <Link className="btn line wide" to="/profile" onClick={ui.close}>Edit profile</Link></Dialog>;
}

export function PlaceDialog() {
  const { data: profile } = useProfile();
  const ui = useUi();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  return <Dialog title="Where should we deliver?" onClose={ui.close}>{profile ? <form className="form" onSubmit={async e => {
    e.preventDefault();
    const { city, address } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    try { await api('profile', { city, address }, 'PATCH'); await refresh(); ui.close(); ui.say(`Delivering in ${city}.`); }
    catch { ui.warn('That was not saved. Check the address and try again.'); setBusy(false); }
  }}><label className="fl">City<select name="city" defaultValue={profile.city}>{CITIES.map(c => <option key={c}>{c}</option>)}</select></label>
    <label className="fl">Address<input name="address" required maxLength={500} autoComplete="street-address" defaultValue={profile.address ?? ''} /></label>
    <p className="soft">Times are measured from the city centre.</p><button className="btn go wide" disabled={busy}>Deliver here</button></form> : <Loading />}</Dialog>;
}

/** The ceiling a new person starts with. It is the same amount the server uses when an evaluator leaves the budget out. */
export const START = 500;
/** Typed, not stepped: a number field turned 500 into 500.01 on one arrow key or one turn of the mouse wheel. */
const Amount = ({ value }: { value: number }) => <label className="fl">Most for one order<span className="rs"><span aria-hidden="true">₹</span><input name="budget" type="text" inputMode="decimal" autoComplete="off" required
  pattern="\s*[0-9]{2,5}(\.[0-9]{1,2})?\s*" title="An amount in rupees from 50 to 20000" defaultValue={value} onInvalid={e => e.currentTarget.closest('details')?.setAttribute('open', '')} onInput={e => {
    const n = Number(e.currentTarget.value); e.currentTarget.setCustomValidity(!Number.isFinite(n) || n < 50 || n > 20000 ? 'Enter an amount from ₹50 to ₹20,000.' : ''); }} /></span></label>;
/** Diet and allergens are asked. The order limit starts at a stated amount and can be changed here or later. */
export function LimitFields({ from, start }: { from?: Pick<Limits['saved'], 'diet' | 'allergens' | 'budget'>, start?: boolean }) {
  const amount = from?.budget ?? START;
  return <><fieldset><legend>I eat</legend><div className="opts">{Object.entries(DIETS).map(([k, v]) => <label key={k}><input type="radio" name="diet" value={k} required defaultChecked={from?.diet === k} /><span>{v}</span></label>)}</div></fieldset>
    <fieldset><legend>Leave out anything that lists</legend><div className="opts">{Object.keys(ALLERGENS).map(k => <label key={k}><input type="checkbox" name="allergens" value={k} defaultChecked={from?.allergens.includes(k)} /><span>{capital(allergen(k))}</span></label>)}</div>
      <p className="soft small">These seven are all that kitchens list. Nivaala has no data on any other allergen.</p></fieldset>
    {start ? <details className="cap"><summary><span><b>Order limit: {inr(amount)}</b>{from ? 'Kept from your visit.' : 'Our starting amount.'} No order can go above it. You can change it now or in your profile.</span><i>Change</i></summary><Amount value={amount} /></details>
      : <div><Amount value={amount} /><p className="soft small">A firm ceiling for every order. In a conversation you can ask for less for one order, never for more.</p></div>}</>;
}
export const readLimits = (form: FormData) => ({ diet: form.get('diet') as Limits['saved']['diet'], allergens: form.getAll('allergens') as string[], budget: Number(form.get('budget')) });
