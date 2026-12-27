import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, ApiError, getKitchens, getMenu, offline, type Combination, type Dish, type Group, type GroupLine, type GroupMenu, type Invited, type User } from '../api.ts';
import { AmountField } from '../amount.tsx';
import { Lists, Minutes } from '../food.tsx';
import { Chosen, KitchenFinder } from '../kitchenfinder.tsx';
import { address, invite, keep, made, useGroup, useGrouping, useGroupMenu } from '../group.ts';
import { LimitFields, readStart } from '../limits.tsx';
import { MealCard } from '../meal.tsx';
import { GroupChat, useRoom } from '../groupchat.tsx';
import { Face, FinalReview, readiness, Roster } from '../workspace.tsx';
import { Planner, Progress, Ready, STATE, Suggested, Sure } from '../planning.tsx';
import { Review, useApproval } from '../approve.tsx';
import { Shares } from '../shares.tsx';
import { GroupReceipt, GroupTrack } from '../steps.tsx';
import { Mine, Settled, ShareDialog, Split } from '../sharing.tsx';
import { Sign } from '../sign.tsx';
import { become, useProfile, useRefresh, useUser } from '../state.tsx';
import { Dialog, DietMark, Failed, Heat, Icon, Loading, Photo, Rating, Roll, useTitle, useUi, type IconName } from '../ui.tsx';
import { allergen, ALLERGENS, capital, DIETS, inr, listed, plural, together } from '../words.ts';
import { Welcome } from './Account.tsx';

type Kitchen = Awaited<ReturnType<typeof getKitchens>>['kitchens'][number];
const NameField = ({ value, label = 'Your name in the group' }: { value?: string | null, label?: string }) => <label className="fl"><span>{label} <span className="soft">Optional</span></span><input name="name" maxLength={40} autoComplete="given-name" defaultValue={value ?? ''} pattern=" *[\p{L}\p{M}][\p{L}\p{M}\p{N} .'’\-]*" title="Letters, spaces, dots, hyphens and apostrophes" /></label>;
/** What everybody together may cost. It can go above the host's own saved limit, which is for one person's order, but only when they say so
    for this group. The server asks for the same yes. */
function GroupAmount({ value, saved, allowed, fresh }: { value: number, saved: number, allowed?: boolean, /** Nobody typed this amount yet. */ fresh?: boolean }) {
  const [typed, setTyped] = useState(value), above = typed > saved;
  return <div onInput={e => { const t = e.target as HTMLInputElement; if (t.name === 'budget') setTyped(Number(t.value) || 0); }}><AmountField label="Most for the whole group" value={value} />{fresh && <p className="soft small">{value < saved ? 'Filled in with the amount you planned this meal for.' : 'Filled in with the order limit from your profile.'} Change it to what the group may spend.</p>}
    <p className="soft small">This is for everybody together. Each person’s own limit still holds for their part, and yours for your part.</p>
    {above && <label className="gabove"><input type="checkbox" name="above_saved" required defaultChecked={allowed} /><span><b>Allow up to {inr(typed)} for this group only.</b> It is more than the order limit in your profile, {inr(saved)}, which stays as it is.</span></label>}</div>;
}
const amountOf = (f: FormData) => ({ budget: Number(f.get('budget')), ...(f.get('above_saved') ? { above_saved: true } : {}) });
const text = (f: FormData, key: string) => String(f.get(key) ?? '').trim() || null;
const listed_ = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const refused = (error: unknown) => offline(error) ? 'We could not reach the server. Try again.' : (error as ApiError).body.error ?? 'Check the details and try again.';

/** Starts a group. Everything that limits it is the host's own saved profile, so the page says so before anything is typed. */
export function NewGroup() {
  useTitle('Start a group order');
  const [q] = useSearchParams(), go = useNavigate(), client = useQueryClient(), refresh = useRefresh();
  const { data: user } = useUser(), { data: profile } = useProfile();
  const { data, error: unread, refetch } = useQuery({ queryKey: ['food', 'kitchens', 'group'], queryFn: () => getKitchens({ mode: 'highest_rated' }) });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  // A meal from Genie comes as dish numbers only. What it is and costs is read from the menu, and the server checks all of it again.
  const brought = [...(q.get('meal') ?? '').matchAll(/(?:^|,)(D\w+)\*(\d{1,2})(?=,|$)/g)].slice(0, 8).map(([, id, n]) => ({ id: id!, quantity: Number(n) })), from = q.get('kitchen') ?? '', /** What the meal was planned for. */ planned = Number(q.get('limit'));
  const { data: menu, isPending: reading } = useQuery({ queryKey: ['food', 'menu', from], enabled: brought.length > 0 && !!from && !!user, queryFn: () => getMenu(from) });
  // Nothing is chosen by itself. A meal that was brought names its kitchen, and that is the person's own choice.
  const [chosen, setChosen] = useState<Kitchen>(), [other, setOther] = useState(false), top = useRef<HTMLDivElement>(null);
  const pick = (k?: Kitchen) => { setChosen(k); setOther(!k); requestAnimationFrame(() => { top.current?.scrollIntoView({ block: 'start' }); top.current?.focus({ preventScroll: true }); }); };
  if (!user || !profile) return <Loading what="Reading your profile" />;
  const back = encodeURIComponent('/group/new' + (q.size ? '?' + q : ''));
  const intro = <><h1>Order with friends</h1><p className="lede">Everybody chooses their own food from one kitchen. You check the whole order and approve it.</p></>;
  if (!user.email) return <div className="gnew">{intro}<div className="alert"><b>The host of a group needs an account.</b><p>The food goes to your address and you approve the order. What you did on this visit is kept. Your friends can join as guests.</p><div className="two"><Link className="btn go" to={'/welcome/new?next=' + back}>Create an account</Link></div></div></div>;
  if (unread && !data) return <Failed retry={refetch} />;
  if (!data) return <Loading what="Looking for open kitchens" />;
  const open = data.kitchens.filter(k => k.is_open), kitchen = chosen ?? (other ? undefined : open.find(k => k.id === from)), at = kitchen?.id ?? '';
  const meal = brought.flatMap(b => { const dish = menu?.dishes.find(d => d.id === b.id); return dish ? [{ ...dish, quantity: b.quantity }] : []; }), whole = meal.length > 0 && meal.length === brought.length, many = meal.some(d => d.quantity > 1);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const { group, invitation } = await api<{ group: Group, invitation: string }>('groups', { restaurant_id: at, city: profile.city, ...amountOf(f), title: text(f, 'title'), name: text(f, 'name'), hours: Number(f.get('hours')),
        ...(['me', 'everyone'].includes(String(f.get('meal'))) ? { meal: { for: f.get('meal'), items: meal.map(d => ({ dish_id: d.id, quantity: d.quantity, expected_price: d.price })) } } : {}) });
      keep(group, invitation);
      client.setQueryData(['group', group.id], group);
      void refresh('groups');
      await go('/group/' + group.id, { replace: true });
    } catch (e) { setError(refused(e)); setBusy(false); }
  };
  return <div className={'gnew' + (kitchen ? '' : ' finding')} ref={top} tabIndex={-1}>{intro}
    {open.length > 0 && <ol className="gsteps"><li aria-current={kitchen ? undefined : 'step'} className={kitchen ? 'done' : ''}>Choose the food</li><li aria-current={kitchen ? 'step' : undefined}>Set up the group</li></ol>}
    {!open.length ? <div className="alert"><b>No kitchen in {profile.city} is open with food for you now.</b><p>Try again later, or look at your limits.</p></div> : !kitchen ? <KitchenFinder city={profile.city} onChoose={pick} /> : <form className="form" onSubmit={submit}>
      <Chosen of={kitchen} onChange={() => pick()} />
      {brought.length > 0 && at === from && (reading ? <Loading what="Reading the meal again" /> : whole ? <fieldset className="gbring"><legend>Bring this meal along</legend><ul>{meal.map(d => <li key={d.id}><Photo name={d.name} sizes="48px" /><span>{d.quantity > 1 && `${d.quantity} × `}{d.name}</span><b>{inr(d.price * d.quantity)}</b></li>)}</ul>
        <div className="opts"><label><input type="radio" name="meal" value="me" defaultChecked={!many} /><span>For me</span></label><label><input type="radio" name="meal" value="everyone" defaultChecked={many} /><span>For everyone to share</span></label><label><input type="radio" name="meal" value="" /><span>Start without it</span></label></div>
        <p className="soft small">It comes as a suggestion. Nothing is chosen until you take it.</p></fieldset> : <p className="alert"><b>This meal cannot come along as it was.</b> A dish of it is no longer on the menu within your limits. You can start the group without it.</p>)}
      {brought.length > 0 && at !== from && <p className="soft small">The meal is from another kitchen, so it does not come along.</p>}
      <GroupAmount value={planned >= 1 ? Math.min(planned, profile.budget) : profile.budget} saved={profile.budget} fresh />
      <label className="fl"><span>Name of the group <span className="soft">Optional</span></span><input name="title" maxLength={40} placeholder="Friday lunch" pattern=" *[\p{L}\p{M}][\p{L}\p{M}\p{N} .'’\-]*" title="Letters, spaces, dots, hyphens and apostrophes" /></label>
      <NameField value={profile.name} />
      <label className="fl">Invitation link works for<select name="hours" defaultValue="6"><option value="1">1 hour</option><option value="3">3 hours</option><option value="6">6 hours</option><option value="24">24 hours</option></select></label>
      <p className="soft small">Delivered to you in {profile.city}{profile.address ? '' : '. You have no address yet'}. Money is not collected: the page only shows what each person’s food costs.</p>
      {error && <p className="alert" role="alert"><b>{error}</b></p>}<button className="btn go wide" disabled={busy}>Start the group</button></form>}</div>;
}

/** Where an invitation leads. The link says which kitchen it is, and nothing about the people until somebody joins. */
export function Join() {
  useTitle('Join a group order');
  const { hash } = useLocation(), go = useNavigate(), client = useQueryClient(), refresh = useRefresh();
  const { data: user, isPending } = useUser(), { data: profile } = useProfile();
  const [token, setToken] = useState(() => /^#[\w-]{43}$/.test(hash) ? hash.slice(1) : invite.get());
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  // The invitation leaves the address at once, so it is not in the history or in a picture of the page.
  useEffect(() => { if (!hash) return; const next = /^#[\w-]{43}$/.test(hash) ? hash.slice(1) : undefined; invite.set(next); setToken(next); void go('/join', { replace: true }); }, [hash, go]);
  const { data, error: unread, refetch } = useQuery({ queryKey: ['invitation', token, user?.id ?? null], enabled: !!token && !isPending, retry: (n, e) => offline(e) && n < 2, gcTime: 0, queryFn: () => api<{ invitation: Invited }>('groups/invitation', { invitation: token }) });
  const dead = !token || unread instanceof ApiError && unread.status === 404;
  if (dead) return <Welcome><h1>This invitation does not work</h1><p className="lede">It may have expired or been withdrawn, or the group is already being ordered. Ask your host for a new link.</p><Link className="btn line" to="/">Go to Nivaala</Link></Welcome>;
  if (unread) return <Welcome><Failed retry={refetch}>We could not read this invitation.</Failed></Welcome>;
  if (!data || isPending) return <Welcome><Loading what="Reading the invitation" /></Welcome>;
  const { invitation: g } = data;
  const enter = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      // A new person says what they may eat first, as on every other way in. It belongs to their visit and is not shown to the group.
      if (!user) become(await api<User>('auth/guest', { city: g.city, ...readStart(f) }));
      const { group } = await api<{ group: Group }>('groups/join', { invitation: token, name: text(f, 'name'), ...(f.get('accept_city') ? { accept_city: g.city } : {}) });
      invite.set();
      client.setQueryData(['group', group.id], group);
      void refresh('groups');
      await go('/group/' + group.id, { replace: true });
    } catch (e) { setError(e instanceof ApiError && e.status === 429 ? 'Many people are starting right now. Try again in a minute.' : refused(e)); setBusy(false); }
  };
  return <Welcome><h1>{g.title ? `Join ${g.title}` : 'Join a group order'}</h1><p className="lede">Choose your own food from {g.restaurant.name} in {g.city}. The host checks and approves the whole order.</p>
    <p className="ofrom"><Sign id={g.restaurant.id} name={g.restaurant.name} size={52} /><span><b>{g.restaurant.name}</b><br /><span className="soft">{g.restaurant.cuisine}</span></span></p>
    {g.group_id ? <Link className="btn go wide" to={'/group/' + g.group_id} onClick={() => invite.set()}>Open the group</Link>
      : <form className="form" onSubmit={enter}><NameField />{user ? <p className="soft">Your saved diet, allergens and limit apply. You can add more for this group after you join.</p> : <LimitFields start />}
        <section className="gdest" aria-label="Where the food goes"><Icon name="pin" size={22} /><div><b>Delivered to the host in {g.city}</b><p>One order, one kitchen and one address. Yours is not needed.</p>
          {user && profile && profile.city !== g.city && <><p className="pcity">You look at food in {profile.city} now. Nothing from {profile.city} can be added here, and your own city stays as it is.</p><label className="gabove"><input type="checkbox" name="accept_city" value="1" required /><span><b>I know that this food goes to {g.city}.</b></span></label></>}</div></section>
        <section className="gsee" aria-labelledby="hsee"><h2 id="hsee">Who sees what</h2><dl>
          <div><dt><Icon name="eye" size={18} />Everybody in the group</dt><dd>Your name, the food you choose, what you share and pay, and whether you are done.</dd></div>
          <div><dt><Icon name="user" size={18} />Only the host</dt><dd>What shared food has to leave out, for all of you together and without names. In a group of two, the host can tell that it is about you.</dd></div>
          <div><dt><Icon name="x" size={18} />Nobody in the group</dt><dd>Your own spending limit, your past orders, and the meals that are suggested to you. If food does not fit somebody’s limits, the others only read that it does not. From sums and refusals a person who tries can still guess roughly how much you have left.</dd></div></dl></section>
        {error && <p className="alert" role="alert"><b>{error}</b></p>}<button className="btn go wide" disabled={busy}>Join the group</button></form>}
    {!user && <p>Have an account? <Link className="link" to="/welcome?next=/join">Sign in first</Link></p>}</Welcome>;
}

type Act = ReturnType<typeof useGrouping>['act'];
type Choosing = { act: Act, busy: boolean, open: boolean };
/** How many of a dish, for this person or for the table. */
function Count({ line: l, shared = false, act, busy }: { line: Pick<GroupLine, 'dish_id' | 'name' | 'quantity'>, shared?: boolean } & Pick<Choosing, 'act' | 'busy'>) {
  const set = (quantity: number) => void act('items', { operation: quantity ? 'set' : 'remove', dish_id: l.dish_id, shared, ...(quantity ? { quantity } : {}) });
  const what = l.name + (shared ? ' for everyone' : '');
  return <span className="qty"><div className="stepper sm" role="group" aria-label={`Quantity of ${what}`}>
    <button disabled={busy} onClick={() => set(l.quantity - 1)} aria-label={l.quantity === 1 ? `Remove ${what}` : `One fewer ${what}`}><Icon name={l.quantity === 1 ? 'trash' : 'minus'} size={18} /></button><b aria-live="polite"><Roll>{l.quantity}</Roll></b>
    <button disabled={busy} onClick={() => set(l.quantity + 1)} aria-label={`One more ${what}`}><Icon name="plus" size={18} /></button></div></span>;
}
const Line = ({ of: l, bad = [], under, children }: { of: GroupLine, bad?: string[], under?: ReactNode, children?: ReactNode }) => <li className={bad.length ? 'bad' : ''}><Photo name={l.name} sizes="64px" /><div><b>{children ? '' : `${l.quantity} × `}{l.name}</b><Lists dish={l} />{bad.map(c => <p className="no" key={c}>{together(c, 'This dish')}</p>)}{under}</div><span className="lp"><Roll>{inr(l.line_total)}</Roll></span>{children}</li>;

function Invitation({ g, act, busy }: { g: Group, act: Act, busy: boolean }) {
  const ui = useUi(), works = !!g.invitation, shown = made(g);
  const make = () => void act('invite', {}, works ? 'New link. The old one no longer works.' : undefined);
  const copy = async () => { try { await navigator.clipboard.writeText(address(shown!)); ui.say('Link copied.'); } catch { ui.warn('Copying did not work. Select the link and copy it.'); } };
  return <section className="ginv" aria-labelledby="hinv"><h2 id="hinv">Invite friends</h2>
    {shown ? <><label className="fl">Invitation link<input readOnly value={address(shown)} onFocus={e => e.currentTarget.select()} /></label><div className="two"><button className="btn go" onClick={copy}>Copy link</button>{'share' in navigator && <button className="btn line" onClick={() => { void navigator.share({ title: g.title ?? 'Group order', text: `Choose your food from ${g.restaurant.name}`, url: address(shown) }).catch(() => {}); }}>Share</button>}</div></>
      : <><p>{works ? 'A link is out, but it can only be shown where it was made. Make a new one to share it here. The old one then stops working.' : 'No link works at the moment.'}</p><div className="two"><button className="btn go" disabled={busy} onClick={make}>Make a new link</button></div></>}
    {works && <p className="soft small">Anyone with the link can join until {new Date(g.invitation!.expires_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })} or until you lock the group. {shown && <button className="link" disabled={busy} onClick={make}>Replace it</button>} <button className="link" disabled={busy} onClick={() => { void act('revoke', {}, 'Nobody can join with the link any more.'); }}>Withdraw it</button></p>}</section>;
}

/** What a person adds for this group. The saved profile always counts, so it stands there and cannot be taken away. */
function MyLimits({ g }: { g: Group }) {
  const ui = useUi(), { act, busy } = useGrouping(g.id), { saved, extra, taste } = g.mine;
  return <Dialog title="My limits and wishes" onClose={ui.close}><p className="soft">Your profile always applies: {DIETS[saved.diet].toLowerCase()}{saved.allergens.length > 0 && `, no ${listed(saved.allergens)}`}, up to {inr(saved.budget)}. Here you can only add to it.</p>
    <form className="form" onSubmit={async e => { e.preventDefault(); const f = new FormData(e.currentTarget), budget = text(f, 'budget'); if (await act('me', { name: text(f, 'name'), diet: text(f, 'diet'), allergens: f.getAll('allergens'), budget: budget === null ? null : Number(budget), heat: text(f, 'heat'), appetite: text(f, 'appetite') }, 'Saved for this group.')) ui.close(); }}>
      <NameField value={g.mine.name} /><label className="fl">I eat<select name="diet" defaultValue={extra.diet ?? ''}><option value="">As in my profile</option>{Object.entries(DIETS).filter(([k]) => k !== 'nonveg').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <fieldset><legend>Also leave out</legend><div className="opts">{Object.keys(ALLERGENS).filter(a => !saved.allergens.includes(a)).map(a => <label key={a}><input type="checkbox" name="allergens" value={a} defaultChecked={extra.allergens.includes(a)} /><span>{capital(allergen(a))}</span></label>)}</div></fieldset>
      <AmountField label="Most for my part" value={extra.budget} max={saved.budget} tooMuch={`${inr(saved.budget)} is the order limit in your profile.`} optional />
      <div className="pair"><label className="fl">I feel like<select name="heat" defaultValue={taste.heat ?? ''}><option value="">Any spice</option><option value="hot">Spicy food</option><option value="mild">Mild food</option></select></label><label className="fl">And something<select name="appetite" defaultValue={taste.appetite ?? ''}><option value="">Of any size</option><option value="light">Light</option><option value="filling">Filling</option></select></label></div>
      <p className="soft small">The last two only shape what is suggested to you. The host sees how many wishes a plan meets, not whose they are.</p><button className="btn go wide" disabled={busy}>Save</button></form></Dialog>;
}
function GroupBudget({ g }: { g: Group }) {
  const ui = useUi(), { act, busy } = useGrouping(g.id), { data: profile } = useProfile();
  return <Dialog title="Limit for the group" onClose={ui.close}><form className="form" onSubmit={async e => { e.preventDefault(); if (await act('budget', amountOf(new FormData(e.currentTarget)), 'The limit is changed.')) ui.close(); }}>
    <GroupAmount value={g.budget} saved={profile?.budget ?? Infinity} allowed={g.authorized} /><button className="btn go wide" disabled={busy}>Save</button></form></Dialog>;
}
type AddFood = (items: { id: string, price: number, quantity?: number }[], shared: boolean, done: string) => void;
const adding = (act: Act): AddFood => (items, shared, done) => void act('items', { operation: 'add', shared, items: items.map(i => ({ dish_id: i.id, quantity: i.quantity ?? 1, expected_price: i.price })) }, done);
/** Whole meals from this menu, beside the food that is chosen. */
function Ideas({ g, menu, act, busy }: { g: Group, menu: GroupMenu } & Omit<Choosing, 'open'>) {
  const add = adding(act);
  const meals = (of: Combination[], shared: boolean, lead: string, note: string) => of.length > 0 && <section aria-label={lead}><h3 className="gh3">{lead}</h3><p className="soft small">{note}</p><div className="meals">{of.map((m, i) => <MealCard key={m.items.map(d => d.id + d.quantity).join()} of={m} flat lead={`Idea ${i + 1}`} label={`${lead}, idea ${i + 1}`} left={shared ? `Leaves ${inr(m.left)} for the group` : `${inr(m.left)} left of ${inr(m.limit)}`}>
    <button className="btn go wide" disabled={busy} onClick={() => add(m.items, shared, shared ? 'Added for everyone.' : 'Added to your food.')}>{shared ? 'Add for everyone' : 'Add this meal'}, {inr(m.total)}</button></MealCard>)}</div></section>;
  // While something is suggested already, more ideas for the same would only be in its way. The menu stays.
  const forAll = g.suggested ? [] : menu.meals.table, forMe = g.mine.ready || g.mine.proposal?.items.length ? [] : menu.meals.mine;
  return (forAll.length > 0 || forMe.length > 0) && <section className="gideas" aria-labelledby="hideas"><h2 id="hideas">Genie’s ideas</h2>
    {meals(forAll, true, 'For everyone to share', `Fits everybody here, also the limit each of the ${g.people.length} has for their part.`)}{meals(forMe, false, 'For you', 'Fits your own limits and what is left in the group.')}</section>;
}
const SHOWN = 12;
function Menu({ g, menu, act, busy, onFood }: { g: Group, menu: GroupMenu, /** Back to what is chosen. */ onFood: () => void } & Omit<Choosing, 'open'>) {
  const [all, setAll] = useState(false), [words, setWords] = useState(''), [part, setPart] = useState(''), [now, setNow] = useState(false), ui = useUi();
  const PARTS = [['main', 'Mains'], ['base', 'Rice and breads'], ['side', 'Sides and snacks'], ['sweet', 'Desserts']].map(([k, name]) => [k!, name!, menu.dishes.filter(d => d.part === k).length] as const).filter(([, , n]) => n > 0);
  const many = g.host && g.people.length > 1, own = g.people.find(p => p.id === g.me)!.items;
  const add = adding(act), count = own.reduce((n, l) => n + l.quantity, 0);
  // Two limits, each on its own: what this person may still spend on themselves, and what the whole group has left.
  const mineLeft = g.mine.remaining, groupLeft = g.remaining, stop = (price: number, shared = false) => { const by = (left: number) => inr(+(price - Math.max(0, left)).toFixed(2)); return price > groupLeft ? `${by(groupLeft)} over what the group has left` : !shared && price > mineLeft ? `${by(mineLeft)} over what you have left` : undefined; };
  /** What fits the person is one thing, what is still affordable another. Food that is chosen already stays in the list. */
  const can = (d: Dish) => !stop(d.price) || own.some(l => l.dish_id === d.id), affordable = menu.dishes.filter(d => !stop(d.price)).length;
  const found = menu.dishes.filter(d => d.name.toLowerCase().includes(words.trim().toLowerCase()) && (!part || !PARTS.some(([k]) => k === part) || d.part === part) && (!now || can(d))), list = all || words || part || now ? found : found.slice(0, SHOWN);
  return <section aria-labelledby="hmenu"><h2 id="hmenu">Menu for you</h2><p className="soft">{plural(menu.dishes.length, 'dish fits', 'dishes fit')} what you eat and your own limit{menu.hidden > 0 && `. ${plural(menu.hidden, 'other is', 'others are')} left out`}. {affordable === menu.dishes.length ? 'You can add any of them now.' : affordable ? `${plural(affordable, 'of them is', 'of them are')} within what is left now.` : 'None of them is within what is left now.'}</p>
      <dl className="gleft"><div><dt>Left for you</dt><dd className={mineLeft <= 0 ? 'no' : ''}>{inr(Math.max(0, mineLeft))}</dd></div><div><dt>Left in the group</dt><dd className={groupLeft <= 0 ? 'no' : ''}>{inr(Math.max(0, groupLeft))}</dd></div><div><dt>Your food</dt><dd>{count ? plural(count, 'dish', 'dishes') : 'Nothing yet'} <button className="link" onClick={onFood}>{g.host || !count ? 'See my food' : g.mine.ready ? 'See my food' : 'See my food and say I am done'}</button></dd></div></dl>
      {menu.dishes.length > SHOWN && <label className="msearch"><span className="sr">Search this menu</span><Icon name="search" size={18} /><input value={words} onChange={e => setWords(e.target.value)} placeholder="Search this menu" /></label>}
      {(PARTS.length > 1 || affordable > 0 && affordable < menu.dishes.length || now) && <div className="opts gparts" role="group" aria-label="Part of the menu">{(affordable > 0 && affordable < menu.dishes.length || now) && <label><input type="checkbox" checked={now} onChange={() => setNow(!now)} /><span>Affordable now<small aria-hidden="true">{affordable}</small></span></label>}{PARTS.length > 1 && PARTS.map(([k, name, n]) => <label key={k}><input type="checkbox" checked={part === k} onChange={() => setPart(part === k ? '' : k)} /><span>{name}<small aria-hidden="true">{n}</small></span></label>)}</div>}
      <div className="gmenu">{list.map((d: Dish & { table?: boolean }) => { const mine = own.find(l => l.dish_id === d.id), no = stop(d.price); return <article key={d.id}><Photo name={d.name} sizes="96px" />
        <div><h3>{d.name}</h3><p className="facts"><DietMark type={d.veg_type} /><b>{inr(d.price)}</b><Minutes of={d.minutes} /><Rating of={d.rating} what="Dish rated" /><Heat level={d.spice} /></p><Lists dish={d} />{!mine && no && <p className="no small">{no}</p>}{many && d.table && !stop(d.price, true) && <button className="link" disabled={busy} onClick={() => add([d], true, `${d.name} added for everyone.`)}>Add for everyone<span className="sr">: {d.name}</span></button>}{many && !stop(d.price, true) && <button className="link" disabled={busy} onClick={() => ui.show(<ShareDialog g={g} dish={{ ...d, table: !!d.table }} line={g.shared.find(l => l.dish_id === d.id)} act={act} />)}>Share with some<span className="sr">: {d.name}</span></button>}</div>
        {mine ? <Count line={mine} act={act} busy={busy} /> : <span className="qty"><button className="add sm" disabled={busy || !!no} onClick={() => add([d], false, `${d.name} added.`)} aria-label={`Add ${d.name}, ${inr(d.price)}`}><Icon name="plus" size={16} />Add</button></span>}</article>; })}</div>
      {!list.length && <p>{now ? 'Nothing here costs less than what is left now.' : words ? 'No dish by that name fits here.' : 'Nothing on this menu fits your limits now.'}</p>}
      {!words && !part && !now && found.length > list.length && <button className="btn line" onClick={() => setAll(true)}>Show all {found.length}</button>}</section>;
}

/** The host's review of the locked group. It orders the group and nothing else. */
export function GroupCheckout() {
  const { id = '' } = useParams(), { data: g, error, refetch } = useGroup(id), ready = !!g?.host && g.status === 'locked' && !!g.valid;
  const a = useApproval({ preview: `groups/${id}/preview`, place: `groups/${id}/order`, watch: g?.version, ready, reread: ['group', 'groups'] });
  if (error && !g) return error instanceof ApiError && error.status === 404 ? <div className="mid"><h1>Group not found</h1><p>It may belong to another account.</p></div> : <Failed retry={refetch} />;
  if (!g) return <Loading what="Reading the group" />;
  if (!ready && !a.busy) return <div className="mid"><h1>{g.status === 'ordered' ? 'This group is ordered already' : 'This group cannot be ordered now'}</h1><p>{g.status === 'open' ? 'Lock it first, so nobody changes it while you check it.' : g.host ? 'Open the group to see why.' : 'Only the host orders.'}</p><Link className="btn go" to={g.order?.order_id ? '/orders/' + g.order.order_id : '/group/' + id}>{g.order?.order_id ? 'Follow the order' : 'Open the group'}</Link></div>;
  return <Review a={a} title={`Check the order of ${g.title ?? 'the group'}`} lede="This is what everybody chose. Nothing is placed until you press the button." back={<Link className="link back" to={'/group/' + id}><Icon name="left" size={18} /> Back to the group</Link>} checked="Checked against everybody’s limits" budget="for the whole group"><Shares id={id} people={g.people.length} /></Review>;
}

/** Everything about one group. What the others chose arrives by itself. */
export function GroupPage() {
  const { id = '' } = useParams(), go = useNavigate(), ui = useUi(), refresh = useRefresh(), [q, setQ] = useSearchParams();
  const { data: g, error, refetch } = useGroup(id), chat = useRoom(id, q.get('tab') === 'chat', !!g), { data: menu } = useGroupMenu(g), { act, busy } = useGrouping(id), { data: profile } = useProfile();
  useTitle(g?.title ?? 'Group order');
  // Ordered here or in another tab.
  const now = g && g.status + (g.order?.status ?? ''), was = useRef(now), first = useRef<string>(undefined);
  useEffect(() => { if (was.current && now && was.current !== now) void refresh('orders', 'groups'); was.current = now; }, [now, refresh]);
  // A friend who was choosing is shown the check when the host locks, and then the receipt, and the food again if the host reopens. Chat and people stay open.
  const stage = g?.status, before = useRef(stage), hosted = g?.host;
  useEffect(() => { if (before.current === 'open' && stage !== 'open' && !hosted && ['food', 'menu'].includes(q.get('tab') ?? '')) { const next = new URLSearchParams(q); next.delete('tab'); setQ(next, { replace: true, preventScrollReset: true }); } before.current = stage; }, [stage, hosted, q, setQ]);
  if (error instanceof ApiError && error.status < 500 && error.status !== 429) return <div className="mid"><h1>Group not found</h1><p>You may have left it, or the link belongs to another account. A host sends you an invitation link to join.</p><Link className="btn line" to="/groups">See your groups</Link></div>;
  if (error && !g) return <Failed retry={refetch} />;
  if (!g) return <Loading what="Reading the group" />;
  const me = g.people.find(p => p.id === g.me)!, open = g.status === 'open', checking = open || g.status === 'locked', waiting = g.people.filter(p => !p.items.length && p.state !== 'ready').length;
  const leave = () => ui.show(<Sure title="Leave this group?" yes="Leave" onYes={async () => { if (await act('leave')) { void refresh('groups'); ui.say('You left the group.'); void go('/groups', { replace: true }); } }}><p>Your food is taken out of the order. The others keep theirs.</p></Sure>);
  const cancel = () => ui.show(<Sure title="Cancel this group?" yes="Cancel the group" no="Keep it" onYes={() => void act('cancel', {}, 'The group is cancelled. Nothing was ordered.')}><p>Nobody can add food any more and nothing is ordered. This cannot be undone.</p></Sure>);
  const friends = g.people.filter(p => !p.host), undone = friends.filter(p => p.state !== 'ready'), all = readiness(g);
  const lock = (without: number) => void act('lock', { expected_version: g.version, ...(without ? { leave_unfinished: without } : friends.length ? { everyone_ready: true } : {}) }, 'Locked. Check it and go on.');
  /** Not done, and they would pay for more than what they chose for themselves. The server asks for their own yes, and so does this page. */
  const owing = undone.filter(p => p.total > 0 && (g.settle.mode !== 'individual' || p.shared > 0));
  const finish = () => !undone.length ? lock(0) : owing.length ? ui.show(<Dialog title="Somebody has to agree first" onClose={ui.close}><p>{listed_(owing.map(p => p.name))} would pay for shared food or a part of the common bill and {owing.length === 1 ? 'has' : 'have'} not said yes to it. Nobody can say that for them.</p><p className="soft">Wait for them, take them off the shared food, cover it yourself, or remove them from the group.</p><button className="btn deep wide" onClick={ui.close}>All right</button></Dialog>)
    : ui.show(<Sure title={`${plural(undone.length, 'friend is', 'friends are')} not done yet`} yes={`Lock without ${undone.length === 1 ? undone[0]!.name : 'them'}`} no="Wait for them" onYes={() => lock(undone.length)}><ul className="gwait">{undone.map(p => <li key={p.id}><b>{p.name}</b> <span className="soft">{STATE[p.state!][1]}</span></li>)}</ul><p>They have not checked their food. If you lock now, it is ordered as it is, and they cannot add or change anything until you reopen the group.</p></Sure>);
  const status = { open: all.friends && all.done === all.friends && all.host ? g.host ? 'Ready to lock' : 'Waiting for the host' : g.host ? 'Open for choosing' : me.items.length ? 'Open for changes' : 'Choose your food', locked: g.host ? 'Locked. Nothing is ordered yet' : 'The host has locked the group and checks the order', ordered: 'Ordered', cancelled: 'Cancelled. Nothing was ordered' }[g.status];
  const used = Math.min(100, g.total / Math.max(g.limit, .01) * 100), suggested = open && (!!g.mine.proposal || !!g.suggested);
  const tabs = [['people', 'People', 'people'], ['food', 'My food', 'bag'], ...(open ? [['menu', 'Menu', 'pot']] : []), ...(g.host && open ? [['plans', 'Genie’s plans', 'star']] : []), ['review', g.status === 'ordered' ? 'Order and receipt' : 'Final review', 'list'], ['chat', 'Chat', 'chat']] as [string, string, IconName][];
  // Where a friend begins is decided once, so the first dish that is added does not turn the page over. The menu of a closed group is gone, and what was chosen from it is not.
  first.current ??= me.items.length || g.mine.proposal || g.suggested ? 'food' : 'menu';
  const asked = q.get('tab'), chosen = asked === 'menu' && !open ? 'food' : asked, tab: string = tabs.some(([k]) => k === chosen) ? chosen! : !g.host && open ? first.current : g.status === 'open' ? 'people' : 'review';
  /** Another part starts at its beginning, also when the last one was scrolled down. */
  const go_ = (to: string) => { const next = new URLSearchParams(q); next.set('tab', to); setQ(next, { replace: true, preventScrollReset: true }); requestAnimationFrame(() => { const box = (s: string) => document.querySelector(s)?.getBoundingClientRect(), panel = box('#gpanel'), clear = Math.max(0, box('.top')?.bottom ?? 0) + (box('.gtabs')?.height ?? 0) + 14; if (panel && panel.top < clear) scrollBy({ top: panel.top - clear, behavior: 'instant' }); }); };
  const removes = g.host && open ? (p: Group['people'][number]) => !p.host && <button className="link" disabled={busy} onClick={() => ui.show(<Sure title={`Remove ${p.name}?`} yes="Remove" onYes={() => void act('remove', { person: p.id }, `${p.name} is no longer in the group.`)}><p>Their food is taken out and they cannot come back.{g.invitation && ' The invitation link is replaced, because they know the old one.'}</p></Sure>)}>Remove<span className="sr"> {p.name}</span></button> : undefined;
  const next = g.status === 'cancelled' || g.status === 'ordered' ? '' : g.host ? !open ? 'Check out when you are happy with it, or reopen it for changes.' : g.people.length < 2 ? 'Send the invitation link, or choose your own food first.' : undone.length ? `${plural(undone.length, 'friend is', 'friends are')} still choosing. You can lock when they are done.` : !g.total ? 'Your friends are done, and nobody has food yet.' : !all.host ? 'Your friends are done. You have no food of your own yet: choose some, or lock the group without it.' : 'Everybody is done. Look at the final review and lock it.'
    : !open ? 'Nothing to do. The host approves the order.' : g.mine.ready ? 'You are done. You can still change your food until the host locks.' : me.items.length ? 'Say that you are done, so the host knows.' : 'Choose your food from the menu.';
  return <><header className="ghead"><Sign id={g.restaurant.id} name={g.restaurant.name} size={64} /><div><h1>{g.title ?? 'Group order'}</h1><p className="lede">{g.restaurant.name}. {plural(g.people.length, 'person', 'people')}, delivered to {g.host ? 'you' : 'the host'} in {g.city}</p>{!g.host && profile && profile.city !== g.city && checking && <p className="soft small">You look at food in {profile.city} elsewhere. Only {g.restaurant.name} in {g.city} counts for this group.</p>}<p className={'gst ' + g.status} role="status"><Icon name={open ? 'clock' : g.status === 'cancelled' ? 'x' : 'check'} size={18} />{status}</p>{next && <p className="gnext"><b>Next:</b> {next}</p>}</div></header>
    {g.status === 'ordered' && <GroupTrack g={g}>{g.order?.order_id && <Link className="btn line" to={'/orders/' + g.order.order_id}>{g.order.status === 'PLACED' || g.order.status === 'ACCEPTED' ? 'Open or cancel the order' : 'Open the order'}</Link>}</GroupTrack>}
    <div className="gcols"><div className="gmain">
      {suggested && tab !== 'food' && <div className="gnote1" role="status"><Icon name="star" size={20} /><p><b>{g.mine.proposal && g.suggested ? 'Two suggestions wait' : g.mine.proposal ? g.mine.proposal.items.length ? 'A meal is suggested to you' : 'The kitchen changed' : 'A dish to share is suggested'}.</b> Nothing is chosen until you answer.</p><button className="btn line" onClick={() => go_('food')}>Look at {g.mine.proposal && g.suggested ? 'them' : 'it'}</button></div>}
      <div className="gtabs" role="tablist" aria-label="Parts of this group" onKeyDown={e => { const at = tabs.findIndex(([k]) => k === tab), to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); const key = tabs[(to + tabs.length) % tabs.length]![0]; go_(key); document.getElementById('gt-' + key)?.focus({ preventScroll: true }); }}>{tabs.map(([k, name, icon]) => <button key={k} role="tab" id={'gt-' + k} ref={el => { const bar = el?.parentElement; if (el && bar && k === tab) bar.scrollLeft = el.offsetLeft - (bar.clientWidth - el.offsetWidth) / 2; }} aria-selected={k === tab} aria-controls="gpanel" tabIndex={k === tab ? 0 : -1} onClick={() => go_(k)}><Icon name={icon} size={18} />{name}{k === 'food' && suggested && <em className="new1">1<span className="sr"> suggestion waits</span></em>}{k === 'chat' && chat.unread > 0 && <em className="new1">{chat.unread}<span className="sr"> new</span></em>}</button>)}</div>
      <div id="gpanel" role="tabpanel" aria-labelledby={'gt-' + tab} className="gmain">
      {tab === 'people' && <>{g.host && open && <Invitation g={g} act={act} busy={busy} />}<Roster g={g} remove={removes} /></>}
      {tab === 'plans' && (g.people.length > 1 ? <Planner g={g} act={act} busy={busy} /> : <section className="gplan"><h2>Genie’s plan for the group</h2><p>A plan needs somebody to plan for. Invite a friend first, and Genie can suggest a meal to each of you.</p><button className="btn line" onClick={() => go_('people')}>Invite friends</button></section>)}
      {tab === 'chat' && <GroupChat id={g.id} room={chat} />}
      {tab === 'review' && <FinalReview g={g} open={go_} act={act} busy={busy} />}{tab === 'review' && g.status === 'ordered' && <GroupReceipt g={g} />}
      {tab === 'food' && <><section aria-labelledby="hmine"><div className="sh"><h2 id="hmine">Your food</h2>{open && <button className="link" onClick={() => ui.show(<MyLimits g={g} />)}>My limits and wishes</button>}</div>
        {g.moved && open && !g.mine.ready && !me.items.length && <p className="gmoved"><Icon name="store" size={18} />The host moved the group from {g.moved} to {g.restaurant.name}.</p>}
        {open && g.mine.proposal && <Suggested g={g} of={g.mine.proposal} act={act} busy={busy} />}
        {me.items.length ? <ul className="lines">{me.items.map(l => <Line key={l.dish_id} of={l} bad={g.mine.conflicts[l.dish_id]}>{open && <Count line={l} act={act} busy={busy} />}</Line>)}</ul> : !g.mine.proposal && <p className="soft">{open ? 'Nothing yet. Choose from the menu.' : 'You chose nothing for yourself.'}</p>}
        {open && <button className={'btn gbrowse ' + (me.items.length || g.mine.proposal ? 'line' : 'go')} onClick={() => go_('menu')}><Icon name="pot" size={19} />Browse menu</button>}
        <p className="sum"><span>{g.settle.mode === 'individual' ? 'Your part' : 'You pay'}{me.shared > 0 && g.settle.mode === 'individual' && `, ${inr(me.shared)} of it shared`}{g.settle.mode !== 'individual' && `, your food is worth ${inr(+(me.own + me.shared).toFixed(2))}`}</span><b><Roll>{inr(me.total)}</Roll></b></p>{checking && <p className={g.mine.over ? 'no' : 'soft small'}>{g.mine.over ? `${inr(-g.mine.remaining)} over your own limit of ${inr(g.mine.budget)}. Choose less, or ask the host to share less.` : `${inr(g.mine.remaining)} left of your own ${inr(g.mine.budget)}. Only you see this.`}</p>}
        {!g.host && open && <Ready g={g} act={act} busy={busy} />}</section>
      {(g.shared.length > 0 || g.suggested || open && g.people.length > 1) && <section aria-labelledby="hshared"><h2 id="hshared">Food to share</h2>
        {open && g.suggested && <Suggested g={g} of={g.suggested} act={act} busy={busy} everyone />}
        {g.shared.length ? <ul className="lines gsharedl">{g.shared.map(l => <Line key={l.dish_id} of={l} bad={l.conflicts} under={<Split g={g} line={l}>{g.host && open && g.people.length > 1 && <button className="link" disabled={busy} onClick={() => ui.show(<ShareDialog g={g} dish={{ id: l.dish_id, name: l.name, price: l.unit_price }} line={l} act={act} />)}>Who eats and pays<span className="sr">: {l.name}</span></button>}<Mine g={g} line={l} act={act} busy={busy} /></Split>}>{open && g.host && <Count line={l} shared act={act} busy={busy} />}</Line>)}</ul> : <p className="soft">{g.host ? 'Nothing shared yet. Add a dish for everyone or for some of you from the menu.' : 'Nothing shared yet. The host can put food on the table, and you say whether you want to share it.'}</p>}
        {checking && g.table && (g.table.diet !== 'nonveg' || g.table.allergens.length > 0) && <p className="soft small">Food for everybody has to be {[g.table.diet !== 'nonveg' && DIETS[g.table.diet].toLowerCase(), g.table.allergens.length > 0 && `without ${listed(g.table.allergens)}`].filter(Boolean).join(' and ')}. Food for some of you has to fit those who eat it.</p>}</section>}
      {open && menu && <Ideas g={g} menu={menu} act={act} busy={busy} />}</>}
      {tab === 'menu' && (menu ? <Menu g={g} menu={menu} act={act} busy={busy} onFood={() => go_('food')} /> : <Loading what="Reading the menu" />)}</div></div>
      <aside className="gside" aria-label="The whole group"><section className="rcpt"><h2>Group total</h2>
        {open && <Progress g={g} />}<p className="sum"><span>Order total</span><b><Roll>{inr(g.total)}</Roll></b></p>
        {checking && <div className="budget"><p><span>Limit for the whole group: {inr(g.limit)}</span><b>{g.remaining < 0 ? `${inr(-g.remaining)} over` : `${inr(g.remaining)} left`}</b></p><div className="track" role="img" aria-label={`${inr(g.total)} used, up to ${inr(g.limit)} allowed`}><i style={{ width: used + '%' }} className={g.remaining < 0 ? 'over' : ''} /></div>{g.host && open && <button className="link" onClick={() => ui.show(<GroupBudget g={g} />)}>Change the limit</button>}</div>}
        <Settled g={g} act={act} busy={busy} small /><ul className="gmini" aria-label="What each person pays">{g.people.map(p => <li key={p.id}><Face of={p} /><span>{p.name}{p.id === g.me && ' (you)'}</span><b>{inr(p.total)}</b></li>)}</ul>
        {checking && !g.valid && <div className="alert"><b>This cannot be ordered yet.</b>{g.conflicts.map(c => <p key={c}>{together(c)}</p>)}</div>}
        {g.host && open && <><button className="btn go wide" disabled={busy || !g.valid || !g.total} onClick={finish}>Lock and review</button><p className="soft small">{waiting > 0 && `${plural(waiting, 'person has', 'people have')} no food of their own yet. `}After this nobody can change their food until you reopen the group.</p></>}
        {g.host && g.status === 'locked' && <>{g.valid ? <Link className="btn go wide" to={`/group/${g.id}/checkout`}>Check out, {inr(g.total)}</Link> : <button className="btn go wide" disabled>Check out, {inr(g.total)}</button>}<button className="btn line wide" disabled={busy} onClick={() => void act('unlock', {}, 'Open again. Everybody can change their food.')}>Reopen for changes</button>
          <p className="soft small">Nothing is placed until you approve it at checkout. Your own cart is separate and stays as it is.{g.additional_approval_required && ' Above ₹2,000 you are asked twice.'}</p></>}
        {!g.host && checking && <p className="soft small">Only the host locks and approves the order.</p>}
        <p className="soft small">Nivaala collects no money. Settle the parts among yourselves.</p>
        {g.host && checking && <button className="link" disabled={busy} onClick={cancel}>Cancel the group</button>}{!g.host && open && <button className="link" disabled={busy} onClick={leave}>Leave the group</button>}</section></aside></div>
    {checking && tab !== 'review' && <div className={'gbar' + (tab === 'chat' ? ' off' : '')}><button onClick={() => { go_('review'); scrollTo(0, 0); }}><span><b><Roll>{inr(g.total)}</Roll></b> of {inr(g.limit)}{me.total > 0 && `, yours ${inr(me.total)}`}</span><span>Final review</span></button></div>}</>;
}
