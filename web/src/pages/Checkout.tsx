import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, ApiError, offline, type Order, type Preview } from '../api.ts';
import { Checked, Trip } from '../checked.tsx';
import { Lists, Stepper } from '../food.tsx';
import { Mismatch, PlaceDialog } from '../limits.tsx';
import { asDish, Bill, Conflicts, OrderDialog, OrderFrom } from '../order.tsx';
import { Shares } from '../shares.tsx';
import { useCart, useLimits, useProfile, useRefresh } from '../state.tsx';
import { Icon, Loading, Photo, Roll, useTitle, useUi } from '../ui.tsx';
import { inr, problem } from '../words.ts';
import { Countdown } from './Genie.tsx';

/** The server prices and checks the order, then gives a reference that only fits exactly this order, profile and limits. */
export function Checkout() {
  const cart = useCart();
  const { data: limits } = useLimits();
  const { data: profile } = useProfile();
  const ui = useUi();
  const go = useNavigate();
  const refresh = useRefresh();
  const [second, setSecond] = useState<Preview>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  // A new version, address or limit asks for a new check, so an old one can never be approved from this page.
  const key = JSON.stringify([cart?.version, limits, profile]);
  const { data: first, error, refetch, isFetching } = useQuery({ queryKey: ['preview', key], queryFn: () => api<Preview>('orders/preview', {}),
    enabled: !!cart?.items.length && cart.valid && !!limits && !!profile && !profile.address_names, staleTime: Infinity, gcTime: 0, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false });
  useEffect(() => { setSecond(undefined); setExpired(false); }, [key]);
  const check = second ?? first;
  useTitle(second ? 'Second approval' : 'Check your order');

  const again = async () => { setSecond(undefined); setExpired(false); setNote(''); await refresh('cart', 'limits', 'profile'); await refetch(); };
  const approve = async () => {
    setBusy(true);
    setNote('');
    try {
      const result = await api<Partial<Preview> & { order?: Order }>('orders', { confirmation_id: check!.confirmation_id });
      if (result.order) { void refresh('cart', 'orders', 'limits', 'food', 'group', 'groups'); await go('/orders/' + result.order.order_id, { replace: true, state: { placed: true } }); return; }
      setSecond(result as Preview);
      scrollTo(0, 0);
    } catch (e) {
      // The same reference can be sent again safely. If the order did go through, the server returns that order.
      if (offline(e)) setNote('We could not confirm this with the server. Try again. It will not order twice.');
      else { setNote(''); setExpired(true); ui.warn(problem((e as ApiError).code ?? '')); void refresh('cart', 'limits', 'profile'); }
    } finally { setBusy(false); }
  };

  if (!cart || !limits || !profile) return <Loading what="Reading your order" />;
  if (!cart.items.length) return <div className="mid"><h1>Your order is empty</h1><p>Add a dish first.</p><Link className="btn go" to="/explore">See dishes</Link></div>;
  if (!cart.valid) return <div className="mid"><h1>This order needs a change</h1><Checked cart={cart} limits={limits} /><Conflicts cart={cart} told /><p>Nothing has been placed.</p>{!cart.group && <button className="btn go" onClick={() => ui.show(<OrderDialog />)}>Fix the order</button>}</div>;
  // The server gives no preview until this is settled.
  if (profile.address_names) return <div className="mid"><h1>Check your address first</h1><Mismatch found={profile.address_names} city={profile.city} onChange={() => ui.show(<PlaceDialog />)}
    onKeep={() => { void api('profile', { address_confirmed: true }, 'PATCH').then(() => refresh('profile'), () => ui.warn('That was not saved. Try again.')); }} /><p>Nothing has been placed.</p></div>;
  if (expired || error) return <div className="mid late"><Icon name="clock" size={44} /><h1>Check the order again</h1><p>{error instanceof ApiError ? problem(error.code ?? '') : 'A check lasts five minutes and only covers the exact order you saw.'} Nothing has been placed.</p><button className="btn go" disabled={isFetching} onClick={again}>Check again</button></div>;
  if (!check) return <Loading what="Checking prices, kitchens and your limits" />;
  const p = check.preview;
  const limited = limits.saved.diet !== 'nonveg' || limits.saved.allergens.length > 0 || Object.keys(limits.order).length > 1 || limits.order.allergens.length > 0;
  const problemNote = note && <p className="alert" role="alert"><b>{note}</b></p>;
  if (second) return <div className="mid second"><h1>One more yes for a large order</h1><p>Orders above ₹2,000 need two approvals. Nothing has been placed yet.</p><Bill items={p.items} /><p className="sum"><span>Total</span><b>{inr(p.total)}</b></p>
    <Countdown until={second.expires_at} onEnd={() => setExpired(true)} />{problemNote}<div className="stack"><Link className="btn line" to="/explore">Go back without ordering</Link><button className="btn deep" disabled={busy} onClick={approve}>Yes, place this {inr(p.total)} order</button></div></div>;
  return <><h1>Check your order</h1><p className="lede">Nothing is placed until you press the button.</p>
    <div className="co"><div>
    <section className="what"><OrderFrom line={p.items[0]!} /><h2 className="sr">Dishes from {p.restaurant.name}</h2><ul className="lines">{p.items.map(l => <li key={l.dish_id}><Photo name={l.name} sizes="96px" /><div><b>{l.name}</b><span className="soft">{inr(l.unit_price)} each</span><Lists dish={l} /></div>
      <span className="lp"><Roll>{inr(l.line_total)}</Roll></span><Stepper dish={asDish(l)} small /></li>)}</ul></section>
    {p.group && <Shares id={p.group.id} people={p.group.people} />}
    <Checked cart={p} limits={limits} />
    <Trip eta={p.eta} place={<><b>{profile.address ?? p.destination.city}</b><span>{profile.address ? p.destination.city : 'No street address yet'}</span></>}><button className="btn line" onClick={() => ui.show(<PlaceDialog />)}>{profile.address ? 'Change address' : 'Add an address'}</button></Trip></div>
    <aside className="rcpt" aria-label="Receipt"><h2>Your receipt</h2><p className="soft">{p.restaurant.name}</p><Bill items={p.items} /><p className="sum"><span>Total</span><b><Roll>{inr(p.total)}</Roll></b></p><p className="soft">No delivery fee or tax is added.</p>{problemNote}
      <div className="place"><p className="okay"><Icon name="check" size={18} />{p.group ? 'Checked against everybody’s limits' : limited ? 'Checked against your limits' : 'Within your spending limit'}</p><button className="btn go wide" disabled={busy || isFetching} onClick={approve}>{p.additional_approval_required ? `Approve ${inr(p.total)}` : `Place order for ${inr(p.total)}`}</button></div>
      {p.additional_approval_required && <p className="soft small">Above ₹2,000 we ask once more before ordering.</p>}<Countdown until={check.expires_at} onEnd={() => setExpired(true)} /></aside></div></>;
}
