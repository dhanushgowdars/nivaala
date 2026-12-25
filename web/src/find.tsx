import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { getFoods } from './api.ts';
import { Sign } from './sign.tsx';
import { useAddress } from './trail.tsx';
import { Icon, Photo } from './ui.tsx';
import { dishLink, inr, plural, whyNot } from './words.ts';

type Option = { key: string, to: string, row: ReactNode };
/** Finds dishes and kitchens by name while the person types. No AI reads this, that is what Genie is for.
 * On Explore the page behind follows the words, so what is typed and what is shown are always the same search. */
export function Find() {
  const { pathname } = useLocation(), go = useNavigate(), id = useId();
  const [q, change] = useAddress();
  const explore = pathname === '/explore', words = explore ? q.get('query') ?? '' : '';
  const [text, setText] = useState(words);
  const [term, setTerm] = useState(words);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const input = useRef<HTMLInputElement>(null), box = useRef<HTMLFormElement>(null);
  const mine = useRef(words);
  const typed = text.trim();

  const show = (query: string) => {
    mine.current = query;
    change(now => { if (query) now.set('query', query); else now.delete('query'); });
  };
  // The address changed by itself: another page, going back, or "Clear". The field follows it.
  // An address that is already being replaced is not followed.
  useEffect(() => { if (words === mine.current || explore && words !== (new URLSearchParams(location.search).get('query') ?? '')) return; mine.current = words; setText(words); setTerm(words); setOpen(false); }, [words]);
  useEffect(() => { setText(mine.current); setTerm(mine.current); setOpen(false); setAt(-1); }, [pathname]);
  // A short pause, so a word is one search and not one for each letter.
  useEffect(() => {
    if (typed === term) return;
    const timer = setTimeout(() => { setTerm(typed); setAt(-1); if (explore && typed !== mine.current) show(typed); }, 180);
    return () => clearTimeout(timer);
  }, [typed, term]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each search has its own key and an old request is cancelled, so a late answer can never replace a newer one.
  const { data, isPlaceholderData, error } = useQuery({ queryKey: ['food', 'all', { query: term }], queryFn: ({ signal }) => getFoods({ query: term }, signal), enabled: open && !!term, placeholderData: keepPreviousData });
  const shown = open && !!typed, waiting = shown && (!data || isPlaceholderData || typed !== term);
  const foods = data?.foods.slice(0, 5) ?? [], kitchens = data?.kitchens.slice(0, 4) ?? [];
  const groups: { name: string, list: Option[] }[] = !shown || !data ? [] : [
    { name: data.matched === 'cuisine' && foods.length ? `${foods[0]!.best.cuisine} dishes` : 'Dishes', list: foods.map(f => ({ key: f.slug, to: dishLink(f.best), row: <><Photo name={f.name} sizes="44px" /><span><b>{f.name}</b><small>{f.versions === 1 ? f.best.restaurant : `${plural(f.kitchens, 'kitchen')}, ${plural(f.versions, 'version')}`}</small></span><i>{f.versions > 1 && 'from '}{inr(f.from)}</i></> })) },
    { name: 'Kitchens', list: kitchens.map(k => ({ key: k.id, to: '/restaurant/' + k.id, row: <><Sign id={k.id} name={k.name} size={44} /><span><b>{k.name}</b><small>{k.cuisine}</small></span></> })) }].filter(g => g.list.length);
  const options = groups.flatMap(g => g.list);
  const choose = (o: Option) => { setOpen(false); void go(o.to); };
  const submit = () => {
    setOpen(false);
    setAt(-1);
    setTerm(typed);
    // The filters chosen on Explore stay. They are only cleared when the person clears them.
    if (explore) { if (typed !== mine.current) show(typed); } else void go('/explore' + (typed ? '?query=' + encodeURIComponent(typed) : ''));
  };
  const write = (next: string) => {
    setText(next);
    setOpen(!!next.trim());
    setAt(-1);
    if (next.trim()) return;
    // An emptied field ends the search at once.
    setTerm('');
    if (explore && mine.current) show('');
  };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape' && open) { e.preventDefault(); setOpen(false); setAt(-1); return; }
    if (e.key === 'Enter' && shown && options[at]) { e.preventDefault(); choose(options[at]); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' || !typed) return;
    e.preventDefault();
    if (!open) { setOpen(true); return; }
    // One step past either end is the field itself, as in any combobox.
    const n = options.length + 1, next = (at + 1 + (e.key === 'ArrowDown' ? 1 : -1) + n) % n - 1;
    setAt(next);
    document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' });
  };
  let n = -1;
  return <form className="find" role="search" ref={box} onSubmit={e => { e.preventDefault(); submit(); }} onBlur={e => { if (!box.current?.contains(e.relatedTarget)) { setOpen(false); setAt(-1); } }}>
    <Icon name="search" size={20} /><input ref={input} type="search" role="combobox" aria-label="Search dishes and kitchens" aria-autocomplete="list" aria-expanded={options.length > 0} aria-controls={options.length ? id : undefined} aria-activedescendant={at >= 0 && options[at] ? `${id}-${at}` : undefined}
      maxLength={100} value={text} placeholder="Search dishes or kitchens" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" onChange={e => write(e.target.value)} onKeyDown={keys} />
    {text && <button type="button" className="wipe" aria-label="Clear search" onClick={() => { write(''); input.current?.focus(); }}><Icon name="x" size={18} /></button>}
    <span className="sr" role="status">{!shown ? '' : waiting ? 'Searching' : options.length ? plural(options.length, 'suggestion') : 'No suggestions'}</span>
    {shown && <div className={'sugg' + (waiting && data ? ' old' : '')} aria-busy={waiting} onMouseDown={e => e.preventDefault()}>
      {options.length > 0 ? <div role="listbox" id={id} aria-label="Suggestions">{groups.map(g => <div role="group" aria-label={g.name} key={g.name}><p aria-hidden="true">{g.name}</p>{g.list.map(o => { const i = ++n; return <div role="option" id={`${id}-${i}`} key={o.key} aria-selected={i === at} onClick={() => choose(o)}>{o.row}</div>; })}</div>)}</div>
        : <p className="soft">{error && !data ? 'We could not search just now. Press Enter to try again.' : !data || waiting ? 'Searching' : whyNot(data.why) ?? `No dish or kitchen is called “${term}”.`}</p>}
      <button type="submit" tabIndex={-1}>See all results for “{typed}”<Icon name="search" size={18} /></button></div>}</form>;
}
