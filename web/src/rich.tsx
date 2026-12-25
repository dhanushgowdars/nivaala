import { Fragment, useMemo } from 'react';
import { read, type Span } from './markdown.ts';

const Words = ({ of }: { of: Span[] }) => <>{of.map((s, i) => { const t = s.code ? <code>{s.text}</code> : s.text; return s.bold ? <strong key={i}>{t}</strong> : s.italic ? <em key={i}>{t}</em> : <Fragment key={i}>{t}</Fragment>; })}</>;
/** A reply of Genie. Everything is a text node, so markup in it stays words. */
export function Rich({ children, className = 'say' }: { children: string, className?: string }) {
  const blocks = useMemo(() => read(children), [children]);
  return <div className={className}>{blocks.map((b, i) => b.type === 'list' ? b.ordered ? <ol key={i} start={b.start}>{b.items.map((s, j) => <li key={j}><Words of={s} /></li>)}</ol> : <ul key={i}>{b.items.map((s, j) => <li key={j}><Words of={s} /></li>)}</ul>
    : b.type === 'table' ? <div className="tbl" key={i} tabIndex={0} role="group" aria-label="Table"><table>{b.head.some(h => h.length) && <thead><tr>{b.head.map((c, j) => <th key={j} scope="col"><Words of={c} /></th>)}</tr></thead>}<tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}><Words of={c} /></td>)}</tr>)}</tbody></table></div>
    : <p key={i}>{b.type === 'title' ? <strong><Words of={b.spans} /></strong> : <Words of={b.spans} />}</p>)}</div>;
}
