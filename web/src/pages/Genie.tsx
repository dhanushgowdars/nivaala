import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, type Conversation, type Reply } from '../api.ts';
import { useGenie, type Turn } from '../genie.tsx';
import { Bill, Compare, DishRow, LimitsLine, Stepper, Why } from '../parts.tsx';
import { useCart } from '../state.tsx';
import { Dialog, Icon, Loading, Photo, useTitle, useUi } from '../ui.tsx';
import { day, dishLink, inr, plural } from '../words.ts';
import { OrderStrip } from './Orders.tsx';
import { canListen, VoiceDialog } from '../voice.tsx';

export function Composer({ big, placeholder = 'Tell Genie what you want', onSent }: { big?: boolean, placeholder?: string, onSent?: () => void }) {
  const { ask, working } = useGenie();
  const ui = useUi();
  const [text, setText] = useState('');
  const box = useRef<HTMLInputElement>(null);
  const send = (words: string) => { if (!words.trim() || working) return box.current?.focus(); ask(words); setText(''); onSent?.(); };
  return <form className={'composer' + (big ? ' big' : '')} onSubmit={e => { e.preventDefault(); send(text); }}>
    <input ref={box} aria-label="Message to Genie" maxLength={500} autoComplete="off" placeholder={placeholder} value={text} onChange={e => setText(e.target.value)} />
    {canListen && <button type="button" className="mic" aria-label="Speak instead" onClick={() => ui.show(<VoiceDialog onSend={send} onEdit={words => { setText(words); box.current?.focus(); }} />)}><Icon name="mic" /></button>}
    <button className="send" aria-label="Send" disabled={working}><Icon name="send" /></button></form>;
}

const toolNames: Record<string, string> = { search_restaurants: 'Searched kitchens', get_menu: 'Read a menu', add_to_cart: 'Changed your order', view_cart: 'Read your order',
  preview_order: 'Checked price and limits', place_order: 'Placed the order', track_order: 'Checked an order', cancel_order: 'Cancelled an order' };
const outcomes: Record<string, string> = { stated_limit: 'refused by your limits', budget_exceeded: 'refused, over your limit', restaurant_conflict: 'refused, another kitchen' };
/** The real tool calls of this reply, as the server recorded them. */
function Trace({ trace }: { trace?: Reply['trace'] }) {
  if (!trace?.length) return null;
  return <details className="trace"><summary>What Genie did, {plural(trace.length, 'step')}</summary><ol>{trace.map((t, i) => <li key={i}><b>{toolNames[t.tool] ?? t.tool}</b>
    <span>{t.ok ? 'done' : outcomes[t.code ?? ''] ?? 'refused'}, {t.ms} ms</span><code>{t.tool} {t.args && Object.keys(t.args).length ? JSON.stringify(t.args) : ''}</code></li>)}</ol></details>;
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
  const left = useCountdown(reply.approval?.expires_at);
  if (!reply.approval || !reply.awaiting_approval) return null;
  const { stage, total, expires_at } = reply.approval;
  return <div className="bill">{cart?.items.length ? <Bill items={cart.items} /> : null}<p className="sum"><span>Total</span><b>{inr(total)}</b></p>
    {stage === 2 && <p className="alert"><b>Second approval.</b> This order is above ₹2,000.</p>}<Countdown until={expires_at} />
    <div className="two"><button className="btn go" disabled={working || !left} onClick={() => ask('yes')}>{stage === 2 ? 'Yes, place' : 'Place'} order for {inr(total)}</button>
      <button className="btn line" disabled={working} onClick={() => ask('not now')}>Not yet</button></div></div>;
}

function Answer({ turn, last }: { turn: Turn, last: boolean }) {
  const { ask, working } = useGenie();
  const cart = useCart();
  const [compare, setCompare] = useState(false);
  const r = turn.result!;
  const [first, ...rest] = r.options ?? [];
  const offer = (list: (readonly [string, string])[]) => <div className="next">{list.map(([name, words]) => <button key={name} disabled={working} onClick={() => ask(words)}>{name}</button>)}</div>;
  // With options on screen the first line introduces them. The numbered list below it would repeat the cards.
  // The cards show the dishes, and "Why this fits" shows what was checked, so neither is repeated as text.
  const text = first ? turn.text.split('\n').filter(line => !/^\s*(?:\d+[.)]|Checked:|Check kiya:)\s/.test(line)).join('\n').trim()
    // The bill below lists the same dishes and total.
    : last && r.awaiting_approval ? turn.text.split('\n').filter(line => !/^\s*(?:\d+ × |Total\b)/.test(line)).join('\n').trim() : turn.text;
  return <>{text && <p className="say">{text}</p>}
    {first && <><article className="lead"><Link className="ph" to={dishLink(first)} tabIndex={-1} aria-hidden="true"><Photo name={first.name} sizes="400px" eager /></Link>
      <div><h3><Link to={dishLink(first)}>{first.name}</Link></h3><p className="soft">{first.restaurant}{first.rating !== undefined && `. Dish ${first.rating.toFixed(1)}, kitchen ${first.restaurant_rating?.toFixed(1)}`}</p>
        {last ? <><h4>Why this fits</h4><Why dish={first} /></> : <p className="facts"><b>{inr(first.price)}</b>{first.minutes !== undefined && <span>{first.minutes} min</span>}<span>spice {first.spice} of 5</span></p>}
        <div className="la"><Stepper dish={first} /><Link className="link" to={dishLink(first)}>See the dish</Link></div></div></article>
      {rest.length > 0 && <div className="rows">{rest.map(d => <DishRow key={d.id} dish={d}><span>spice {d.spice}</span></DishRow>)}</div>}
      {compare && <Compare dishes={r.options!.slice(0, 4)} />}
      {last && <>{offer([['Cheaper', 'cheaper'], ['Less spicy', 'less spicy'], ['Faster', 'faster'], ['Something else', 'show me something else']])}
        {rest.length > 0 && <button className="link" aria-expanded={compare} onClick={() => setCompare(!compare)}>{compare ? 'Hide the comparison' : 'Compare these side by side'}</button>}</>}</>}
    {last && <Approval reply={r} />}
    {r.order && <OrderStrip id={r.order.order_id} />}
    {last && r.kind === 'cart' && !!cart?.items.length && offer([['Order it', 'order it'], ['Make it two', 'make it two'], ['Something else', 'show me something else']])}
    {last && r.kind === 'unavailable' && <div className="next"><Link to="/explore">Browse dishes</Link><Link to="/orders">See my orders</Link></div>}
    <Trace trace={r.trace} /></>;
}

const starters = ['Something spicy under ₹300, in 30 minutes', 'Meetha kuch, 150 tak', 'What arrives fastest right now?', 'No peanuts, vegetarian, for two people'];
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
  if (!turns.length) return <div className={'thread' + (small ? ' small' : '')}><div className="hello"><h2>{small ? 'What do you feel like?' : 'Tell me what you feel like eating'}</h2>
    <p className="soft">Say it your way, in English or Hinglish. Mention taste, price, time and anything to avoid, all at once.</p>
    <div className="starters">{starters.map(s => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div></div></div>;
  return <div className={'thread' + (small ? ' small' : '')}>{turns.map((t, i) => <section className="turn" key={t.id} ref={i === turns.length - 1 ? end : undefined} aria-label={'Message ' + (i + 1)}>
    <p className="me"><span className="sr">You said: </span>{t.message}</p>
    {t.status === 'done' ? <Answer turn={t} last={i === turns.length - 1} /> : t.status === 'failed'
      ? <div className="alert" role="alert"><b>{t.error}</b><p>Browsing and ordering still work without Genie.</p><div className="two"><button className="btn line" onClick={() => again(t)}>Try again</button><Link className="btn line" to="/explore">Browse dishes</Link></div></div>
      : <><ol className="doing" role="status">{t.steps.map((s, j) => <li key={j} className={s.done ? 'ok' : ''}>{s.done ? <Icon name={s.ok === false ? 'x' : 'check'} size={18} /> : <i />}{s.label}</li>)}
        {t.steps.every(s => s.done) && !t.text && <li><i />{t.steps.length ? 'Putting it together' : 'Reading your message'}</li>}</ol>{t.text && <p className="say">{t.text}</p>}</>}</section>)}</div>;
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
  return <><div className="gh"><h1>Genie</h1>
    <button className="link only-s" onClick={() => ui.show(<Dialog title="Conversations" side onClose={ui.close}><Conversations onOpen={ui.close} /></Dialog>)}>Conversations</button>
    {'speechSynthesis' in window && <button className="link" aria-pressed={speak} onClick={() => setSpeak(!speak)}><Icon name="sound" size={18} /> Read replies aloud: {speak ? 'on' : 'off'}</button>}</div>
    {turns.length > 0 && <LimitsLine />}<Thread /><div className="cbar"><Composer placeholder="Ask for a change, or something new" /></div></>;
}
export const useAskAnd = () => { const { ask } = useGenie(); const go = useNavigate(); return (words: string) => { ask(words); void go('/genie'); }; };
