import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { Food } from './art.tsx';

/** A sign for every kitchen, drawn from its ID and name, so one kitchen looks the same everywhere and no two in a city look alike.
 *  These are Nivaala's own drawings. They are not the kitchens' logos, and the footer says so. */
const boards: [board: string, ink: string, trim: string, trim2: string][] = [
  ['#06474a', '#fff4d8', '#f6c453', '#fff4d8'], ['#7a1f4d', '#ffe6ef', '#f4b3c8', '#fff4d8'], ['#9f3f1b', '#fff0d2', '#ffd591', '#fff8ea'], ['#2c3e78', '#eef1ff', '#f3a86b', '#fff4d8'],
  ['#235c3a', '#f3fbe6', '#f6d24a', '#fff8ea'], ['#f0b93a', '#3b2500', '#a4261f', '#fff4d8'], ['#9dd3e4', '#0b3550', '#d8642b', '#fff8ea'], ['#f4b3c0', '#5a0f30', '#7a1f4d', '#fff4f6'],
  ['#a52828', '#fff0d2', '#f3c77a', '#fff8ea'], ['#3b4a58', '#fdeef0', '#ef8f9b', '#fff4f6'], ['#a9d8c2', '#06474a', '#bd1657', '#fff8ea'], ['#fff0cb', '#6d3214', '#d9822b', '#fffdf6']];
export function look(id: string, name: string) {
  const n = Number(id.replace(/\D/g, '')) || 0;
  const [board, ink, trim, trim2] = boards[(n + Math.floor(n / 6)) % 12]!;
  const words = name.replace(/\d+/g, ' ').trim().split(/\s+/);
  return { board, ink, trim, trim2, awning: n % 5, flip: Math.floor(n / 6) % 2 === 1, letters: words.slice(0, 2).map(w => w.slice(0, 1).toUpperCase()).join(''), number: name.match(/\d+$/)?.[0], word: words[0]?.toLowerCase() ?? '' };
}
/** Five kinds of awning on a strip of any width. */
function Awning({ kind, w, h, a, b }: { kind: number, w: number, h: number, a: string, b: string }) {
  const parts = [5, 6, 5, 3, 7][kind]!, step = w / parts;
  return <>{Array.from({ length: parts }, (_, i) => { const x = i * step, y = h * .62, fill = i % 2 ? b : a; return <path key={i} fill={fill} d={
    kind === 1 ? `M${x} 0h${step}V${y}L${x + step / 2} ${h}L${x} ${y}Z` : kind === 2 ? `M${x} 0h${step}V${h * .85}h${-step}Z` : kind === 4 ? `M${x} 0h${step}V${i % 2 ? h : y}h${-step}Z`
      : `M${x} 0h${step}V${y}a${step / 2} ${h - y} 0 0 1 ${-step} 0Z`} />; })}</>;
}
export function Sign({ id, name, size = 48 }: { id: string, name: string, size?: number }) {
  const k = look(id, name), plate = size >= 40 && k.number;
  return <svg className="sg" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill={k.board} /><Awning kind={k.awning} w={64} h={17} a={k.trim} b={k.trim2} />
    <text x="32" y={plate ? 43 : 49} textAnchor="middle" fill={k.ink} className="mono" fontSize={plate ? 27 : 32}>{k.letters}</text>{plate && <text x="32" y="58" textAnchor="middle" fill={k.ink} className="plate" fontSize="13">{k.number}</text>}</svg>;
}

/** One small emblem for the first word of the name. */
const emblem: Record<string, string> = {
  chaat: 'M3 14h18a9 5 0 0 1-18 0ZM7 11a2.500 2.500 0 1 1 5 0ZM12 11a2.500 2.500 0 1 1 5 0ZM9.500 7.500a2.500 2.500 0 1 1 5 0Z', dosa: 'M3 17 17 5c2-1 5 2 4 4L8 21c-3 1-6-1-5-4Z', royal: 'M3 18V8l5 4 4-7 4 7 5-4v10Z',
  tadka: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9Z', sweet: 'M12 4a4.500 4.500 0 1 1 0 9 4.500 4.500 0 0 1 0-9ZM6.500 12a4.500 4.500 0 1 1 0 9 4.500 4.500 0 0 1 0-9ZM17.500 12a4.500 4.500 0 1 1 0 9 4.500 4.500 0 0 1 0-9Z',
  dragon: 'M3 17c4 0 4-6 8-6s3 5 7 5c-3 5-11 6-15 1ZM11 10c0-4 4-7 9-6-2 1-2 3-1 5-3-1-5 0-8 1Z', tiffin: 'M8 3h8v2H8ZM5 6h14v4H5ZM5 11h14v4H5ZM5 16h14v5H5Z', desi: 'M3 13h18c-1 5-5 7-9 7s-8-2-9-7ZM12 3c3 3 3 5 0 8-3-3-3-5 0-8Z',
  spice: 'M12 2l2 7 6-3-4 6 6 3-7 .5L14 22l-2-6-2 6-1-6.500L2 15l6-3-4-6 6 3Z', urban: 'M3 21V10h5v11ZM9 21V4h6v17ZM16 21v-9h5v9Z', masala: 'M4 11h16c0 6-3 8-5 8v2H9v-2c-2 0-5-2-5-8ZM13 10l5-8 2 1-4 7Z',
  green: 'M4 20C3 9 10 3 21 3c0 11-5 17-14 15l-2 3Z', biryani: 'M3 11h18c0 6-3 10-9 10s-9-4-9-10ZM5 9c1-4 4-5 7-5s6 1 7 5Z', grill: 'M4 5h2v14H4ZM9 5h2v14H9ZM14 5h2v14h-2ZM19 5h2v14h-2ZM3 11h19v2H3Z', coastal: 'M3 12c4-6 10-6 14-1l4-3v8l-4-3c-4 5-10 5-14-1Z' };
/** The kitchen's front: its awning, its board and the food of its cuisine in the window. */
export function Shopfront({ id, name, cuisine }: { id: string, name: string, cuisine: string }) {
  const k = look(id, name);
  return <svg className="shop" viewBox="0 0 240 196" aria-hidden="true"><path d="M14 40h212v148H14Z" fill={k.board} /><path d="M14 40h212v10H14Z" fill="#0002" />
    <path d="M30 6h180a6 6 0 0 1 6 6v30H24V12a6 6 0 0 1 6-6Z" fill={k.board} stroke={k.trim} strokeWidth="4" /><text x={k.number ? 104 : 120} y="34" textAnchor="middle" fill={k.ink} className="mono" fontSize="29">{k.letters}{k.number && ' ' + k.number}</text>
    {k.number && <g transform="translate(152 13) scale(.95)"><path d={emblem[k.word] ?? emblem.biryani} fill={k.trim} /></g>}
    <g transform={k.flip ? 'translate(58 0)' : undefined}><rect x="30" y="66" width="122" height="96" rx="5" fill="#fff8ea" /><g transform="translate(34 58) scale(.78)"><g className="kf"><Food cuisine={cuisine} /></g></g><path d="M24 158h134v9H24Z" fill={k.trim2} /></g>
    <g transform={k.flip ? 'translate(-140 0)' : undefined}><rect x="168" y="76" width="44" height="112" rx="4" fill={k.trim} /><rect x="174" y="84" width="32" height="44" rx="3" fill="#fff8ea" /><circle cx="203" cy="142" r="3" fill={k.board} /></g>
    <g transform="translate(6 46)" className="aw"><Awning kind={k.awning} w={228} h={28} a={k.trim} b={k.trim2} /></g><path d="M0 188h240v8H0Z" fill="#0d5e61" /></svg>;
}
/** Who cooks it: the sign and the name, linked to the kitchen. */
export const By = ({ id, name, size = 28, children }: { id: string, name: string, size?: number, children?: React.ReactNode }) => <p className="by" style={{ '--s': size + 'px' } as CSSProperties}><Sign id={id} name={name} size={size} /><Link to={'/restaurant/' + id}>{name}</Link>{children}</p>;
