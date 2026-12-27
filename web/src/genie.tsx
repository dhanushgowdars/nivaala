import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type Conversation, type Past, type Reply } from './api.ts';
import { put } from './live.ts';
import { hush, speak as say } from './speech.ts';
import { useRefresh, useUser } from './state.tsx';

/** What the server accepts in one message. */
export const LONGEST = 500;
export type Step = { tool: string, label: string, done: boolean, ok?: boolean, ms?: number };
export type Turn = { id: string, message: string, status: 'working' | 'done' | 'failed', /** Spoken, and the browser was not sure of the words. */ unsure?: boolean, steps: Step[], text: string, result?: Reply, error?: string };
type Genie = { turns: Turn[], id?: string, working: boolean, loading: boolean, speak: boolean, setSpeak(on: boolean): void,
  ask(message: string, unsure?: boolean, /** Opens a conversation of its own for it, as a request from Home does. */ anew?: boolean): void, again(turn: Turn): void, open(id: string): Promise<void>, fresh(): void, /** Deletes one for good. False when it could not be done. */ remove(id: string): Promise<boolean> };

const Context = createContext<Genie>(null!);
export const useGenie = () => useContext(Context);
const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
const store = { get(key: string) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* private windows may refuse */ } } };

/** Reads server-sent events from a POST, which EventSource cannot send. */
async function* events(body: ReadableStream<Uint8Array>) {
  const reader = body.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
  let text = '';
  for (let part; !(part = await reader.read()).done;) {
    text += part.value;
    for (let end; (end = text.indexOf('\n\n')) >= 0; text = text.slice(end + 2)) {
      const block = text.slice(0, end).split('\n');
      const name = block.find(l => l.startsWith('event: '))?.slice(7);
      const data = block.find(l => l.startsWith('data: '))?.slice(6);
      if (name && data) yield { name, data: JSON.parse(data) };
    }
  }
}

export function GenieProvider({ children }: { children: ReactNode }) {
  const { data: user } = useUser();
  const refresh = useRefresh();
  const q = useQueryClient();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [id, setId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [speak, setSpeaking] = useState(() => store.get('nivaala.speak') === 'on');
  // What the next message continues. Kept outside state so a quick second message reads the newest values.
  const talk = useRef<{ id?: string, last?: string | null, busy: boolean }>({ busy: false });
  // Counts what was opened last. A conversation that is still being read gives way to whatever was started after it.
  const latest = useRef(0);
  const aloud = useRef(speak);
  const setSpeak = useCallback((on: boolean) => { aloud.current = on; setSpeaking(on); store.set('nivaala.speak', on ? 'on' : 'off'); if (!on) hush(); }, []);
  const change = (turn: string, edit: (t: Turn) => Turn) => setTurns(all => all.map(t => t.id === turn ? edit(t) : t));
  const point = useCallback((next?: string, last?: string | null) => {
    Object.assign(talk.current, { id: next, last });
    setId(next);
    if (user) store.set('nivaala.chat', next ? `${user.id}:${next}` : '');
  }, [user]);

  const open = useCallback(async (conversation: string) => {
    if (talk.current.busy) return;
    const mine = ++latest.current, late = () => latest.current !== mine;
    hush();
    setLoading(true);
    try {
      let past = await api<Past>('chat/' + conversation);
      // The page was closed or reloaded while Genie was answering. The server finishes on its own, so wait for that answer.
      for (let i = 0; past.busy && i < 40; i++) { await wait(1500); if (late()) return; past = await api<Past>('chat/' + conversation); }
      if (late()) return;
      point(conversation, past.last_turn);
      setTurns(past.turns.map((t): Turn => ({ id: t.turn_id, message: t.message, status: 'done', steps: [], text: t.reply,
        result: { ...t, awaiting_approval: past.awaiting_approval && t.turn_id === past.last_turn } })));
    } catch (error) { if (!late() && error instanceof ApiError && error.status === 404) { point(); setTurns([]); } } finally { if (!late()) setLoading(false); }
  }, [point]);
  const fresh = useCallback(() => { if (talk.current.busy) return; latest.current++; hush(); setLoading(false); point(); setTurns([]); }, [point]);
  const remove = useCallback(async (conversation: string) => {
    try { await api('chat/' + conversation, undefined, 'DELETE'); } catch (error) { if (!(error instanceof ApiError && error.status === 404)) return false; }
    if (talk.current.id === conversation) fresh();
    q.setQueryData<{ conversations: Conversation[] }>(['chats'], old => old && { conversations: old.conversations.filter(c => c.conversation_id !== conversation) });
    void refresh('chats');
    return true;
  }, [fresh, q, refresh]);

  // The last conversation comes back after a reload, for the same person only.
  const owner = user?.id;
  useEffect(() => {
    talk.current = { busy: false };
    latest.current++;
    setLoading(false);
    hush();
    setTurns([]);
    setId(undefined);
    const [who, last] = (store.get('nivaala.chat') ?? '').split(':');
    if (owner && who === owner && last) void open(last);
  }, [owner]); // eslint-disable-line react-hooks/exhaustive-deps

  // A voice may go on after its page is gone.
  useEffect(() => { addEventListener('pagehide', hush); return () => removeEventListener('pagehide', hush); }, []);

  const run = useCallback(async (turn: string, message: string, unsure = false) => {
    talk.current.busy = true;
    const fail = (error: string) => change(turn, t => ({ ...t, status: 'failed', error }));
    try {
      // The same turn_id is sent again after a lost connection. The server then replays the answer and repeats no work.
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await fetch('/api/chat', { method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', 'X-Nivaala': '1' },
            body: JSON.stringify({ turn_id: turn, message, ...(unsure ? { unsure: true } : {}), ...(talk.current.id ? { conversation_id: talk.current.id } : {}), ...(talk.current.last ? { reply_to: talk.current.last } : {}) }) });
          if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            if (body.code === 'busy' && attempt < 40) { await wait(2000); continue; }
            if (res.status === 401) { await q.invalidateQueries({ queryKey: ['user'] }); return fail('You have been signed out. Sign in to carry on.'); }
            if (res.status === 429) return fail('That is a lot of messages at once. Wait a minute, then try again.');
            if (body.code === 'stale_reply') return fail('This conversation moved on in another window. Open it again to read the latest reply.');
            if (body.code === 'not_found') return fail('This conversation is no longer there. Start a new one to go on.');
            if (res.status < 500) return fail('This message could not be sent. Try different words.');
            throw Error('unavailable');
          }
          for await (const { name, data } of events(res.body!)) {
            if (name === 'turn') { talk.current.id = data.conversation_id; if (owner) store.set('nivaala.chat', `${owner}:${data.conversation_id}`); }
            if (name === 'tool') change(turn, t => ({ ...t, steps: data.state === 'started' ? [...t.steps, { tool: data.tool, label: data.label, done: false }]
              : t.steps.map((s, i) => i === t.steps.findLastIndex(s => s.tool === data.tool && !s.done) ? { ...s, done: true, ok: data.ok, ms: data.ms } : s) }));
            // Limits said in this message are saved by now. Reading them here has them ready when the answer appears.
            if (name === 'tool' && data.state !== 'started') void refresh('limits');
            if (name === 'reply') change(turn, t => ({ ...t, text: t.text + data.text }));
            if (name === 'failed') return fail('Genie stopped before finishing.');
            if (name === 'done') {
              point(data.conversation_id, turn);
              change(turn, t => ({ ...t, status: 'done', text: data.reply, result: data }));
              if (data.order) put(data.order);
              if (data.cart) q.setQueryData(['cart'], { cart: data.cart });
              void refresh('cart', 'limits', 'food', 'orders', 'chats');
              if (aloud.current) void say(data.reply, data.language === 'hi' ? 'hi' : 'en', undefined, turn);
              return;
            }
          }
          throw Error('lost');
        } catch {
          if (attempt >= 3) return fail('The connection was lost. Try again to pick up where it stopped.');
          change(turn, t => ({ ...t, text: '', steps: [] }));
          await wait(1200 * (attempt + 1));
        }
      }
    } finally { talk.current.busy = false; }
  }, [point, q, refresh, owner]);

  const ask = useCallback((text: string, unsure?: boolean, anew?: boolean) => {
    // Sent exactly as written. The page says when it is too long, and nothing is cut here.
    const message = text.trim();
    if (!message || message.length > LONGEST || talk.current.busy) return;
    if (anew) fresh(); else { latest.current++; setLoading(false); hush(); }
    const turn = crypto.randomUUID(), doubt = unsure === true;
    setTurns(all => [...all.filter(t => t.status !== 'failed'), { id: turn, message, status: 'working', ...(doubt ? { unsure: true } : {}), steps: [], text: '' }]);
    void run(turn, message, doubt);
  }, [run, fresh]);
  const again = useCallback((t: Turn) => {
    if (talk.current.busy) return;
    change(t.id, t => ({ ...t, status: 'working', steps: [], text: '', error: undefined }));
    void run(t.id, t.message, t.unsure);
  }, [run]);

  const value = useMemo(() => ({ turns, id, loading, speak, setSpeak, ask, again, open, fresh, remove, working: turns.some(t => t.status === 'working') }),
    [turns, id, loading, speak, setSpeak, ask, again, open, fresh, remove]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
