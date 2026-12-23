import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router';
import { GenieProvider, useGenie } from './genie.tsx';
import { Connect, Guest, ProfilePage, SignIn, SignUp } from './pages/Account.tsx';
import { DishPage, Explore, Kitchen } from './pages/Browse.tsx';
import { Checkout } from './pages/Checkout.tsx';
import { Composer, Conversations, GeniePage, Thread } from './pages/Genie.tsx';
import { Home } from './pages/Home.tsx';
import { Orders, Track } from './pages/Orders.tsx';
import { OrderDialog, OrderPanel, PlaceDialog } from './parts.tsx';
import { client, useCart, useProfile, useUser } from './state.tsx';
import { Failed, GenieMark, Icon, Loading, Logo, UiProvider, useUi } from './ui.tsx';
import { inr, plural } from './words.ts';

const pages = [['/', 'Home', 'home'], ['/explore', 'Explore', 'grid'], ['/genie', 'Genie', 'chat'], ['/orders', 'Orders', 'list']] as const;

function Shell() {
  const { pathname, search } = useLocation();
  const go = useNavigate();
  const ui = useUi();
  const { data: user } = useUser();
  const { data: profile } = useProfile();
  const cart = useCart();
  const [tab, setTab] = useState<'order' | 'genie'>('order');
  const name = pathname.split('/')[1] || 'home';
  const chat = name === 'genie', rail = ['explore', 'dish', 'restaurant', 'genie'].includes(name);
  const count = cart?.items.reduce((n, l) => n + l.quantity, 0) ?? 0;
  const showOrder = () => ui.show(<OrderDialog chat={chat} />);
  const { ask } = useGenie();
  const words = new URLSearchParams(search).get('query') ?? '';
  useEffect(() => { document.body.classList.toggle('has-order', count > 0); return () => document.body.classList.remove('has-order'); }, [count]);
  return <div data-route={name}><a className="skip" href="#main">Skip to content</a>
    <header className="top"><div className="in"><Link className="brand" to="/" aria-label="Nivaala, home"><Logo /><span>nivaala</span></Link>
      <button className="loc" onClick={() => ui.show(<PlaceDialog />)}><Icon name="pin" size={20} /><span><b>{profile?.city}</b><small>{profile?.address ?? 'Add address'}</small></span><Icon name="down" size={16} /></button>
      <form className="find" role="search" key={words} onSubmit={e => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('q')).trim(); void go('/explore' + (q ? '?query=' + encodeURIComponent(q) : '')); }}>
        <Icon name="search" size={20} /><input name="q" type="search" aria-label="Search dishes and kitchens" maxLength={100} defaultValue={words} placeholder="Search dishes or kitchens" autoComplete="off" /></form>
      <nav aria-label="Main">{pages.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}</nav>
      <button className="ob" onClick={showOrder} aria-label={`Your order, ${plural(count, 'dish', 'dishes')}`}><Icon name="bag" />{count > 0 && <b key={count}>{count}</b>}</button>
      <NavLink className="av" to="/profile" aria-label="Profile">{user?.email?.slice(0, 1).toUpperCase() ?? <Icon name="user" size={20} />}</NavLink></div></header>
    <div className={`${rail ? 'cols' : 'full'} p-${name}`}>{chat && <aside className="left" aria-label="Conversations"><Conversations /></aside>}<main id="main" tabIndex={-1}><Outlet /></main>
      {rail && <aside className="rail" aria-label={chat || tab === 'order' ? 'Your order' : 'Genie'}><div className="ri">{chat ? <h2 className="rt">Your order</h2>
        : <div className="tabs" role="group" aria-label="Side panel"><button aria-pressed={tab === 'order'} onClick={() => setTab('order')}>Your order{count > 0 && ` (${count})`}</button><button aria-pressed={tab === 'genie'} onClick={() => setTab('genie')}><GenieMark size={18} />Ask Genie</button></div>}
        <div className="rb" tabIndex={0} role="region" aria-label={chat || tab === 'order' ? 'Order details' : 'Conversation'}>{chat || tab === 'order' ? <OrderPanel chat={chat} onAsk={chat ? undefined : words => { setTab('genie'); ask(words); }} /> : <Thread small />}</div>{!chat && tab === 'genie' && <Composer />}</div></aside>}</div>
    {!chat && name !== 'checkout' && <Footer />}
    {count > 0 && name !== 'checkout' && !chat && <button className={'dock' + (rail ? ' narrow' : '')} onClick={showOrder}><span><Icon name="bag" size={20} /><b>{plural(count, 'dish', 'dishes')}, {inr(cart!.total)}</b></span><span>View order</span></button>}
    <nav className="tabbar" aria-label="Main, mobile">{pages.map(([to, label, icon]) => <NavLink key={to} to={to} end={to === '/'}>{icon === 'chat' ? <GenieMark size={22} /> : <Icon name={icon} size={24} />}{label}</NavLink>)}</nav></div>;
}
const Footer = () => <footer><div className="in"><div><Link className="brand" to="/"><Logo /><span>nivaala</span></Link><p>Say what you want, see why it fits, and approve every order yourself.</p></div>
  <div><h2>Eat</h2><Link to="/explore">All dishes</Link><Link to="/explore?show=kitchens">Kitchens</Link><Link to="/orders">Your orders</Link></div>
  <div><h2>Genie</h2><Link to="/genie">Start a conversation</Link><Link to="/connect">Use another AI assistant</Link></div>
  <div><h2>You</h2><Link to="/profile">Profile and food limits</Link><a href="/credits.html">Photo credits</a></div>
  <p className="fine">Photos show the dish, not the exact plate from each kitchen. Allergens are as listed by the kitchen. Nivaala cannot check for traces. Orders and deliveries are simulated.</p></div></footer>;

/** Pages need an owner, so that limits, cart and orders are always someone's. A guest visit takes one short form. */
function Members({ children }: { children: ReactNode }) {
  const { data: user, isPending, error, refetch } = useUser();
  const { pathname, search } = useLocation();
  if (isPending) return <Loading what="Opening Nivaala" />;
  if (error && user === undefined) return <main className="mid"><Failed retry={refetch}>We cannot reach Nivaala. It may be waking up, which can take a minute.</Failed></main>;
  if (!user) return <Navigate to={'/welcome' + (pathname === '/' ? '' : '?next=' + encodeURIComponent(pathname + search))} replace />;
  return children;
}
/** A new page starts at the top, with focus on its content. */
function Arrive() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); }, [pathname]);
  return null;
}
export const App = () => <QueryClientProvider client={client}><BrowserRouter><GenieProvider><UiProvider><Arrive /><Routes>
  <Route path="/welcome" element={<SignIn />} /><Route path="/welcome/guest" element={<Guest />} /><Route path="/welcome/new" element={<SignUp />} />
  <Route element={<Members><Shell /></Members>}><Route index element={<Home />} /><Route path="explore" element={<Explore />} /><Route path="dish/:name" element={<DishPage />} /><Route path="restaurant/:id" element={<Kitchen />} />
    <Route path="genie" element={<GeniePage />} /><Route path="checkout" element={<Checkout />} /><Route path="orders" element={<Orders />} /><Route path="orders/:id" element={<Track />} /><Route path="profile" element={<ProfilePage />} /><Route path="connect" element={<Connect />} />
    <Route path="*" element={<div className="mid"><h1>There is nothing at this address</h1><Link className="btn go" to="/">Go home</Link></div>} /></Route></Routes></UiProvider></GenieProvider></BrowserRouter></QueryClientProvider>;
