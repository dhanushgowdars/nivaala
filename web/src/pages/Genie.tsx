import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, type Conversation, type Dish, type Reply } from '../api.ts';
import { useGenie, type Turn } from '../genie.tsx';
import { DishRow, Lists, Minutes, Stepper, Versus, Why } from '../food.tsx';
import { LimitsDialog, LimitsLine } from '../limits.tsx';
import { opening, type Asked } from '../logic.ts';
import { Bill, OrderDialog, useWaiting } from '../order.tsx';
import { useCart } from '../state.tsx';
import { Dialog, DietMark, GenieMark, Heat, Icon, Loading, Photo, Rating, useTitle, useUi, type IconName } from '../ui.tsx';
import { day, dishLink, inr, listed, plural, upTo } from '../words.ts';
import { OrderStrip } from './Orders.tsx';
import { canListen, VoiceDialog } from '../voice.tsx';

export function Composer({ big, placeholder = 'Ask Genie for food', onSent }: { big?: boolean, placeholder?: string, onSent?: () => void }) {
  const { ask, working } = useGenie();
  const ui = useUi();
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const send = (words: string) => { if (!words.trim() || working) return box.current?.focus(); ask(words); setText(''); onSent?.(); };
  // Grows with the message. Browsers with field-sizing do this in CSS.
  useLayoutEffect(() => { const b = box.current!; if (CSS.supports('field-sizing', 'content')) return; b.style.height = 'auto'; b.style.height = Math.min(b.scrollHeight, 132) + 'px'; }, [text]);
  return <form className={'composer' + (big ? ' big' : '')} onSubmit={e => { e.preventDefault(); send(text); }}>
    <textarea ref={box} rows={1} aria-label="Message to Genie" maxLength={500} autoComplete="off" enterKeyHint="send" placeholder={placeholder} value={text} onChange={e => setText(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} />
    {canListen && <button type="button" className="mic" aria-label="Speak instead" title="Speak instead" onClick={() => ui.show(<VoiceDialog onSend={send} onEdit={words => { setText(words); box.current?.focus(); }} />)}><Icon name="mic" /></button>}
    <button className="send" aria-label="Send" title="Send" disabled={working || !text.trim()}><Icon name="send" /></button></form>;
}

const toolNames: Record<string, string> = { search_restaurants: 'Searched kitchens', get_menu: 'Read a menu', add_to_cart: 'Changed your order', view_cart: 'Read your order',
  preview_order: 'Checked price and limits', place_order: 'Placed the order', track_order: 'Checked an order', cancel_order: 'Cancelled an order' };
const outcomes: Record<string, string> = { stated_limit: 'refused by your limits', budget_exceeded: 'refused, over your limit', restaurant_conflict: 'refused, another kitchen' };
const toolIcons: Record<string, IconName> = { search_restaurants: 'search', get_menu: 'list', add_to_cart: 'plus', view_cart: 'bag', preview_order: 'rupee', place_order: 'check', track_order: 'scooter', cancel_order: 'x' };
/** The tool's own arguments in plain words. The exact values are printed underneath. */
function said(args: Record<string, unknown> = {}) {
  const a = args as { query?: string, dish?: string, cuisine?: string, diet?: string, allergens?: string[], min_spice?: number, max_spice?: number, max_price?: number, max_eta_minutes?: number, min_rating?: number };
  return [a.query && `“${a.query}”`, a.dish && `“${a.dish}”`, a.cuisine, a.diet, a.min_spice !== undefined && `spice ${a.min_spice} or more`, a.max_spice !== undefined && `spice ${a.max_spice} or less`,
    a.max_price !== undefined && upTo(a.max_price).toLowerCase(), a.max_eta_minutes !== undefined && `within ${a.max_eta_minutes} minutes`, a.min_rating !== undefined && `rated ${a.min_rating} or more`,
    !!a.allergens?.length && `no ${listed(a.allergens)}`].filter(Boolean).join(', ');
}
/** The real tool calls of this reply, as the server recorded them. */
function Trace({ trace }: { trace?: Reply['trace'] }) {
  if (!trace?.length) return null;
  return <details className="trace"><summary>What Genie did, {plural(trace.length, 'step')}</summary><ol>{trace.map((t, i) => <li key={i} className={t.ok ? '' : 'no'}><Icon name={t.ok ? toolIcons[t.tool] ?? 'check' : 'x'} size={18} />
    <div><b>{toolNames[t.tool] ?? t.tool}</b>{said(t.args) && <span>{said(t.args)}</span>}<code>{t.tool} {t.args && Object.keys(t.args).length ? JSON.stringify(t.args) : ''}</code></div>
    <small>{t.ok ? 'done' : outcomes[t.code ?? ''] ?? 'refused'}, {t.ms} ms</small></li>)}</ol>
    <p className="soft small">These are the server’s records. An AI model may read your words, but prices, limits and orders come from Nivaala.</p></details>;
}
/** What the last search looked for beyond the limits. Read from the search itself, not from the message. */
const askedFor = (r?: Reply) => r?.trace?.findLast(t => ['search_restaurants', 'get_menu'].includes(t.tool) && t.ok)?.args as Asked | undefined;
export function tastes(turns: Turn[]) {
  const args = askedFor(turns.at(-1)?.result);
  if (!args) return [];
  return [args.min_spice !== undefined && args.min_spice >= 3 && 'Spicy', args.max_spice !== undefined && args.max_spice <= 2 && 'Mild', args.max_eta_minutes && `Within ${args.max_eta_minutes} min`, args.cuisine, args.min_rating && `Rated ${args.min_rating} or more`].filter((x): x is string => !!x);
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
  return <section className="bill" aria-label="Order to approve"><h3>{stage === 2 ? 'One more yes' : cart?.items[0]?.restaurant_name}</h3>
    {stage === 2 && <p>This order is above ₹2,000, so it needs a second approval.</p>}{cart?.items.length ? <Bill items={cart.items} /> : null}<p className="sum"><span>Total</span><b>{inr(total)}</b></p>
    <button className={'btn wide ' + (stage === 2 ? 'deep' : 'go')} disabled={working} onClick={() => ask('yes')}>{stage === 2 ? 'Yes, place' : 'Place'} order for {inr(total)}</button>
    <button className="btn quiet wide" disabled={working} onClick={() => ask('not now')}>Not yet</button><Countdown until={expires_at} /></section>;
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
  return <div className="next">{failed === 'budget_exceeded' && say('Find something cheaper', 'cheaper')}{!!cart?.items.length && <button onClick={() => ui.show(<OrderDialog chat />)}>Change my order</button>}<button onClick={() => ui.show(<LimitsDialog />)}>See my limits</button></div>;
}
/** A narrow panel gets one line per dish: small photo, facts, one reason and Add. */
function Compact({ dish, asked, group, first }: { dish: Dish, asked?: Asked, group: Dish[], first?: boolean }) {
  return <article className={'cp' + (first ? ' first' : '')}><Link to={dishLink(dish)} tabIndex={-1} aria-hidden="true"><Photo name={dish.name} sizes="72px" /></Link><div><h3><Link to={dishLink(dish)}>{dish.name}</Link></h3><p className="soft">{dish.restaurant}</p></div>
    <p className="facts"><DietMark type={dish.veg_type} /><b>{inr(dish.price)}</b><Minutes of={dish.minutes} /><Rating of={dish.rating} what="Dish rated" /></p><Lists dish={dish} /><Stepper dish={dish} small />{first && <Why dish={dish} asked={asked} group={group} />}</article>;
}

function Answer({ turn, last, small }: { turn: Turn, last: boolean, small?: boolean }) {
  const { ask, working } = useGenie();
  const cart = useCart();
  const [compare, setCompare] = useState(false);
  const r = turn.result!;
  const [first, ...rest] = r.options ?? [];
  const asked = askedFor(r), group = r.options ?? [];
  const offer = (list: (readonly [string, string])[]) => <div className="next">{list.map(([name, words]) => <button key={name} disabled={working} onClick={() => ask(words)}>{name}</button>)}</div>;
  // The cards show the dishes, "Why this fits" shows what was checked and the bill shows the order, so none of it is repeated as text.
  const text = first ? turn.text.split('\n').filter(line => !/^\s*(?:\d+[.)]|Checked:|Check kiya:)\s/.test(line)).join('\n').trim().replace(/^(?:Here is what I found:|Yeh mila:)/, () => opening(r.options!, r.language === 'hi'))
    : last && r.awaiting_approval ? turn.text.split('\n').filter(line => !/^\s*(?:\d+ × |Total\b|Order preview$|This order is above|Yeh order ₹2,000|Nothing is ordered yet|Abhi kuch order)/.test(line)).join('\n').trim() : turn.text;
  return <>{text && <p className="say">{text}</p>}
    {first && <>{small ? <div className="cps">{group.map(d => <Compact key={d.id} dish={d} asked={asked} group={group} first={d === first} />)}</div>
      : <><article className="lead"><Link className="ph" to={dishLink(first)} tabIndex={-1} aria-hidden="true"><Photo name={first.name} sizes="(max-width: 600px) 40vw, 300px" eager /></Link>
        <div><h3><Link to={dishLink(first)}>{first.name}</Link></h3><p className="soft">{first.restaurant}{first.restaurant_rating !== undefined && `, kitchen rated ${first.restaurant_rating.toFixed(1)}`}</p>
          <p className="facts"><DietMark type={first.veg_type} /><b>{inr(first.price)}</b><Minutes of={first.minutes} /><Rating of={first.rating} what="Dish rated" /><Heat level={first.spice} /></p><Lists dish={first} />
          <Why dish={first} asked={asked} group={group} /><div className="la"><Stepper dish={first} /><Link className="link" to={dishLink(first)}>See the dish</Link></div></div></article>
        {rest.length > 0 && <div className="rows">{rest.map(d => <DishRow key={d.id} dish={d} more={last && <Why dish={d} asked={asked} group={group} />}><Heat level={d.spice} /></DishRow>)}</div>}</>}
      {compare && <Versus dishes={group.slice(0, 4)} />}
      {last && <>{offer([['Cheaper', 'cheaper'], ['Less spicy', 'less spicy'], ['Faster', 'faster'], ['Something else', 'show me something else']])}
        {rest.length > 0 && !small && <button className="link cmpb" aria-expanded={compare} onClick={() => setCompare(!compare)}>{compare ? 'Hide the comparison' : 'Compare these side by side'}</button>}</>}</>}
    {last && <Approval reply={r} />}
    {r.order && <OrderStrip id={r.order.order_id} />}
    {last && r.kind === 'cart' && !!cart?.items.length && offer([['Order it', 'order it'], ['Make it two', 'make it two'], ['Something else', 'show me something else']])}
    {last && <Recover reply={r} />}
    {last && r.kind === 'unavailable' && <div className="next"><Link to="/explore">Browse dishes</Link><Link to="/orders">See my orders</Link></div>}
    <Trace trace={r.trace} /></>;
}

const starters: [IconName, string][] = [['chilli', 'Something spicy under ₹300, in 30 minutes'], ['rupee', 'Meetha kuch, 150 tak'], ['clock', 'What arrives fastest right now?'], ['check', 'No peanuts, vegetarian, for two people']];
export function Thread({ small }: { small?: boolean }) {
  const { turns, ask, again, loading } = useGenie();
  const end = useRef<HTMLElement>(null);
  const newest = turns.at(-1);
  const asked = useRef('');
  // A new message moves to the top of the view, so the reply is read from its beginning. The page may be too short for that
  // until the reply is there, so it moves again then.
  useLayoutEffect(() => {
    if (newest?.status === 'working') asked.current = newest.id;
    else if (!newest || asked.current !== newest.id) return;
    end.current?.scrollIntoView({ block: 'start' });
  }, [newest?.id, newest?.status]);
  if (loading) return <div className="thread"><Loading what="Opening the conversation" /></div>;
  if (!turns.length) return <div className={'thread' + (small ? ' small' : '')}><div className="hello"><GenieMark size={small ? 40 : 60} /><h2>{small ? 'What do you feel like?' : 'Tell me what you feel like eating'}</h2>
    <p className="soft">Say it your way, in English or Hinglish. Mention taste, price, time and anything to avoid, all at once.</p>
    <div className="starters">{starters.map(([icon, s]) => <button key={s} onClick={() => ask(s)}><Icon name={icon} size={20} />{s}</button>)}</div></div></div>;
  return <div className={'thread' + (small ? ' small' : '')}>{turns.map((t, i) => <section className="turn" key={t.id} ref={i === turns.length - 1 ? end : undefined} aria-label={'Message ' + (i + 1)}>
    <p className="me"><span className="sr">You said: </span>{t.message}</p>
    <div className="it"><GenieMark busy={t.status === 'working'} size={30} /><div><span className="sr">Genie: </span>{t.status === 'done' ? <Answer turn={t} last={i === turns.length - 1} small={small} /> : t.status === 'failed'
      ? <div className="alert" role="alert"><b>{t.error}</b><p>Browsing and ordering still work without Genie.</p><div className="two"><button className="btn line" onClick={() => again(t)}>Try again</button><Link className="btn line" to="/explore">Browse dishes</Link></div></div>
      : <><ol className="doing" role="status">{t.steps.map((s, j) => <li key={j} className={s.done ? s.ok === false ? 'ok no' : 'ok' : ''}><Icon name={s.done ? s.ok === false ? 'x' : 'check' : toolIcons[s.tool] ?? 'clock'} size={18} />{s.label}{s.ms !== undefined && <small>{s.ms} ms</small>}</li>)}
        {t.steps.every(s => s.done) && !t.text && <li><Icon name="chat" size={18} />{t.steps.length ? 'Putting it together' : 'Reading your message'}</li>}</ol>{t.text && <p className="say">{t.text}</p>}</>}</div></div></section>)}</div>;
}

export function Conversations({ onOpen }: { onOpen?: () => void }) {
  const { id, open, fresh, working } = useGenie();
  const { data } = useQuery({ queryKey: ['chats'], queryFn: () => api<{ conversations: Conversation[] }>('chat') });
  return <div className="chats"><button className="btn line wide" disabled={working} onClick={() => { fresh(); onOpen?.(); }}><Icon name="plus" size={18} /> New conversation</button>
    {data?.conversations.length ? <><h2>Earlier</h2><ul>{data.conversations.map(c => <li key={c.conversation_id}><button disabled={working} aria-current={c.conversation_id === id ? 'true' : undefined}
      onClick={() => { void open(c.conversation_id); onOpen?.(); }}>{c.title || 'Conversation'}<small>{day(c.updated_at)}</small></button></li>)}</ul></> : <p className="soft">Your conversations will be listed here.</p>}</div>;
}

export function GeniePage() {
  useTitle('Genie');
  const { speak, setSpeak, turns } = useGenie();
  const ui = useUi();
  const cart = useCart();
  const waiting = useWaiting();
  const count = cart?.items.reduce((n, l) => n + l.quantity, 0) ?? 0;
  return <><div className="gh"><h1>{turns.length > 0 && <GenieMark size={34} />}Genie</h1>
    <button className="tool only-s" onClick={() => ui.show(<Dialog title="Conversations" side onClose={ui.close}><Conversations onOpen={ui.close} /></Dialog>)}><Icon name="history" size={20} /><span>Conversations</span></button>
    {'speechSynthesis' in window && <button className="tool" aria-pressed={speak} onClick={() => setSpeak(!speak)}><Icon name={speak ? 'sound' : 'mute'} size={20} /><span>Read aloud</span></button>}</div>
    {turns.length > 0 && <LimitsLine taste={tastes(turns)} />}<Thread /><div className="cbar">{count > 0 && !waiting && <button className="slim" onClick={() => ui.show(<OrderDialog chat />)}><Icon name="bag" size={18} /><b>{plural(count, 'dish', 'dishes')}, {inr(cart!.total)}</b><span>View order</span></button>}<Composer placeholder={turns.length ? 'Ask for a change' : 'Ask Genie for food'} /></div></>;
}
export const useAskAnd = () => { const { ask } = useGenie(); const go = useNavigate(); return (words: string) => { ask(words); void go('/genie'); }; };
