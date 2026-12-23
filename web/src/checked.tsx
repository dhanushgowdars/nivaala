import type { ReactNode } from 'react';
import type { Cart, Limits } from './api.ts';
import { Scene, Shield } from './art.tsx';
import { over as beyond } from './order.tsx';
import { Icon, Roll, type IconName } from './ui.tsx';
import { allergen, DIETS, inr, listed, plural, problem, room, upTo, whole } from './words.ts';

type State = 'ok' | 'bad' | 'nil';
const names: Record<State, [IconName, string]> = { ok: ['check', 'Passed'], bad: ['x', 'Not passed'], nil: ['alert', 'Not checked'] };
/** What the server checked, in one place and before the button. It repeats the server's verdict and never makes its own. */
export function Checked({ cart, limits, children }: { cart: Pick<Cart, 'items' | 'total' | 'budget' | 'valid' | 'conflicts'>, limits: Limits, children?: ReactNode }) {
  const { saved, order } = limits, diet = order.diet ?? saved.diet, avoided = [...new Set([...saved.allergens, ...order.allergens])];
  const broke = (code: string) => cart.conflicts.includes(code), hit = (a: string) => cart.items.filter(l => l.allergens.includes(a));
  const from = (mine: boolean) => mine ? 'From your profile' : 'You asked for this order';
  const lists = [...new Set(cart.items.flatMap(l => l.allergens))], silent = cart.items.filter(l => !l.allergens.length);
  const row = (key: string, state: State, title: string, text: ReactNode) => <li key={key} className={state}><span className="mk"><Icon name={names[state][0]} size={18} /><span className="sr">{names[state][1]}: </span></span><div><b>{title}</b><span>{text}</span></div></li>;
  const over = broke('budget_exceeded'), used = Math.min(100, cart.total / Math.max(whole(cart.budget), .01) * 100), rest = cart.conflicts.filter(c => !['budget_exceeded', 'allergen', 'diet', 'dish_limit'].includes(c));
  const checks = 1 + avoided.length + (diet === 'nonveg' ? 0 : 1) + (order.max_dish_price === undefined ? 0 : 1);
  return <section className={'chk' + (cart.valid ? '' : ' bad')} aria-labelledby="hchk"><header><Shield bad={!cart.valid} /><div><h2 id="hchk">{cart.valid ? checks > 1 ? `Passes all ${checks} of your limits` : 'Passes your spending limit' : 'This order breaks a limit'}</h2><p>{cart.valid ? 'Checked by the server against what the kitchen lists, for exactly this order.' : 'It cannot be placed until this is put right.'}</p></div></header>
    <ul>{diet === 'nonveg' ? row('diet', 'nil', 'No diet set', 'You eat everything, so there was nothing to check.') : row('diet', broke('diet') ? 'bad' : 'ok', broke('diet') ? `Not everything is ${DIETS[diet]}` : DIETS[diet], from(!order.diet))}
      {avoided.length ? avoided.map(a => row(a, hit(a).length ? 'bad' : 'ok', hit(a).length ? `${hit(a)[0]!.name} lists ${allergen(a)}` : `No ${allergen(a)} listed`, from(saved.allergens.includes(a)))) : row('allergens', 'nil', 'No allergens to avoid', 'You have not named any.')}
      {order.max_dish_price !== undefined && row('each', broke('dish_limit') ? 'bad' : 'ok', `${upTo(order.max_dish_price)} a dish`, from(false))}{rest.map(c => row(c, 'bad', problem(c), 'Change the order to go on.'))}</ul>
    <div className="cap2"><p><span>{upTo(cart.budget)} for one order</span><b>{over ? beyond(cart) : <Roll>{room(cart.budget, cart.total)}</Roll>}</b></p><div className="track" role="img" aria-label={`${inr(cart.total)} used, ${upTo(cart.budget).toLowerCase()} allowed`}><i style={{ width: used + '%' }} className={over ? 'over' : ''} /></div></div>
    <p className="decl"><Icon name="alert" size={18} /><span>{lists.length ? <>This order lists <b>{listed(lists)}</b>. </> : null}{silent.length > 0 && `${silent.length === cart.items.length ? 'The kitchen lists no allergens here' : `${plural(silent.length, 'dish has', 'dishes have')} none listed`}, which is not a promise that there are none. `}Nivaala cannot check for traces.</span></p>{children}</section>;
}

/** The estimate, in the two parts it is made of. A plan and not a live position, which the words say. */
export function Trip({ eta, place, children }: { eta: { minutes: number, prep_minutes: number, travel_minutes: number, origin: string }, place: ReactNode, children?: ReactNode }) {
  const by = new Date(Date.now() + eta.minutes * 60_000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return <section className="trip" aria-labelledby="htrip"><header><div><h2 id="htrip">Arrives in about {eta.minutes} minutes</h2><p>Around {by} if you order now. An estimate, not a promise.</p></div></header>
    <ol style={{ '--cols': `minmax(112px,${Math.max(eta.prep_minutes, 1)}fr) minmax(112px,${Math.max(eta.travel_minutes, 1)}fr) 116px` } as React.CSSProperties}><li><Scene of="cook" still /><b>Cooking</b><span>{eta.prep_minutes} min</span></li><li><Scene of="ride" still /><b>On the way</b><span>{eta.travel_minutes} min</span></li><li><Scene of="home" still /><b>At your door</b><span>About {eta.minutes} min</span></li></ol>
    <div className="to"><Icon name="pin" size={22} /><div>{place}</div>{children}</div>{eta.origin === 'city_reference' && <p className="soft small">Travel is measured from the city centre, because your exact location is not saved.</p>}</section>;
}
