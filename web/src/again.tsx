import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { LimitsDialog } from './limits.tsx';
import { api, type Order, type Receipt, type RepeatLine, type RepeatPlan } from './api.ts';
import { useOrdering } from './state.tsx';
import { Dialog, Failed, Loading, useUi } from './ui.tsx';
import { day, inr } from './words.ts';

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
    {!i.problems.length ? <><label><input type="checkbox" disabled={!!i.cheaper && instead.includes(i.dish_id)} checked={!(i.cheaper && instead.includes(i.dish_id)) && !left.includes(i.dish_id)} onChange={() => flip(left, setLeft, i.dish_id)} /><span>{i.quantity} × {i.name}{i.price !== i.was && <small>Now {inr(i.price!)} each, was {inr(i.was)}</small>}{i.in_cart > 0 && <small>Your order already has {i.in_cart}</small>}</span><b>{inr(i.price! * i.quantity)}</b></label>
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
const source = { saved: 'your saved setting', order: 'set for that order', group: 'the group’s budget', plan: 'what the rest of the plan left' };
export function SafetyReceipt({ id }: { id: string }) {
  const { data, error, refetch } = useQuery({ queryKey: ['receipt', id], queryFn: () => api<{ receipt: Receipt | null }>(`orders/${id}/receipt`) });
  if (!data) return error ? <p className="soft small">The safety receipt cannot be read now. <button className="link" onClick={() => void refetch()}>Try again</button></p> : null;
  const r = data.receipt;
  // Closed, it says what it holds. A heading by itself looked like an empty one.
  return <details className="receipt"><summary><span><b>Safety receipt</b><small>{r ? `Checked before ordering: ${[r.diet && 'diet', r.allergens && 'allergens', 'budget', `${r.prices.length} ${r.prices.length === 1 ? 'price' : 'prices'}`].filter(Boolean).join(', ')}` : 'Not recorded for this order'}</small></span></summary>{!r ? <p className="soft">No checks were recorded for this order. It was placed before receipts were kept.</p> : <>
    <dl className="facts2"><div><dt>Checked</dt><dd>{when(r.checked_at)}</dd></div><div><dt>Kitchen</dt><dd>{r.kitchen.name}, open and delivering in {r.kitchen.city}</dd></div>
      {r.diet && <div><dt>Diet</dt><dd>{r.diet.applied === 'nonveg' ? 'No restriction' : `${r.diet.applied}, ${source[r.diet.from]}`}</dd></div>}
      {r.allergens && <div><dt>Allergies avoided</dt><dd>{r.allergens.length ? r.allergens.map(a => `${a.name} (${source[a.from]})`).join(', ') : 'None set'}</dd></div>}
      <div><dt>Allergens the kitchen lists</dt><dd>{r.listed_allergens.join(', ') || 'None'}{r.nothing_listed.length > 0 && `. Nothing listed for ${r.nothing_listed.join(', ')}`}</dd></div>
      <div><dt>Budget</dt><dd>{inr(r.budget.total)} within {inr(r.budget.limit)}, {source[r.budget.from]}{r.budget.each !== undefined && `. Each dish up to ${inr(r.budget.each)}`}</dd></div>
      <div><dt>Prices checked</dt><dd>{r.prices.map(p => `${p.quantity} × ${p.name} at ${inr(p.unit_price)}`).join(', ')}</dd></div>
      <div><dt>{r.approvals.length > 1 ? 'Approved twice, above ₹2,000' : 'Approved'}</dt><dd>{r.approvals.map(when).join('; ')}</dd></div>
      {r.group && <div><dt>Group</dt><dd>{r.group.people} people. Each person’s own limits were checked and stay private.</dd></div>}</dl>
    <p className="soft small">This is what was checked then. Prices, menus and limits may differ now. Allergens are what the kitchen declares, not a lab test. The order and delivery are simulated.</p></>}</details>;
}
