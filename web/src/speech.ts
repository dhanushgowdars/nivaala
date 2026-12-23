import { useSyncExternalStore } from 'react';

/* Replies are read by the browser's own voices. Which ones exist depends on the device, and browsers hand over the list late,
 * so an unset voice used to be whichever came first: on Windows that is a male one. Now one is always chosen by name. */
export type Voice = { name: string, lang: string, localService?: boolean };
const KEY = 'nivaala.voice', synth = () => typeof window === 'undefined' ? undefined : window.speechSynthesis;
/** Voices people found pleasant and clear, best first, for Indian English and Hindi. */
const liked: Record<'en' | 'hi', RegExp[]> = {
  en: [/neerja/i, /heera/i, /veena|isha|sangeeta/i, /google.*india|en-in-x-(ena|enc)/i, /google uk english female/i, /zira|aria|jenny|samantha|sonia/i],
  hi: [/swara/i, /kalpana/i, /google.*(hindi|हिन्दी)/i, /lekha|kiyara/i, /neerja/i, /heera/i] };
const code = (v: Voice) => v.lang.replace('_', '-').toLowerCase();
/** The chosen voice where it exists and speaks the language, then a liked one, then any that fits. */
export function pick<V extends Voice>(voices: V[], language: 'en' | 'hi', chosen?: string | null): V | undefined {
  const mine = voices.find(v => v.name === chosen);
  // An English voice cannot read Devanagari, but Genie's Hindi replies are written in Latin letters, so a chosen voice may read both.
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
export const savedVoice = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const saveVoice = (name: string) => { try { if (name) localStorage.setItem(KEY, name); else localStorage.removeItem(KEY); } catch { /* private windows may refuse */ } };
/** The list may still be on its way when the first reply arrives. It gets a moment, then the browser's own choice is used. */
const ready = () => new Promise<SpeechSynthesisVoice[]>(done => {
  const s = synth()!, now = s.getVoices();
  if (now.length || !s.addEventListener) return done(now);
  const end = () => { clearTimeout(timer); s.removeEventListener('voiceschanged', end); done(s.getVoices()); }, timer = setTimeout(end, 1500);
  s.addEventListener('voiceschanged', end);
});
let latest = 0;
export const hush = () => { latest++; synth()?.cancel(); };
export async function speak(text: string, language: 'en' | 'hi', name = savedVoice()) {
  const s = synth();
  if (!s) return;
  hush();
  const mine = latest, voice = pick(await ready(), language, name);
  if (mine !== latest) return;
  const words = new SpeechSynthesisUtterance(text.replace(/₹\s?/g, 'rupees ').slice(0, 600));
  words.lang = voice?.lang ?? (language === 'hi' ? 'hi-IN' : 'en-IN');
  if (voice) words.voice = voice;
  words.rate = .98;
  s.speak(words);
}
