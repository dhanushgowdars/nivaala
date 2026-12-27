import { useState } from 'react';
import { Link } from 'react-router';
import { api, type City, type Limits, type Profile } from './api.ts';
import { useCart, useLimits, useProfile, useRefresh } from './state.tsx';
import { AmountField } from './amount.tsx';
import { Dialog, Icon, Loading, useUi } from './ui.tsx';
import { allergen, ALLERGENS, capital, CITIES, DIETS, inr, otherCity, upTo, usable } from './words.ts';

/* Always in words, always with where they came from. The saved budget is shown with the order, not on every page. */
export function LimitsLine({ taste: all = [], onDrop, busy }: { taste?: { text: string, drop?: string, under?: number }[], onDrop?: (words: string) => void, busy?: boolean }) {
  const { data } = useLimits();
  const ui = useUi();
  const refresh = useRefresh();
  if (!data) return null;
  const { saved, order } = data;
  // Once an amount is a limit of the order it is shown there, and not twice.
  const taste = all.filter(t => t.under === undefined || Math.min(order.max_total ?? Infinity, order.max_dish_price ?? Infinity) > t.under);
  const change = async (patch: object, done: string, undo?: object) => {
    try { await api('limits', patch, 'PATCH'); await refresh('limits', 'cart', 'food'); ui.say(done, undo && (() => void change(undo, 'Back as it was.'))); }
    catch { ui.warn('That was not saved. Try again.'); }
  };
  const said: [string, object, object][] = [
    ...(order.diet && order.diet !== saved.diet ? [[DIETS[order.diet], { diet: null }, { diet: order.diet }] as [string, object, object]] : []),
    ...order.allergens.filter(a => !saved.allergens.includes(a)).map((a): [string, object, object] => [`No ${allergen(a)}`, { allergens: order.allergens.filter(x => x !== a) }, { allergens: order.allergens }]),
    ...(order.max_total !== undefined ? [[`${upTo(order.max_total)} in total`, { max_total: null }, { max_total: order.max_total }] as [string, object, object]] : []),
    ...(order.max_dish_price !== undefined ? [[`${upTo(order.max_dish_price)} a dish`, { max_dish_price: null }, { max_dish_price: order.max_dish_price }] as [string, object, object]] : [])];
  const lasting = [...(saved.diet === 'nonveg' ? [] : [DIETS[saved.diet]]), ...saved.allergens.map(a => `No ${allergen(a)}`)];
  const limited = said.length + lasting.length > 0;
  if (!limited && !taste.length) return null;
  return <div className="lbar">{taste.length > 0 && <div className="taste"><p>Looking for</p><ul>{taste.map(({ text, drop }) => <li className={drop && onDrop ? 'chat' : undefined} key={text}>{text}{drop && onDrop && <button disabled={busy} onClick={() => onDrop(drop)} aria-label={`Remove: ${text}`}><Icon name="x" size={15} /></button>}</li>)}</ul></div>}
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
      {order.diet && order.diet !== saved.diet && row('diet', DIETS[order.diet], { diet: null }, { diet: order.diet })}
      <li><b>{saved.diet === 'nonveg' ? 'No diet set' : DIETS[saved.diet]}</b><span>From your profile</span></li>
      {!saved.allergens.length && !order.allergens.length && <li><b>No allergens set</b><span>From your profile</span></li>}
      {saved.allergens.map(a => <li key={a}><b>No {allergen(a)}</b><span>From your profile</span></li>)}
      <li><b>{upTo(saved.budget)} an order</b><span>{origin(saved)} No order can go above it, whatever you tell Genie.</span></li></ul>
    <Link className="btn line wide" to="/profile" onClick={ui.close}>Edit profile</Link></Dialog>;
}

/** An address and a delivery city that contradict each other. There is no way to say that it is right as it is, because nobody can deliver to both (9D). */
export const Mismatch = ({ found, city, onSwitch, onChange }: { found: { name: string, served: boolean }, city: string, onSwitch?: () => void, onChange?: () => void }) => <div className="alert wrongcity" role="alert"><b>This address names {found.name}, but the delivery city is {city}.</b>
  <p>{found.served ? `Kitchens in ${city} do not deliver in ${found.name}.` : `Nivaala does not deliver in ${found.name}. It delivers in ${CITIES.slice(0, -1).join(', ')} and ${CITIES.at(-1)}.`} Write an address in {city}{found.served ? ` or deliver in ${found.name}` : ''}. A road named after a city is fine, for example “12 {found.name} Road”.</p>
  {(found.served && onSwitch || onChange) && <div className="fix">{onChange && <button type="button" onClick={onChange}>Change the address</button>}{found.served && onSwitch && <button type="button" onClick={onSwitch}>Deliver in {found.name} instead</button>}</div>}</div>;
/** The same beside an order that waits for a yes in the conversation. */
export function PlaceNote() {
  const { data: profile } = useProfile(), ui = useUi(), found = profile?.address_names;
  return profile && found ? <Mismatch found={found} city={profile.city} onChange={() => ui.show(<PlaceDialog />)} /> : null;
}

export function PlaceDialog() {
  const { data: profile } = useProfile();
  const ui = useUi();
  return <Dialog title="Where should we deliver?" onClose={ui.close}>{profile ? <PlaceForm profile={profile} /> : <Loading />}</Dialog>;
}
/** Says what is missing while somebody types. Nothing is looked up. */
export const askStreet = (el: HTMLInputElement) => el.setCustomValidity(!el.value.trim() || usable(el.value) ? '' : 'Write the house or building and the street or area, not only the city.');
export function PlaceForm({ profile, needed }: { profile: Profile, /** An order waits for the address. */ needed?: boolean }) {
  const cart = useCart();
  const ui = useUi();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const [city, setCity] = useState<City>(profile.city);
  const [address, setAddress] = useState(profile.address ?? '');
  const [asked, setAsked] = useState(!!profile.address_names);
  const moved = city !== profile.city, named = otherCity(address, city), found = asked ? named : undefined;
  // The saved address was written for the saved city, so it does not come along to another one.
  const move = (next: City) => { setCity(next); if (address === (profile.address ?? '') && next !== profile.city) setAddress(''); else if (!address && next === profile.city) setAddress(profile.address ?? ''); };
  const save = async () => {
    setBusy(true);
    try {
      await api('profile', { city, ...(address.trim() ? { address: address.trim() } : {}) }, 'PATCH');
      await refresh();
      ui.close();
      ui.say(moved && cart?.items.length ? `Delivering in ${city}. Your order is still from ${profile.city} and needs a change.` : `Delivering in ${city}.`);
    } catch { ui.warn('That was not saved. Check the address and try again.'); setBusy(false); }
  };
  return <form className="form" onSubmit={e => { e.preventDefault(); if (named) return setAsked(true); void save(); }}>
    <label className="fl">City<select name="city" value={city} onChange={e => move(e.target.value as City)}>{CITIES.map(c => <option key={c}>{c}</option>)}</select></label>
    <label className="fl">Address{moved && !needed && ' (optional)'}<input name="address" required={needed || !moved} maxLength={500} ref={el => { if (el) askStreet(el); }} autoComplete="street-address" placeholder={moved ? `Your address in ${city}` : 'House, street and area'} value={address} onChange={e => setAddress(e.target.value)} /></label>
    {found && <Mismatch found={found} city={city} onSwitch={() => setCity(found.name as City)} />}
    {moved && !!cart?.items.length && <p className="alert">Your order is from a kitchen in {profile.city}, which cannot deliver to {city}. It stays in your order until you change it.</p>}
    <p className="soft">Nivaala delivers in {CITIES.slice(0, -1).join(', ')} and {CITIES.at(-1)}. Times are measured from the city centre. Nivaala cannot look an address up, so check it yourself.</p><button className="btn go wide" disabled={busy}>Deliver here</button></form>;
}

/** Where the order limit of a profile comes from. Nobody is told that they chose an amount that they did not. */
export const origin = (saved: Pick<Limits['saved'], 'budget_from'>) => saved.budget_from === 'start' ? 'Our starting amount. You can change it in your profile.' : saved.budget_from === 'person' ? 'You set it in your profile.' : 'From your profile.';
/** The ceiling a new person starts with. It is the same amount the server uses when an evaluator leaves the budget out. */
export const START = 500;
/** The saved maximum. It is moved in steps of ₹10 and ₹100 or typed: a number field turned 500 into 500.01 on one arrow key. */
const Amount = ({ value }: { value: number }) => <AmountField label="Most for one order" value={value} min={50} max={20000} />;
/** Diet and allergens are asked. The order limit starts at a stated amount and can be changed here or later. */
export function LimitFields({ from, start }: { from?: Pick<Limits['saved'], 'diet' | 'allergens' | 'budget' | 'budget_from'>, start?: boolean }) {
  const amount = from?.budget ?? START;
  return <><fieldset><legend>I eat</legend><div className="opts">{Object.entries(DIETS).map(([k, v]) => <label key={k}><input type="radio" name="diet" value={k} required defaultChecked={from?.diet === k} /><span>{v}</span></label>)}</div></fieldset>
    <fieldset><legend>Leave out anything that lists</legend><div className="opts">{Object.keys(ALLERGENS).map(k => <label key={k}><input type="checkbox" name="allergens" value={k} defaultChecked={from?.allergens.includes(k)} /><span>{capital(allergen(k))}</span></label>)}</div>
      <p className="soft small">These seven are all that kitchens list. Nivaala has no data on any other allergen.</p></fieldset>
    {start ? <details className="cap"><summary><span><b>Order limit: {inr(amount)}</b>{from && from.budget_from !== 'start' ? 'Kept from your visit.' : 'Our starting amount, not one you chose.'} No order can go above it. You can change it now or in your profile.</span><i>Change</i></summary><Amount value={amount} /></details>
      : <div><Amount value={amount} /><p className="soft small">{from?.budget_from === 'start' ? 'Our starting amount, until you change it. ' : ''}It holds for every order, also through Genie. What one meal may cost is a separate amount that you say when you ask or plan, and it can only be lower.</p></div>}</>;
}
export const readLimits = (form: FormData) => ({ diet: form.get('diet') as Limits['saved']['diet'], allergens: form.getAll('allergens') as string[], budget: Number(form.get('budget')) });
/** The same for a first visit, with whether the amount is still ours. */
export const readStart = (form: FormData, kept?: Pick<Profile, 'budget' | 'budget_from'>) => { const all = readLimits(form); return { ...all, ...(kept && all.budget === kept.budget ? kept.budget_from ? { budget_from: kept.budget_from } : {} : { budget_from: all.budget === START ? 'start' : 'person' }) }; };
