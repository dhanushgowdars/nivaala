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
/** "1. Masala Dosa" is a place in a list and no sentence that ends after the number. An only entry needs no number. */
const numbered = (text: string) => { const many = (text.match(/^\d{1,2}\. /gm) ?? []).length > 1; return text.replace(/^(\d{1,2})\. /gm, many ? '$1: ' : ''); };
/** A reply as it is said: amounts with their unit behind them, and no signs that a voice would spell out. */
export const spoken = (text: string) => numbered(words(text)).replace(/~\s*(?=₹?\d)/g, 'about ').replace(/(\d)[–—](?=[₹\d])|(\d) [–—] (?=\d)/g, '$1$2 to ').replace(/₹\s?(\d+(?:,\d+)*(?:\.\d+)?)/g, '$1 rupees').replace(/(\d)\/5\b/g, '$1 of 5').replace(/(\d+) × /g, '$1 ').replace(/\s[–—]\s/g, ', ').replace(/[*_#•|~`<>]+/g, ' ').replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').replace(/[ \t]+/g, ' ').trim();
/** What is handed to the voice at a time. Lines and sentences are put together up to `size`, so an introduction is always in one breath with the first
 * thing it introduces, and no voice falls silent after a heading. Some browsers stop in the middle of a long piece. Past `most` characters it ends with
 * a whole sentence, and the question at the end is still asked. */
export function pieces(text: string, size = 180, most = 1500) {
  const all: string[] = [], out: string[] = [];
  for (const line of spoken(text).split(/\n+/)) for (const sentence of line.trim().split(/(?<=[.!?।])\s+/)) {
    const parts = sentence.match(new RegExp(`.{1,${size}}(?=\\s|$)|\\S+`, 'gu')) ?? [];
    parts.forEach((part, i) => { const t = part.trim(); if (t) all.push(i === parts.length - 1 && !/[.!?।:,;]$/.test(t) ? t + '.' : t); });
  }
  let used = 0, kept = all;
  const over = all.findIndex(s => (used += s.length + 1) > most);
  if (over > 0) { const ask = /\?$/.test(all.at(-1)!) ? all.at(-1)! : ''; kept = all.slice(0, over); while (ask && kept.length > 1 && kept.join(' ').length + ask.length + 1 > most) kept.pop(); if (ask) kept.push(ask); }
  for (const s of kept) { const before = out.at(-1); if (before !== undefined && before.length + s.length + 1 <= size) out[out.length - 1] = `${before} ${s}`; else out.push(s); }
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
  let heardAny = false, by = chosen, spare = true, watch: ReturnType<typeof setInterval> | undefined;
  const mineStill = () => mine === latest;
  const over = (failed = false) => { clearInterval(watch); if (mineStill()) tell(failed && !heardAny ? 'failed' : 'done'); };
  // One piece is handed over at a time. A browser that loses a queue, or never says that a piece has ended, then cannot leave the rest unread.
  const say = (at: number) => {
    clearInterval(watch);
    if (!mineStill()) return;
    if (at >= parts.length) return over();
    now.at = at;
    let settled = false, begun = 0, silent = 0;
    const next = (to: number) => { if (settled || !mineStill()) return; settled = true; clearInterval(watch); now.at = to; say(to); };
    const words = current = new SpeechSynthesisUtterance(parts[at]!);
    words.lang = by?.lang ?? (language === 'hi' ? 'hi-IN' : 'en-IN');
    if (by) words.voice = by;
    words.rate = .98;
    words.onstart = () => { if (mineStill()) { heardAny = true; begun = Date.now(); } };
    words.onend = () => { heardAny = true; next(at + 1); };
    // An error ends it, for example when a browser refuses to speak before the first press. A voice of an online service, or one that was removed,
    // may fail. This piece and the rest are then read by a voice of this device, once.
    words.onerror = e => {
      if (settled || !mineStill()) return;
      if (spare && by && /^(?:network|voice-unavailable|language-unavailable|synthesis-failed|synthesis-unavailable)$/.test(e.error)) { spare = false; by = pick(all.filter(v => v !== by && v.localService !== false), language); return next(at); }
      settled = true;
      over(!/^(?:interrupted|canceled)$/.test(e.error));
    };
    s.speak(words);
    // It began, the browser is silent, and no end was announced: the next piece is due.
    watch = setInterval(() => { if (!mineStill() || current !== words) return clearInterval(watch); silent = begun && Date.now() - begun > 1000 && !s.speaking && !s.pending ? silent + 1 : 0; if (silent > 2) next(at + 1); }, 500);
  };
  say(Math.min(start, parts.length - 1));
}
/** The browser may drop a piece nothing points at any more, and its end is then never heard of. */
let current: SpeechSynthesisUtterance | undefined;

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
