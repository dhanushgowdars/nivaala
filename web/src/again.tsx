import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { LimitsDialog } from './limits.tsx';
import { api, type Order, type Receipt, type RepeatLine, type RepeatPlan } from './api.ts';
import { useOrdering } from './state.tsx';
import { Dialog, Failed, Icon, Loading, useUi, type IconName } from './ui.tsx';
import { allergen, capital, day, DIETS, inr, listed, plural, whole } from './words.ts';

// An earlier order looked at again, and the record of what was checked when an order was placed.

const problems = { gone: 'No longer sold', closed: 'The kitchen is closed now', city: 'Not delivered to your city', diet: 'Does not fit your diet', allergen: 'Lists something you avoid', dish_limit: 'Over your limit for one dish', avoided: 'Food you asked to leave out' };
/** A group order holds other people's choices, so it is not one to repeat. */
export const repeatable = (o: Order) => !o.group;
/** The order to offer as "last time": one that arrived. */
export const lastTime = (orders?: Order[]) => orders?.find(o => o.status === 'DELIVERED' && !o.group);
export function useAgain() {
  const ui = useUi();
  return (o: Order) => ui.show(<RepeatDialog id={o.order_id} />);
}

function RepeatDialog({ id }: { id: string }) {
  const ui = useUi();
  const { meal, busy } = useOrdering();
  const { data, error, refetch } = useQuery({ queryKey: ['repeat', id], queryFn: () => api<{ plan: RepeatPlan }>(`orders/${id}/repeat`), gcTime: 0 });
  // What is left out or taken instead. A replacement is never chosen for the person.
  const [left, setLeft] = useState<string[]>([]), [instead, setInstead] = useState<string[]>([]);
  const plan = data?.plan;
  const add = plan?.items.flatMap(i => {
    if (i.cheaper?.restaurant_id === plan.restaurant.id && instead.includes(i.dish_id)) return [{ dish_id: i.cheaper.dish_id, quantity: i.quantity, expected_price: i.cheaper.price }];
    if (!i.problems.length) return left.includes(i.dish_id) ? [] : [{ dish_id: i.dish_id, quantity: i.quantity, expected_price: i.price! }];
    const r = i.replacement;
    return r && instead.includes(i.dish_id) ? [{ dish_id: r.dish_id, quantity: i.quantity, expected_price: r.price }] : [];
  }) ?? [];
  const total = +add.reduce((all, i) => all + i.quantity * i.expected_price, plan?.beside ?? 0).toFixed(2);
  const flip = (list: string[], set: (next: string[]) => void, dish: string) => set(list.includes(dish) ? list.filter(x => x !== dish) : [...list, dish]);
  const line = (i: RepeatLine) => <li key={i.dish_id}>
    {!i.problems.length ? <><label><input type="checkbox" disabled={!!i.cheaper && instead.includes(i.dish_id)} checked={!(i.cheaper && instead.includes(i.dish_id)) && !left.includes(i.dish_id)} onChange={() => flip(left, setLeft, i.dish_id)} /><span>{i.quantity} × {i.name}<small>Previously paid {inr(i.was)}{i.quantity > 1 && ' each'}. Current price {inr(i.price!)}{i.quantity > 1 && ' each'}</small>{i.in_cart > 0 && <small>Your order already has {i.in_cart}</small>}</span><b>{inr(i.price! * i.quantity)}</b></label>
        {i.cheaper && i.cheaper.restaurant_id !== plan!.restaurant.id && <p className="soft small">For less: {i.cheaper.name} at {inr(i.cheaper.price)} from {i.cheaper.restaurant}. It is another kitchen, so it needs its own order. <Link className="link" to={'/restaurant/' + i.cheaper.restaurant_id} onClick={ui.close}>See the kitchen</Link></p>}
        {i.cheaper?.restaurant_id === plan!.restaurant.id && <label className="cheap"><input type="checkbox" checked={instead.includes(i.dish_id)} onChange={() => flip(instead, setInstead, i.dish_id)} /><span>Take {i.cheaper.name} instead<small>{inr(+((i.price! - i.cheaper.price) * i.quantity).toFixed(2))} less</small></span><b>{inr(i.cheaper.price * i.quantity)}</b></label>}</>
      : <><p><span>{i.quantity} × {i.name}<small className="no">{i.problems.map(p => problems[p]).join('. ')}</small></span></p>
        {i.replacement && (i.replacement.restaurant_id === plan!.restaurant.id
          ? <label><input type="checkbox" checked={instead.includes(i.dish_id)} onChange={() => flip(instead, setInstead, i.dish_id)} /><span>Take {i.replacement.name} instead</span><b>{inr(i.replacement.price * i.quantity)}</b></label>
          : <p className="soft small">{i.replacement.restaurant} has {i.replacement.name} at {inr(i.replacement.price)}. It is another kitchen, so it needs its own order. <Link className="link" to={'/restaurant/' + i.replacement.restaurant_id} onClick={ui.close}>See the kitchen</Link></p>)}</>}
  </li>;
  return <Dialog title="Order again" onClose={ui.close}>{error ? <Failed retry={refetch} /> : !plan ? <Loading what="Checking today’s menu and your limits" /> : <>
    <p className="soft">From {plan.restaurant.name}, {day(plan.placed_at).toLowerCase()}. Checked against today’s prices and your limits now.</p>
    <ul className="again-list">{plan.items.map(line)}</ul>
    {plan.cart_from && <p>Your order has food from {plan.cart_from}. One order comes from one kitchen, so this replaces it.</p>}
    {total > plan.budget && <div className="alert" role="status"><b>{inr(total)} is {inr(+(total - Math.ceil(plan.budget)).toFixed(2))} over {plan.limited_by === 'order' ? `the ${inr(Math.ceil(plan.budget))} limit set for your current order` : `the ${inr(Math.ceil(plan.budget))} an order you saved in your profile`}.</b>
      <p>{plan.items.some(i => i.cheaper?.restaurant_id === plan.restaurant.id) ? 'Take a cheaper dish above, or leave something out.' : 'Leave something out.'} No limit changes unless you change it.</p><div className="fix"><button type="button" onClick={() => ui.show(<LimitsDialog />)}>Review budget</button></div></div>}
    <button className="btn go wide" disabled={busy || !add.length || total > plan.budget} onClick={async () => {
      const done = await meal({ operation: plan.cart_from ? 'replace_with_meal' : 'add_meal', restaurant_id: plan.restaurant.id, items: add, expected_version: plan.cart_version }, 'Added at today’s prices. Check it before you place it.');
      if (!done) { setInstead([]); void refetch(); }
    }}>{plan.cart_from ? 'Replace my order' : 'Add to my order'}{add.length > 0 && `, ${inr(total)}`}</button>
    <p className="soft small">Nothing is placed until you approve it.</p></>}</Dialog>;
}

const when = (at: string) => `${day(at)}, ${new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
const source = { saved: 'from your profile at that time', order: 'set for that order', group: 'the group’s budget', plan: 'what the rest of the meal plan left' };
const owners = { cart: 'Your own order, placed by you', group: 'A group order, placed by you as its host', plan: 'One kitchen of your meal plan, placed by you' };
/** Every check that was written down with an order, each with what it found. What the record does not hold is said to be missing, never filled in. */
export function ReceiptFacts({ of: r, guest }: { of: Receipt, /** Read by somebody in the group who did not place the order. */ guest?: boolean }) {
  const limit = whole(r.budget.limit), held = r.group?.checked, items = plural(r.prices.reduce((n, p) => n + p.quantity, 0), 'item'), missing = 'Not written down in this older record';
  /** Nothing was asked for, so nothing was passed either. */
  const unset = [r.diet?.applied === 'nonveg' && 'Diet', r.allergens?.length === 0 && 'Declared allergens'];
  const rows: [IconName, string, ReactNode, ReactNode?][] = [
    ['pot', 'Diet', r.diet ? r.diet.applied === 'nonveg' ? 'No diet was set, so every kind of food was allowed' : `Every dish is ${DIETS[r.diet.applied].toLowerCase()}` : held?.includes('diet') ? 'Every dish fits the diet of the people who eat it' : missing, r.diet ? r.diet.applied !== 'nonveg' && capital(source[r.diet.from]) : held && 'Shared dishes fit everybody'],
    ['alert', 'Declared allergens', r.allergens ? r.allergens.length ? `No dish lists ${r.allergens.map(a => allergen(a.name)).join(' or ')}` : 'No allergen was set to avoid' : held?.includes('allergens') ? 'No dish lists what the people who eat it avoid' : missing,
      <>The menu lists {r.listed_allergens.length ? listed(r.listed_allergens) : 'no allergens'} for this order{r.nothing_listed.length > 0 && r.listed_allergens.length > 0 && `, and nothing for ${r.nothing_listed.join(', ')}`}</>],
    ['rupee', 'Budget', <><b>{inr(r.budget.total)}</b> of {inr(limit)}, {inr(+(limit - r.budget.total).toFixed(2))} left</>, <>{capital(source[r.budget.from])}{r.budget.each !== undefined && `. Each dish up to ${inr(whole(r.budget.each))}`}{held?.includes('own_limits') && '. Everybody stayed within their own limit'}</>],
    ['list', 'Prices', `${items} at the menu price of that moment`, <ul>{r.prices.map((p, i) => <li key={i}><span>{p.quantity} × {p.name}</span><b>{inr(p.unit_price)}{p.quantity > 1 && ' each'}</b></li>)}</ul>],
    ['store', 'Kitchen', `${r.kitchen.name} was open`, `Delivering in ${r.kitchen.city}`],
    ['user', 'Whose order', guest ? 'A group order you are part of, placed by its host' : r.source ? owners[r.source] : missing, r.group && `${plural(r.group.people, 'person', 'people')} ate together. Their diets, allergies and limits stay private`],
    ['check', 'Approval', r.approvals.length > 1 ? `Given twice: ${r.approvals.map(when).join(' and ')}` : r.approvals[0] ? `Given once, ${when(r.approvals[0])}` : missing, r.approvals.length > 1 ? 'Above ₹2,000 a second yes is needed' : r.approvals[0] && `By ${guest ? 'the host' : 'you'}, for exactly these dishes and prices`]];
  return <><ul className="checks">{rows.map(([icon, name, what, more]) => <li key={name} className={what === missing || unset.includes(name) ? 'none' : ''}><Icon name={icon} size={20} /><div><div className="ckh"><h4>{name}</h4>{what === missing ? <em>Not recorded</em> : unset.includes(name) && <em>Not set</em>}</div><p>{what}</p>{more && <div className="soft small">{more}</div>}</div></li>)}</ul>
    <p className="soft small rfoot">Checked: {when(r.checked_at).toLowerCase()}. Prices, menus and limits may differ now. Allergens are what the kitchen declares, not a lab test. The order and delivery are simulated.</p></>;
}
/** On the page of an order it is open, because it is there to be read. */
export function SafetyReceipt({ id }: { id: string }) {
  const { data, error, refetch } = useQuery({ queryKey: ['receipt', id], queryFn: () => api<{ receipt: Receipt | null }>(`orders/${id}/receipt`) });
  if (!data) return error ? <p className="soft small">The safety receipt cannot be read now. <button className="link" onClick={() => void refetch()}>Try again</button></p> : null;
  const r = data.receipt;
  return <details className="receipt" open><summary><Icon name="shield" size={26} /><span><h2>Safety receipt</h2><small>{r ? 'What was checked before this order was placed' : 'Not recorded for this order'}</small></span><Icon name="down" size={20} /></summary>{r ? <ReceiptFacts of={r} /> : <p className="soft">No checks were recorded for this order. It was placed before receipts were kept, and they are not worked out afterwards.</p>}</details>;
}
