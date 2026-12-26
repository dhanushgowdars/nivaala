import type { ReactNode } from 'react';
import type { Cart, Limits } from './api.ts';
import { Scene } from './art.tsx';
import { LimitsDialog } from './limits.tsx';
import { over as beyond } from './order.tsx';
import { Icon, Roll, useUi, type IconName } from './ui.tsx';
import { allergen, capital, DIETS, inr, problem, room, together, upTo, whole } from './words.ts';

type State = 'ok' | 'bad' | 'nil';
const names: Record<State, [IconName, string]> = { ok: ['check', 'Passed'], bad: ['x', 'Not passed'], nil: ['minus', 'Not set'] };
/** What the server checked, in one place and before the button. It repeats the server's verdict and never makes its own.
 * A tick means a limit this person set was checked and held. What was never set says so, and what the kitchen lists stands apart. */
export function Checked({ cart, limits, budget, children }: { cart: Pick<Cart, 'items' | 'total' | 'budget' | 'valid' | 'conflicts' | 'group'>, limits: Limits, /** What the amount is for, when it is not one order of this person. */ budget?: string, children?: ReactNode }) {
  const ui = useUi();
  const { saved, order } = limits, diet = order.diet ?? saved.diet, avoided = [...new Set([...saved.allergens, ...order.allergens])];
  const broke = (code: string) => cart.conflicts.includes(code), hit = (a: string) => cart.items.filter(l => l.allergens.includes(a));
  const from = (mine: boolean) => mine ? 'From your profile' : 'You asked for this order';
  const lists = [...new Set(cart.items.flatMap(l => l.allergens))], silent = [...new Set(cart.items.filter(l => !l.allergens.length).map(l => l.name))];
  const row = (key: string, state: State, title: string, text: ReactNode) => <li key={key} className={state}><span className="mk"><Icon name={names[state][0]} size={18} /><span className="sr">{names[state][1]}: </span></span><div><b>{title}</b><span>{text}</span></div></li>;
  const over = broke('budget_exceeded'), used = Math.min(100, cart.total / Math.max(whole(cart.budget), .01) * 100), rest = cart.conflicts.filter(c => !['budget_exceeded', 'allergen', 'diet', 'dish_limit'].includes(c));
  // Food of a group was checked for whoever eats it, and what the others have to leave out is not said here.
  const group = cart.group;
  const checks = 1 + avoided.length + (diet === 'nonveg' ? 0 : 1) + (order.max_dish_price === undefined ? 0 : 1);
  return <section className={'chk' + (cart.valid ? '' : ' bad')} aria-labelledby="hchk"><header><div><h2 id="hchk">{!cart.valid ? 'This order breaks a limit' : group ? `Fits the limits of ${group.people === 1 ? 'the one person in the group' : `all ${group.people} people`}` : checks > 1 ? `Passes all ${checks} of your limits` : 'Within your spending limit'}</h2><p>{cart.valid ? 'Checked by the server for exactly this order.' : 'It cannot be placed until this is put right.'}</p></div></header>
    <ul>{row('budget', over ? 'bad' : 'ok', `${upTo(cart.budget)} ${budget ?? 'for one order'}`, <>{over ? beyond(cart) : <Roll>{room(cart.budget, cart.total)}</Roll>}<i className="track" role="img" aria-label={`${inr(cart.total)} used, ${upTo(cart.budget).toLowerCase()} allowed`}><i style={{ width: used + '%' }} className={over ? 'over' : ''} /></i></>)}
      {group && ([['diet', 'Diet'], ['allergen', 'Allergens'], ['personal_budget', 'Everybody’s own limit']] as const).map(([c, name]) => row(c, broke(c) ? 'bad' : 'ok', name, broke(c) ? together(c) : c === 'personal_budget' ? 'Nobody’s part goes above what they allow.' : 'Each dish was checked for the person who chose it, and shared food for everyone.'))}
      {group && broke('dish_limit') && row('each', 'bad', 'Limit for one dish', together('dish_limit'))}
      {!group && order.max_dish_price !== undefined && row('each', broke('dish_limit') ? 'bad' : 'ok', `${upTo(order.max_dish_price)} a dish`, from(false))}
      {!group && diet !== 'nonveg' && row('diet', broke('diet') ? 'bad' : 'ok', broke('diet') ? `Not everything is ${DIETS[diet].toLowerCase()}` : DIETS[diet], from(!order.diet))}
      {!group && avoided.map(a => row(a, hit(a).length ? 'bad' : 'ok', hit(a).length ? `${hit(a)[0]!.name} lists ${allergen(a)}` : `No ${allergen(a)} listed`, from(saved.allergens.includes(a))))}
      {rest.filter(c => c !== 'personal_budget').map(c => row(c, 'bad', group ? together(c) : problem(c), 'Change the order to go on.'))}
      {!group && diet === 'nonveg' && row('diet', 'nil', 'No diet set', 'Dishes were not checked for one.')}
      {!group && !avoided.length && row('allergens', 'nil', 'No allergens set', 'Nothing is left out. See what is listed below.')}</ul>
    {!group && (diet === 'nonveg' || !avoided.length) && <button className="link" onClick={() => ui.show(<LimitsDialog />)}>Set food limits</button>}
    <div className="decl"><h3>Allergens the kitchen lists</h3>{lists.length > 0 ? <ul>{lists.map(a => { const by = [...new Set(hit(a).map(l => l.name))]; return <li key={a}><b>{capital(allergen(a))}</b>{cart.items.length > 1 && <span>{by.join(', ')}</span>}</li>; })}</ul> : null}
      <p>{silent.length > 0 && `${silent.length === cart.items.length ? 'None are listed for this order' : `None are listed for ${silent.join(', ')}`}, which is not a promise that there are none. `}Nivaala cannot check for traces or shared kitchens. If an allergy is serious, ask the kitchen first.</p></div>{children}</section>;
}

/** The estimate, in the two parts it is made of. A plan and not a live position, which the words say. */
export function Trip({ eta, place, children }: { eta: { minutes: number, prep_minutes: number, travel_minutes: number, origin: string }, place: ReactNode, children?: ReactNode }) {
  return <section className="trip" aria-labelledby="htrip"><header><div><h2 id="htrip">Estimated delivery: {eta.minutes} minutes</h2><p>From the kitchen’s cooking time and the distance. An estimate, not a promise.</p></div></header>
    <ol style={{ '--cols': `minmax(112px,${Math.max(eta.prep_minutes, 1)}fr) minmax(112px,${Math.max(eta.travel_minutes, 1)}fr) 116px` } as React.CSSProperties}><li><Scene of="cook" still /><b>Cooking</b><span>{eta.prep_minutes} min</span></li><li><Scene of="ride" still /><b>On the way</b><span>{eta.travel_minutes} min</span></li><li><Scene of="home" still /><b>At your door</b><span>{eta.minutes} min in all</span></li></ol>
    <div className="to"><Icon name="pin" size={22} /><div>{place}</div>{children}</div>
    <p className="soft small">{eta.origin === 'city_reference' ? 'Travel is measured from the city centre, because your exact location is not saved.' : 'Travel is measured from your saved location.'}</p><Simulated /></section>;
}
/** Said wherever an order is placed or followed. The estimate describes a real trip, and the steps on screen do not take that long. */
export const Simulated = ({ children }: { children?: ReactNode }) => <p className="simu"><Icon name="alert" size={18} /><span><b>Orders are simulated.</b> {children ?? 'No kitchen cooks and no one delivers. After you order, tracking plays every step in about 90 seconds.'}</span></p>;
