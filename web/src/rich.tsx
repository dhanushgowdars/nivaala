import { Fragment, useMemo, type ReactNode } from 'react';
import { airy, headline } from './logic.ts';
import { read, type Span } from './markdown.ts';

const safe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Amounts, and the names the server sent with this reply, stand out wherever they are said. */
const marks = (names: string[]) => new RegExp(`(${[...names].filter(n => n.length > 2).sort((a, b) => b.length - a.length).map(safe).concat('₹\\d[\\d,]*(?:\\.\\d+)?').join('|')})`, 'g');
const Words = ({ of, mark }: { of: Span[], mark?: RegExp }) => <>{of.map((s, i) => { const t: ReactNode = s.code ? <code>{s.text}</code> : mark && !s.bold ? s.text.split(mark).map((x, j) => j % 2 ? <b key={j}>{x}</b> : x) : s.text; return s.bold ? <strong key={i}>{t}</strong> : s.italic ? <em key={i}>{t}</em> : <Fragment key={i}>{t}</Fragment>; })}</>;
/** A reply of Genie. Everything is a text node, so markup in it stays words. title: its first sentence is the heading. names: what to make bold. */
export function Rich({ children, className = 'say', title, names }: { children: string, className?: string, title?: boolean, names?: string[] }) {
  const [top, rest] = useMemo(() => title ? headline(children) : ['', children], [children, title]), list = names?.join('|');
  const head = useMemo(() => top ? read(top)[0] : undefined, [top]), blocks = useMemo(() => read(title ? airy(rest) : rest), [rest, title]), mark = useMemo(() => title || list !== undefined ? marks(names ?? []) : undefined, [title, list]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className={className}>{head && 'spans' in head && <h3 className="rtitle"><Words of={head.spans} /></h3>}{blocks.map((b, i) => b.type === 'list' ? b.ordered ? <ol key={i} start={b.start}>{b.items.map((s, j) => <li key={j}><Words of={s} mark={mark} /></li>)}</ol> : <ul key={i}>{b.items.map((s, j) => <li key={j}><Words of={s} mark={mark} /></li>)}</ul>
    : b.type === 'table' ? <div className="tbl" key={i} tabIndex={0} role="group" aria-label="Table"><table>{b.head.some(h => h.length) && <thead><tr>{b.head.map((c, j) => <th key={j} scope="col"><Words of={c} /></th>)}</tr></thead>}<tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}><Words of={c} mark={mark} /></td>)}</tr>)}</tbody></table></div>
    : <p key={i}>{b.type === 'title' ? <strong><Words of={b.spans} /></strong> : <Words of={b.spans} mark={mark} />}</p>)}</div>;
}
