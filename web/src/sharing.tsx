import { useState, type ReactNode } from 'react';
import type { Group, SharedLine } from './api.ts';
import type { useGrouping } from './group.ts';
import { Face } from './workspace.tsx';
import { Dialog, Icon, useUi } from './ui.tsx';
import { inr, listed, plural } from './words.ts';

// Who eats shared food, who pays for it and how the whole bill is settled (9D). Three separate things: paying for a dish puts it on nobody's plate,
// and nobody's diet, allergy or limit is set aside by somebody else paying. The server counts every part to the paisa.
type Act = ReturnType<typeof useGrouping>['act'];
type Pay = SharedLine['pay'];
type Parts = Record<string, number>;
const naming = (g: Group) => (id: string) => id === g.me ? 'you' : g.people.find(p => p.id === id)?.name ?? 'somebody who left';
const start = (names: string) => names[0]!.toUpperCase() + names.slice(1);
/** Who a shared dish is for and who pays for it, in one sentence each. */
export function splitSays(g: Group, l: SharedLine) {
  const name = naming(g), host = g.people.find(p => p.host)!;
  const eat = l.everybody ? 'For everybody' : `For ${listed(l.eat.map(name))}`;
  const pay = l.pay === 'host' ? `${start(name(host.id))} ${host.id === g.me ? 'cover' : 'covers'} it` : l.pay === 'custom' ? `Paid by ${Object.entries(l.parts ?? {}).filter(([, n]) => n > 0).map(([id, n]) => `${name(id)} ${plural(n, 'portion', 'portions')}`).join(', ')}` : l.eat.length === 1 ? 'Paid by who eats it' : `Split evenly between ${plural(l.eat.length, 'person', 'people')}`;
  return { eat, pay };
}
export const SETTLED: Record<Group['settle']['mode'], [string, string]> = {
  individual: ['Everyone pays for their own food', 'What each person chose, and their part of anything shared.'], equal: ['Split equally', 'The whole bill divided by the number of people, whatever each of them eats.'],
  host: ['The host pays for everything', 'Nobody else pays anything.'], custom: ['Split by portions', 'The host sets how many equal portions of the bill each person pays.'] };

/** How many equal portions each person takes. */
function Portions({ g, parts, set }: { g: Group, parts: Parts, set: (p: Parts) => void }) {
  const all = g.people.reduce((n, p) => n + (parts[p.id] ?? 0), 0);
  return <><ul className="gportions">{g.people.map(p => { const n = parts[p.id] ?? 0; return <li key={p.id}><Face of={p} /><span>{p.name}{p.id === g.me && ' (you)'}</span><div className="stepper sm" role="group" aria-label={'Portions of ' + p.name}><button type="button" disabled={!n} onClick={() => set({ ...parts, [p.id]: n - 1 })} aria-label={'One fewer for ' + p.name}><Icon name="minus" size={18} /></button><b aria-live="polite">{n}</b><button type="button" disabled={n > 19} onClick={() => set({ ...parts, [p.id]: n + 1 })} aria-label={'One more for ' + p.name}><Icon name="plus" size={18} /></button></div></li>; })}</ul>
    <p className={all ? 'soft small' : 'no small'}>{all ? `${plural(all, 'portion', 'portions')} in all. Each person pays their number of them.` : 'Give at least one portion to somebody.'}</p></>;
}
const given = (parts: Parts) => Object.fromEntries(Object.entries(parts).filter(([, n]) => n > 0));
const Way = ({ name, value, now, set, title, text }: { name: string, value: string, now: string, set: () => void, title: string, text: string }) => <label className="gway"><input type="radio" name={name} value={value} checked={now === value} onChange={set} /><span><b>{title}</b><small>{text}</small></span></label>;

/** For the host: a dish for the table, new or already there. */
export function ShareDialog({ g, dish, line, act }: { g: Group, dish: { id: string, name: string, price: number, /** Fits everybody. */ table?: boolean }, line?: SharedLine, act: Act }) {
  const ui = useUi(), [eat, setEat] = useState(() => line ? line.eat : dish.table === false ? [g.me] : g.people.map(p => p.id)), [pay, setPay] = useState<Pay>(line?.pay ?? 'equal'), [parts, setParts] = useState<Parts>(line?.parts ?? {}), [busy, setBusy] = useState(false);
  const everybody = eat.length === g.people.length, ok = eat.length > 0 && (pay !== 'custom' || Object.values(parts).some(n => n > 0));
  const save = async () => {
    setBusy(true);
    const split = { eat: everybody ? null : eat, pay, ...(pay === 'custom' ? { parts: given(parts) } : {}) };
    const done = await act('items', line ? { operation: 'share', dish_id: dish.id, split } : { operation: 'add', shared: true, split, items: [{ dish_id: dish.id, quantity: 1, expected_price: dish.price }] }, line ? 'Changed. Whoever pays another amount is asked to look again.' : `${dish.name} is on the table.`);
    setBusy(false);
    if (done) ui.close();
  };
  return <Dialog title={line ? `Who shares ${dish.name}?` : `Share ${dish.name}`} onClose={ui.close}><p className="soft">{inr(dish.price)} for one. Each person here can still take themselves off it.</p>
    {dish.table === false && !line && <p className="pnote"><Icon name="info" size={19} />This does not fit everybody, so choose who it is for.</p>}
    <fieldset className="gwho1"><legend>Who eats it?</legend><div className="opts">{g.people.map(p => <label key={p.id}><input type="checkbox" checked={eat.includes(p.id)} onChange={() => setEat(eat.includes(p.id) ? eat.filter(x => x !== p.id) : [...eat, p.id])} /><span>{p.name}{p.id === g.me && ' (you)'}</span></label>)}</div></fieldset>
    <fieldset className="gwho1"><legend>Who pays for it?</legend><Way name="pay" value="equal" now={pay} set={() => setPay('equal')} title="Those who eat it, equally" text={eat.length > 1 ? `About ${inr(Math.ceil(dish.price * (line?.quantity ?? 1) * 100 / eat.length) / 100)} each now.` : 'One person eats it and pays for it.'} /><Way name="pay" value="host" now={pay} set={() => setPay('host')} title="I cover it" text="Nobody else pays for this dish." /><Way name="pay" value="custom" now={pay} set={() => setPay('custom')} title="By portions" text="You say how many portions of it each person pays." />
      {pay === 'custom' && <Portions g={g} parts={parts} set={setParts} />}</fieldset>
    <p className="soft small">Paying never puts food on somebody’s plate. The dish has to fit everybody who eats it, whoever pays.</p>
    <button className="btn go wide" disabled={busy || !ok} onClick={() => void save()}>{line ? 'Save' : 'Put it on the table'}</button></Dialog>;
}
/** For the host: how the bill of the whole order is divided. */
export function SettleDialog({ g, act }: { g: Group, act: Act }) {
  const ui = useUi(), [mode, setMode] = useState(g.settle.mode), [parts, setParts] = useState<Parts>(g.settle.parts ?? Object.fromEntries(g.people.map(p => [p.id, 1]))), [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const done = await act('settle', { expected_version: g.version, mode, ...(mode === 'custom' ? { parts: given(parts) } : {}) }, 'Changed. Whoever pays another amount is asked to look again.');
    setBusy(false);
    if (done) ui.close();
  };
  const n = g.people.length, me = g.people.find(p => p.id === g.me)!, some = g.total > 0;
  /** Each way with what it comes to now, so nobody has to work it out. */
  const text = { individual: SETTLED.individual[1] + (some ? ` You pay ${inr(+(me.own + me.shared).toFixed(2))} now.` : ''), equal: `The whole bill divided by ${n}, whatever each person eats.${some ? ` About ${inr(Math.ceil(g.total * 100 / n) / 100)} each now.` : ''}`,
    host: `You pay ${some ? `the whole ${inr(g.total)}` : 'the whole order'}. Nobody else pays anything.`, custom: 'You set how many equal portions of the bill each person pays.' };
  return <Dialog title="Who pays what?" onClose={ui.close}><p className="soft">For the whole order of {inr(g.total)}. It changes what each person pays and never what they may eat.</p>
    <fieldset className="gwho1"><legend className="sr">Way to settle</legend>{(Object.keys(SETTLED) as Group['settle']['mode'][]).map(k => <Way key={k} name="settle" value={k} now={mode} set={() => setMode(k)} title={k === 'host' ? 'I pay for everything' : SETTLED[k][0]} text={text[k]} />)}{mode === 'custom' && <Portions g={g} parts={parts} set={setParts} />}</fieldset>
    <p className="soft small">Nobody’s part may pass their own limit. If it would, nothing changes and you are told, without whose limit it is. Everybody whose part changes has to say again that they are done.</p>
    <button className="btn go wide" disabled={busy || mode === 'custom' && !Object.values(parts).some(n => n > 0)} onClick={() => void save()}>Save</button></Dialog>;
}
/** How the bill is settled, for everybody to read. */
export function Settled({ g, act, busy, small }: { g: Group, act: Act, busy: boolean, small?: boolean }) {
  const ui = useUi(), name = naming(g), open = g.status === 'open', { mode, parts } = g.settle;
  if (g.people.length < 2) return null;
  const says = mode === 'custom' ? Object.entries(parts ?? {}).filter(([, n]) => n > 0).map(([id, n]) => `${name(id)} ${n}`).join(', ') : mode === 'host' && g.host ? 'You pay the whole order.' : SETTLED[mode][1];
  return <div className={'gsettle' + (small ? ' small' : '')}><div><h3>Who pays what</h3><b>{mode === 'host' && g.host ? 'You pay for everything' : SETTLED[mode][0]}</b><span className="soft">{says}</span></div>{g.host && open && <button className="btn line" disabled={busy} onClick={() => ui.show(<SettleDialog g={g} act={act} />)}>Change<span className="sr"> how the bill is split</span></button>}</div>;
}
/** One's own yes or no to a shared dish. */
export function Mine({ g, line, act, busy }: { g: Group, line: SharedLine, act: Act, busy: boolean }) {
  if (g.status !== 'open' || g.people.length < 2) return null;
  const inside = line.eat.includes(g.me), pays = line.pay === 'custom' && !!line.parts?.[g.me];
  return <button className="link" disabled={busy} onClick={() => void act('involve', { dish_id: line.dish_id, in: !(inside || pays) }, inside || pays ? `You are off ${line.name}.` : `You share ${line.name}.`)}>{inside || pays ? 'Not for me' : 'Share it too'}<span className="sr">: {line.name}</span></button>;
}
export const Split = ({ g, line, children }: { g: Group, line: SharedLine, children?: ReactNode }) => { const { eat, pay } = splitSays(g, line); return <div className="gsplit"><p>{eat}. {pay}.</p>{children}</div>; };
