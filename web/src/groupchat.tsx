import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, ApiError, offline } from './api.ts';
import { Face } from './workspace.tsx';
import { Icon, Loading } from './ui.tsx';
import { day } from './words.ts';

// The messages of one group (9B). They are asked for again every few seconds, which needs no service beside Nivaala's own. Each is shown as
// text and never as anything else. They are for people: no assistant reads them, and nothing written here chooses or approves food.
type Message = { id: string, seq: number, name: string, host: boolean, mine: boolean, text: string, at: string };
type Room = { open: boolean, messages: Message[] };
const LONG = 500, seenKey = (id: string) => 'nivaala.seen.' + id;
const seen = (id: string) => { try { return Number(localStorage.getItem(seenKey(id)) ?? 0) || 0; } catch { return 0; } };

/** watching: the messages are in front of the person, so they are asked for more often and count as read. */
export function useRoom(id: string, watching: boolean, on = true) {
  const q = useQueryClient(), key = ['messages', id], [read, setRead] = useState(() => seen(id));
  const { data, error, refetch } = useQuery({ queryKey: key, enabled: on, refetchInterval: watching ? 4000 : 15_000, retry: 1, staleTime: 0, queryFn: async () => {
    const before = q.getQueryData<Room>(key)?.messages ?? [], next = await api<Room>(`groups/${id}/messages?after=${before.at(-1)?.seq ?? 0}`);
    return { open: next.open, messages: [...before, ...next.messages.filter(m => !before.some(b => b.id === m.id))].slice(-200) };
  } });
  const last = data?.messages.at(-1)?.seq ?? 0;
  useEffect(() => { if (watching && last > read) { setRead(last); try { localStorage.setItem(seenKey(id), String(last)); } catch { /* private windows may refuse */ } } }, [watching, last, read, id]);
  return { data, error, refetch, unread: watching ? 0 : (data?.messages ?? []).filter(m => !m.mine && m.seq > read).length };
}
const clock = (at: string) => `${day(at) === 'Today' ? '' : day(at) + ', '}${new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;

export function GroupChat({ id, room: { data, error, refetch } }: { id: string, room: ReturnType<typeof useRoom> }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [wrong, setWrong] = useState(''), [below, setBelow] = useState(false);
  const list = useRef<HTMLDivElement>(null), end = useRef(true), draft = useRef<{ id: string, text: string }>(undefined), all = data?.messages ?? [], last = all.at(-1);
  const down = () => { const l = list.current; if (l) l.scrollTop = l.scrollHeight; end.current = true; setBelow(false); };
  // Somebody who reads further up stays there, and is told that there is more.
  useLayoutEffect(() => { if (!last) return; if (end.current || last.mine) down(); else setBelow(true); }, [last?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const over = [...text.trim()].length - LONG;
  const send = async () => {
    const words = text.trim();
    if (!words || over > 0 || busy) return;
    // The same words sent again keep their number, so a lost answer never doubles them.
    if (draft.current?.text !== words) draft.current = { id: crypto.randomUUID(), text: words };
    setBusy(true); setWrong('');
    try { await api(`groups/${id}/messages`, draft.current); draft.current = undefined; setText(''); await refetch(); }
    catch (e) { setWrong(offline(e) ? 'Not sent. Check your connection and send it again.' : (e as ApiError).body.error ?? 'Not sent. Try again.'); }
    finally { setBusy(false); }
  };
  if (!data) return error ? <div className="alert" role="alert"><b>The messages could not be read.</b> <button className="link" onClick={() => void refetch()}>Try again</button></div> : <Loading what="Reading the messages" />;
  return <section className="gchat" aria-labelledby="hchat"><h2 id="hchat">Group chat</h2><p className="soft small">Only people in this group read this. Genie does not, and nothing written here chooses or orders food.</p>
    {error && <p className="no" role="status"><Icon name="alert" size={16} />Not up to date. Trying again.</p>}
    <div className="gbox"><div className="glog" ref={list} role="log" aria-label="Messages" tabIndex={0} onScroll={e => { const l = e.currentTarget; end.current = l.scrollHeight - l.scrollTop - l.clientHeight < 60; if (end.current) setBelow(false); }}><ol>
      {!all.length && <li className="none1">No messages yet. Say hello, or ask who wants what.</li>}
      {all.map((m, i) => { const same = all[i - 1]?.name === m.name && all[i - 1]?.mine === m.mine && Date.parse(m.at) - Date.parse(all[i - 1]!.at) < 300_000; return <li key={m.id} className={(m.mine ? 'my' : '') + (same ? ' more' : '')}>{!m.mine && <Face of={m} />}<div>{!same && <p className="gwho"><b>{m.mine ? 'You' : m.name}</b>{m.host && <em className="best">Host</em>}<time dateTime={m.at}>{clock(m.at)}</time></p>}<p className="gtext">{m.text}</p></div></li>; })}</ol></div>
      {below && <button className="latest" onClick={down}><Icon name="down" size={16} />New messages</button>}
    {data.open ? <form onSubmit={e => { e.preventDefault(); void send(); }}><textarea rows={2} aria-label="Message to the group" placeholder="Write to the group" value={text} aria-invalid={over > 0} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} /><button className="btn go" disabled={busy || !text.trim() || over > 0}>{busy ? 'Sending' : 'Send'}</button></form> : <p className="soft">The group was cancelled, so nothing new can be written.</p>}</div>
    {(over > 0 || wrong) && <p className="no" role="alert">{over > 0 ? `Too long by ${over}. A message has up to ${LONG} characters.` : wrong}</p>}</section>;
}
