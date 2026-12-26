import { QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router';
import { Find } from './find.tsx';
import { GenieProvider, useGenie } from './genie.tsx';
import { DishPage, Explore, Kitchen } from './pages/Browse.tsx';
import { Composer, Conversations, GeniePage, Thread } from './pages/Genie.tsx';
import { Home } from './pages/Home.tsx';
import { PlaceDialog } from './limits.tsx';
import { OrderDialog, OrderPanel } from './order.tsx';
import { hush } from './speech.ts';
import { Trail } from './trail.tsx';
import { client, left, useCart, useProfile, useUser } from './state.tsx';
import { Failed, GenieMark, Icon, Loading, Logo, Roll, UiProvider, useMarker, useUi } from './ui.tsx';
import { inr, plural } from './words.ts';

// Food and Genie come with the first download. The other pages follow once the first one is on screen, or when they are opened.
const load = { account: () => import('./pages/Account.tsx'), checkout: () => import('./pages/Checkout.tsx'), orders: () => import('./pages/Orders.tsx'), group: () => import('./pages/Group.tsx'), plan: () => import('./pages/Plan.tsx'), planner: () => import('./pages/Planner.tsx'), groups: () => import('./pages/Groups.tsx') };
const page = <M,>(from: () => Promise<M>, pick: (m: M) => ComponentType) => lazy(async () => ({ default: pick(await from().catch(error => {
  // After a release the old files are gone. One reload picks up the new ones.
  if ((performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload') throw error;
  location.reload();
  return new Promise<M>(() => {});
})) }));
const Connect = page(load.account, m => m.Connect), Guest = page(load.account, m => m.Guest), ProfilePage = page(load.account, m => m.ProfilePage), SignIn = page(load.account, m => m.SignIn), SignUp = page(load.account, m => m.SignUp);
const Tour = page(load.account, m => m.Tour);
const Checkout = page(load.checkout, m => m.Checkout), Orders = page(load.orders, m => m.Orders), Track = page(load.orders, m => m.Track);
const GroupPage = page(load.group, m => m.GroupPage), NewGroup = page(load.group, m => m.NewGroup), Join = page(load.group, m => m.Join), GroupCheckout = page(load.group, m => m.GroupCheckout);
const PlannerPage = page(load.planner, m => m.PlannerPage), GroupsPage = page(load.groups, m => m.GroupsPage);
const PlanPage = page(load.plan, m => m.PlanPage), PlanReview = page(load.plan, m => m.PlanReview), PlanReviewAll = page(load.plan, m => m.PlanReviewAll);
addEventListener('load', () => setTimeout(() => { for (const get of Object.values(load)) void get().catch(() => {}); }, 2500), { once: true });

/** Path, name, the shorter name for a phone's bar, icon, and the other addresses that belong to it. */
const pages = [['/', 'Home', 'Home', 'home', []], ['/explore', 'Explore', 'Explore', 'grid', ['dish', 'restaurant']], ['/planner', 'Meal Planner', 'Planner', 'plan', ['plans']], ['/groups', 'Group Orders', 'Groups', 'people', ['group']], ['/genie', 'Genie', 'Genie', 'chat', []], ['/orders', 'Orders', 'Orders', 'list', []]] as const;

/** Wide screens have room for a panel beside the food. It opens on request and takes no space until then. */
const wideEnough = () => matchMedia('(min-width: 1181px)').matches;
const kept = { get: () => { try { return sessionStorage.getItem('nivaala.panel') as Panel | null; } catch { return null; } }, set: (p: Panel | null) => { try { if (p) sessionStorage.setItem('nivaala.panel', p); else sessionStorage.removeItem('nivaala.panel'); } catch { /* private windows may refuse */ } } };
type Panel = 'order' | 'genie';
function Shell() {
  const { pathname } = useLocation();
  const ui = useUi();
  const { data: user } = useUser();
  const { data: profile } = useProfile();
  const cart = useCart();
  const [panel, setPanel] = useState<Panel | null>(kept.get);
  // A closed panel gives its space back at once. Its picture slides away over the page and takes no clicks.
  const [gone, setGone] = useState<Panel | null>(null);
  const nav = useMarker<HTMLElement>('[aria-current=page]');
  const calm = useCalm();
  const opener = useRef<HTMLElement | null>(null), side = useRef<HTMLElement>(null);
  const name = pathname.split('/')[1] || 'home';
  // A voice belongs to the page it was started on.
  useEffect(() => hush, [pathname]);
  const elsewhere = profile?.address_names;
  const here = (to: string, also: readonly string[]) => to === '/' + (name === 'home' ? '' : name) || also.includes(name);
  /** Every page that ends in the button that orders. */
  const approving = /^\/(?:group\/[^/]+\/checkout|plans\/[^/]+\/[^/]+)$/.test(pathname);
  const chat = name === 'genie', browse = ['explore', 'dish', 'restaurant'].includes(name);
  const count = cart?.items.reduce((n, l) => n + l.quantity, 0) ?? 0;
  const rail: Panel | null = chat ? count > 0 ? 'order' : null : browse ? panel : null;
  const { ask, turns } = useGenie();
  const shown = rail ?? (browse ? gone : null);
  const open = (next: Panel) => { setGone(null); opener.current = document.activeElement as HTMLElement; kept.set(next); setPanel(next); requestAnimationFrame(() => side.current?.focus({ preventScroll: true })); };
  const shut = () => { setGone(panel); setTimeout(() => setGone(null), 280); kept.set(null); setPanel(null); requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus({ preventScroll: true }); else document.querySelector<HTMLElement>('.ob')?.focus({ preventScroll: true }); }); };
  const showOrder = () => { if (browse && wideEnough()) { if (panel === 'order') shut(); else open('order'); } else if (chat && count > 0 && wideEnough()) side.current?.focus(); else ui.show(<OrderDialog chat={chat} />); };
  const dock = count > 0 && !['checkout', 'profile', 'connect', 'group', 'plans', 'planner'].includes(name) && !chat;
  useEffect(() => { document.body.classList.toggle('has-order', count > 0); return () => document.body.classList.remove('has-order'); }, [count]);
  return <div data-route={approving ? 'checkout' : name}><a className="skip" href="#main">Skip to content</a>
    <header className="top"><div className="in"><Link className="brand" to="/" aria-label="Nivaala, home"><Logo /><span>nivaala</span></Link>
      <button className="loc" onClick={() => ui.show(<PlaceDialog />)}><Icon name="pin" size={20} /><span><b>{profile?.city}</b><small className={elsewhere ? 'warn' : ''}>{elsewhere ? `Names ${elsewhere.name}: ${profile?.address}` : profile?.address ?? 'Add address'}</small></span><Icon name="down" size={16} /></button>
      <Find />
      <nav aria-label="Main" ref={nav}>{pages.map(([to, label, , , also]) => <Link key={to} to={to} aria-current={here(to, also) ? 'page' : undefined}>{label}</Link>)}</nav>
      <button className="ob" onClick={showOrder} aria-expanded={browse ? rail === 'order' : undefined} aria-label={`Your order, ${plural(count, 'dish', 'dishes')}`}><Icon name="bag" />{count > 0 && <b key={count}>{count}</b>}</button>
      <NavLink className="av" to="/profile" aria-label="Profile">{profile?.name || user?.email ? <span aria-hidden="true">{[...(profile?.name ?? user!.email!)][0]!.toUpperCase()}</span> : <Icon name="user" size={20} />}</NavLink></div></header>
    <div className={`${browse || chat ? 'cols' : 'full'} p-${name}${rail ? ' open' : ''}`}>{chat && <aside className="left" aria-label="Conversations"><Conversations /></aside>}<main id="main" tabIndex={-1}><Suspense fallback={<Loading what="Opening the page" />}><Outlet /></Suspense></main>
      {shown && <aside className={'rail' + (rail ? '' : ' gone')} inert={!rail} ref={side} tabIndex={-1} aria-label={shown === 'order' ? 'Your order' : 'Genie'} onKeyDown={e => { if (e.key === 'Escape' && !chat) shut(); }}><div className="ri"><header className="rt">{shown === 'genie' && <GenieMark size={26} />}<h2>{shown === 'order' ? 'Your order' : 'Genie'}</h2>
        {shown === 'genie' && <Link className="link" to="/genie">Open full Genie</Link>}{!chat && <button className="x" onClick={shut} aria-label={shown === 'order' ? 'Close your order' : 'Close Genie'}><Icon name="x" /></button>}</header>
        <div className="rb" tabIndex={0} role="region" aria-label={shown === 'order' ? 'Order details' : 'Conversation'}>{shown === 'order' ? <OrderPanel chat={chat} onAsk={chat ? undefined : words => { open('genie'); ask(words); }} /> : <Thread small />}</div>{shown === 'genie' && <Composer />}</div></aside>}</div>
    {!chat && name !== 'checkout' && !approving && <Footer />}
    {(dock || browse) && <div className={'dockbar' + (rail ? ' beside' : '') + (calm ? ' calm' : '')}>{browse && rail !== 'genie' && <button className="askg" onClick={() => open('genie')}><GenieMark size={24} /><span>{turns.length ? 'Back to Genie' : 'Ask Genie'}</span></button>}
      {dock && rail !== 'order' && <button className="dock" onClick={showOrder}><span><Icon name="bag" size={20} /><b><Roll>{`${plural(count, 'dish', 'dishes')}, ${inr(cart!.total)}`}</Roll></b></span><span>View order</span></button>}</div>}
    <nav className="tabbar" aria-label="Main, mobile">{pages.map(([to, , short, icon, also]) => <Link key={to} to={to} aria-current={here(to, also) ? 'page' : undefined}>{icon === 'chat' ? <GenieMark size={22} /> : <Icon name={icon} size={24} />}{short}</Link>)}</nav></div>;
}
const Footer = () => <footer><div className="in"><div><Link className="brand" to="/"><Logo /><span>nivaala</span></Link><p>Say what you want, see why it fits, and approve every order yourself.</p></div>
  <div><h2>Eat</h2><Link to="/explore">All dishes</Link><Link to="/explore?show=kitchens">Kitchens</Link><Link to="/planner">Meal planner</Link><Link to="/groups">Group orders</Link><Link to="/orders">Your orders</Link></div>
  <div><h2>Genie</h2><Link to="/genie">Start a conversation</Link><Link to="/connect">Use another AI assistant</Link><Link to="/tour">Short tour</Link></div>
  <div><h2>You</h2><Link to="/profile">Profile and food limits</Link><a href="/credits.html">Credits: photos, weather, fonts</a></div>
  <p className="fine">Photos show the dish, not the exact plate from each kitchen. Kitchen signs are drawn by Nivaala and are not their logos. Allergens are as listed by the kitchen. Nivaala cannot check for traces. Orders and deliveries are simulated.</p></div></footer>;

/** Pages need an owner, so that limits, cart and orders are always someone's. A guest visit takes one short form. */
function Members({ children }: { children: ReactNode }) {
  const { data: user, isPending, error, refetch } = useUser();
  const { pathname, search } = useLocation();
  if (isPending) return <Loading what="Opening Nivaala" />;
  if (error && user === undefined) return <main className="mid"><Failed retry={refetch}>We cannot reach Nivaala. It may be waking up, which can take a minute.</Failed></main>;
  if (!user) return <Navigate to={'/welcome' + (pathname === '/' || left ? '' : '?next=' + encodeURIComponent(pathname + search))} replace />;
  return children;
}
/** True while the person scrolls down to read, so the floating button can make itself small. */
function useCalm() {
  const [calm, set] = useState(false);
  useEffect(() => { let last = scrollY; const read = () => { if (Math.abs(scrollY - last) < 12) return; set(scrollY > last && scrollY > 160); last = scrollY; }; addEventListener('scroll', read, { passive: true }); return () => removeEventListener('scroll', read); }, []);
  return calm;
}
export const App = () => <QueryClientProvider client={client}><BrowserRouter><GenieProvider><UiProvider><Trail /><Suspense fallback={<Loading what="Opening Nivaala" />}><Routes>
  <Route path="/welcome" element={<SignIn />} /><Route path="/welcome/guest" element={<Guest />} /><Route path="/welcome/new" element={<SignUp />} /><Route path="/join" element={<Join />} />
  <Route element={<Members><Shell /></Members>}><Route index element={<Home />} /><Route path="explore" element={<Explore />} /><Route path="dish/:name" element={<DishPage />} /><Route path="restaurant/:id" element={<Kitchen />} />
    <Route path="genie" element={<GeniePage />} /><Route path="checkout" element={<Checkout />} /><Route path="orders" element={<Orders />} /><Route path="orders/:id" element={<Track />} /><Route path="planner" element={<PlannerPage />} /><Route path="groups" element={<GroupsPage />} /><Route path="group/new" element={<NewGroup />} /><Route path="group/:id" element={<GroupPage />} /><Route path="group/:id/checkout" element={<GroupCheckout />} /><Route path="plans/:id" element={<PlanPage />} /><Route path="plans/:id/all" element={<PlanReviewAll />} /><Route path="plans/:id/:part" element={<PlanReview />} /><Route path="profile" element={<ProfilePage />} /><Route path="connect" element={<Connect />} /><Route path="tour" element={<Tour />} />
    <Route path="*" element={<div className="mid"><h1>There is nothing at this address</h1><Link className="btn go" to="/">Go home</Link></div>} /></Route></Routes></Suspense></UiProvider></GenieProvider></BrowserRouter></QueryClientProvider>;
