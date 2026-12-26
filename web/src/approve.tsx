import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError, offline, type Limits, type Order, type Preview, type Profile } from './api.ts';
import { Checked, Trip } from './checked.tsx';
import { Lists } from './food.tsx';
import { Mismatch, PlaceDialog, PlaceForm } from './limits.tsx';
import { Bill, OrderFrom } from './order.tsx';
import { useLimits, useProfile, useRefresh } from './state.tsx';
import { Icon, Loading, Photo, Roll, useTitle, useUi } from './ui.tsx';
import { inr, problem, usable } from './words.ts';
import { Countdown } from './pages/Genie.tsx';

/** What stands between this person and an order: no street address, or one that names another city. The server asks for the same. */
export const placeless = (p: Profile) => !!p.address_names || !usable(p.address);
/** One preview and the yes to it. The cart, a group and every kitchen of a plan ask in this same way and never share an answer.
 * `watch`: what the person sees. When it changes a new check is asked for, so an old one can never be approved from the page. */
export function useApproval({ preview, place, watch, ready, reread }: { preview: string, place: string, watch: unknown, ready: boolean, reread: string[] }) {
  const ui = useUi(), go = useNavigate(), refresh = useRefresh();
  const { data: limits } = useLimits(), { data: profile } = useProfile();
  const [second, setSecond] = useState<Preview>(), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [expired, setExpired] = useState(false);
  const key = JSON.stringify([preview, watch, limits, profile]);
  const { data: first, error, refetch, isFetching } = useQuery({ queryKey: ['preview', key], queryFn: () => api<Preview>(preview, {}),
    enabled: ready && !!limits && !!profile && !placeless(profile), staleTime: Infinity, gcTime: 0, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false });
  useEffect(() => { setSecond(undefined); setExpired(false); }, [key]);
  const again = async () => { setSecond(undefined); setExpired(false); setNote(''); await refresh(...reread, 'limits', 'profile'); await refetch(); };
  const approve = async () => {
    setBusy(true);
    setNote('');
    try {
      const result = await api<Partial<Preview> & { order?: Order, orders?: Order[] }>(place, { confirmation_id: (second ?? first)!.confirmation_id });
      if (result.order) { void refresh('cart', 'orders', 'limits', 'food', 'group', 'groups', 'plan', 'plans'); await go('/orders/' + result.order.order_id, { replace: true, state: { placed: true } }); return; }
      if (result.orders) { void refresh('cart', 'orders', 'limits', 'food', 'plan', 'plans'); await go(place.replace(/^plans\/([^/]+).*/, '/plans/$1'), { replace: true, state: { placed: result.orders.length } }); return; }
      setSecond(result as Preview);
      scrollTo(0, 0);
    } catch (e) {
      // The same reference can be sent again safely. If the order did go through, the server returns that order.
      if (offline(e)) setNote('We could not confirm this with the server. Try again. It will not order twice.');
      else { setNote(''); setExpired(true); ui.warn(problem((e as ApiError).code ?? '')); void refresh(...reread, 'limits', 'profile'); }
    } finally { setBusy(false); }
  };
  return { check: second ?? first, second, note, busy, expired, error, isFetching, limits, profile, again, approve, late: () => setExpired(true) };
}
type Approval = ReturnType<typeof useApproval>;

export function AddressFirst({ profile }: { profile: Profile }) {
  const ui = useUi();
  if (!profile.address_names) return <div className="mid addr"><h1>Where should this order go?</h1><p>Every order needs a street address in {profile.city}. You add it once and can change it at any time. Nothing has been placed.</p><PlaceForm profile={profile} needed /></div>;
  return <div className="mid addr"><h1>Correct your address first</h1><p className="pads"><b>{profile.address}</b><span>{profile.city}</span></p><Mismatch found={profile.address_names} city={profile.city} onChange={() => ui.show(<PlaceDialog />)} /><p>Nothing has been placed.</p></div>;
}
export const Late = ({ a }: { a: Approval }) => <div className="mid late"><Icon name="clock" size={44} /><h1>Check the order again</h1><p>{a.error instanceof ApiError ? problem(a.error.code ?? '') : 'A check lasts five minutes and only covers the exact order you saw.'} Nothing has been placed.</p><button className="btn go" disabled={a.isFetching} onClick={a.again}>Check again</button></div>;
const Note = ({ a }: { a: Approval }) => a.note ? <p className="alert" role="alert"><b>{a.note}</b></p> : null;
/** The second yes, for an order or a whole plan above ₹2,000. */
export const Second = ({ a, why = 'Orders above ₹2,000 need two approvals.', back }: { a: Approval, why?: string, back: ReactNode }) => { const p = a.second!.preview; return <div className="mid second"><h1>One more yes for a large order</h1><p>{why} Nothing has been placed yet.</p><Bill items={p.items} /><p className="sum"><span>Order total</span><b>{inr(p.total)}</b></p>
  <Countdown until={a.second!.expires_at} onEnd={a.late} /><Note a={a} /><div className="stack">{back}<button className="btn deep" disabled={a.busy} onClick={a.approve}>Yes, place this {inr(p.total)} order</button></div></div>; };
/** The button that orders, with what it orders and until when. */
export function Receipt({ a, checked, children }: { a: Approval, checked: string, children?: ReactNode }) {
  const p = a.check!.preview;
  return <aside className="rcpt" aria-label="Receipt"><h2>Your receipt</h2><p className="soft">{p.restaurant.name}</p><Bill items={p.items} /><p className="sum"><span>Order total</span><b><Roll>{inr(p.total)}</Roll></b></p><p className="soft">No delivery fee or tax is added.</p>{children}<Note a={a} />
    <div className="place"><p className="okay"><Icon name="check" size={18} />{checked}</p><button className="btn go wide" disabled={a.busy || a.isFetching} onClick={a.approve}>{p.additional_approval_required ? `Approve ${inr(p.total)}` : `Place order for ${inr(p.total)}`}</button></div>
    {p.additional_approval_required && <p className="soft small">Above ₹2,000 we ask once more before ordering.</p>}<Countdown until={a.check!.expires_at} onEnd={a.late} /></aside>;
}
export function ToHome({ preview: p, profile }: { preview: Preview['preview'], profile: Profile }) {
  const ui = useUi();
  return <Trip eta={p.eta} place={<><b>{profile.address ?? p.destination.city}</b><span>{profile.address ? p.destination.city : 'No street address yet'}</span></>}><button className="btn line" onClick={() => ui.show(<PlaceDialog />)}>{profile.address ? 'Change address' : 'Add an address'}</button></Trip>;
}

/** The review of a group or of one kitchen of a plan. The food is fixed here and the personal cart plays no part. */
export function Review({ a, title, lede, back, checked, budget, why, limits, children, receipt }: { a: Approval, title: string, lede: string, back: ReactNode, checked: string, budget: string, why?: string, limits?: Limits, children?: ReactNode, receipt?: ReactNode }) {
  useTitle(a.second ? 'Second approval' : title);
  if (!a.limits || !a.profile) return <Loading what="Reading the order" />;
  if (placeless(a.profile)) return <AddressFirst profile={a.profile} />;
  if (a.expired || a.error) return <>{back}<Late a={a} /></>;
  if (!a.check) return <Loading what="Checking prices, the kitchen and the limits" />;
  if (a.second) return <Second a={a} why={why} back={back} />;
  const p = a.check.preview;
  return <>{back}<h1>{title}</h1><p className="lede">{lede}</p><div className="co"><div>
    <section className="what"><OrderFrom line={p.items[0]!} /><h2 className="sr">Dishes from {p.restaurant.name}</h2><ul className="lines fixed">{p.items.map(l => <li key={l.dish_id}><Photo name={l.name} sizes="96px" /><div><b>{l.quantity} × {l.name}</b><span className="soft">{inr(l.unit_price)} each</span><Lists dish={l} /></div><span className="lp">{inr(l.line_total)}</span></li>)}</ul></section>
    {children}<Checked cart={p} limits={limits ?? a.limits} budget={budget} /></div><div className="coside"><Receipt a={a} checked={checked}>{receipt}</Receipt><ToHome preview={p} profile={a.profile} /></div></div></>;
}
