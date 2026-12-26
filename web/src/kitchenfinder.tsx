import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { getKitchens, getMenu, type Dish } from './api.ts';
import { Lists, Minutes } from './food.tsx';
import { Sign } from './sign.tsx';
import { Dialog, DietMark, Failed, Heat, Icon, Loading, Photo, Rating, useUi } from './ui.tsx';
import { foodName, inr, plural } from './words.ts';

// Food first, then a kitchen (9B.2). A group orders from one kitchen, so the host sees what each of them cooks before choosing. It is the
// search and the menus of the rest of the site, with the host's own limits: a dish or a kitchen that cannot be had is not shown.

type Kitchen = Awaited<ReturnType<typeof getKitchens>>['kitchens'][number];
const KINDS = ['Biryani', 'North Indian', 'South Indian', 'Chinese', 'Street Food', 'Seafood', 'Healthy', 'Light', 'Thali', 'Desserts'];
/** "Healthy" is what some kitchens call themselves. "Light" is what a dish usually is, a salad or idli, whoever cooks it. */
const filter = (kind: string) => kind === 'Light' ? { suits: 'light' } : kind ? { category: kind } : {};
const called = (kind: string) => kind === 'Light' ? 'light dishes' : kind.toLowerCase().replace(/north indian|south indian|chinese/, w => w.replace(/\b\w/g, l => l.toUpperCase())) + (kind === 'Desserts' ? '' : ' dishes');
const ORDER = [['best_match', 'Recommended'], ['highest_rated', 'Highest rated'], ['fastest', 'Fastest'], ['lowest_price', 'Lowest price']] as const;
const FIRST = 6;

/** Different foods of a menu, those that were searched for first, then the best rated ones. */
function typical(dishes: Dish[], first: Dish | undefined, words: string, most = 3) {
  const said = words.toLowerCase().split(/\s+/).filter(Boolean), hit = (d: Dish) => said.length > 0 && said.every(w => d.name.toLowerCase().includes(w)) ? 1 : 0, out: Dish[] = [];
  for (const d of [...(first ? [first] : []), ...[...dishes].sort((a, b) => hit(b) - hit(a) || (b.rating ?? 0) - (a.rating ?? 0))]) if (out.length < most && !out.some(o => foodName(o.name) === foodName(d.name))) out.push(d);
  return out;
}

/** The whole menu that fits the host, before anything is chosen. */
function MenuPreview({ of: k, onChoose }: { of: Kitchen, onChoose?: () => void }) {
  const ui = useUi(), { data, error, refetch } = useQuery({ queryKey: ['food', 'menu', k.id], queryFn: () => getMenu(k.id) });
  return <Dialog title={k.name} side onClose={ui.close}><div className="kmenu"><p className="facts"><span>{k.cuisine}</span><Rating of={k.rating} what="Kitchen rated" />{data && <span>{plural(data.dishes.length, 'dish', 'dishes')} for you now</span>}</p>
    {error ? <Failed retry={refetch} /> : !data ? <Loading what="Reading the menu" /> : <ul>{data.dishes.map(d => <li key={d.id}><Photo name={d.name} sizes="64px" /><div><h3>{d.name}</h3><p className="facts"><DietMark type={d.veg_type} /><b>{inr(d.price)}</b><Rating of={d.rating} what="Dish rated" /><Minutes of={d.minutes} /><Heat level={d.spice} /></p><Lists dish={d} /></div></li>)}</ul>}
    <div className="kgo"><button className="btn go wide" onClick={() => { ui.close(); onChoose?.(); }}>{onChoose ? `Choose ${k.name}` : 'Close the menu'}</button><p className="soft small">Shown within your own diet, allergens and limits. A friend with other limits may see more or fewer dishes.</p></div></div></Dialog>;
}

export function KitchenFinder({ city, onChoose }: { city: string, onChoose: (k: Kitchen) => void }) {
  const ui = useUi(), [typed, setTyped] = useState(''), [kind, setKind] = useState(''), [mode, setMode] = useState<string>('best_match'), [all, setAll] = useState(false), words = useDeferredValue(typed.trim());
  const search = words.length > 1 ? words : '';
  const { data, error, refetch, isFetching } = useQuery({ queryKey: ['food', 'kitchens', 'group', search, kind, mode], placeholderData: keepPreviousData, queryFn: async () => {
    const base = { mode, ...filter(kind) };
    if (!search) return { ...await getKitchens(base), cooks: undefined };
    // The words may name a dish or a kitchen. A kitchen of that name comes first.
    const [named, cooks] = await Promise.all([getKitchens({ ...base, restaurant: search }), getKitchens({ ...base, dish: search })]);
    return { ...cooks, cooks: cooks.kitchens.length, kitchens: [...new Map([...named.kitchens, ...cooks.kitchens].map(k => [k.id, k])).values()] };
  } });
  // A group mostly wants a meal, so kitchens of desserts come last unless something was asked for.
  const sweet = (k: Kitchen) => k.cuisine === 'Desserts' ? 1 : 0, plain = mode === 'best_match' && !search && !kind;
  const open = (data?.kitchens.filter(k => k.is_open) ?? []).sort((a, b) => plain ? sweet(a) - sweet(b) : 0), shown = all ? open : open.slice(0, FIRST);
  const menus = useQueries({ queries: shown.map(k => ({ queryKey: ['food', 'menu', k.id, kind], queryFn: () => getMenu(k.id, filter(kind)) })) });
  const reset = () => { setTyped(''); setKind(''); };
  return <section className="kfind" aria-labelledby="hfind"><h2 id="hfind">What does the group want to eat?</h2>
    <form role="search" onSubmit={e => e.preventDefault()} className="kbar"><label className="kq"><span className="sr">Search a dish or a kitchen</span><Icon name="search" size={20} /><input type="search" value={typed} maxLength={60} placeholder="Search a dish or a kitchen" onChange={e => { setTyped(e.target.value); setAll(false); }} /></label>
      <label className="ksort"><span>Show first</span><select value={mode} onChange={e => setMode(e.target.value)}>{ORDER.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label></form>
    <div className="opts" role="group" aria-label="Kind of food">{KINDS.map(c => <label key={c}><input type="checkbox" checked={kind === c} onChange={() => { setKind(kind === c ? '' : c); setAll(false); }} /><span>{c === 'Light' ? 'Light dishes' : c}{data?.kinds && <small aria-hidden="true">{data.kinds[c] ?? 0}</small>}</span></label>)}</div>
    {error && !data ? <Failed retry={refetch} /> : !data ? <Loading what="Looking for open kitchens" /> : <>
      <p role="status" className="kcount"><b>{open.length ? `${plural(open.length, 'open kitchen', 'open kitchens')} in ${city}` : kind && !search ? `No open kitchen in ${city} has ${called(kind)} for you now` : `No open kitchen in ${city} has that for you now`}</b>{open.length > 0 && <span className="soft"> A group orders from one kitchen, so look at a menu and choose.</span>}</p>
      {open.length > 0 && data.cooks === 0 && <p className="pnote"><Icon name="info" size={19} />No open kitchen here has a dish called “{search}” for you. This is only the name of a kitchen.</p>}
      {!open.length && <div className="kzero"><p className="soft">{data.why?.message ?? 'Try another dish, or look at every kitchen.'}</p>{kind === 'Healthy' && !search && !!data.kinds?.Light && <button className="btn go" onClick={() => setKind('Light')}>Show {plural(data.kinds.Light, 'kitchen', 'kitchens')} with light dishes</button>}{(search || kind) && <button className="btn line" onClick={reset}>See every open kitchen</button>}</div>}
      <ul className={'kcards' + (isFetching ? ' old' : '')}>{shown.map((k, i) => { const menu = menus[i]?.data, list = typical(menu?.dishes ?? [], k.best, search); return <li key={k.id} className="kcard"><header><Sign id={k.id} name={k.name} size={48} /><div><h3>{k.name}</h3><p className="facts soft"><span>{k.cuisine}</span><Rating of={k.rating} what="Kitchen rated" /><Minutes of={k.best.minutes} /></p></div></header>
        <ul>{list.map(d => <li key={d.id}><Photo name={d.name} sizes="120px" /><b>{foodName(d.name)}</b><span><DietMark type={d.veg_type} /> {inr(d.price)}</span></li>)}</ul>
        <p className="soft small">{menu ? `${plural(menu.dishes.length, 'dish', 'dishes')}${kind ? ` of this kind` : ''} for you now, from ${inr(Math.min(...menu.dishes.map(d => d.price)))}` : 'Reading the menu'}</p>
        <div className="two"><button className="btn line" onClick={() => ui.show(<MenuPreview of={k} onChoose={() => onChoose(k)} />)} aria-label={`View menu of ${k.name}`}>View menu</button><button className="btn go" onClick={() => onChoose(k)} aria-label={`Choose ${k.name}`}>Choose</button></div></li>; })}</ul>
      {open.length > shown.length && <button className="btn line kmore" onClick={() => setAll(true)}>Show {open.length - shown.length} more kitchens</button>}</>}</section>;
}
/** The kitchen that was chosen, with the way back. */
export function Chosen({ of: k, onChange }: { of: Kitchen, onChange: () => void }) {
  const ui = useUi(), { data } = useQuery({ queryKey: ['food', 'menu', k.id], queryFn: () => getMenu(k.id) });
  return <section className="kchosen" aria-label="Chosen kitchen"><header><Sign id={k.id} name={k.name} size={56} /><div><h2>{k.name}</h2><p className="facts soft"><span>{k.cuisine}</span><Rating of={k.rating} what="Kitchen rated" /><Minutes of={k.best.minutes} />{data && <span>{plural(data.dishes.length, 'dish', 'dishes')} for you</span>}</p></div></header>
    <div className="two"><button type="button" className="btn line" onClick={() => ui.show(<MenuPreview of={k} />)}>View menu</button><button type="button" className="btn line" onClick={onChange}>Change kitchen</button></div></section>;
}
