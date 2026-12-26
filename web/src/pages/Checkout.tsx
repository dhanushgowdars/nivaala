import { Link } from 'react-router';
import { AddressFirst, Late, placeless, Receipt, Second, ToHome, useApproval } from '../approve.tsx';
import { Checked } from '../checked.tsx';
import { Lists, Stepper } from '../food.tsx';
import { asDish, Conflicts, OrderDialog, OrderFrom } from '../order.tsx';
import { useCart } from '../state.tsx';
import { Loading, Photo, Roll, useTitle, useUi } from '../ui.tsx';
import { inr } from '../words.ts';

/** The server prices and checks the order, then gives a reference that only fits exactly this order, profile and limits. */
export function Checkout() {
  const cart = useCart(), ui = useUi();
  const a = useApproval({ preview: 'orders/preview', place: 'orders', watch: cart?.version, ready: !!cart?.items.length && cart.valid, reread: ['cart'] }), { limits, profile } = a;
  useTitle(a.second ? 'Second approval' : 'Check your order');
  if (!cart || !limits || !profile) return <Loading what="Reading your order" />;
  if (!cart.items.length) return <div className="mid"><h1>Your order is empty</h1><p>Add a dish first.</p><Link className="btn go" to="/explore">See dishes</Link></div>;
  if (!cart.valid) return <div className="mid"><h1>This order needs a change</h1><Checked cart={cart} limits={limits} /><Conflicts cart={cart} told /><p>Nothing has been placed.</p><button className="btn go" onClick={() => ui.show(<OrderDialog />)}>Fix the order</button></div>;
  // The server gives no preview until this is settled.
  if (placeless(profile)) return <AddressFirst profile={profile} />;
  if (a.expired || a.error) return <Late a={a} />;
  if (!a.check) return <Loading what="Checking prices, kitchens and your limits" />;
  if (a.second) return <Second a={a} back={<Link className="btn line" to="/explore">Go back without ordering</Link>} />;
  const p = a.check.preview, limited = limits.saved.diet !== 'nonveg' || limits.saved.allergens.length > 0 || Object.keys(limits.order).length > 1 || limits.order.allergens.length > 0;
  return <><h1>Check your order</h1><p className="lede">Nothing is placed until you press the button.</p>
    <div className="co"><div>
    <section className="what"><OrderFrom line={p.items[0]!} /><h2 className="sr">Dishes from {p.restaurant.name}</h2><ul className="lines">{p.items.map(l => <li key={l.dish_id}><Photo name={l.name} sizes="96px" /><div><b>{l.name}</b><span className="soft">{inr(l.unit_price)} each</span><Lists dish={l} /></div>
      <span className="lp"><Roll>{inr(l.line_total)}</Roll></span><Stepper dish={asDish(l)} small /></li>)}</ul></section>
    <Checked cart={p} limits={limits} /></div>
    <div className="coside"><Receipt a={a} checked={limited ? 'Checked against your limits' : 'Within your spending limit'} /><ToHome preview={p} profile={profile} /></div></div></>;
}
