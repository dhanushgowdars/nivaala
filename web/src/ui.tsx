import { createContext, Fragment, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { tones } from './tones.ts';
import { slug } from './words.ts';

const paths = {
  people: <><circle cx="9" cy="8.500" r="3.500" /><path d="M2.500 19.500c.8-3.400 3.300-5 6.500-5s5.700 1.600 6.500 5M15.500 5.300a3.500 3.500 0 0 1 0 6.400M18 15c1.900.7 3.100 2.200 3.500 4.500" /></>,
  plan: <><rect x="4" y="5" width="16" height="15" rx="2.500" /><path d="M4 9.500h16M8.500 3v4M15.500 3v4M8 14.500l2.500 2.500 5-5" /></>, compare: <path d="M8 4v16M8 20l-3.500-3.500M8 20l3.500-3.500M16 20V4M16 4l-3.500 3.500M16 4l3.500 3.500" />,
  right: <path d="m9 5 7 7-7 7" />, play: <path d="M8 5.500v13l10.500-6.500L8 5.500Z" />, pause: <path d="M8.500 5.500v13M15.500 5.500v13" />, stop: <rect x="6.500" y="6.500" width="11" height="11" rx="1.500" />,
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
  dots: <><circle cx="12" cy="5.500" r="1.200" fill="currentColor" /><circle cx="12" cy="12" r="1.200" fill="currentColor" /><circle cx="12" cy="18.500" r="1.200" fill="currentColor" /></>,
  trash: <path d="M5 7h14M10 7V4.500h4V7M7 7l.8 13h8.400L17 7" />, clock: <><circle cx="12" cy="12" r="8.500" /><path d="M12 7v5.300l3.300 2" /></>,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />, sound: <path d="M5 9.500v5h3.500L13 18.500v-13L8.500 9.500H5ZM16.500 9a4.500 4.500 0 0 1 0 6" />,
  rupee: <path d="M7 5h10M7 9.500h10M7 5h3.500a4.500 4.500 0 0 1 0 9H7l7 6" />, history: <><path d="M4.300 13.500a8 8 0 1 0 1.900-7L4 8.700M4 4.200v4.500h4.500" /><path d="M12 8v4.300l2.800 1.700" /></>,
  eye: <><path d="M3 12s3.200-6 9-6 9 6 9 6-3.200 6-9 6-9-6-9-6Z" /><circle cx="12" cy="12" r="2.600" /></>, hide: <><path d="M3 12s3.200-6 9-6 9 6 9 6-3.200 6-9 6-9-6-9-6Z" /><path d="m5 4 14 16" /></>,
  pot: <path d="M5 10.500h14v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-6ZM3 10.500h18M9.500 7.500c0-1.500 1-1.500 1-3M14 7.500c0-1.500 1-1.500 1-3" />,
  rain: <path d="M7 14.500a4 4 0 0 1 .3-8 5 5 0 0 1 9.500 1.300A3.400 3.400 0 0 1 17 14.500zM8.500 17.500l-1 3M12.500 17.500l-1 3M16.500 17.500l-1 3" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400" /></>,
  cloud: <path d="M7 18a4.500 4.500 0 0 1 .3-9 5.500 5.500 0 0 1 10.400 1.500A3.800 3.800 0 0 1 17.500 18z" />,
  scooter: <><circle cx="6.500" cy="17.500" r="2.500" /><circle cx="18" cy="17.500" r="2.500" /><path d="M9 17.500h6c0-3 .8-5 2.300-5.800L15.500 5.500H13M4 13.500c.8-1.700 2.600-2.500 5-2.500v6.500" /></>,
  store: <path d="M5 11.500v8h14v-8M3.500 9l2-4.500h13l2 4.500c0 1.600-1.200 2.700-2.800 2.700S15 10.600 15 9c0 1.600-1.300 2.700-3 2.700S9 10.600 9 9c0 1.600-1.200 2.700-2.700 2.700S3.500 10.600 3.500 9Z" />,
  repeat: <path d="M5 11.500a7 7 0 0 1 12-4.400l2.500 2.400M19.500 4.500v5h-5M19 12.500a7 7 0 0 1-12 4.400l-2.500-2.400M4.500 19.500v-5h5" />,
  alert: <><circle cx="12" cy="12" r="8.500" /><path d="M12 7.500v5.500M12 16.300v.2" /></>, mute: <path d="M5 9.500v5h3.500L13 18.500v-13L8.500 9.500H5ZM16.500 9.500l4 5M20.500 9.500l-4 5" />,
  chilli: <path d="M17 3.500c-.4 1.500 0 2.200.8 3 1.900 2 1.900 6.700-1.300 10-3 3.100-8 4.300-13 3.400 4.400-.9 7-3.200 8.400-6.700 1-2.700.9-5.500 3-6.800.6-1.300.6-2.200 1.200-3.200" />,
  edit: <path d="M5 19h3.500L18.500 9 15 5.500 5 15.500V19ZM13 7.500 16.500 11" />, info: <><circle cx="12" cy="12" r="8.500" /><path d="M12 11v5.500M12 7.700v.2" /></>,
  shield: <><path d="M12 3.500 5 6v5.500c0 4.300 2.900 7.400 7 9 4.100-1.600 7-4.700 7-9V6l-7-2.500Z" /><path d="m9 12 2.200 2.200L15.200 10" /></>,
  star: <path d="m12 4 2.400 5.200 5.600.7-4.100 3.900 1 5.700L12 16.700 7.100 19.500l1-5.700L4 9.900l5.600-.7L12 4Z" fill="currentColor" />
};
export type IconName = keyof typeof paths;
export const Icon = ({ name, size = 22 }: { name: keyof typeof paths, size?: number }) =>
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;

export const Logo = () => <svg width="34" height="38" viewBox="0 0 34 38" aria-hidden="true">
  <path d="M2 37V15.500C2 12 3.700 10.300 6.300 9.700 6.500 7 8.500 5.200 11.500 5 12.500 3 14.500 2.200 17 1c2.500 1.200 4.500 2 5.500 4 3 .2 5 2 5.200 4.700 2.600.6 4.300 2.300 4.300 5.800V37Z" fill="currentColor" />
  <path className="bite" d="M17 15a8.500 8.500 0 1 0 8.300 10.300 4 4 0 0 1-4.600-4.300A4 4 0 0 1 17 15Z" /></svg>;

/** Genie's mark: the arch of the logo with a bowl, and steam that moves only while Genie is working. */
export const GenieMark = ({ busy, size = 34 }: { busy?: boolean, size?: number }) => <svg className={'gm' + (busy ? ' busy' : '')} width={size} height={size * 38 / 34} viewBox="0 0 34 38" aria-hidden="true">
  <path d="M2 37V15.500C2 12 3.700 10.300 6.300 9.700 6.500 7 8.500 5.200 11.500 5 12.500 3 14.500 2.200 17 1c2.500 1.200 4.500 2 5.500 4 3 .2 5 2 5.200 4.700 2.600.6 4.300 2.300 4.300 5.800V37Z" fill="currentColor" />
  <path d="M8.500 25.500h17a8.500 6.500 0 0 1-17 0Z" fill="#fff" /><path className="steam" pathLength="1" d="M17.500 22.500c-4.500-3.500 3.500-6-.5-11" fill="none" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" /></svg>;

/** Small drawings for empty pages, from the same arch, line and colours as the logo. */
export const Art = ({ of }: { of: 'plate' | 'receipt' }) => <svg className="art" width="148" height="112" viewBox="0 0 148 112" fill="none" stroke="var(--pea)" strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M22 108V52c0-10 5-15 13-17 1-8 7-13 16-14 3-6 12-9 23-15 11 6 20 9 23 15 9 1 15 6 16 14 8 2 13 7 13 17v56Z" fill="var(--mist)" stroke="none" />
  {of === 'plate' ? <><ellipse cx="74" cy="82" rx="44" ry="14" fill="#fff" /><path d="M48 74h52c0 12-11 18-26 18s-26-6-26-18Z" fill="#fff" /><path d="M64 64c-6-7 5-10 0-18M80 64c-6-7 5-10 0-18" stroke="var(--rani)" /></>
    : <><path d="M50 30h48v64l-8-5-8 5-8-5-8 5-8-5-8 5V30Z" fill="#fff" /><path d="M60 44h28M60 55h28" /><path d="M60 69h14" stroke="var(--rani)" /></>}</svg>;

/** The Indian convention: a green dot for vegetarian, a brown triangle for meat or fish. Egg is spelled out. */
export function DietMark({ type }: { type: 'veg' | 'egg' | 'nonveg' }) {
  if (type === 'egg') return <span className="dm egg">Egg</span>;
  const veg = type === 'veg', color = veg ? '#0a7a3b' : '#8a3b12';
  return <svg className="dm" width="16" height="16" viewBox="0 0 16 16" role="img" aria-label={veg ? 'Vegetarian' : 'Contains meat or fish'}>
    <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke={color} strokeWidth="1.7" />
    {veg ? <circle cx="8" cy="8" r="3.6" fill={color} /> : <path d="M8 4 12 11.500H4Z" fill={color} />}</svg>;
}
/** A kitchen's rating always says so, because it stands near the ratings of dishes. */
export const Rating = ({ of, what = 'Rated' }: { of?: number, what?: string }) => of === undefined ? null :
  <span className={'rate' + (what === 'Kitchen rated' ? ' kr' : '')}><Icon name="star" size={16} />{what === 'Kitchen rated' ? <>{of.toFixed(1)} <small>kitchen</small></> : <><span className="sr">{what} </span>{of.toFixed(1)}</>}</span>;
/** A value that rolls when it changes, and stands still when the page opens. */
export function Roll({ children }: { children: string | number }) {
  const first = useRef(children), moved = useRef(false);
  if (first.current !== children) moved.current = true;
  return <span key={children} className={'num' + (moved.current ? ' roll' : '')}>{children}</span>;
}
/** Tells the style sheet where the chosen item is, so one marker can glide between items. */
export function useMarker<T extends HTMLElement>(chosen: string) {
  const root = useRef<T>(null);
  useLayoutEffect(() => {
    const box = root.current;
    if (!box) return;
    const place = () => {
      const on = box.querySelector<HTMLElement>(chosen);
      box.classList.toggle('marked', !!on);
      if (on) { for (const [k, v] of [['--x', on.offsetLeft], ['--y', on.offsetTop], ['--w', on.offsetWidth], ['--h', on.offsetHeight]] as const) box.style.setProperty(k, v + 'px'); requestAnimationFrame(() => box.classList.add('ready')); }
    };
    // The observer reports once at the start, after layout and before painting. Reading positions here would force a layout of its own.
    const watch = new ResizeObserver(place);
    watch.observe(box);
    for (const item of box.children) watch.observe(item);
    return () => watch.disconnect();
  });
  return root;
}
/** Brings the chosen item of a scrolling row into view, without moving the page. */
export const reveal = (item: HTMLElement) => { const row = item.parentElement!; row.scrollTo({ left: item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2, behavior: 'smooth' }); };
export const Heat = ({ level }: { level: number }) => <span className="heat" role="img" aria-label={`Spice ${level} of 5`}>{[1, 2, 3, 4, 5].map(i => <svg key={i} className={i <= level ? 'on' : ''} width="15" height="15" viewBox="2 2 19 20"><path d="M17 3.500c-.4 1.500 0 2.200.8 3 1.900 2 1.900 6.700-1.300 10-3 3.100-8 4.300-13 3.400 4.400-.9 7-3.200 8.400-6.700 1-2.700.9-5.500 3-6.800.6-1.300.6-2.200 1.200-3.200Z" /></svg>)}</span>;

const missing = new Set<string>();
/** Where the food is in the few photos that lose it in a square or a wide crop. */
const focus: Record<string, string> = { 'aloo-paratha': '30% 60%', 'masala-dosa': '50% 75%', 'gulab-jamun': '35% 50%', 'medu-vada': '25% 60%', 'fish-fry': '55% 30%', 'pav-bhaji': '50% 70%' };
/** A photo of the food by name. It shows the dish in general, which the footer says. */
export function Photo({ name, sizes = '280px', eager, alt = '' }: { name: string, sizes?: string, eager?: boolean, alt?: string }) {
  const file = slug(name);
  const [none, setNone] = useState(missing.has(file));
  useEffect(() => setNone(missing.has(file)), [file]);
  if (none) return <span className="nophoto" aria-hidden="true">{name.slice(0, 1)}</span>;
  const tone = tones[file];
  return <img style={{ backgroundColor: tone && '#' + tone, objectPosition: focus[file] }} src={`/food/${file}-480.webp`} srcSet={`/food/${file}-480.webp 480w, /food/${file}-960.webp 960w`} sizes={sizes} width="960" height="720"
    alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => { missing.add(file); setNone(true); }} />;
}

/** The page's name, for the tab and for screen readers after a move to another page. */
export function useTitle(title: string) { useEffect(() => { document.title = title === 'Nivaala' ? title : `${title} | Nivaala`; }, [title]); }

export function Dialog({ title, onClose, children, side, wide, tools }: { title: string, onClose: () => void, children: ReactNode, side?: boolean, wide?: boolean, tools?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // A layout effect, so the dialog closes while it is still on the page and focus returns to the button that opened it.
  useLayoutEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className={side ? 'side' : wide ? 'box big' : 'box'} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}
    onClick={e => { if (e.target === ref.current) onClose(); }}>
    <header className="dh"><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Close"><Icon name="x" /></button>{tools}</header>
    <div className="db">{children}</div></dialog>;
}

type Note = { text: string, undo?: () => void, bad?: boolean };
type Ui = { say(text: string, undo?: () => void): void, warn(text: string): void, show(dialog: ReactNode): void, close(): void };
const UiContext = createContext<Ui>(null!);
export const useUi = () => useContext(UiContext);
export function UiProvider({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<Note | null>(null);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<{ what: ReactNode, id: number } | null>(null);
  const timer = useRef(0), leaving = useRef(0), count = useRef(0);
  const post = useCallback((next: Note) => {
    clearTimeout(timer.current);
    setNote(next);
    setOpen(true);
    timer.current = window.setTimeout(() => setOpen(false), next.undo || next.bad ? 7000 : 5000);
  }, []);
  const show = useCallback((what: ReactNode) => { clearTimeout(leaving.current); setDialog({ what, id: ++count.current }); }, []);
  // Closed at once, so focus and the page are free. What is left on screen is only the picture leaving.
  const close = useCallback(() => { for (const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) d.close(); clearTimeout(leaving.current); leaving.current = window.setTimeout(() => setDialog(null), 280); }, []);
  const [ui] = useState<Ui>(() => ({ say: (text, undo) => post({ text, undo }), warn: text => post({ text, bad: true }), show, close }));
  const box = useRef<HTMLDivElement>(null);
  // Shown in the top layer, so a message is still visible over an open dialog.
  useEffect(() => { box.current!.hidePopover(); if (open) box.current!.showPopover(); }, [note, open]);
  const toast = <div id="toast" ref={box} popover="manual" role="status" aria-live="polite" className={note?.bad ? 'bad' : ''}>{note && <><Icon name={note.bad ? 'alert' : 'check'} size={20} /><span>{note.text}</span>
    {note.undo && <button onClick={() => { setOpen(false); note.undo!(); }}>Undo</button>}</>}</div>;
  return <UiContext.Provider value={ui}>{children}{dialog && <Fragment key={dialog.id}>{dialog.what}</Fragment>}{toast}</UiContext.Provider>;
}

/** The shape of what is being read, so the page does not jump when it arrives. */
export const Skeleton = ({ of, n = 6, what }: { of: 'cards' | 'rows', n?: number, what: string }) => <div className={'sk ' + of} role="status"><span className="sr">{what}</span>
  {Array.from({ length: n }, (_, i) => <div key={i} aria-hidden="true"><i /><b /><b /></div>)}</div>;
export const Loading = ({ what = 'Loading' }: { what?: string }) => <p className="loading" role="status"><i aria-hidden="true" />{what}</p>;
export const Failed = ({ retry, children }: { retry: () => void, children?: ReactNode }) => <div className="none" role="alert"><h2>We could not reach the kitchen list</h2>
  <p className="soft">{children ?? 'Check your connection and try again. Nothing in your order has changed.'}</p><button className="btn line" onClick={retry}>Try again</button></div>;
