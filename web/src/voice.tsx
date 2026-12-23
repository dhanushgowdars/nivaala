import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, useUi } from './ui.tsx';

type Recognition = { lang: string, interimResults: boolean, continuous: boolean, start(): void, abort(): void,
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null, onerror: ((e: { error: string }) => void) | null, onend: (() => void) | null };
const Listener = (window as unknown as Record<string, new () => Recognition>).SpeechRecognition ?? (window as unknown as Record<string, new () => Recognition>).webkitSpeechRecognition;
/** Speech is turned into text by the browser. Where it cannot, the button is not shown. */
export const canListen = !!Listener;

const problems: Record<string, string> = { 'not-allowed': 'The microphone is blocked. Allow it in your browser, or type instead.', 'no-speech': 'Nothing was heard. Try again.',
  network: 'Your browser’s speech service cannot be reached. Type instead.', 'audio-capture': 'No microphone was found.' };
/** Words are only sent after the person has read them, and speaking alone never places an order. */
export function VoiceDialog({ onSend, onEdit }: { onSend: (words: string) => void, onEdit: (words: string) => void }) {
  const ui = useUi();
  const [words, setWords] = useState('');
  const [state, setState] = useState<'listening' | 'done'>('listening');
  const [problem, setProblem] = useState('');
  const [round, setRound] = useState(0);
  const box = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => { const d = box.current!; d.showModal(); return () => d.close(); }, []);
  useEffect(() => {
    const listener = new Listener!();
    listener.lang = 'en-IN';
    listener.interimResults = true;
    listener.continuous = false;
    listener.onresult = e => setWords(Array.from(e.results, r => r[0]!.transcript).join(' ').trim());
    listener.onerror = e => { if (e.error !== 'aborted') setProblem(problems[e.error] ?? 'That did not work. Type instead.'); };
    listener.onend = () => setState('done');
    setWords(''); setProblem(''); setState('listening');
    try { listener.start(); } catch { setState('done'); }
    return () => { listener.onend = null; listener.abort(); };
  }, [round]);
  return <dialog ref={box} className="voice" aria-label="Speak to Genie" onCancel={e => { e.preventDefault(); ui.close(); }}><div className="vo">
    <button className="x" onClick={ui.close} aria-label="Close"><Icon name="x" /></button><h2>{state === 'listening' ? 'Listening' : words ? 'Is this right?' : 'Ready when you are'}</h2>
    <p id="heard" aria-live="polite">{words || problem}</p>
    {state === 'listening' ? <div className="wave" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</div> : <div className="two">
      {words && <><button className="btn go" onClick={() => { ui.close(); onSend(words); }}>Send to Genie</button><button className="btn line" onClick={() => { ui.close(); onEdit(words); }}>Edit the words</button></>}
      <button className="btn line" onClick={() => setRound(round + 1)}>Speak again</button></div>}
    <p className="vn">Your browser turns speech into text and may use its maker’s service. Speaking never places an order.</p></div></dialog>;
}
