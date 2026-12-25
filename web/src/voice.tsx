import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LONGEST } from './genie.tsx';
import { heard, listening, otherScript } from './speech.ts';
import { GenieMark, Icon, useUi } from './ui.tsx';

type Recognition = { lang: string, interimResults: boolean, continuous: boolean, start(): void, stop(): void, abort(): void,
  onstart: (() => void) | null, onspeechstart: (() => void) | null, onspeechend: (() => void) | null, onresult: ((e: { results: Parameters<typeof heard>[0] }) => void) | null, onerror: ((e: { error: string }) => void) | null, onend: (() => void) | null };
const Listener = (window as unknown as Record<string, new () => Recognition>).SpeechRecognition ?? (window as unknown as Record<string, new () => Recognition>).webkitSpeechRecognition;
/** Speech is turned into text by the browser. Where it cannot, the button is not shown. */
export const canListen = !!Listener;

const blocked = 'The microphone is blocked. Allow it in your browser’s settings for this site, or type instead.';
const problems: Record<string, string> = { 'not-allowed': blocked, 'service-not-allowed': blocked, 'no-speech': 'Nothing was heard. Speak again, or type instead.',
  network: 'Your browser’s speech service cannot be reached. Type instead.', 'audio-capture': 'No microphone was found. Type instead.', 'language-not-supported': 'This browser cannot understand Indian English. Type instead.' };
/** The microphone is never open longer than this, and the browser gets this long to finish the last words. */
const longest = 30_000, patience = 6000;
/** Bars that follow the microphone's real loudness. Phones give the microphone to one listener at a time, and speech recognition
 * needs it there, so on phones, or when it is not allowed, there are no bars rather than pretend ones. */
function Level() {
  const root = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (/Android|iPhone|iPad/.test(navigator.userAgent) || !navigator.mediaDevices || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let over = false, frame = 0, stream: MediaStream | undefined, sound: AudioContext | undefined;
    void navigator.mediaDevices.getUserMedia({ audio: true }).then(s => {
      stream = s;
      if (over) return s.getTracks().forEach(t => t.stop());
      sound = new AudioContext();
      const meter = sound.createAnalyser();
      meter.fftSize = 64;
      sound.createMediaStreamSource(s).connect(meter);
      const levels = new Uint8Array(meter.frequencyBinCount), bars = root.current!.children;
      const draw = () => {
        meter.getByteFrequencyData(levels);
        for (let i = 0; i < bars.length; i++) (bars[i] as HTMLElement).style.transform = `scaleY(${Math.max(.06, levels[i + 1]! / 255)})`;
        frame = requestAnimationFrame(draw);
      };
      setLive(true);
      draw();
    }).catch(() => { /* speech still works without the bars */ });
    return () => { over = true; cancelAnimationFrame(frame); stream?.getTracks().forEach(t => t.stop()); void sound?.close(); };
  }, []);
  return <div className={'wave' + (live ? ' live' : '')} ref={root} aria-hidden="true">{Array.from({ length: 15 }, (_, i) => <i key={i} />)}</div>;
}

/** Words are only sent after the person has read them, and speaking alone never places an order. */
export function VoiceDialog({ waiting, onSend, onEdit }: { /** An order waits for a yes. */ waiting: boolean, onSend: (words: string, unsure: boolean) => void, onEdit: (words: string) => void }) {
  const ui = useUi();
  const [words, setWords] = useState('');
  const [state, setState] = useState<'starting' | 'listening' | 'working' | 'done'>('starting');
  const [hearing, setHearing] = useState(false);
  const [sure, setSure] = useState(false);
  const [edited, setEdited] = useState(false);
  const [problem, setProblem] = useState('');
  const [round, setRound] = useState(0);
  const box = useRef<HTMLDialogElement>(null), title = useRef<HTMLHeadingElement>(null), stop = useRef(() => {}), leave = useRef(() => {});
  useLayoutEffect(() => { const d = box.current!; d.showModal(); return () => d.close(); }, []);
  useEffect(() => {
    listening(true);
    const listener = new Listener!();
    let last = { words: '', sure: false }, wrong = '', cut = false, over = false, timer = 0;
    // Called once, by the browser's own end or by ours. What arrives later belongs to nobody.
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      listening(false);
      setHearing(false);
      setWords(last.words);
      setSure(last.sure && !cut && !wrong);
      setProblem(wrong || (last.words ? '' : problems['no-speech']!));
      setState('done');
    };
    const drop = () => { cut = true; try { listener.abort(); } catch { /* already over */ } end(); };
    const finish = () => { if (over) return; setState('working'); clearTimeout(timer); timer = window.setTimeout(drop, patience); try { listener.stop(); } catch { drop(); } };
    const hidden = () => { if (document.hidden) drop(); };
    listener.lang = 'en-IN';
    listener.interimResults = true;
    listener.continuous = false;
    listener.onstart = () => { if (over) return; setState('listening'); timer = window.setTimeout(finish, longest); };
    listener.onresult = e => { if (over) return; last = heard(e.results); setWords(last.words); setState(s => s === 'starting' ? 'listening' : s); };
    listener.onerror = e => { if (e.error !== 'aborted') wrong = problems[e.error] ?? 'That did not work. Type instead.'; else cut = true; };
    listener.onspeechstart = () => { if (!over) setHearing(true); };
    listener.onspeechend = () => { if (!over) { setHearing(false); finish(); } };
    listener.onend = end;
    stop.current = finish;
    leave.current = () => { over = true; clearTimeout(timer); listening(false); try { listener.abort(); } catch { /* already over */ } };
    setWords(''); setProblem(''); setSure(false); setEdited(false); setState('starting');
    document.addEventListener('visibilitychange', hidden);
    try { listener.start(); } catch { wrong = 'That did not work. Type instead.'; end(); }
    return () => { document.removeEventListener('visibilitychange', hidden); leave.current(); };
  }, [round]);
  // The button that was pressed is gone now. The heading takes the focus, so that a second press cannot send anything.
  useEffect(() => { if (state === 'done') title.current?.focus(); }, [state]);
  // The dialog stays on the page for a moment while it leaves, and the microphone must not.
  const close = () => { leave.current(); ui.close(); };
  const text = words.trim(), unsure = !sure && !edited, script = otherScript(text), over = text.length - LONGEST;
  const hint = state !== 'done' || !text ? '' : script ? 'Genie reads Hindi only in English letters, like “kuch meetha”. Change the words, or speak again.' : over > 0 ? `Too long. Genie reads up to ${LONGEST} characters at once.`
    : unsure ? 'This may be incomplete or misheard. Check it before you send it. Genie does not take it as a yes.' : waiting ? 'An order is waiting for your answer. A clear yes approves it.' : '';
  return <dialog ref={box} className="voice" aria-label="Speak to Genie" onCancel={e => { e.preventDefault(); close(); }}><div className="vo">
    <button className="x" onClick={close} aria-label="Close"><Icon name="x" /></button><GenieMark size={64} busy={hearing} />
    <h2 ref={title} tabIndex={-1} aria-live="polite">{state === 'starting' ? 'Starting the microphone' : state === 'working' ? 'Working out the words' : state === 'listening' ? hearing ? 'Hearing you' : 'Listening' : text || edited ? 'Is this right?' : 'Ready when you are'}</h2>
    {state === 'done' && (words || edited) ? <><textarea id="heard" aria-label="What was heard" aria-describedby="vhint" rows={2} autoComplete="off" value={words} onChange={e => { setWords(e.target.value); setEdited(true); }} /><p className="sr" role="status">{!edited && `Heard: ${words}`}</p></>
      : <p id="heard" className={words ? '' : 'hint'} role={problem ? 'alert' : undefined}>{words || problem || (state === 'starting' ? 'Your browser may ask for the microphone. Allow it to speak' : state === 'listening' ? 'Say a dish, a taste, a price or a time' : '')}</p>}
    <p id="vhint" className="vh">{problem && words ? `${problem} ` : ''}{hint}</p>
    {state === 'done' ? <div className="two">
      {(words || edited) && <button className="btn go" disabled={!text || script || over > 0} onClick={() => { close(); onSend(text, unsure); }}>Send to Genie</button>}
      <button className="btn line" onClick={() => setRound(round + 1)}>Speak again</button><button className="btn line" onClick={() => { close(); onEdit(text); }}>Type instead</button></div>
      : <>{state === 'listening' && <Level key={round} />}{state !== 'working' && <button className="btn line" onClick={() => state === 'listening' ? stop.current() : close()}>{state === 'listening' ? 'Stop' : 'Cancel'}</button>}</>}
    <p className="vn">Your browser turns speech into text and may use its maker’s service. Speaking alone never places an order.</p></div></dialog>;
}
