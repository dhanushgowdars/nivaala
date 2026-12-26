import type { ReactNode } from 'react';

/** The brand's own drawings. One kitchen window for each cuisine, in the arch of the logo, with the food that cuisine is known for.
 *  They stand for a cuisine and never for a real kitchen or plate. Everything sits on the counter line at y = 128. */
const steam = (x: number, y: number) => <path className="st" pathLength="1" d={`M${x} ${y}c-7-6 6-10 0-18M${x + 13} ${y}c-7-6 6-10 0-18`} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".9" />;
const leaf = (x: number, y: number, turn: number, size = 1) => <path transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`} d="M0 0C5-9 17-10 24-3 17 6 6 7 0 0Z" fill="#2f8a57" />;

const food: Record<string, { wall: string, draw: ReactNode }> = {
  'South Indian': { wall: '#f6c453', draw: <>
    <path d="M14 122c22-9 90-12 120-3-14 11-98 14-120 3Z" fill="#2f8a57" />
    <path d="M24 116 104 72c9-4 20 9 13 17L48 125c-10 4-26 1-24-9Z" fill="#d9822b" /><path d="M29 113 104 73c5-1 9 3 10 7L42 119c-5 1-11-1-13-6Z" fill="#efa94a" /><ellipse cx="111" cy="81" rx="7" ry="11" transform="rotate(-38 111 81)" fill="#8f4d14" />
    <path d="M44 107l48-26M58 109l36-20" stroke="#c46f1d" strokeWidth="2.500" strokeLinecap="round" />
    <path d="M88 106h34c0 12-6 20-17 20s-17-8-17-20Z" fill="#dfe9e8" /><ellipse cx="105" cy="106" rx="17" ry="5" fill="#fffdf6" /><circle cx="101" cy="106" r="1.600" fill="#2f8a57" /><circle cx="109" cy="105" r="1.600" fill="#9b2b1d" /></> },
  Biryani: { wall: '#f3a86b', draw: <>
    {steam(66, 50)}<path d="M36 84c4-20 20-28 38-28s34 8 38 28Z" fill="#fff6dc" /><path d="M50 74l7-4M66 66l8-2M84 70l7 4M60 80l8 1M96 79l6 2M78 77l7-3" stroke="#e9a21f" strokeWidth="3.500" strokeLinecap="round" />{leaf(72, 62, -28, .8)}
    <path d="M28 84h92c0 27-12 42-46 42S28 111 28 84Z" fill="#a4512a" /><path d="M28 84h92c0 5-.5 9-1.400 13H29.400C28.500 93 28 89 28 84Z" fill="#c26a3a" /><rect x="22" y="80" width="104" height="8" rx="4" fill="#7c3a1c" /><path d="M46 108c16 7 40 7 56 0" fill="none" stroke="#e7b48f" strokeWidth="2.500" strokeLinecap="round" /></> },
  Chinese: { wall: '#ef7f8d', draw: <>
    {steam(50, 52)}<path d="M34 86c2-18 14-24 22-20 6-10 24-10 28 0 12-4 26 4 28 20Z" fill="#f5c86a" /><path d="M42 84c2-10 10-14 16-8M60 82c0-12 16-14 18-2M80 82c4-12 20-10 24 2" fill="none" stroke="#d99a2b" strokeWidth="3" strokeLinecap="round" />
    <path d="m70 74 52-40M78 78l52-34" stroke="#7a2d1c" strokeWidth="4" strokeLinecap="round" /><path d="M56 70l9 5M92 72l-8 4" stroke="#2f8a57" strokeWidth="4" strokeLinecap="round" />
    <path d="M26 86h96c-2 24-18 40-48 40S28 110 26 86Z" fill="#fff" /><path d="M31 101c10 6 76 6 86 0" fill="none" stroke="#06474a" strokeWidth="3" /><path d="M58 126h32l3 3H55Z" fill="#dfe9e8" /><path d="M66 108l8 7 8-7" fill="none" stroke="#bd1657" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></> },
  Desserts: { wall: '#f4b3c8', draw: <>
    <path d="M30 92h88c-3 21-19 32-44 32S33 113 30 92Z" fill="#fff" /><ellipse cx="74" cy="92" rx="44" ry="11" fill="#e79a35" /><circle cx="56" cy="80" r="17" fill="#8c3518" /><circle cx="92" cy="80" r="17" fill="#8c3518" /><circle cx="74" cy="68" r="17" fill="#a3431f" />
    <path d="M66 58c4-3 9-3 13-1M47 74c2-4 5-6 9-6M84 74c2-4 5-6 9-6" fill="none" stroke="#e9a37c" strokeWidth="3" strokeLinecap="round" /><path d="m70 63 9-5 4 5-9 5Z" fill="#cfe3a4" /><path d="M58 124h32v5H58Z" fill="#f0d9df" /></> },
  'North Indian': { wall: '#8cc7bb', draw: <>
    <path d="M82 60c18-22 44-18 50 6 4 20-14 34-34 34Z" fill="#f2d49b" /><circle cx="108" cy="66" r="4" fill="#b9772f" /><circle cx="118" cy="78" r="3" fill="#b9772f" /><circle cx="100" cy="80" r="3" fill="#b9772f" />
    <path d="M20 86c-9 0-9 14 2 14M108 86c9 0 9 14-2 14" fill="none" stroke="#3a4a4b" strokeWidth="5" /><path d="M18 84h92c0 28-16 42-46 42S18 112 18 84Z" fill="#54696a" /><ellipse cx="64" cy="84" rx="46" ry="12" fill="#e2662b" /><path d="M40 78l12-4 5 8-12 5ZM64 86l13-4 5 7-13 5ZM74 74l12-3 4 7-12 4Z" fill="#fff3d6" />{leaf(54, 78, 14, .7)}<path d="M30 102c5 12 14 18 24 20" fill="none" stroke="#8ca1a1" strokeWidth="3" strokeLinecap="round" /></> },
  'Street Food': { wall: '#f39a5b', draw: <>
    <ellipse cx="70" cy="118" rx="58" ry="10" fill="#fff" /><ellipse cx="70" cy="115" rx="48" ry="6" fill="#e1ece9" />
    <circle cx="42" cy="100" r="17" fill="#e6a23c" /><circle cx="76" cy="101" r="17" fill="#eab04f" /><circle cx="59" cy="78" r="17" fill="#f0bb5f" /><ellipse cx="42" cy="91" rx="9" ry="5" fill="#7a3d12" /><ellipse cx="76" cy="92" rx="9" ry="5" fill="#7a3d12" /><ellipse cx="59" cy="69" rx="9" ry="5" fill="#7a3d12" /><circle cx="40" cy="90" r="2.500" fill="#fff" /><circle cx="78" cy="91" r="2.500" fill="#fff" /><circle cx="60" cy="68" r="2.500" fill="#e8405a" />
    <path d="M98 76h30l-4 46h-22Z" fill="#e8f5ee" /><path d="M100 92h26l-2.600 30h-20.800Z" fill="#5c9e4a" /><path d="M106 100v12" stroke="#a9d39a" strokeWidth="3" strokeLinecap="round" /></> },
  Thali: { wall: '#f6c65b', draw: <>
    <ellipse cx="72" cy="104" rx="62" ry="24" fill="#a9bdbb" /><ellipse cx="72" cy="100" rx="62" ry="24" fill="#e4eeec" /><ellipse cx="72" cy="100" rx="53" ry="19" fill="#cfdedb" />
    <ellipse cx="40" cy="94" rx="15" ry="8" fill="#fff" /><ellipse cx="40" cy="93" rx="12" ry="6" fill="#e2662b" /><ellipse cx="64" cy="86" rx="15" ry="7" fill="#fff" /><ellipse cx="64" cy="85" rx="12" ry="5" fill="#e9b93a" /><ellipse cx="92" cy="87" rx="15" ry="7" fill="#fff" /><ellipse cx="92" cy="86" rx="12" ry="5" fill="#5c9e4a" />
    <path d="M44 110c2-13 32-15 36 0-8 6-28 6-36 0Z" fill="#fffaf0" /><ellipse cx="101" cy="104" rx="20" ry="9" fill="#f0cf95" /><path d="M88 102c5-3 9-3 13 0M98 108c5-3 9-2 13-1" fill="none" stroke="#b9772f" strokeWidth="2.500" strokeLinecap="round" />{leaf(58, 104, -8, .45)}</> },
  Healthy: { wall: '#b9dc9a', draw: <>
    <path d="M30 88c-4-18 10-28 20-22 4-16 26-16 30-2 14-8 34 4 36 24Z" fill="#3f9a5a" /><path d="M50 84c0-12 4-16 10-20M80 82c2-10 8-14 14-15" fill="none" stroke="#bfe3a6" strokeWidth="3" strokeLinecap="round" /><circle cx="64" cy="78" r="10" fill="#e4452f" /><circle cx="64" cy="78" r="6" fill="#ff8b6a" /><circle cx="94" cy="80" r="9" fill="#fff3d6" /><circle cx="94" cy="80" r="9" fill="none" stroke="#5c9e4a" strokeWidth="3" /><path d="M40 82l14-4 3 6-14 4Z" fill="#f39a2f" />
    <path d="M24 88h100c-3 24-20 38-50 38S27 112 24 88Z" fill="#06474a" /><path d="M34 102c8 12 18 17 30 19" fill="none" stroke="#4f9490" strokeWidth="3" strokeLinecap="round" /></> },
  Seafood: { wall: '#7fc4d6', draw: <>
    <ellipse cx="74" cy="112" rx="60" ry="15" fill="#fff" /><ellipse cx="74" cy="109" rx="49" ry="10" fill="#e1ece9" /><path d="M22 84c-4-8-6-14-6-20 9 3 16 8 21 14 16-20 60-22 80 12-20 30-64 28-80 10-5 6-12 10-21 12 0-8 2-16 6-28Z" fill="#d8642b" /><path d="M54 76c6 8 6 18 0 26M68 72c7 10 7 22 0 32M82 73c6 9 6 20 0 30" fill="none" stroke="#8f3512" strokeWidth="3.500" strokeLinecap="round" /><circle cx="102" cy="84" r="4.500" fill="#fff" /><circle cx="103" cy="84" r="2" fill="#122b2d" />
    <path d="M96 118a15 15 0 0 1 30 0Z" fill="#f6d24a" /><path d="M101 116a10 10 0 0 1 20 0Z" fill="#fdf1b4" />{leaf(34, 114, -12, .9)}</> }
};
export const Food = ({ cuisine }: { cuisine: string }) => <>{(food[cuisine] ?? food['North Indian']!).draw}</>;
const arch = 'M4 148V63C4 48 11 41 22 38.500 23 27 31 20 44 19 48 11 57 8 74 3c17 5 26 8 30 16 13 1 21 8 22 19.500 11 2.500 18 9.500 18 24.500v85Z';

/** A kitchen window. `lit` colours come from the cuisine. Decorative: the name always stands beside it as text. */
export const Window = ({ cuisine, className = '', closed }: { cuisine: string, className?: string, closed?: boolean }) => {
  const f = food[cuisine] ?? food['North Indian']!;
  return <svg className={'kw ' + className} viewBox="0 0 148 150" aria-hidden="true"><path d={arch} fill={f.wall} /><g className="kf">{f.draw}</g>{closed !== undefined && <g className={'shut' + (closed ? ' down' : '')}><path d={arch} fill="#5f7f7e" /><path d="M10 40h128M5 54h138M4 68h140M4 82h140M4 96h140M4 110h140" stroke="#4b6a69" strokeWidth="3" /><rect x="60" y="115" width="28" height="7" rx="3" fill="#d9e6e3" /></g>}<path className="run" d="M-900 127h2000v23h-2000Z" fill="#0d5e61" /><path className="run" d="M-900 127h2000v5h-2000Z" fill="#3f8b88" /></svg>;
};
/** The food alone, for a small place such as a kitchen card or a filter. */
export const Mark = ({ cuisine, size = 44 }: { cuisine: string, size?: number }) => {
  const f = food[cuisine];
  return f ? <svg className="cm" width={size} height={size} viewBox="0 8 148 148" aria-hidden="true"><rect y="8" width="148" height="148" rx="34" fill={f.wall} /><g transform="translate(10 14) scale(.86)">{f.draw}</g></svg> : null;
};
export const wall = (cuisine: string) => food[cuisine]?.wall ?? '#8cc7bb';

/** What is happening to an order, in the same window. Each part moves once when the stage begins. */
const stages = {
  paper: { wall: '#f6c453', draw: <><path d="M46 34h56v84l-9-6-9 6-10-6-10 6-9-6-9 6Z" fill="#fffdf6" /><path d="M57 52h34M57 65h34M57 78h20" stroke="#c9b98e" strokeWidth="4" strokeLinecap="round" /><path className="ink" pathLength="1" d="m62 95 9 9 18-20" fill="none" stroke="#0a7a3b" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /></> },
  accept: { wall: '#8cc7bb', draw: <><path d="M36 128c0-28 14-42 38-42s38 14 38 42Z" fill="#fffdf6" /><path d="M74 90v36" stroke="#d5dfda" strokeWidth="3" /><circle cx="82" cy="104" r="2.500" fill="#06474a" /><circle cx="82" cy="116" r="2.500" fill="#06474a" /><circle cx="74" cy="70" r="19" fill="#b9774a" /><path d="M55 58c-8-22 10-26 18-20 10-8 30 0 20 20Z" fill="#fff" /><path d="M55 56h38v8H55Z" fill="#e6efec" /><path d="M66 76c4 5 12 5 16 0" fill="none" stroke="#5e3418" strokeWidth="3" strokeLinecap="round" /><circle cx="67" cy="70" r="2" fill="#3b2010" /><circle cx="81" cy="70" r="2" fill="#3b2010" /></> },
  cook: { wall: '#f3a86b', draw: <>{steam(58, 56)}{steam(80, 52)}<path d="M32 76h84v26a18 18 0 0 1-18 18H50a18 18 0 0 1-18-18Z" fill="#54696a" /><rect x="26" y="70" width="96" height="11" rx="5.500" fill="#3a4a4b" /><path d="M22 86c-10 0-10 14 0 14M126 86c10 0 10 14 0 14" fill="none" stroke="#3a4a4b" strokeWidth="5" /><path d="M42 98c2 9 7 13 16 14" fill="none" stroke="#8ca1a1" strokeWidth="4" strokeLinecap="round" /><path d="M50 128c0-6 6-6 6-10 5 3 6 6 5 10M72 128c0-7 6-7 6-12 5 4 6 8 5 12M94 128c0-6 5-6 5-10 5 3 6 6 5 10" fill="#e4452f" /></> },
  ride: { wall: '#7fc4d6', draw: <><g className="go"><rect x="20" y="56" width="42" height="34" rx="5" fill="#bd1657" /><path d="M31 72h20" stroke="#fff" strokeWidth="4" strokeLinecap="round" /><path d="M24 94h54c4 0 6-3 7-8l8-34h-10" fill="none" stroke="#06474a" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" /><path d="M24 90h52c0 10-6 18-12 18H36c-8 0-12-8-12-18Z" fill="#0d5e61" /><path d="M93 60l12 44" stroke="#06474a" strokeWidth="6" strokeLinecap="round" /><circle cx="42" cy="112" r="14" fill="#122b2d" /><circle cx="42" cy="112" r="6" fill="#dfe9e8" /><circle cx="107" cy="112" r="14" fill="#122b2d" /><circle cx="107" cy="112" r="6" fill="#dfe9e8" /><circle cx="96" cy="56" r="5" fill="#f6c453" /></g></> },
  home: { wall: '#b9dc9a', draw: <><path d="M34 128V76l40-34 40 34v52Z" fill="#fffdf6" /><path d="M24 80 74 36l50 44" fill="none" stroke="#a4512a" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" /><rect x="62" y="90" width="24" height="38" rx="3" fill="#0d5e61" /><circle cx="81" cy="110" r="2.500" fill="#f6c453" /><g className="drop"><path d="M92 106h24l-3 22H95Z" fill="#e6a23c" /><path d="M98 106c0-9 12-9 12 0" fill="none" stroke="#8a5a12" strokeWidth="3" /></g></> }
};
export type Stage = keyof typeof stages;
export const Scene = ({ of, still }: { of: Stage, still?: boolean }) => <svg key={of} className={'kw scene ' + of + (still ? ' still' : '')} viewBox="0 0 148 150" aria-hidden="true"><path d={arch} fill={stages[of].wall} /><g className="kf">{stages[of].draw}</g><path className="run" d="M-900 127h2000v23h-2000Z" fill="#0d5e61" /><path className="run" d="M-900 127h2000v5h-2000Z" fill="#3f8b88" /></svg>;
