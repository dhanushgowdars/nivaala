/* Models write a little Markdown although they are asked for plain text. It is read into plain data here and drawn as React nodes
 * in rich.tsx, so no reply can ever become HTML. The same reading takes the signs out before a reply is spoken. */
export type Span = { text: string, bold?: boolean, italic?: boolean, code?: boolean };
export type Block = { type: 'text' | 'title', spans: Span[] } | { type: 'list', ordered: boolean, start: number, items: Span[][] } | { type: 'table', head: Span[][], rows: Span[][][] };

// Escaped signs wait in the private use area, where no rule below looks at them.
const hide = (s: string) => s.replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, (_, c: string) => String.fromCharCode(0xe000 + c.charCodeAt(0)));
const show = (s: string) => s.replace(/[\ue000-\ue07f]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xe000));
const sign = /`([^`\n]+)`|\*\*(?=\S)([^\n]+?)(?<=\S)\*\*|(?<![\p{L}\p{N}_])__(?=\S)([^\n]+?)(?<=\S)__(?![\p{L}\p{N}_])|(?<![*\p{L}\p{N}])\*(?=[^\s*])([^*\n]+?)(?<=\S)\*(?!\*)|(?<![\p{L}\p{N}_])_(?=[^\s_])([^_\n]+?)(?<=\S)_(?![\p{L}\p{N}_])|~~(?=\S)([^\n]+?)~~/u;
/** What is left of a sign without its partner, for example while the reply is still being written. */
const loose = (s: string) => s.replace(/\*\*+|~~|`/g, '').replace(/(?<![\p{L}\p{N}])__|__(?![\p{L}\p{N}])/gu, '').replace(/(?<=^|\s)\*(?=\S)|(?<=\S)\*(?=\s|$)|^\*$/g, '');
function spans(raw: string, style: Omit<Span, 'text'> = {}): Span[] {
  // A link is shown by its words only. Where it leads was written by a model and is not checked.
  let text = raw.replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1');
  const out: Span[] = [];
  const put = (t: string, extra: Omit<Span, 'text'> = {}) => { if (t) out.push({ text: show(t), ...style, ...extra }); };
  for (let m; (m = sign.exec(text)); text = text.slice(m.index + m[0].length)) {
    put(loose(text.slice(0, m.index)));
    if (m[1] !== undefined) put(m[1], { code: true });
    else out.push(...spans((m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6])!, { ...style, ...(m[2] ?? m[3] ? { bold: true } : m[4] ?? m[5] ? { italic: true } : {}) }));
  }
  put(loose(text));
  return out;
}

const row = /^\s*\|.*\|/, rule = /^[\s|:-]*-{2,}[\s|:-]*$/, bars = /^[\s|:-]+$/;
const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(c => spans(c.trim()));
export function read(source: string): Block[] {
  const lines = hide(source.replace(/\r\n?/g, '\n').replace(/<br\s*\/?>/gi, ' ')).split('\n'), out: Block[] = [];
  let plain: string[] = [];
  const flush = () => { const text = plain.join('\n').trim(); plain = []; if (text) out.push({ type: 'text', spans: spans(text) }); };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    // A table needs its rule. While it is still being written, its last lines are held back instead of showing their bars.
    if (row.test(line) || /\|/.test(line) && rule.test(lines[i + 1] ?? '')) {
      flush();
      const all: string[] = [];
      while (i < lines.length && (row.test(lines[i]!) || /\|/.test(lines[i]!))) all.push(lines[i++]!);
      i--;
      const body = all.filter(l => !bars.test(l)).map(cells);
      if (all.length > 1 && bars.test(all[1]!)) out.push({ type: 'table', head: body[0] ?? [], rows: body.slice(1) });
      else for (const r of body) out.push({ type: 'text', spans: r.flatMap((c, j) => j && c.length ? [{ text: ', ' }, ...c] : c) });
      continue;
    }
    const item = /^\s*(?:([-*+•])|(\d{1,3})[.)])\s+(.*)$/.exec(line), title = /^\s*#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (item) {
      flush();
      const ordered = !item[1], last = out.at(-1), content = spans(item[3]!);
      if (last?.type === 'list' && last.ordered === ordered) last.items.push(content);
      else out.push({ type: 'list', ordered, start: ordered ? Number(item[2]) : 1, items: [content] });
    } else if (title) { flush(); out.push({ type: 'title', spans: spans(title[1]!) }); }
    else if (/^\s*(?:```.*|(?:[-*_]\s*){3,}|\|[^|]*)$/.test(line)) flush();
    else plain.push(line.replace(/^\s*>\s?/, ''));
  }
  flush();
  return out;
}

/** The words alone, a line for each paragraph, entry or row of a table. */
export function words(source: string) {
  const said = (s: Span[]) => s.map(x => x.text).join('');
  return read(source).flatMap(b => b.type === 'list' ? b.items.map((s, i) => b.ordered ? `${b.start + i}. ${said(s)}` : said(s))
    : b.type === 'table' ? b.rows.map(r => r.map(said).filter(Boolean).join(', ')) : [said(b.spans)]).join('\n');
}
