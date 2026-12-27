import { useEffect, useRef, useState } from 'react';
import { again, hush, pause, resume, speak, useReading } from './speech.ts';
import { Icon } from './ui.tsx';

const says = { idle: '', playing: 'Reading aloud', paused: 'Paused', done: 'Read to the end', failed: 'This browser did not read it. Choose another voice in your profile.' };
const Do = ({ name, icon, on }: { name: string, icon: 'pause' | 'play' | 'repeat' | 'stop' | 'x' | 'sound', on: () => void }) => <button type="button" className="vb" aria-label={name} title={name} onClick={on}><Icon name={icon} size={19} /></button>;
/** What can be done with a reading. Pausing keeps the sentence it stopped in and starts there again. */
function Controls() {
  const { state } = useReading(), on = state === 'playing' || state === 'paused';
  return <>{state === 'playing' && <Do name="Pause" icon="pause" on={pause} />}{state === 'paused' && <Do name="Resume" icon="play" on={resume} />}
    {state !== 'failed' && <Do name={state === 'done' ? 'Read again' : 'Start again'} icon="repeat" on={again} />}<Do name={on ? 'Stop reading aloud' : 'Close'} icon={on ? 'stop' : 'x'} on={hush} /></>;
}
/** Beside every reply, at its beginning: one button, and while this reply is read, what can be done with that (9B.2). */
export function Voice({ id, text, language }: { id: string, text: string, language: 'en' | 'hi' }) {
  const { state, id: of } = useReading(), box = useRef<HTMLDivElement>(null), pressed = useRef(false), mine = of === id && state !== 'idle';
  // The button that was pressed is gone then. Its place in the page is taken by the next one.
  useEffect(() => { if (pressed.current && document.activeElement === document.body) box.current?.querySelector('button')?.focus({ preventScroll: true }); }, [mine, state]);
  if (!('speechSynthesis' in window) || !text) return null;
  return <div className={'voice' + (mine ? ' on' : '')} ref={box} data-voice={id} role={mine ? 'group' : undefined} aria-label={mine ? 'Reading aloud' : undefined} onClick={() => { pressed.current = true; }}>
    {mine ? <><b role="status">{says[state]}</b><Controls /></> : <button type="button" className="vb" title="Listen to this reply" onClick={() => void speak(text, language, undefined, id)}><Icon name="sound" size={19} /><span>Listen</span></button>}</div>;
}
/** The same controls beside the message box, only while the reply that is read has its own out of sight. */
export function Away() {
  const { state, id } = useReading(), [away, setAway] = useState(false);
  useEffect(() => {
    const el = id && state !== 'idle' ? document.querySelector(`[data-voice="${id}"]`) : null;
    if (!el) return setAway(false);
    const look = new IntersectionObserver(([e]) => setAway(!e!.isIntersecting), { rootMargin: '-80px 0px -100px 0px' });
    look.observe(el);
    return () => look.disconnect();
  }, [id, state]);
  return away && (state === 'playing' || state === 'paused') ? <div className="voice on away" role="group" aria-label="Controls of the voice"><b>{says[state]}</b><Controls /></div> : null;
}
