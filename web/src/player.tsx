import { again, hush, pause, resume, speak, useReading } from './speech.ts';
import { Icon } from './ui.tsx';

/** What is being read out, with everything that can be done about it. Pausing keeps the sentence it stopped in and starts there again. */
export function Player() {
  const { state } = useReading();
  if (state === 'idle') return null;
  return <div className="player" role="group" aria-label="Reading aloud"><Icon name="sound" size={18} /><b role="status">{state === 'playing' ? 'Reading aloud' : state === 'paused' ? 'Paused' : state === 'failed' ? 'This browser did not read it. Choose another voice in your profile.' : 'Read to the end'}</b>
    {state === 'playing' && <button type="button" onClick={pause}><Icon name="pause" size={18} />Pause</button>}
    {state === 'paused' && <button type="button" onClick={resume}><Icon name="play" size={18} />Resume</button>}
    {state !== 'failed' && <button type="button" onClick={again}><Icon name="repeat" size={18} />{state === 'done' ? 'Read again' : 'Start again'}</button>}
    <button type="button" aria-label={state === 'playing' || state === 'paused' ? 'Stop reading aloud' : 'Close'} onClick={hush}><Icon name={state === 'playing' || state === 'paused' ? 'stop' : 'x'} size={18} />{(state === 'playing' || state === 'paused') && 'Stop'}</button></div>;
}
/** Reads one reply, also an earlier one and also when replies are not read by themselves. */
export const Listen = ({ text, language }: { text: string, language: 'en' | 'hi' }) => 'speechSynthesis' in window && text ? <button type="button" className="tool listen" onClick={() => void speak(text, language)}><Icon name="sound" size={18} />Listen</button> : null;
