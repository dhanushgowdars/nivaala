import { useSyncExternalStore } from 'react';
import { words } from './markdown.ts';

/* Replies are read by the browser's own voices. Which ones exist depends on the device, and browsers hand over the list late,
 * so an unset voice used to be whichever came first: on Windows that is a male one. Now one is always chosen by name. */
export type Voice = { name: string, lang: string, localService?: boolean };
/** One choice for each language. The first key is from before, when one voice read both. */
const KEYS = { en: 'nivaala.voice', hi: 'nivaala.voice.hi' }, synth = () => typeof window === 'undefined' ? undefined : window.speechSynthesis;
/** Voices people found pleasant and clear, best first, for Indian English and Hindi. */
const liked: Record<'en' | 'hi', RegExp[]> = {
  en: [/neerja/i, /heera/i, /veena|isha|sangeeta/i, /google.*india|en-in-x-(ena|enc)/i, /google uk english female/i, /zira|aria|jenny|samantha|sonia/i],
  hi: [/swara/i, /kalpana/i, /google.*(hindi|हिन्दी)/i, /lekha|kiyara/i, /neerja/i, /heera/i] };
const code = (v: Voice) => v.lang.replace('_', '-').toLowerCase();
/** Whether a voice can read replies in this language. Hinglish is written in Latin letters, so an Indian English voice can read it too. */
export const reads = (v: Voice, language: 'en' | 'hi') => code(v).startsWith(language) || language === 'hi' && code(v) === 'en-in';
/** The chosen voice where it exists and speaks the language, then a liked one, then any that fits. The city never counts. */
export function pick<V extends Voice>(voices: V[], language: 'en' | 'hi', chosen?: string | null): V | undefined {
  const mine = voices.find(v => v.name === chosen && reads(v, language));
  if (mine) return mine;
  const near = voices.filter(v => code(v) === language + '-in'), wide = voices.filter(v => code(v).startsWith(language)), indian = voices.filter(v => code(v) === 'en-in');
  for (const list of language === 'hi' ? [wide, indian] : [near, wide]) for (const like of liked[language]) { const v = list.find(v => like.test(v.name)); if (v) return v; }
  return near[0] ?? indian[0] ?? wide[0];
}
/** Only voices that can read these replies: Indian English, Hindi and other English. */
export const fitting = <V extends Voice>(voices: V[]) => voices.filter(v => /^(en|hi)/.test(code(v))).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
const rank = (v: Voice) => code(v) === 'en-in' ? 0 : code(v).startsWith('hi') ? 1 : 2;

let list: SpeechSynthesisVoice[] = [];
const watch = (tell: () => void) => { const s = synth(); const read = () => { list = s?.getVoices() ?? []; tell(); }; read(); s?.addEventListener?.('voiceschanged', read); return () => s?.removeEventListener?.('voiceschanged', read); };
export const useVoices = () => useSyncExternalStore(watch, () => list);
export const savedVoice = (language: 'en' | 'hi') => { try { return localStorage.getItem(KEYS[language]); } catch { return null; } };
export const saveVoice = (language: 'en' | 'hi', name: string) => { try { if (name) localStorage.setItem(KEYS[language], name); else localStorage.removeItem(KEYS[language]); } catch { /* private windows may refuse */ } };
/** The list may still be on its way when the first reply arrives. It gets a moment, then the browser's own choice is used. */
const ready = () => new Promise<SpeechSynthesisVoice[]>(done => {
  const s = synth()!, now = s.getVoices();
  if (now.length || !s.addEventListener) return done(now);
  const end = () => { clearTimeout(timer); s.removeEventListener('voiceschanged', end); done(s.getVoices()); }, timer = setTimeout(end, 1500);
  s.addEventListener('voiceschanged', end);
});
/** A reply as it is said: amounts with their unit behind them, and no signs that a voice would spell out. */
export const spoken = (text: string) => words(text).replace(/₹\s?(\d+(?:,\d+)*(?:\.\d+)?)/g, '$1 rupees').replace(/(\d)\/5\b/g, '$1 of 5').replace(/(\d+) × /g, '$1 ').replace(/(\d)\s*[–—]\s*(?=\d)/g, '$1 to ').replace(/\s[–—]\s/g, ', ').replace(/[*_#•|~`<>]+/g, ' ').replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').replace(/[ \t]+/g, ' ').trim();
/** Short pieces that end where a sentence or a line ends. Some browsers stop in the middle of a long one. After `most` characters it ends with a whole piece. */
export function pieces(text: string, size = 180, most = 1500) {
  const out: string[] = [];
  let used = 0;
  for (const sentence of spoken(text).split(/(?<=[.!?।])\s+|\n+/)) for (const part of sentence.trim().match(new RegExp(`.{1,${size}}(?=\\s|$)|\\S+`, 'gu')) ?? []) {
    if (used + part.length > most) return out;
    used += part.length;
    out.push(part.trim());
  }
  return out;
}

let latest = 0, ears = false;
/** done: it ended by itself and can be heard again. failed: the browser said nothing at all. */
type Reading = { state: 'idle' | 'playing' | 'paused' | 'done' | 'failed', /** The reply it belongs to. */ id?: string };
let reading: Reading = { state: 'idle' };
/** What is or was read, and the piece it is at. */
let held: { text: string, given: 'en' | 'hi', name?: string | null, id?: string, at: number } | undefined;
const tellers = new Set<() => void>();
const tell = (state: Reading['state']) => { if (reading.state !== state) { reading = { state, id: held?.id }; for (const t of tellers) t(); } };
/** Whether a reply is being read out, waits, or has ended. */
export const useReading = () => useSyncExternalStore(t => { tellers.add(t); return () => tellers.delete(t); }, () => reading);
const quiet = () => { latest++; synth()?.cancel(); };
export const hush = () => { quiet(); held = undefined; tell('idle'); };
/** The pause of the browser itself does nothing on some phones and never comes back on others. So the voice is stopped, and goes on at the start of the piece it was in. */
export const pause = () => { if (reading.state === 'playing') { quiet(); tell('paused'); } };
export const resume = () => { if (held && reading.state === 'paused') void from(held.at); };
export const again = () => { if (held) void from(0); };
/** While the microphone listens nothing is read out, or Genie would hear itself. */
export const listening = (on: boolean) => { ears = on; if (on) hush(); };
export async function speak(text: string, given: 'en' | 'hi', name?: string | null, id?: string) {
  if (!synth()) return;
  hush();
  held = { text, given, name, id, at: 0 };
  await from(0);
}
async function from(start: number) {
  const s = synth(), now = held;
  if (!s || !now) return;
  quiet();
  if (ears) return tell('idle');
  const { text, given, name } = now;
  // Words in the Hindi script need a voice that knows it, whatever the reply was marked as.
  const language = /\p{Script=Devanagari}/u.test(text) ? 'hi' : given;
  const mine = latest, all = await ready(), chosen = pick(all, language, name === undefined ? savedVoice(language) : name), parts = pieces(text);
  if (mine !== latest || !parts.length) return;
  tell('playing');
  let heardAny = false;
  // An error ends it as well, for example when a browser refuses to speak before the first press.
  const over = (failed = false) => { if (mine === latest) tell(failed && !heardAny ? 'failed' : 'done'); };
  // A voice of an online service, or one that was removed, may fail. The rest is then read once by a voice of this device.
  const say = (first: number, by?: SpeechSynthesisVoice, spare = true) => parts.slice(first).forEach((part, i, rest) => {
    const words = new SpeechSynthesisUtterance(part);
    words.lang = by?.lang ?? (language === 'hi' ? 'hi-IN' : 'en-IN');
    if (by) words.voice = by;
    words.rate = .98;
    words.onstart = () => { if (mine === latest) { heardAny = true; now.at = first + i; } };
    words.onend = () => { if (mine !== latest) return; heardAny = true; now.at = first + i + 1; if (i === rest.length - 1) over(); };
    words.onerror = e => {
      if (mine !== latest) return;
      if (!spare || !by || !/^(?:network|voice-unavailable|language-unavailable|synthesis-failed|synthesis-unavailable)$/.test(e.error)) return over(!/^(?:interrupted|canceled)$/.test(e.error));
      spare = false;
      // The pieces behind it are taken back first. Their own errors come with a used-up spare and an old number, so they end nothing.
      for (const w of queue) w.onerror = w.onend = w.onstart = null;
      s.cancel();
      queue.length = 0;
      say(first + i, pick(all.filter(v => v !== by && v.localService !== false), language), false);
    };
    queue.push(words);
    s.speak(words);
  });
  const queue: SpeechSynthesisUtterance[] = [];
  say(Math.min(start, parts.length - 1), chosen);
}

type Results = ArrayLike<ArrayLike<{ transcript: string, confidence?: number }> & { isFinal: boolean }>;
/** What the browser has understood so far. `sure` only when every part is final and none was given a low confidence. Many browsers
 * give none, which is 0 and says nothing. */
export function heard(results: Results) {
  let words = '', sure = results.length > 0;
  for (const r of Array.from(results)) {
    const said = r[0]?.transcript.trim().replace(/\s+/g, ' ') ?? '';
    if (!r.isFinal || (r[0]?.confidence ?? 0) > 0 && r[0]!.confidence! < .6) sure = false;
    if (!said) continue;
    // Some phones repeat everything so far in each result.
    words = `${said} `.toLowerCase().startsWith(`${words} `.toLowerCase()) ? said : `${words} ${said}`.trim();
  }
  return { words, sure: sure && !!words };
}
/** Genie reads English and Hindi in Latin letters. Some devices write Hindi in its own script. */
export const otherScript = (words: string) => /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(words);
