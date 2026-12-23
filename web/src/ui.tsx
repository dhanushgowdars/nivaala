import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { slug } from './words.ts';

const paths = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>,
  send: <path d="M12 19V5M6 11l6-6 6 6" />, plus: <path d="M12 5v14M5 12h14" />, minus: <path d="M5 12h14" />,
  x: <path d="m6 6 12 12M18 6 6 18" />, check: <path d="m5 12.5 4.500 4.500L19 7.500" />,
  pin: <><path d="M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21Z" /><circle cx="12" cy="9.500" r="2.300" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.500 20.500c1-4 4-5.500 7.500-5.500s6.500 1.500 7.500 5.500" /></>,
  bag: <><path d="M5 8h14l-1 12.500H6L5 8Z" /><path d="M9 10.500V7a3 3 0 0 1 6 0v3.500" /></>,
  home: <path d="M4 11 12 4l8 7v9h-5.500v-5.500h-5V20H4v-9Z" />,
  grid: <><rect x="4" y="4" width="6.500" height="6.500" rx="1.500" /><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500" /><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500" /><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500" /></>,
  list: <><path d="M6 3.500h12v17l-3-2-3 2-3-2-3 2v-17Z" /><path d="M9.500 8.500h5M9.500 12.500h5" /></>,
  chat: <path d="M4 5h16v11H10l-5 4v-4H4V5Z" />, down: <path d="m6 9.500 6 6 6-6" />, left: <path d="m14.500 6-6 6 6 6" />,
  trash: <path d="M5 7h14M10 7V4.500h4V7M7 7l.8 13h8.400L17 7" />, clock: <><circle cx="12" cy="12" r="8.500" /><path d="M12 7v5.300l3.300 2" /></>,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />, sound: <path d="M5 9.500v5h3.500L13 18.500v-13L8.500 9.500H5ZM16.500 9a4.500 4.500 0 0 1 0 6" />,
  star: <path d="m12 4 2.400 5.200 5.600.7-4.100 3.900 1 5.700L12 16.700 7.100 19.500l1-5.700L4 9.900l5.600-.7L12 4Z" fill="currentColor" />
};
export const Icon = ({ name, size = 22 }: { name: keyof typeof paths, size?: number }) =>
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;

export const Logo = () => <svg width="34" height="38" viewBox="0 0 34 38" aria-hidden="true">
  <path d="M2 37V15.500C2 12 3.700 10.300 6.300 9.700 6.500 7 8.500 5.200 11.500 5 12.500 3 14.500 2.200 17 1c2.500 1.200 4.500 2 5.500 4 3 .2 5 2 5.200 4.700 2.600.6 4.300 2.300 4.300 5.800V37Z" fill="currentColor" />
  <path className="bite" d="M17 15a8.500 8.500 0 1 0 8.300 10.300 4 4 0 0 1-4.600-4.300A4 4 0 0 1 17 15Z" /></svg>;

/** The Indian convention: a green dot for vegetarian, a brown triangle for meat or fish. Egg is spelled out. */
export function DietMark({ type }: { type: 'veg' | 'egg' | 'nonveg' }) {
  if (type === 'egg') return <span className="dm egg">Egg</span>;
  const veg = type === 'veg', color = veg ? '#0a7a3b' : '#8a3b12';
  return <svg className="dm" width="16" height="16" viewBox="0 0 16 16" role="img" aria-label={veg ? 'Vegetarian' : 'Contains meat or fish'}>
    <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke={color} strokeWidth="1.7" />
    {veg ? <circle cx="8" cy="8" r="3.6" fill={color} /> : <path d="M8 4 12 11.500H4Z" fill={color} />}</svg>;
}
export const Rating = ({ of, what = 'Rated' }: { of?: number, what?: string }) => of === undefined ? null :
  <span className="rate"><Icon name="star" size={15} /><span className="sr">{what} </span>{of.toFixed(1)}</span>;
export const Heat = ({ level }: { level: number }) => <span className="heat" role="img" aria-label={`Spice ${level} of 5`}>{[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= level ? 'on' : ''} />)}</span>;

const missing = new Set<string>();
/** A photo of the food by name. It shows the dish in general, which the footer says. */
export function Photo({ name, sizes = '280px', eager, alt = '' }: { name: string, sizes?: string, eager?: boolean, alt?: string }) {
  const file = slug(name);
  const [none, setNone] = useState(missing.has(file));
  useEffect(() => setNone(missing.has(file)), [file]);
  if (none) return <span className="nophoto" aria-hidden="true">{name.slice(0, 1)}</span>;
  return <img src={`/food/${file}-480.webp`} srcSet={`/food/${file}-480.webp 480w, /food/${file}-960.webp 960w`} sizes={sizes} width="960" height="720"
    alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => { missing.add(file); setNone(true); }} />;
}

/** The page's name, for the tab and for screen readers after a move to another page. */
export function useTitle(title: string) { useEffect(() => { document.title = title === 'Nivaala' ? title : `${title} | Nivaala`; }, [title]); }

export function Dialog({ title, onClose, children, side }: { title: string, onClose: () => void, children: ReactNode, side?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  // A layout effect, so the dialog closes while it is still on the page and focus returns to the button that opened it.
  useLayoutEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className={side ? 'side' : 'box'} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}
    onClick={e => { if (e.target === ref.current) onClose(); }}>
    <header className="dh"><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Close"><Icon name="x" /></button></header>
    <div className="db">{children}</div></dialog>;
}

type Note = { text: string, undo?: () => void };
type Ui = { say(text: string, undo?: () => void): void, show(dialog: ReactNode): void, close(): void };
const UiContext = createContext<Ui>(null!);
export const useUi = () => useContext(UiContext);
export function UiProvider({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<Note | null>(null);
  const [dialog, show] = useState<ReactNode>(null);
  const timer = useRef(0);
  const say = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current);
    setNote({ text, undo });
    timer.current = window.setTimeout(() => setNote(null), undo ? 7000 : 5000);
  }, []);
  const close = useCallback(() => show(null), []);
  const [ui] = useState<Ui>(() => ({ say, show, close }));
  const box = useRef<HTMLDivElement>(null);
  // Shown in the top layer, so a message is still visible over an open dialog.
  useEffect(() => { box.current!.hidePopover(); if (note) box.current!.showPopover(); }, [note]);
  const toast = <div id="toast" ref={box} popover="manual" role="status" aria-live="polite">{note && <><span>{note.text}</span>
    {note.undo && <button onClick={() => { setNote(null); note.undo!(); }}>Undo</button>}</>}</div>;
  return <UiContext.Provider value={ui}>{children}{dialog}{toast}</UiContext.Provider>;
}

export const Loading = ({ what = 'Loading' }: { what?: string }) => <p className="loading" role="status"><i aria-hidden="true" />{what}</p>;
export const Failed = ({ retry, children }: { retry: () => void, children?: ReactNode }) => <div className="none" role="alert"><h2>We could not reach the kitchen list</h2>
  <p className="soft">{children ?? 'Check your connection and try again. Nothing in your order has changed.'}</p><button className="btn line" onClick={retry}>Try again</button></div>;
