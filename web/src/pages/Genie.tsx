import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Scene } from '../art.tsx';
import { api, type Combination, type Conversation, type Dish, type Reply, type Tradeoff } from '../api.ts';
import { Features } from '../features.tsx';
import { LONGEST, useGenie, type Turn } from '../genie.tsx';
import { DishRow, Lists, Minutes, Stepper, Under, Versus, Why } from '../food.tsx';
import { LimitsDialog, LimitsLine, PlaceNote } from '../limits.tsx';
import { useOrder } from '../live.ts';
import { current, ended, grouped, moved, opening, prose, withoutCart, aroundMeals, type Asked } from '../logic.ts';
import { Bill, Budget, OrderDialog, useWaiting } from '../order.tsx';
import { choose, prompts, seen } from '../prompts.ts';
import { Rich } from '../rich.tsx';
import { Sums } from '../refused.tsx';
import { By, Sign } from '../sign.tsx';
import { Sky, Source } from '../sky.tsx';
import { useCart, useFoods, useLimits, useOrders, useProfile, useRemembered, useUser, useWeather } from '../state.tsx';
import { Dialog, DietMark, GenieMark, Heat, Icon, Loading, Photo, Rating, Roll, useTitle, useUi, type IconName } from '../ui.tsx';
import { allergen, cityHour, day, DIETS, dishLink, foodName, inr, listed, plural, SUITS, upTo } from '../words.ts';
import { OrderStrip } from './Orders.tsx';
import { MealCard } from '../meal.tsx';
import { Listen, Player } from '../player.tsx';
import { canListen, VoiceDialog } from '../voice.tsx';
import { forgetTalk, leftTalk } from '../trail.tsx';

export function Composer({ big, placeholder = 'Ask Genie for food', onSent }: { big?: boolean, placeholder?: string, onSent?: () => void }) {
  const { ask, working } = useGenie();
  const ui = useUi();
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null), long = useId();
  const over = text.trim().length - LONGEST;
  const waiting = useWaiting();
  const type = (words: string) => { setText(words); box.current?.focus(); };
  const send = (words: string, unsure = false) => { if (!words.trim() || words.trim().length > LONGEST || working) return box.current?.focus(); ask(words, unsure); setText(''); onSent?.(); };
  // Grows with the message. Browsers with field-sizing do this in CSS.
  useLayoutEffect(() => { const b = box.current!; if (CSS.supports('field-sizing', 'content')) return; b.style.height = 'auto'; b.style.height = Math.min(b.scrollHeight, 132) + 'px'; }, [text]);
  return <form className={'composer' + (big ? ' big' : '')} onSubmit={e => { e.preventDefault(); send(text); }}>
    <textarea ref={box} rows={1} aria-label="Message to Genie" aria-invalid={over > 0} aria-describedby={over > 0 ? long : undefined} autoComplete="off" enterKeyHint="send" placeholder={placeholder} value={text} onChange={e => setText(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} />
    {canListen && <button type="button" className="mic" aria-label="Speak instead" title="Speak instead" onClick={() => ui.show(<VoiceDialog waiting={waiting} onSend={(words, unsure) => working ? type(words) : send(words, unsure)} onEdit={words => type(words || text)} />)}><Icon name="mic" /></button>}
    <button className="send" aria-label="Send" title="Send" disabled={working || !text.trim() || over > 0}><Icon name="send" /></button>{over > 0 && <p className="long" id={long} role="status">Too long by {plural(over, 'character')}. Genie reads up to {LONGEST} at once.</p>}</form>;
}

const toolNames: Record<string, string> = { search_restaurants: 'Searched kitchens', get_menu: 'Read a menu', add_to_cart: 'Changed your order', view_cart: 'Read your order',
  preview_order: 'Checked price and limits', place_order: 'Placed the order', track_order: 'Checked an order', cancel_order: 'Cancelled an order' };
const outcomes: Record<string, string> = { stated_limit: 'refused by your limits', budget_exceeded: 'refused, over your limit', restaurant_conflict: 'refused, another kitchen' };
const toolIcons: Record<string, IconName> = { search_restaurants: 'search', get_menu: 'list', add_to_cart: 'plus', view_cart: 'bag', preview_order: 'rupee', place_order: 'check', track_order: 'scooter', cancel_order: 'x' };
/** The tool's own arguments in plain words. The exact values are printed underneath. */
function said(args: Record<string, unknown> = {}) {
  const a = args as { query?: string, dish?: string, cuisine?: string, diet?: string, allergens?: string[], min_spice?: number, max_spice?: number, max_price?: number, max_eta_minutes?: number, min_rating?: number, suits?: string[], category?: string, exclude_families?: string[] };
  return [a.query && `“${a.query}”`, a.dish && `“${a.dish}”`, a.category, ...(a.suits ?? []).map(s => SUITS[s]?.toLowerCase() ?? (s === 'meal' ? 'a meal' : s === 'savoury' ? 'nothing sweet' : s)), a.cuisine, a.diet, a.min_spice !== undefined && `spice ${a.min_spice} or more`, a.max_spice !== undefined && `spice ${a.max_spice} or less`,
    a.max_price !== undefined && upTo(a.max_price).toLowerCase(), a.max_eta_minutes !== undefined && `within ${a.max_eta_minutes} minutes`, a.min_rating !== undefined && `kitchen rated ${a.min_rating} or more`, !!a.exclude_families?.length && `no ${a.exclude_families.join(', ')}`,
    !!a.allergens?.length && `no ${listed(a.allergens)}`].filter(Boolean).join(', ');
}
/** Who did what for this reply. Every line is a count or a flag the server recorded, and a line is missing when it did not happen. */
function Parts({ of: { trace = [], usage, meals } }: { of: Reply }) {
  const made = trace.filter(t => t.ok), limited = made.some(t => ['search_restaurants', 'get_menu', 'add_to_cart', 'preview_order', 'place_order'].includes(t.tool)), ranked = [made.some(t => t.weather) && 'the weather', made.some(t => t.timed) && 'the time of day', made.some(t => t.remembered) && 'your past orders'].filter(Boolean);
  return <dl className="parts">{usage && <><dt>AI model</dt><dd>{!usage.model_calls ? 'Not used. Nivaala’s own rules read your message.' : usage.unaided ? 'Asked, but it gave no usable answer, so Nivaala’s own rules read your message.' : `${usage.model?.split('/').at(-1) ?? 'A language model'} helped to read your message, ${plural(usage.model_calls, 'request')}.`}</dd></>}
    {trace.length > 0 && <><dt>MCP tools</dt><dd>{plural(trace.length, 'call')}, each with its arguments below.</dd></>}
    {limited && <><dt>Checked by code</dt><dd>Diet, allergens and spending limit, on the server in every search and order step.</dd></>}
    {!!usage?.combined && !!meals?.length && <><dt>Calculated</dt><dd>Meals put together from {plural(usage.combined, 'dish', 'dishes')} by price, time and what goes together.</dd></>}
    {ranked.length > 0 && <><dt>Also looked at</dt><dd>What suits {ranked.join(' and ')}, within the same limits.</dd></>}</dl>;
}
/** The real tool calls of this reply, as the server recorded them. */
function Trace({ of }: { of: Reply }) {
  const { trace } = of;
  if (!trace?.length) return null;
  return <details className="trace"><summary>What Genie did, {plural(trace.length, 'step')}</summary><Parts of={of} /><ol>{trace.map((t, i) => <li key={i} className={t.ok ? '' : 'no'}><Icon name={t.ok ? toolIcons[t.tool] ?? 'check' : 'x'} size={18} />
    <div><b>{t.compared ? 'Compared what a limit costs' : t.remembered ? 'Looked for what you often order' : t.timed ? 'Looked for what suits the time of day' : t.weather ? 'Looked for what suits the weather' : toolNames[t.tool] ?? t.tool}</b>{said(t.args) && <span>{said(t.args)}</span>}<code>{t.tool} {t.args && Object.keys(t.args).length ? JSON.stringify(t.args) : ''}</code></div>
    <small>{t.ok ? 'done' : outcomes[t.code ?? ''] ?? 'refused'}, {t.ms} ms</small></li>)}</ol>
    <p className="soft small">These are the server’s records. An AI model may read your words, but prices, limits and orders come from Nivaala.</p></details>;
}
/** What the last search looked for beyond the limits. Read from the search itself, not from the message. */
const askedFor = (r?: Reply) => r?.trace?.findLast(t => ['search_restaurants', 'get_menu'].includes(t.tool) && t.ok && !t.compared && !t.remembered && !t.timed && !t.weather)?.args as Asked | undefined;
export function tastes(turns: Turn[]) {
  const now = turns.at(-1)?.result, args = askedFor(now);
  const looking = now?.looking && { text: `${upTo(now.looking.max_price)}, this chat only`, under: now.looking.max_price };
  if (!args) return looking ? [looking] : [];
  // A time and a rating belong to the conversation, so taking one back is a message to Genie like any other.
  const list = [...(looking ? [looking] : []), ...(args.suits ?? []).map(s => ({ text: SUITS[s] })), { text: args.category }, { text: args.min_spice !== undefined && args.min_spice >= 3 && 'Spicy' }, { text: args.max_spice !== undefined && args.max_spice <= 2 && 'Mild' }, { text: args.max_eta_minutes && `Within ${args.max_eta_minutes} min`, drop: 'No time limit' }, { text: args.cuisine }, { text: args.min_rating && `Kitchen rated ${args.min_rating} or more`, drop: 'No rating limit' }].filter((x): x is { text: string, drop?: string, under?: number } => !!x.text);
  // "Desserts" can be the kind of food and the meal at once.
  return list.filter((x, i) => list.findIndex(y => y.text.toLowerCase() === x.text.toLowerCase()) === i);
}

function useCountdown(until?: string) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { if (!until) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [until]);
  return until ? Math.max(0, Math.ceil((Date.parse(until) - now) / 1000)) : 0;
}
export function Countdown({ until, onEnd }: { until: string, onEnd?: () => void }) {
  const left = useCountdown(until);
  useEffect(() => { if (!left) onEnd?.(); }, [left, onEnd]);
  return <p className="soft small">{left ? `This check is good for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'This check has expired. Nothing was ordered.'}</p>;
}

function Approval({ reply }: { reply: Reply }) {
  const { ask, working } = useGenie();
  const cart = useCart();
  const current = useWaiting();
  const left = useCountdown(reply.approval?.expires_at);
  if (!reply.approval || !reply.awaiting_approval) return null;
  const { stage, total, expires_at } = reply.approval;
  // Changing the order anywhere ends this check on the server, so the page stops offering it.
  if (!current || !left) return <div className="alert"><b>{left ? 'Your order changed, so this check no longer counts.' : 'This check has expired.'}</b><p>Nothing was ordered.</p>
    {!!cart?.items.length && <button className="btn line" disabled={working} onClick={() => ask('order it')}>Check the order again</button>}</div>;
  return <section className="bill" aria-label="Order to approve">{stage === 2 ? <h3>One more yes</h3> : cart?.items[0] && <header><Sign id={cart.items[0].restaurant_id} name={cart.items[0].restaurant_name} size={48} /><h3>{cart.items[0].restaurant_name}</h3></header>}
    {stage === 2 && <p>This order is above ₹2,000, so it needs a second approval.</p>}{cart?.items.length ? <Bill items={cart.items} /> : null}<p className="sum"><span>Order total</span><b>{inr(total)}</b></p>
    <button className={'btn wide ' + (stage === 2 ? 'deep' : 'go')} disabled={working} onClick={() => ask('yes')}>{stage === 2 ? 'Yes, place' : 'Place'} order for {inr(total)}</button>
    <button className="btn quiet wide" disabled={working} onClick={() => ask('not now')}>Not yet</button><Countdown until={expires_at} /><PlaceNote /></section>;
}


/** The limits that exclude each other, one card for each way out. Nothing here can be added: a choice moves the limit first, and
    then the dish is offered like any other. */
function Chooser({ of }: { of: Tradeoff }) {
  const { ask, working } = useGenie();
  const { diet, allergens, budget } = of.fixed;
  return <section className="ways" aria-label="Choose which limit gives way"><div className="cps">{of.choices.map(({ id, say, dish, changes }) => <article className="cp" key={id}><Link to={dishLink(dish)} tabIndex={-1} aria-hidden="true"><Photo name={dish.name} sizes="88px" /></Link>
    <div><h3><Link to={dishLink(dish)}>{dish.name}</Link></h3><By id={dish.restaurant_id} name={dish.restaurant} size={24} /></div>
    <p className="facts"><DietMark type={dish.veg_type} /><b>{inr(dish.price)}</b><Minutes of={dish.minutes} /><Rating of={dish.rating} what="Dish rated" /></p>
    <ul className="deltas">{changes.map(c => { const { icon, text } = moved(c); return <li key={c.limit}><Icon name={icon} size={17} />{text}</li>; })}</ul>
    <button className="btn line" disabled={working} onClick={() => ask(say)}>{say}</button><small>{changes.some(c => c.kind === 'order') ? 'Changes a limit for this order only' : 'Changes this search only'}</small></article>)}</div>
    <p className="soft small"><b>Never changes here:</b> {[diet && DIETS[diet], allergens.length > 0 && `no ${allergens.map(allergen).join(' or ')} listed`, `${inr(budget)} saved budget`].filter(Boolean).join(', ')}. Nothing moves until you choose.</p></section>;
}
/** The chooser shows its lines as cards, so they are taken out of the text. What stands after them stays after them. */
function around(text: string) {
  const lines = text.split('\n'), own = /^(?:[A-D]\. |What never changes: |Yeh kabhi nahi badlega: )/, at = lines.findIndex(l => own.test(l));
  return [lines.slice(0, at), lines.slice(at).filter(l => !own.test(l))].map(l => l.join('\n').trim()) as [string, string];
}

/** Whole meals, each from one kitchen. A button only sends its words to Genie, which looks everything up again before it adds a meal. */
function Meals({ of, last, asks, hi, says }: { of: Combination[], last: boolean, asks?: string, hi: boolean, /** What was checked, and the question. */ says: string }) {
  const { ask, working } = useGenie();
  const open = last && asks === 'meal', button = (kind: string, name: string, words: string, label?: string) => <button className={kind} disabled={working} aria-label={label} onClick={() => ask(words)}>{name}</button>;
  return <><div className="meals">{of.map((m, i) => { const n = i + 1; return <MealCard key={n} of={m} label={`Meal ${n} from ${m.restaurant}`} lead={of.length > 1 ? `${n}. ` : undefined} left={m.left < 0 ? `${inr(-m.left)} over ${inr(Math.ceil(m.limit))}` : `${inr(m.left)} left of ${inr(Math.ceil(m.limit))}`}
    part={open ? d => <p className="edit">{button('link', 'Replace', hi ? `meal ${n} mein ${d.name} badal do` : `Replace ${d.name} in meal ${n}`, `Replace ${d.name}`)}{m.items.length > 1 && button('link', 'Remove', hi ? `meal ${n} se ${d.name} hata do` : `Remove ${d.name} from meal ${n}`, `Remove ${d.name}`)}</p> : undefined}>
    {open && <>{button('btn go wide', `Add this meal, ${inr(m.total)}`, hi ? `meal ${n} add kar do` : `Add meal ${n}`)}<Link className="link with" to={`/group/new?kitchen=${m.restaurant_id}&meal=${m.items.map(d => `${d.id}*${d.quantity}`).join(',')}`}>Start a group with this meal</Link></>}</MealCard>; })}</div>{says && <Rich>{says}</Rich>}
    {last && asks === 'meal_replace' && <div className="next">{button('', 'Yes, start a new order', 'yes')}{button('', 'Keep my order', 'no')}</div>}
    {open && <div className="next">{button('', 'Another combination', hi ? 'koi aur combination dikhao' : 'another combination')}{button('', 'Cheaper', 'cheaper')}{button('', 'Faster', 'faster')}</div>}</>;
}

/** What is missing stands above already. */
const why = (p: NonNullable<Reply['plans']>['options'][number]) => p.missing.length ? p.why.filter(w => !/^without | ke bina$|in place of| ki jagah /.test(w)) : p.why;
const planNames = { recommended: 'Recommended', one: 'From one kitchen', cheaper: 'Cheaper', faster: 'Faster', other: 'Different food', partial: 'Only part of it', alternative: 'Closest alternative' };
/** One kitchen compared with several. Each kitchen is added by itself, and so it is ordered by itself. */
function Plans({ of, last, hi }: { of: NonNullable<Reply['plans']>, last: boolean, hi: boolean }) {
  const { ask, working } = useGenie();
  return <div className="plans">{of.options.map((p, i) => <section key={i} className="plan" aria-label={`Plan ${i + 1}`}>
    <header><h3>Plan {i + 1}. {planNames[p.kind]}</h3><p className="soft">{p.parts.length === 1 ? 'One kitchen, one order' : `${p.parts.length} kitchens, ${p.parts.length} separate orders and deliveries`}</p></header>
    <p className="sum"><span>{p.parts.length > 1 ? 'Combined total' : 'Order total'}</span><b>{inr(p.total)}</b></p><p className="soft small">{inr(p.left)} left of {inr(Math.ceil(of.limit))}{of.spent > 0 && `, after ${inr(of.spent)} already ordered`}{p.missing.length > 0 && `. Without ${listed(p.missing)}`}{!!p.instead?.length && `, with ${listed(p.instead)} in its place`}</p>
    {why(p).length > 0 && <p className="soft small why"><b>Why:</b> {why(p).join('; ')}.</p>}
    <div className="meals">{p.parts.map((m, x) => <MealCard key={m.restaurant_id} of={m} sum={p.parts.length > 1 ? 'Kitchen subtotal' : undefined} label={`Plan ${i + 1}, ${m.restaurant}`} lead={p.parts.length > 1 ? `${x + 1}. ` : undefined} left={`About ${m.minutes} min for this delivery, an estimate`}>
      {m.ordered ? <p className="yes"><Icon name="check" size={16} />Ordered</p> : last && <button className="btn line wide" disabled={working} onClick={() => ask(hi ? `kitchen ${x + 1} of plan ${i + 1} add kar do` : `Add kitchen ${x + 1} of plan ${i + 1}`)}>Add from {m.restaurant}, {inr(m.total)}</button>}</MealCard>)}</div>
    {last && p.parts.length > 1 && !p.parts.some(m => m.ordered) && <button className="btn go wide" disabled={working} onClick={() => ask(hi ? `plan ${i + 1} order karo` : `Order plan ${i + 1}`)}>Order plan {i + 1} from {p.parts.length} kitchens, {inr(p.total)}</button>}</section>)}
    <p className="soft small">Each kitchen is checked again before anything is added, and ordered only after you approve it.{of.until && ` Genie counts the kitchens together until ${new Date(of.until).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })} (${day(of.until)}).`}</p></div>;
}

/** A refused change always comes with ways forward. The cart is as it was until one is chosen. */
function Recover({ reply: r }: { reply: Reply }) {
  const { ask, working } = useGenie();
  const cart = useCart();
  const ui = useUi();
  const failed = r.trace?.findLast(t => t.tool === 'add_to_cart' && !t.ok)?.code;
  const say = (name: string, words: string) => <button disabled={working} onClick={() => ask(words)}>{name}</button>;
  if (r.asks === 'scope') return <div className="next">{say('For each dish', 'for one dish')}{say('For the whole order', 'for the whole order')}</div>;
  if (r.asks === 'replace') return <div className="next">{say('Yes, start a new order', 'yes')}{say('Keep my order', 'no')}{cart?.items[0] && <Link to={'/restaurant/' + cart.items[0].restaurant_id}>See {cart.items[0].restaurant_name}</Link>}</div>;
  if (r.kind !== 'refusal' || !failed && (r.options?.length || !cart?.items.length)) return null;
  return <>{r.over && <Sums now={r.over.total} then={r.over.proposed} limit={r.over.limit} />}<div className="next">{failed === 'budget_exceeded' && say('Find something cheaper', 'cheaper')}{!!cart?.items.length && <button onClick={() => ui.show(<OrderDialog chat />)}>Change my order</button>}<button onClick={() => ui.show(<LimitsDialog />)}>{r.over ? 'Review budget' : 'See my limits'}</button></div></>;
}
/** The live order after a change: what is in it, what it costs and what is left. It leads to checkout and never goes there by itself. */
function CartNow() {
  const cart = useCart(), ui = useUi();
  const [first] = cart?.items ?? [];
  if (!cart || !first) return null;
  return <section className="bill now" aria-label="Your order now"><header><Sign id={first.restaurant_id} name={first.restaurant_name} size={40} /><h3>{first.restaurant_name}</h3></header><Bill items={cart.items} />
    <p className="sum"><span>Total</span><b>{inr(cart.total)}</b></p><Budget cart={cart} />
    <div className="two"><Link className="btn go" to="/checkout">Review and check out</Link><button className="btn line" onClick={() => ui.show(<OrderDialog chat />)}>Change order</button></div><p className="soft small">Nothing is ordered yet.</p></section>;
}
/** How many dishes an answer shows before the rest is asked for. */
const SHOWN = 3;
/** Answers whose other dishes were asked for. */
const opened = new Set<string>();
/** A narrow panel gets one line per dish: small photo, facts, one reason and Add. */
function Compact({ dish, asked, group, first, before }: { dish: Dish, asked?: Asked, group: Dish[], first?: boolean, before?: Dish }) {
  return <article className={'cp' + (first ? ' first' : '')}><Link to={dishLink(dish)} tabIndex={-1} aria-hidden="true"><Photo name={dish.name} sizes="72px" /></Link><div><h3><Link to={dishLink(dish)}>{dish.name}</Link></h3><By id={dish.restaurant_id} name={dish.restaurant} size={24} /></div>
    <p className="facts"><DietMark type={dish.veg_type} /><b>{inr(dish.price)}</b><Minutes of={dish.minutes} /><Rating of={dish.rating} what="Dish rated" /></p><Lists dish={dish} /><Stepper dish={dish} small />{first && <Why dish={dish} asked={asked} group={group} before={before} />}</article>;
}

/** Answers whose comparison is open, so it is still open after a look at one of its dishes. */
const compared = new Set<string>();
/** Why past orders counted stands under the meals it is about. */
const memoryless = (text: string, r: Reply) => r.memory ? text.replace(r.memory.says, '').trim() : text;
/** After "cheaper" and the like, the dish offered before is what the new one is measured against. */
const change = /cheap|sast|kam daam|spic|teekh|mild|fast|quick|jaldi|soon/i;
function Answer({ turn, last, small, previous, tracks, before: past }: { /** A newer message follows. */ before?: boolean, turn: Turn, last: boolean, small?: boolean, previous?: Dish, /** The newest reply about its order, which is the one that shows it. */ tracks: boolean }) {
  const { ask, working } = useGenie();
  const cart = useCart(), ui = useUi();
  const [compare, setOpen] = useState(compared.has(turn.id));
  const setCompare = (on: boolean) => { setOpen(on); if (on) compared.add(turn.id); else compared.delete(turn.id); };
  const [all, setAll] = useState(opened.has(turn.id));
  const r = turn.result!;
  const { data: now } = useOrder(r.order?.order_id);
  const group = r.options ?? [], shown = all ? group : group.slice(0, SHOWN), [first, ...rest] = shown;
  const summary = last && r.kind === 'cart' && !r.awaiting_approval && !!cart?.items.length;
  const asked = askedFor(r), before = change.test(turn.message) ? previous : undefined;
  const offer = (list: (readonly [string, string])[]) => <div className="next">{list.map(([name, words]) => <button key={name} disabled={working} onClick={() => ask(words)}>{name}</button>)}</div>;
  // The cards show the dishes, "Why this fits" shows what was checked and the bill shows the order, so none of it is repeated as text.
  // Why past orders counted stands right above the list it is about, never out of sight below it.
  const memory = first && r.memory, daytime = first && r.daytime, weather = (first || r.meals || r.plans) && r.weather;
  const surprise = first && r.surprise;
  const list = [memory, daytime, weather, surprise].reduce((all, why) => why ? all.replace(why.says, '').trim() : all, r.plans ? turn.text.replace(r.plans.text, '').trim() : turn.text);
  const text = first ? prose(list).replace(/^(?:Here is what I found:|Yeh mila:)/m, () => opening(r.options!, r.language === 'hi'))
    : last && r.awaiting_approval ? turn.text.split('\n').filter(line => !/^\s*(?:\d+ × |Total\b|Order preview$|This order is above|Yeh order ₹2,000|Nothing is ordered yet|Abhi kuch order)/.test(line)).join('\n').trim() : summary ? withoutCart(turn.text) : current(turn.text, r.order, now);
  const [lead, after] = last && r.tradeoff ? around(text) : r.meals ? aroundMeals(memoryless([weather?.says, r.plans?.text].reduce<string>((all, said) => said ? all.replace(said, '').trim() : all, text), r))
    : r.plans && turn.text.includes(r.plans.text) ? turn.text.split(r.plans.text).map(part => weather ? part.replace(weather.says, '').trim() : part.trim()) as [string, string] : [text, ''];
  return <>{lead && <Rich>{lead}</Rich>}{last && r.tradeoff && <Chooser of={r.tradeoff} />}{after && !r.meals && !r.plans && <Rich>{after}</Rich>}{r.meals && <Meals of={r.meals} last={last} asks={r.asks} hi={r.language === 'hi'} says={after} />}
    {r.plans && <Plans of={r.plans} last={last} hi={r.language === 'hi'} />}{r.plans && !r.meals && after && <Rich>{after}</Rich>}
    {r.meals && r.memory && <p className="soft small say">{r.memory.says} <Link to="/profile">See what Genie remembers</Link></p>}
    {memory && <p className="soft small say">{memory.says} <Link to="/profile">See what Genie remembers</Link></p>}
    {daytime && <p className="soft small say">{daytime.says}</p>}
    {surprise && <p className="soft small say">{surprise.says}</p>}
    {weather && <p className="soft small say">{weather.says}{weather.report && <> <Source of={weather.report} /></>}</p>}
    {first && <>{small ? <div className="cps">{shown.map(d => <Compact key={d.id} dish={d} asked={asked} group={group} first={d === first} before={before} />)}</div>
      : <><article className="lead"><Link className="ph" to={dishLink(first)} tabIndex={-1} aria-hidden="true"><Photo name={first.name} sizes="(max-width: 600px) 40vw, 300px" eager /></Link>
        <div><h3><Link to={dishLink(first)}>{first.name}</Link></h3><By id={first.restaurant_id} name={first.restaurant} size={32}><Rating of={first.restaurant_rating} what="Kitchen rated" /></By>
          <p className="facts"><DietMark type={first.veg_type} /><b>{inr(first.price)}</b><Minutes of={first.minutes} /><Rating of={first.rating} what="Dish rated" /><Heat level={first.spice} /></p><Lists dish={first} />
          <Why dish={first} asked={asked} group={group} before={before} /><div className="la"><Stepper dish={first} />{last && group.length > 1 && <button className="btn line" aria-expanded={compare} onClick={() => setCompare(!compare)}>{compare ? 'Hide comparison' : `Compare ${Math.min(group.length, 4)}`}</button>}<Link className="link" to={dishLink(first)}>See the dish</Link></div></div></article>
      {compare && <div className="swapin"><Versus dishes={group.slice(0, 4)} against={first} /></div>}
        {rest.length > 0 && <div className="rows">{rest.map(d => <DishRow key={d.id} dish={d} more={last && <Why dish={d} asked={asked} group={group} />}><Heat level={d.spice} /></DishRow>)}</div>}</>}
      {group.length > shown.length && <button className="tool again" onClick={() => { opened.add(turn.id); setAll(true); }}><Icon name="plus" size={18} />Show {group.length - shown.length} more</button>}
      {last && offer([['Cheaper', 'cheaper'], ['Less spicy', 'less spicy'], ['Faster', 'faster'], ['Something else', 'show me something else']])}</>}
    {!first && !r.meals && r.memory && <div className="next"><Link to="/profile">See what Genie remembers</Link></div>}
    {last && r.asks === 'repeat' && r.repeat && offer([...(r.repeat.add.length ? [[r.repeat.cart_from ? 'Replace my order' : 'Add these', 'yes'] as const] : []),
      ...(r.repeat.items.some(i => i.problems.length && i.replacement?.restaurant_id === r.repeat!.restaurant.id) ? [['Add with replacements', 'add with replacements'] as const] : []),
      ...(!r.repeat.add.length && r.repeat.items.some(i => i.cheaper?.restaurant_id === r.repeat!.restaurant.id && r.repeat!.chosen.includes(i.dish_id)) ? [['Use cheaper dishes', 'cheaper'] as const] : []), ['Not now', 'no']])}
    {last && r.asks === 'repeat' && r.repeat && !r.repeat.add.length && r.repeat.limited_by !== 'now' && r.repeat.items.some(i => i.cheaper || !i.problems.length) && <div className="next"><button onClick={() => ui.show(<LimitsDialog />)}>Review budget</button></div>}
    {r.receipt && <div className="next"><Link to={'/orders/' + r.receipt.order_id}>Open order</Link></div>}
    {r.plan_id && <div className="next"><Link className="lead" to={'/plans/' + r.plan_id}>{r.language === 'hi' ? 'Plan kholkar review karo' : 'Open and review the plan'}</Link></div>}
    {r.group && <div className="next">{r.group_id && <Link to={'/group/' + r.group_id}>Open the group</Link>}<Link to="/group/new">Start a {r.group_id && 'new '}group order</Link></div>}
    {last && <Approval reply={r} />}
    {r.order && tracks && <OrderStrip id={r.order.order_id} past={past} />}
    {summary && <CartNow />}
    {summary && offer([['Order it', 'order it'], ['Make it two', 'make it two'], ['Something else', 'show me something else']])}
    {last && <Recover reply={r} />}
    {last && r.kind === 'unavailable' && <div className="next"><Link to="/explore">Browse dishes</Link><Link to="/orders">See my orders</Link></div>}
    <Listen text={turn.text} language={r.language === 'hi' ? 'hi' : 'en'} />
    <Trace of={r} /></>;
}

/** An answer from before the person moved. What it found is kept to read, and nothing of it can be opened, added or confirmed here. */
function Elsewhen({ turn, city }: { turn: Turn, city: string }) {
  const r = turn.result!;
  return <><p className="soft small say"><b>For {r.city}.</b> You now order in {city}, so ask again to see what can be ordered there.</p>
    {r.options?.length ? <ul className="past">{r.options.map(d => <li key={d.id}>{d.name}, {d.restaurant}, {inr(d.price)}</li>)}</ul> : <Rich>{turn.text}</Rich>}</>;
}

/** Ideas that would find something for this person now. They change when the person asks, and never while they are being read. */
export function useStarters(count: number) {
  const foods = useFoods(), { data: limits } = useLimits(), cart = useCart(), { data: past } = useOrders(), remembered = useRemembered();
  const [turn, setTurn] = useState(() => Math.floor(Math.random() * 12));
  const me = useUser().data?.id, [recent] = useState(() => seen(me)), hour = cityHour(), sky = useWeather()?.sky, version = cart?.version;
  const last = remembered[0]?.items[0]?.name;
  const known = !!foods && !!limits && !!cart && !!past;
  const list = useMemo(() => known ? choose(prompts({ hour, sky, foods, limits, cart, last: last && foodName(last), seen: recent }), count, turn) : [], [known, hour, sky, version, turn, count, last]); // eslint-disable-line react-hooks/exhaustive-deps
  return { list, more: () => setTurn(turn + 1), turn };
}
function Starters({ count }: { count: number }) {
  const { ask } = useGenie();
  const { list, more, turn } = useStarters(count);
  return <><div className="starters" key={turn}>{list.length ? list.map(s => <button key={s.text} onClick={() => ask(s.text)}><Icon name={s.icon} size={20} />{s.text}</button>) : Array.from({ length: count }, (_, i) => <i key={i} />)}</div><button className="tool again" onClick={more}><Icon name="repeat" size={18} />Show other ideas</button></>;
}
/** Orders on their way that no reply here is about, for example one placed at checkout. They stay until the page is left, so their end is seen too. */
function Elsewhere({ except }: { except: Map<string, string> }) {
  const { data } = useOrders();
  const { working, turns } = useGenie();
  const [ids, setIds] = useState<string[]>([]);
  // While Genie works, an order it has just placed is not in its reply yet.
  useEffect(() => { if (data && !working) setIds(old => [...new Set([...old, ...data.orders.filter(o => !ended(o.status)).map(o => o.order_id)])]); }, [data, working]);
  // A new message starts something new, so what has ended by then makes room.
  const newest = turns.at(-1)?.id;
  useEffect(() => { if (newest && data) setIds(old => old.filter(id => !data.orders.some(o => o.order_id === id && ended(o.status)))); }, [newest]); // eslint-disable-line react-hooks/exhaustive-deps
  const rest = ids.filter(id => !except.has(id));
  return rest.length ? <div className="also">{rest.map(id => <OrderStrip key={id} id={id} />)}</div> : null;
}
export function Thread({ small }: { small?: boolean }) {
  const { data: user } = useUser();
  const { turns, again, loading, ask, working } = useGenie();
  const { city, name } = useProfile().data ?? {};
  const end = useRef<HTMLElement>(null);
  const newest = turns.at(-1);
  const asked = useRef('');
  // A new message moves to the top of the view, so the reply is read from its beginning. The page may be too short for that
  // until the reply is there, so it moves again then.
  const moved = useRef(false), placed = useRef(0);
  // Opened with nothing to return to, or changed for another conversation: the newest message is where it goes on.
  const opened = useRef(loading);
  useLayoutEffect(() => {
    if (loading) { opened.current = true; return; }
    if (!opened.current || !turns.length) return;
    opened.current = false;
    if (!small && !leftTalk()) end.current?.scrollIntoView({ block: 'start' });
  }, [loading, turns.length, small]);
  useEffect(() => {
    const on = (e: Event) => { if (!(e instanceof KeyboardEvent) || /^(?:Arrow|Page|Home|End)/.test(e.key) && !(e.target instanceof HTMLTextAreaElement)) moved.current = true; };
    for (const name of ['wheel', 'touchmove', 'keydown']) addEventListener(name, on, { passive: true });
    return () => { for (const name of ['wheel', 'touchmove', 'keydown']) removeEventListener(name, on); };
  }, []);
  useLayoutEffect(() => {
    if (newest?.status === 'working') { asked.current = newest.id; moved.current = false; }
    // Someone who scrolled while the answer was being written stays where they are, also when they pulled the bar at the side.
    else if (moved.current || !small && scrollY < placed.current - 8) return;
    else if (!newest || asked.current !== newest.id) return;
    end.current?.scrollIntoView({ block: 'start' });
    placed.current = scrollY;
  }, [newest?.id, newest?.status]);
  // Several replies can be about one order. Only the newest shows it, so it is never on the page twice.
  const orders = new Map(turns.flatMap(t => t.result?.order ? [[t.result.order.order_id, t.id] as const] : []));
  const also = <Elsewhere key={user?.id} except={orders} />;
  if (loading) return <div className="thread"><Loading what="Opening the conversation" /></div>;
  if (!turns.length) return <div className={'thread first' + (small ? ' small' : '')}><div className="hello">{small ? <GenieMark size={40} /> : <Scene of="cook" />}<h2>{small ? 'What do you feel like' : 'Tell me what you feel like eating'}{name && `, ${name}`}{small && '?'}</h2>
    <p className="soft">In English or Hinglish. Taste, price, time and anything to avoid can all go in one message. Nothing is ordered until you say yes.</p>
    <Starters count={small ? 3 : 4} />{!small && <Features ask={ask} working={working} small />}<Sky /></div>{also}</div>;
  return <div className={'thread' + (small ? ' small' : '')}>{turns.map((t, i) => <section className="turn" key={t.id} ref={i === turns.length - 1 ? end : undefined} aria-label={'Message ' + (i + 1)}>
    <p className="me"><span className="sr">You said: </span>{t.message}</p>
    <div className="it"><GenieMark busy={t.status === 'working'} size={30} /><div><span className="sr">Genie: </span>{t.status === 'done' ? city && t.result?.city && t.result.city !== city && !t.result.order ? <Elsewhen turn={t} city={city} /> : <Under value={t.result?.looking}><Answer turn={t} tracks={!!t.result?.order && orders.get(t.result.order.order_id) === t.id} last={i === turns.length - 1} before={i < turns.length - 1} small={small} previous={turns.slice(0, i).findLast(x => x.result?.options?.length)?.result?.options?.[0]} /></Under> : t.status === 'failed'
      ? <div className="alert" role="alert"><b>{t.error}</b><p>Browsing and ordering still work without Genie.</p><div className="two"><button className="btn line" onClick={() => again(t)}>Try again</button><Link className="btn line" to="/explore">Browse dishes</Link></div></div>
      : <><ol className="doing" role="status">{grouped(t.steps).map((s, j) => <li key={j} className={s.done ? s.ok === false ? 'ok no' : 'ok' : ''}><Icon name={s.done ? s.ok === false ? 'x' : 'check' : toolIcons[s.tool] ?? 'clock'} size={18} />{s.label}{s.times > 1 && `, ${s.times} times`}{s.ms !== undefined && <small>{s.ms} ms</small>}</li>)}
        {t.steps.every(s => s.done) && <li><Icon name="chat" size={18} />{t.text ? 'Writing the answer' : t.steps.length ? 'Putting it together' : 'Reading your message'}</li>}</ol>{t.text && <Rich>{t.text}</Rich>}</>}</div></div></section>)}{also}</div>;
}

/** Shown while the newest message is out of sight. Nothing moves until it is pressed. */
function Latest() {
  const { turns } = useGenie(), [away, setAway] = useState(false), id = turns.at(-1)?.id;
  const newest = () => document.querySelector('.p-genie main .turn:last-of-type');
  useEffect(() => {
    const el = newest();
    if (!el) return setAway(false);
    const look = new IntersectionObserver(([e]) => setAway(!e!.isIntersecting), { rootMargin: '-90px 0px -170px 0px' });
    look.observe(el);
    return () => look.disconnect();
  }, [id, turns.length]);
  return away ? <button className="latest" onClick={() => newest()?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })}><Icon name="down" size={18} />Latest message</button> : null;
}

export function Conversations({ onOpen }: { onOpen?: () => void }) {
  const { id, open, fresh, working } = useGenie();
  const { data } = useQuery({ queryKey: ['chats'], queryFn: () => api<{ conversations: Conversation[] }>('chat') });
  return <div className="chats"><button className="btn line wide" disabled={working} onClick={() => { forgetTalk(); fresh(); onOpen?.(); }}><Icon name="plus" size={18} /> New conversation</button>
    {data?.conversations.length ? <><h2>Earlier</h2><ul>{data.conversations.map(c => <li key={c.conversation_id}><button disabled={working} aria-current={c.conversation_id === id ? 'true' : undefined}
      onClick={() => { forgetTalk(); void open(c.conversation_id); onOpen?.(); }}>{c.title || 'Conversation'}<small>{day(c.updated_at)}</small></button></li>)}</ul></> : <p className="soft">Your conversations will be listed here.</p>}</div>;
}

export function GeniePage() {
  useTitle('Genie');
  const { speak, setSpeak, turns, ask, working } = useGenie();
  const ui = useUi();
  const cart = useCart();
  const waiting = useWaiting();
  const count = cart?.items.reduce((n, l) => n + l.quantity, 0) ?? 0;
  return <><div className="gh"><h1>{turns.length > 0 && <GenieMark size={34} />}Genie</h1>
    <button className="tool only-s" onClick={() => ui.show(<Dialog title="Conversations" side onClose={ui.close}><Conversations onOpen={ui.close} /></Dialog>)}><Icon name="history" size={20} /><span>Conversations</span></button>
    {'speechSynthesis' in window && <button className="tool" aria-pressed={speak} onClick={() => setSpeak(!speak)}><Icon name={speak ? 'sound' : 'mute'} size={20} /><span>Read replies aloud</span></button>}</div>
    {turns.length > 0 && <LimitsLine taste={tastes(turns)} onDrop={ask} busy={working} />}<Thread /><div className="cbar"><Latest /><Player />{count > 0 && !waiting && <button className="slim" onClick={() => ui.show(<OrderDialog chat />)}><Icon name="bag" size={18} /><b><Roll>{`${plural(count, 'dish', 'dishes')}, ${inr(cart!.total)}`}</Roll></b><span>View order</span></button>}<Composer placeholder={turns.length ? 'Ask for a change' : 'Ask Genie for food'} /></div></>;
}
export const useAskAnd = () => { const { ask } = useGenie(); const go = useNavigate(); return (words: string) => { ask(words); void go('/genie'); }; };
