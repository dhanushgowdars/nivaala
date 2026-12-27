import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Combination, Dish, Plan, Reply } from './api.ts';
import { ReceiptFacts } from './again.tsx';
import { Lists, Minutes } from './food.tsx';
import { Compared, PlanCard } from './planview.tsx';
import { Rich } from './rich.tsx';
import { Source } from './sky.tsx';
import { DietMark, Heat, Icon, Photo, Rating } from './ui.tsx';
import { day, inr, whole } from './words.ts';

// How Genie's replies are laid out (9B.2). The server sends what a reply is about as data, and that is what is drawn. Words are only set
// apart where the server names them itself, so nothing is guessed from a sentence. past: kept to read, with nothing that leads or orders.

/** The names in a reply, so they stand out in its words too. */
export const namesOf = (r: Reply) => [...new Set([...r.options ?? [], ...r.meals?.flatMap(m => [...m.items, { name: m.restaurant }]) ?? [], ...r.plans?.options.flatMap(p => p.parts.flatMap(m => [...m.items, { name: m.restaurant }])) ?? [], ...r.order?.items ?? [], ...r.cart?.items ?? [],
  ...r.repeat?.items ?? [], ...r.tradeoff?.choices.map(c => c.dish) ?? []].map(d => d.name).concat(r.options?.map(d => d.restaurant) ?? [], r.order ? [r.order.restaurant.name] : [], r.cart?.items[0] ? [r.cart.items[0].restaurant_name] : []))];
const mealLine = /: total ₹[\d.]+, (?:about|lagbhag) \d+ min/;
/** The words of a reply about meals without everything that has a place of its own on the page. */
export function besides(text: string, r: Reply) {
  const s = r.said, lead = s?.lead && text.includes(s.lead) ? s.lead : undefined;
  const rest = [r.plans?.text, lead, s?.reason, ...s?.notes ?? [], s?.checked, s?.ask, r.memory?.says, r.daytime?.says, r.weather?.says, r.aside].reduce<string>((all, x) => x ? all.replace(x, '') : all, text)
    .split('\n').filter(l => !mealLine.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { lead, rest };
}
/** What is good to know about an answer, in small lines. Each of them is a sentence of the server. */
export function Notes({ of: r, past, extra = [] }: { of: Reply, past?: boolean, extra?: string[] }) {
  const list: ReactNode[] = [...(r.said?.notes ?? []), ...extra].map(n => <li key={n}><Icon name="info" size={18} /><span>{n}</span></li>);
  const kept = r.said?.checked?.replace(/^(?:Checked|Check kiya): /, '');
  return <ul className="rnotes">{kept && <li><Icon name="shield" size={18} /><span>{r.language === 'hi' ? 'Aapki limits ke andar: ' : 'Kept to your limits: '}{kept}</span></li>}
    {r.memory && <li><Icon name="history" size={18} /><span>{r.memory.says}{!past && <> <Link to="/profile">See what Genie remembers</Link></>}</span></li>}
    {r.daytime && <li><Icon name="clock" size={18} /><span>{r.daytime.says}</span></li>}
    {r.surprise && <li><Icon name="star" size={18} /><span>{r.surprise.says}</span></li>}
    {r.weather && <li><Icon name="info" size={18} /><span>{r.weather.says}{r.weather.report && <> <Source of={r.weather.report} /></>}</span></li>}{list}
    {r.aside && <li><Icon name="info" size={18} /><span>{r.aside}</span></li>}</ul>;
}

/** One meal of one kitchen in the form of a plan, so both are drawn and compared alike. */
const asPlan = (m: Combination, complete: boolean): Plan => ({ kind: 'one', total: m.total, left: m.left, minutes: m.minutes, missing: [], why: m.why, complete, versus: m.versus, cheapest: m.cheapest, soonest: m.soonest, rated: m.rated, parts: [m] });
/** Reasons a label or the amounts already give are not repeated. */
const why = (p: Plan) => p.why.filter(w => !(p.missing.length && /^without | ke bina$|in place of| ki jagah /.test(w)) && !(p.cheapest && /^(?:the lowest total|inmein sabse kam total)/.test(w)) && !(p.soonest && /^(?:the quickest|inmein sabse jaldi)[^a]*$/.test(w)) && !(p.versus && /^(?:₹[\d.,]+ (?:less|kam)|about \d+ min(?:utes)? sooner)$/.test(w)));
type Part = Plan['parts'][number];
type Acts = { /** Under one dish. */ part?: (d: Part['items'][number], plan: number, kitchen: number) => ReactNode, inside?: (m: Part, plan: number, kitchen: number) => ReactNode, under?: (p: Plan, plan: number) => ReactNode };
/** Meals or plans to choose between: what differs first, then each of them with all it holds. */
function Choices({ list, name, limit, spent, past, first, small, acts = {} }: { list: Plan[], name: string, limit: number, spent?: number, past?: boolean, /** Everything that was asked for is there, so one can be recommended. */ first: boolean, small?: boolean, acts?: Acts }) {
  const label = (i: number) => list.length > 1 ? `${name} ${i + 1}` : `The ${name.toLowerCase()}`;
  return <><Compared of={list} name={label} />
    <div className={'pgrid chat n' + Math.min(list.length, 4) + (small ? ' slimmer' : '')}>{list.map((p, i) => { const reasons = why(p), kitchens = p.parts.length > 1; return <PlanCard key={i} of={p} name={label(i)} label={kitchens || name === 'Plan' ? `${name} ${i + 1}` : `${name} ${i + 1} from ${p.parts[0]!.restaurant}`} first={first && i === 0 && list.length > 1} limit={limit} spent={spent} past={past} base={`${name.toLowerCase()} 1`} why={reasons.join(', ')}
      part={acts.part && ((d, k) => acts.part!(d, i, k))} inside={acts.inside && ((m, k) => acts.inside!(m, i, k))}>{acts.under?.(p, i)}</PlanCard>; })}</div></>;
}
export function MealChoices({ of: r, ...rest }: { of: Reply, past?: boolean, small?: boolean, acts?: Acts }) {
  const list = r.meals!.map(m => asPlan(m, !r.said?.reason));
  return <Choices list={list} name="Meal" limit={r.meals![0]!.limit} first={!r.said?.reason} {...rest} />;
}
export function PlanChoices({ of: r, ...rest }: { of: Reply, past?: boolean, small?: boolean, acts?: Acts }) {
  return <Choices list={r.plans!.options} name="Plan" limit={r.plans!.limit} spent={r.plans!.spent} first={!r.plans!.options[0]?.missing.length} {...rest} />;
}
/** What could not be had, said once and where it cannot be missed. */
export const Missing = ({ children }: { children: string }) => <div className="rmiss"><Icon name="alert" size={20} /><Rich className="">{children}</Rich></div>;

/** An earlier order beside what it would be today. */
export function RepeatView({ of: plan, hi }: { of: NonNullable<Reply['repeat']>, hi: boolean }) {
  const list = plan.items.filter(i => plan.chosen.includes(i.dish_id)), why = { gone: 'No longer sold', closed: 'The kitchen is closed now', city: 'Not delivered to your city', diet: 'Does not fit your diet', allergen: 'Lists something you avoid', dish_limit: 'Over your limit for one dish', avoided: 'Food you asked to leave out' };
  const was = list.reduce((n, i) => n + i.was * i.quantity, 0), known = list.filter(i => i.price !== undefined && !i.problems.length), now = known.reduce((n, i) => n + i.price! * i.quantity, 0);
  return <section className="rrep" aria-label="The earlier order today"><div className="ptable"><table><caption className="sr">Prices then and now</caption><thead><tr><th scope="col">{plan.restaurant.name}</th><th scope="col">{hi ? 'Pehle diya' : 'Previously paid'}<small className="soft">{day(plan.placed_at)}</small></th><th scope="col">{hi ? 'Abhi ka price' : 'Current price'}<small className="soft">{hi ? 'Aaj' : 'Today'}</small></th></tr></thead>
    <tbody>{list.map(i => <tr key={i.dish_id}><th scope="row">{i.quantity} × {i.name}{i.problems.length > 0 && <small className="no">{i.problems.map(p => why[p]).join('. ')}</small>}{i.replacement && <small>Instead: {i.replacement.name}, {inr(i.replacement.price)}{i.replacement.restaurant_id !== plan.restaurant.id && `, from ${i.replacement.restaurant}`}</small>}{!i.replacement && i.cheaper && <small>For less: {i.cheaper.name}, {inr(i.cheaper.price)}{i.cheaper.restaurant_id !== plan.restaurant.id && `, from ${i.cheaper.restaurant}`}</small>}</th>
      <td>{inr(+(i.was * i.quantity).toFixed(2))}</td><td>{i.problems.length || i.price === undefined ? 'Not available' : <><b>{inr(+(i.price * i.quantity).toFixed(2))}</b>{i.price !== i.was && <small className={i.price < i.was ? 'gain' : ''}>{inr(+(Math.abs(i.price - i.was) * i.quantity).toFixed(2))} {i.price < i.was ? 'less' : 'more'}</small>}</>}</td></tr>)}</tbody>
    {list.length > 1 && known.length === list.length && <tfoot><tr><th scope="row">Total</th><td>{inr(+was.toFixed(2))}</td><td><b>{inr(+now.toFixed(2))}</b></td></tr></tfoot>}</table></div></section>;
}
export const ReceiptView = ({ of }: { of: NonNullable<Reply['receipt']> }) => of.receipt ? <section className="receipt open" aria-label="Safety receipt"><ReceiptFacts of={of.receipt} /></section> : null;

/** A dish as it was found then. It cannot be opened, added or ordered. */
const PastDish = ({ of: d }: { of: Dish }) => <li><Photo name={d.name} sizes="88px" /><div><h4>{d.name}</h4><p className="soft">{d.restaurant}{d.restaurant_rating !== undefined && <> <Rating of={d.restaurant_rating} what="Kitchen rated" /></>}</p>
  <p className="facts"><DietMark type={d.veg_type} /><b>{inr(d.price)}</b><Minutes of={d.minutes} /><Rating of={d.rating} what="Dish rated" /><Heat level={d.spice} /></p><Lists dish={d} /></div></li>;
/** An answer from another delivery city. All that was recorded is kept to read, and the one way on is to look again where the person is now. */
export function Earlier({ of: r, text, city, words, at, busy, voice, small, onFind }: { of: Reply & { at?: string }, text: string, /** Where they order now. */ city: string, /** What looks for the same here. Empty when it was not about food. */ words: string, at?: string, busy: boolean, voice: ReactNode, small?: boolean, onFind: () => void }) {
  const food = !!(r.options?.length || r.meals?.length || r.plans?.options.length), { lead, rest } = r.meals || r.plans ? besides(text, r) : { lead: undefined, rest: text };
  const told = r.options?.length ? rest.split('\n').filter(l => !/^\s*\d+[.)]\s/.test(l) && !/^(?:Checked|Check kiya|Which one|Kaunsa)/.test(l)).join('\n').trim() : rest;
  return <div className="earlier"><p className="etag"><Icon name="history" size={17} /><span><b>From {r.city}</b>{at && `, ${day(at).toLowerCase()}`}. To read only, because you order in {city} now.</span></p>
    <div className="rhead"><Rich title names={namesOf(r)}>{[lead ?? (r.plans ? r.said?.reason : undefined), told].filter(Boolean).join('\n') || 'What I found then'}</Rich>{voice}</div>
    {lead && r.said?.reason && <Missing>{r.said.reason}</Missing>}
    {r.meals && <MealChoices of={r} past small={small} />}{r.plans && <PlanChoices of={r} past small={small} />}
    {!r.meals && !r.plans && !!r.options?.length && <ul className="pdishes">{r.options.map(d => <PastDish key={d.id} of={d} />)}</ul>}
    {food && <p className="soft small">Prices, times and what was open are from that moment{r.looking && `, within ${inr(whole(r.looking.max_price))}`}.</p>}
    {food && words && <div className="efind"><button className="btn go" disabled={busy} onClick={onFind}><Icon name="search" size={19} />Find similar meals in {city}</button><p className="soft small">Asks for “{words}” with today’s menus and your limits.</p></div>}</div>;
}
