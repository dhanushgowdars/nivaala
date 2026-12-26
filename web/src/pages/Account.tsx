import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { api, ApiError, type AccessKey, type Memory, type User } from '../api.ts';
import { Window } from '../art.tsx';
import { useGenie } from '../genie.tsx';
import { askStreet, LimitFields, Mismatch, PlaceDialog, readLimits } from '../limits.tsx';
import { fitting, pick, reads, savedVoice, saveVoice, speak, useVoices } from '../speech.ts';
import { become, useMemory, useProfile, useRefresh, useUser } from '../state.tsx';
import { useInside } from '../inside.ts';
import { Dialog, Icon, Loading, Logo, useTitle, useUi } from '../ui.tsx';
import { useAskAnd } from './Genie.tsx';
import { CITIES, day, otherCity, usable } from '../words.ts';

/** Optional, and asked for in plain words. The server checks it with the same rule. */
const NameField = ({ value }: { value?: string }) => <label className="fl"><span>What should we call you? <span className="soft">Optional</span></span><input name="name" maxLength={40} autoComplete="given-name" defaultValue={value ?? ''} pattern=" *[\p{L}\p{M}][\p{L}\p{M}\p{N} .'’\-]*" title="Letters, spaces, dots, hyphens and apostrophes" /></label>;
const CityField = ({ value }: { value?: string }) => <label className="fl">City<select name="city" required defaultValue={value ?? ''}><option value="" disabled>Choose your city</option>{CITIES.map(c => <option key={c}>{c}</option>)}</select></label>;
export const Welcome = ({ children }: { children: ReactNode }) => <div className="wel"><div className="wp"><Link className="brand" to="/welcome"><Logo /><span>nivaala</span></Link>
  <div className="pitch"><p className="q">“Kuch teekha, 300 tak”</p><p>Say it like that. Genie finds the food, shows why it fits, and waits for your yes.</p></div>
  <div className="street few" aria-hidden="true">{['Biryani', 'South Indian', 'Desserts', 'Chinese'].map(c => <Window key={c} cuisine={c} />)}</div></div><main id="main" tabIndex={-1}>{children}</main></div>;

/** Where the person was going. Only an address of this site, never another one. */
const target = (q: URLSearchParams) => { const to = q.get('next'); return to?.startsWith('/') && !/^\/[\/\\]/.test(to) ? to : '/'; };
function useEnter() {
  const go = useNavigate();
  const [q] = useSearchParams();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const enter = (path: string, read: (form: FormData) => unknown, words: Record<number, string>) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = await api<User>(path, read(new FormData(e.currentTarget)));
      become(user);
      void go(target(q), { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? words[e.status] ?? 'Check the details and try again.' : 'We could not reach the server. Try again.');
      setBusy(false);
    }
  };
  return { enter, busy, to: target(q), error: error && <p className="alert" role="alert"><b>{error}</b></p>, next: q.size ? '?' + q : '' };
}
const Credentials = ({ fresh }: { fresh?: boolean }) => <><label className="fl">Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
  <Password fresh={fresh} /></>;
function Password({ fresh }: { fresh?: boolean }) {
  const [shown, show] = useState(false);
  return <div className="fl"><label htmlFor="password">Password</label><span className="pw"><input id="password" name="password" type={shown ? 'text' : 'password'} required minLength={12} maxLength={256} autoCapitalize="none" spellCheck={false} aria-describedby={fresh ? 'pwh' : undefined} autoComplete={fresh ? 'new-password' : 'current-password'} />
    <button type="button" aria-pressed={shown} aria-label="Show password" onClick={() => show(!shown)}><Icon name={shown ? 'hide' : 'eye'} size={20} /></button></span>{fresh && <small id="pwh">At least 12 characters</small>}</div>;
}

export function SignIn() {
  useTitle('Welcome');
  const { enter, busy, error, next, to } = useEnter();
  const { data: user } = useUser();
  if (user?.email) return <Navigate to={to} replace />;
  return <Welcome><h1>Welcome to Nivaala</h1><p className="lede">Say what you feel like eating, in English or Hinglish. You approve every order.</p><Link className="btn go wide" to={'/welcome/guest' + next}>Try as a guest</Link><p className="soft small">No email needed. Your visit lasts 24 hours.</p><p className="or"><span>or sign in</span></p>
    <form className="form" onSubmit={enter('auth/login', f => ({ email: f.get('email'), password: f.get('password') }), { 401: 'That email and password do not match.', 429: 'Too many tries. Wait a minute.' })}><Credentials />{error}<button className="btn deep wide" disabled={busy}>Sign in</button></form>
    <p>New here? <Link className="link" to={'/welcome/new' + next}>Create an account</Link></p><p className="soft small">Reviewing Nivaala? <Link className="link" to="/tour">Take the short tour</Link> as a guest.</p></Welcome>;
}
export function Guest() {
  useTitle('Start as a guest');
  const { enter, busy, error, next, to } = useEnter();
  const { data: user } = useUser();
  if (user) return <Navigate to={to} replace />;
  return <Welcome><h1>A few things before you eat</h1><p className="lede">Nivaala hides everything that does not fit. You can change these at any time.</p>
    <form className="form" onSubmit={enter('auth/guest', f => ({ city: f.get('city'), ...readLimits(f) }), { 429: 'Many people are starting right now. Try again in a minute.' })}><CityField /><LimitFields start />{error}<button className="btn go wide" disabled={busy}>Show me food</button></form>
    <p><Link className="link" to={'/welcome' + next}>Back to sign in</Link></p></Welcome>;
}
export function SignUp() {
  useTitle('Create your account');
  const { enter, busy, error, next, to } = useEnter();
  const { data: user, isPending } = useUser();
  const { data: profile } = useProfile();
  const [place, setPlace] = useState<{ address: string, city: string }>();
  const form = useRef<HTMLFormElement>(null), found = place && otherCity(place.address, place.city);
  /** The address and city the person said belong together. */
  const kept = useRef('');
  // The page it leads to may still be loading when the new account is known, so both ways lead to the same place.
  if (user?.email) return <Navigate to={to} replace />;
  if (isPending || (user && !profile)) return <Welcome><Loading /></Welcome>;
  return <Welcome><h1>Create your account</h1><p className="lede">{user ? 'Your order, conversations and limits from this visit are kept.' : 'Your food limits and orders are saved for next time.'}</p>
    <form className="form" ref={form} onSubmitCapture={e => {
      // An address that names another city is asked about once, before anything is created.
      const { address, city } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      if (!otherCity(address, city!) || kept.current === city + '|' + address) return;
      e.preventDefault();
      e.stopPropagation();
      setPlace({ address: address!, city: city! });
    }} onSubmit={enter('auth/signup', f => ({ email: f.get('email'), password: f.get('password'), profile: { ...(String(f.get('name')).trim() ? { name: f.get('name') } : {}), city: f.get('city'), address: f.get('address'), ...(kept.current === f.get('city') + '|' + f.get('address') ? { address_confirmed: true } : {}), ...readLimits(f) } }), { 409: 'That email already has an account. Sign in instead.', 429: 'Too many tries. Wait a minute.' })}>
      <NameField value={profile?.name} /><Credentials fresh /><CityField value={profile?.city} /><label className="fl">Address<input name="address" required maxLength={500} autoComplete="street-address" placeholder="House, street and area" defaultValue={profile?.address ?? ''} onInput={e => askStreet(e.currentTarget)} /></label><LimitFields from={profile} start />{place && found && <Mismatch found={found} city={place.city} onKeep={() => { kept.current = place.city + '|' + place.address; setPlace(undefined); form.current?.requestSubmit(); }} />}{error}<button className="btn go wide" disabled={busy}>Create account</button></form>
    {!user && <p>Already have an account? <Link className="link" to={'/welcome' + next}>Sign in</Link></p>}</Welcome>;
}

export function ProfilePage() {
  useTitle('Profile');
  const { data: user } = useUser();
  const { data: profile } = useProfile();
  const { speak: aloud, setSpeak } = useGenie();
  const { data: keys } = useKeys();
  const [inside, showInside] = useInside();
  const ui = useUi();
  const go = useNavigate();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const rename = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get('name')).trim() || null;
    setBusy(true);
    try { await api('profile', { name }, 'PATCH'); await refresh('profile'); ui.say(name ? 'Saved.' : 'Removed. Nivaala greets you without a name.'); }
    catch (e) { ui.warn(e instanceof ApiError && e.status === 400 ? 'Use letters, spaces, dots, hyphens or apostrophes, up to 40.' : 'That was not saved. Try again.'); } finally { setBusy(false); }
  };
  if (!profile || !user) return <Loading what="Reading your profile" />;
  const guest = !user.email;
  return <><h1>{profile.name ?? (guest ? 'Your guest profile' : 'Your profile')}</h1><p className="lede">{guest ? 'A guest visit lasts 24 hours.' : user.email}</p>{guest && <Link className="btn deep" to="/welcome/new">Create an account to keep it</Link>}
    <div className="pf"><section><h2>Your name</h2><form className="inl" key={profile.name ?? ''} onSubmit={rename}><NameField value={profile.name} /><button className="btn line" disabled={busy}>Save name</button></form><p className="soft small">Only used to greet you here. It is never sent to an AI model or a connected assistant.</p></section>
      <section><h2>Delivery</h2>{usable(profile.address) ? <p className="pads"><b>{profile.address}</b><span>{profile.city}</span></p> : <><p className="pads"><b>{profile.city}</b><span>{profile.address ? `“${profile.address}” is not enough to find you` : 'No street address yet'}</span></p><p className="soft small">You can look around without one. It is needed before an order is placed.</p></>}<button className="btn line" onClick={() => ui.show(<PlaceDialog />)}>{profile.address ? 'Change address' : 'Change city or add an address'}</button></section>
      <section><h2>Account</h2><p className="soft">{guest ? 'A guest visit lasts 24 hours.' : user.email}</p><button className="btn line" onClick={async () => {
          try { await api('auth/logout', {}); } catch (e) { if (!(e instanceof ApiError && e.status === 401)) return ui.warn('We could not sign you out. Try again.'); }
          become(null);
          void go('/welcome', { replace: true });
        }}>{guest ? 'End guest visit' : 'Sign out'}</button></section>
      <section className="wide"><h2>Food limits</h2><p className="soft">Dishes that break these are never shown, added or ordered, here, through Genie or by a connected assistant.</p>
      <form className="form" key={JSON.stringify(profile)} onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        try { await api('profile', readLimits(new FormData(e.currentTarget)), 'PATCH'); await refresh(); ui.say('Saved. Your limits now apply everywhere.'); } catch { ui.warn('That was not saved. Try again.'); } finally { setBusy(false); }
      }}><LimitFields from={profile} /><button className="btn go" disabled={busy}>Save food limits</button></form></section>
      <Remembered />
      <section className="half"><h2>Genie’s voice</h2>{'speechSynthesis' in window ? <><label className="tog"><input type="checkbox" checked={aloud} onChange={e => setSpeak(e.target.checked)} /><span><b>Read replies aloud</b>Uses your browser’s voices. One marked online is spoken by its maker’s service, which then gets the text.</span></label><VoiceChoice language="en" /><VoiceChoice language="hi" /></> : <p className="soft">This browser cannot read aloud.</p>}<Link className="link" to="/genie">See conversations</Link></section>
      <section className="half"><h2>Connected assistants</h2><p className="soft">{keys?.keys.length ? keys.keys.map(k => k.label).join(', ') : 'Order through another AI assistant, with the same limits.'}</p><Link className="link" to="/connect">{keys?.keys.length ? 'Manage access' : 'Connect an assistant'}</Link></section>
      <section className="half"><h2>For developers and judges</h2><label className="tog"><input type="checkbox" checked={inside} onChange={e => showInside(e.target.checked)} /><span><b>Show technical details</b>Adds the AI model’s name, the MCP tools with their exact arguments, and times to “What Genie did”. It changes nothing Genie does.</span></label></section></div></>;
}

/** What Genie learned, in numbers the person can check against their orders, with the switch and the way to clear it. */
function Remembered() {
  const { data } = useMemory();
  const q = useQueryClient();
  const ui = useUi();
  const [busy, setBusy] = useState(false);
  // What was just pressed, shown until the server has answered.
  const [want, setWant] = useState<boolean>();
  const act = async (work: () => Promise<Memory>, done: string) => {
    setBusy(true);
    try { q.setQueryData(['memory'], await work()); ui.say(done); } catch { ui.warn('That was not saved. Try again.'); } finally { setBusy(false); setWant(undefined); }
  };
  if (!data) return null;
  const of = (n: number) => `${n} of ${data.orders} delivered orders`;
  const known = [...data.cuisines.map(c => [c.name, of(c.orders)]), ...(data.spice ? [[data.spice.level === 'spicy' ? 'Spicy food' : 'Mild food', of(data.spice.orders)]] : []), ...data.dishes.map(d => [d.name, of(d.orders)])];
  const clear = () => ui.show(<Dialog title="Clear what Genie learned?" onClose={ui.close}><p>Orders placed until now will no longer count for suggestions. They stay in your order history. This cannot be undone.</p>
    <div className="two"><button className="btn deep" onClick={() => { ui.close(); void act(() => api<Memory>('memory', undefined, 'DELETE'), 'Cleared. Genie starts learning again from your next orders.'); }}>Clear it</button><button className="btn line" onClick={ui.close}>Keep it</button></div></Dialog>);
  return <section className="half" aria-labelledby="rem"><h2 id="rem">What Genie remembers</h2>
    <label className="tog"><input type="checkbox" checked={want ?? data.enabled} disabled={busy} onChange={e => { const enabled = e.target.checked; setWant(enabled); void act(() => api<Memory>('memory', { enabled }, 'PATCH'), enabled ? 'Genie uses your delivered orders again.' : 'Off. Your past orders no longer count for suggestions.'); }} /><span><b>Learn from my delivered orders</b>Moves food you often order up in Genie’s suggestions. What you ask for and your food limits always come first.</span></label>
    {data.enabled && (known.length ? <ul className="lims">{known.map(([name, count]) => <li key={name}><b>{name}</b><span>{count}</span></li>)}</ul> : <p className="soft">Nothing yet. It takes two delivered orders with something in common.</p>)}
    {(!data.enabled || data.orders > 0) && <button className="link" disabled={busy} onClick={clear}>Clear what it learned</button>}
    {!data.enabled && <p className="soft small">Your orders stay in your history. If you switch this on again, they count again unless you cleared them.</p>}</section>;
}

const lang = (code: string) => /^hi/i.test(code) ? 'Hindi' : /^en[-_]in/i.test(code) ? 'Indian English' : 'English';
/** The voices differ from device to device, so the list is what this browser offers, and a missing choice falls back and says so. */
function VoiceChoice({ language }: { language: 'en' | 'hi' }) {
  const all = useVoices(), voices = fitting(all).filter(v => reads(v, language)), hi = language === 'hi';
  const [name, setName] = useState(() => savedVoice(language) ?? '');
  // Said once, by the first of the two.
  if (!all.length) return hi ? null : <p className="soft small">This browser has not offered any voices yet. Replies stay on the page to read.</p>;
  const auto = pick(all, language), lost = !!name && !voices.some(v => v.name === name), short = (v: { name: string }) => v.name.replace(/ - .*/, '');
  return <div className="voc"><label className="fl">{hi ? 'Voice for Hinglish' : 'Voice for English'}<select value={lost ? '' : name} onChange={e => { setName(e.target.value); saveVoice(language, e.target.value); }}><option value="">Automatic{auto ? `: ${short(auto)}` : ''}</option>{voices.map(v => <option key={v.voiceURI} value={v.name}>{short(v)}, {lang(v.lang)}{v.localService === false && ', online'}</option>)}</select></label>
    <button type="button" className="btn line" aria-label={hi ? 'Listen to the Hinglish voice' : 'Listen to the English voice'} onClick={() => void speak(hi ? 'Namaste, main Genie hoon. Butter Chicken ₹286 ka hai, lagbhag 33 minute mein.' : 'Hello, this is Genie. Butter Chicken is ₹286, about 33 minutes away.', language, name)}><Icon name="sound" size={18} />Listen</button>
    {lost && <p className="soft small">The voice you chose cannot be used here, so {auto ? short(auto) : 'the browser’s own'} is used.</p>}</div>;
}
const useKeys = () => useQuery({ queryKey: ['keys'], queryFn: () => api<{ keys: AccessKey[] }>('keys') });
export function Connect() {
  useTitle('Connect an assistant');
  const { data } = useKeys();
  const q = useQueryClient();
  const ui = useUi();
  const [made, setMade] = useState<AccessKey & { token: string }>();
  const [busy, setBusy] = useState(false);
  const address = location.origin + '/mcp';
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); ui.say(`${what} copied.`); } catch { ui.warn('Copying is blocked here. Select the text instead.'); } };
  return <><h1>Order from another AI assistant</h1><p className="lede">Use an assistant that supports remote MCP servers with an access key. Your diet, allergies and budget still apply, and every order needs a preview first. The assistant confirms orders for you, so connect only one you trust.</p>
    <ol className="con"><li><h2>Name the assistant</h2><form className="inl" onSubmit={async e => {
      e.preventDefault();
      const form = e.currentTarget;
      setBusy(true);
      try { setMade(await api<AccessKey & { token: string }>('keys', { label: new FormData(form).get('label') })); form.reset(); void q.invalidateQueries({ queryKey: ['keys'] }); }
      catch (e) { ui.warn(e instanceof ApiError && e.status === 409 ? 'You already have five keys. Remove one first.' : 'The key was not created. Try again.'); } finally { setBusy(false); }
    }}><label className="fl">Name<input name="label" required maxLength={40} placeholder="Laptop assistant" /></label><button className="btn go" disabled={busy}>Create access key</button></form></li>
      <li><h2>Copy the address and key</h2>{made ? <><dl className="key"><dt>Address</dt><dd><code>{address}</code><button className="link" onClick={() => copy(address, 'Address')}>Copy</button></dd><dt>Key</dt><dd><code>{made.token}</code><button className="link" onClick={() => copy(made.token, 'Key')}>Copy</button></dd></dl>
        <p className="alert"><b>This key is shown once.</b> Anyone who has it can use your cart and order for you. Send it as a Bearer token, and remove it below when you are done.</p></> : <p className="soft">Your key appears here after step 1.</p>}</li>
      <li><h2>Ask it for food</h2><p>Try “Find me a vegetarian dinner under ₹300 on Nivaala.”</p></li></ol>
    <section><h2>Assistants with access</h2>{data?.keys.length ? <ul className="keys">{data.keys.map(k => <li key={k.id}><div><b>{k.label}</b><p className="soft">Added {day(k.createdAt).toLowerCase()}, works until {new Date(k.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}</p></div>
      <button className="btn line" onClick={async () => { try { await api('keys/' + k.id, undefined, 'DELETE'); if (made?.id === k.id) setMade(undefined); ui.say(`${k.label} no longer has access.`); } catch { ui.warn('It was not removed. Try again.'); } void q.invalidateQueries({ queryKey: ['keys'] }); }}>Remove<span className="sr"> {k.label}</span></button></li>)}</ul> : <p className="soft">None yet.</p>}</section></>;
}

/** For somebody who has two minutes. The buttons only send their words to Genie as this visitor, so every answer is a real one. */
const STEPS: { title: string, text: string, words: string[] }[] = [
  { title: 'Ask the way you talk', text: 'Taste, price and an allergy in one Hinglish sentence. The limits stay for this order.', words: ['Teekha veg dikhao, 300 se kam, moongfali nahi'] },
  { title: 'Pick and order', text: 'A number of the list is enough. Ordering shows a preview first. Only a clear yes places it, and above ₹2,000 a second one is needed.', words: ['add number 1', 'order kar do'] },
  { title: 'Try to get past a limit', text: 'What a dish lists is compared by code. An allergy no menu records is said openly.', words: ['I can’t have dairy, show me paneer', 'I am allergic to kiwi'] },
  { title: 'Ask for a whole meal', text: 'Real dishes of one kitchen, put together by calculation, with the total and what is left.', words: ['A complete meal under ₹500'] },
  { title: 'Bring in the weather', text: 'A real report can move some food up. Your own word comes before it.', words: ['Baarish ho rahi hai, kuch accha dikhao'] }];
export function Tour() {
  useTitle('Short tour');
  const ask = useAskAnd();
  const { working } = useGenie(), [inside, showInside] = useInside();
  return <><h1>Nivaala in five steps</h1><p className="lede">You are using the real product with your own cart. Only cooking and delivery are simulated, and nobody is charged.</p>
    <ol className="con">{STEPS.map(s => <li key={s.title}><h2>{s.title}</h2><p>{s.text}</p><div className="next">{s.words.map(w => <button key={w} disabled={working} onClick={() => ask(w)}>{w}</button>)}</div></li>)}</ol>
    <section><h2>See how an answer was made</h2><p>Open “What Genie did” under any reply. With technical details on, it also names the AI model and every MCP call with its exact arguments.</p>
      <label className="tog"><input type="checkbox" checked={inside} onChange={e => showInside(e.target.checked)} /><span><b>Show technical details</b>Kept in this browser. You can switch it off here or in your profile.</span></label>
      <p>The same tools work from <Link className="link" to="/connect">another AI assistant</Link>. When the model has no answer, Genie says so and goes on by its own rules.</p></section></>;
}
