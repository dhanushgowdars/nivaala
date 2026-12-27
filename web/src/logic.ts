import type { Change, Dish, Limits, Order, Reply, Status } from './api.ts';
import { allergen, capital, DIETS, foodName, inr, listed, version, whole, within } from './words.ts';

/* Everything here is arithmetic on facts the server sent. Nothing is estimated, and a sentence is only written for a real difference. */

const facts: [string, (d: Dish) => number | undefined][] = [['Lowest price', d => -d.price], ['Fastest', d => d.minutes === undefined ? undefined : -d.minutes], ['Highest rated', d => d.rating]];
/** Which of these is cheapest, fastest or best rated. Nothing is marked when they are all equal. */
export function wins(dishes: Dish[]) {
  const out = new Map<string, string[]>();
  for (const [label, read] of facts) {
    const known = dishes.map(read).filter(v => v !== undefined), best = Math.max(...known);
    if (new Set(known).size > 1) for (const d of dishes) if (read(d) === best) out.set(d.id, [...out.get(d.id) ?? [], label]);
  }
  return out;
}

/** The same marks for a list of versions, where a mark shared by several would only repeat itself. */
export function best(dishes: Dish[]) {
  const all = [...wins(dishes)], held = (label: string) => all.filter(([, l]) => l.includes(label)).length;
  return new Map(all.map(([id, labels]) => [id, labels.filter(l => held(l) === 1)]));
}

const join = (parts: string[]) => parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1);
/** What `to` gives and costs compared with `from`. */
export function differences(from: Dish, to: Dish) {
  const price = +(from.price - to.price).toFixed(2), time = from.minutes === undefined || to.minutes === undefined ? 0 : from.minutes - to.minutes;
  const rated = from.rating === undefined || to.rating === undefined ? 0 : +(to.rating - from.rating).toFixed(1);
  const minutes = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;
  return {
    price, time, rated,
    gains: [price > 0 && `save ${inr(price)}`, time > 0 && `receive your order ${minutes(time)} sooner`, rated > 0 && `get a dish rated ${rated.toFixed(1)} higher`].filter((x): x is string => !!x),
    costs: [price < 0 && `pay ${inr(-price)} more`, time < 0 && `wait ${minutes(-time)} longer`, rated < 0 && `get a dish rated ${(-rated).toFixed(1)} lower`].filter((x): x is string => !!x)
  };
}
export const sentence = (parts: string[]) => { const text = join(parts); return text.slice(0, 1).toUpperCase() + text.slice(1); };

/** The most useful comparison in a group: the dish that wins most, against the strongest of the others, or against one already recommended. */
export function tradeoff(dishes: Dish[], against?: Dish) {
  const won = wins(dishes);
  if (dishes.length < 2 || !won.size) return;
  const count = (d: Dish) => won.get(d.id)?.length ?? 0;
  const [pick, ...rest] = [...dishes].sort((a, b) => count(b) - count(a) || a.price - b.price || (a.minutes ?? 0) - (b.minutes ?? 0));
  const rival = against && against !== pick ? against : rest.sort((a, b) => count(b) - count(a) || (b.rating ?? 0) - (a.rating ?? 0) || a.price - b.price)[0]!;
  const all = differences(rival, pick!);
  return all.gains.length ? { pick: pick!, rival, ...all } : undefined;
}

/** The same differences as short labels, each saying which way it goes. */
export type Delta = { icon: 'rupee' | 'clock' | 'star', text: string, good: boolean };
export function deltas({ price, time, rated }: { price: number, time: number, rated: number }): Delta[] {
  const out: Delta[] = [];
  if (price) out.push({ icon: 'rupee', text: `${inr(Math.abs(price))} ${price > 0 ? 'less' : 'more'}`, good: price > 0 });
  if (time) out.push({ icon: 'clock', text: `${Math.abs(time)} min ${time > 0 ? 'sooner' : 'later'}`, good: time > 0 });
  if (rated) out.push({ icon: 'star', text: `Dish rated ${Math.abs(rated).toFixed(1)} ${rated > 0 ? 'higher' : 'lower'}`, good: rated > 0 });
  return out.sort((a, b) => Number(b.good) - Number(a.good));
}

/** One kitchen may list the same version name twice. They are separate dishes, so each says what sets it apart. */
export function unlike(dishes: Dish[]) {
  const out = new Map<string, string>();
  for (const d of dishes) {
    const twins = dishes.filter(x => x.id !== d.id && x.restaurant_id === d.restaurant_id && x.name === d.name);
    if (!twins.length) continue;
    const least = (read: (x: Dish) => number | undefined) => { const mine = read(d); return mine !== undefined && twins.every(t => { const theirs = read(t); return theirs !== undefined && mine < theirs; }); };
    const words = [least(x => x.price) && 'cheaper', least(x => x.minutes) && 'quicker', least(x => x.rating === undefined ? undefined : -x.rating) && 'better rated', least(x => x.spice) && 'milder', least(x => -x.spice) && 'spicier'].filter((x): x is string => !!x);
    if (!words.length) words.push(...[least(x => -x.price) && 'dearer', least(x => x.minutes === undefined ? undefined : -x.minutes) && 'slower', least(x => x.rating) && 'lower rated'].filter((x): x is string => !!x));
    const same = twins.every(t => t.price === d.price && t.minutes === d.minutes && t.rating === d.rating && t.spice === d.spice);
    out.set(d.id, words.length ? `The ${join(words)} ${label(d)}` : same ? `Listed twice with the same details` : `Another ${label(d)}`);
  }
  return out;
}

/** Other versions worth a look from this one. A version that wins in several ways is one choice, not several. */
export function better(from: Dish, all: Dish[]) {
  // Ties go to the version already on the page, so it is never offered against itself on equal terms.
  const list = [from, ...all.filter(d => d.id !== from.id)], top = (of: (d: Dish) => number) => list.reduce((a, b) => of(b) > of(a) ? b : a);
  const found = [top(d => -d.price), top(d => -(d.minutes ?? Infinity)), top(d => d.rating ?? 0)].filter(d => d.id !== from.id);
  return [...new Set(found)].map(to => ({ to, ...differences(from, to) })).filter(x => x.gains.length);
}

/** What a search looked for, read from the tool call itself. */
export type Asked = { cuisine?: string, min_spice?: number, max_spice?: number, max_price?: number, max_eta_minutes?: number, min_rating?: number, suits?: string[], category?: string };
/** What was asked for and what this kind of dish usually is. A plain wish for food is not repeated. */
const FITS: Record<string, string> = { filling: 'a main dish', light: 'a lighter dish', breakfast: 'suits breakfast', lunch: 'suits lunch', dinner: 'suits dinner', snacks: 'a snack', late: 'suits a late meal', dessert: 'a dessert' };
export type Reason = { icon: 'rupee' | 'clock' | 'check' | 'chilli' | 'star', short: string, what: string, why: string };
/** Why a dish fits what was asked for. Conditions nobody set are left out, so the card's own facts are not repeated. */
export function reasons(dish: Dish, limits?: Limits, asked: Asked = {}, group: Dish[] = [], before?: Dish): Reason[] {
  const order = limits?.order;
  const most = Math.min(order?.max_dish_price ?? Infinity, order?.max_total ?? Infinity, asked.max_price ?? Infinity);
  const avoided = [...new Set([...limits?.saved.allergens ?? [], ...order?.allergens ?? []])];
  const none = avoided.map(allergen).join(' or ');
  const diet = order?.diet ?? limits?.saved.diet;
  const spare = +(whole(most) - dish.price).toFixed(2);
  const trip = dish.prep === undefined ? '' : `${dish.prep} to cook and ${dish.travel} to travel`;
  const out: Reason[] = [];
  // After "cheaper", "milder" or "faster", what counts is the change from the dish before.
  if (before && before.id !== dish.id) {
    const { price, time } = differences(before, dish), than = `than ${before.name}`;
    if (price > 0) out.push({ icon: 'rupee', short: `${inr(price)} less ${than}`, what: `${inr(price)} less ${than}`, why: `${inr(dish.price)} instead of ${inr(before.price)}` });
    if (dish.spice < before.spice) out.push({ icon: 'chilli', short: `milder ${than}`, what: `Milder ${than}`, why: `Spice ${dish.spice} instead of ${before.spice}` });
    if (time > 0) out.push({ icon: 'clock', short: `${time} min sooner ${than}`, what: `${time} min sooner ${than}`, why: `${dish.minutes} minutes instead of ${before.minutes}` });
  }
  if (asked.max_eta_minutes && dish.minutes !== undefined && dish.minutes <= asked.max_eta_minutes) out.push({ icon: 'clock', short: dish.minutes < asked.max_eta_minutes ? `${asked.max_eta_minutes - dish.minutes}\u00a0min before your ${asked.max_eta_minutes}` : `in your ${asked.max_eta_minutes}\u00a0minutes`, what: `${dish.minutes} minutes, within your ${asked.max_eta_minutes}`, why: trip });
  if (asked.min_spice !== undefined && dish.spice >= asked.min_spice) out.push({ icon: 'chilli', short: `spice\u00a0${dish.spice}\u00a0of\u00a05`, what: `Spice ${dish.spice} of 5`, why: `You asked for ${asked.min_spice} or more` });
  else if (asked.max_spice !== undefined && dish.spice <= asked.max_spice) out.push({ icon: 'chilli', short: `mild, spice\u00a0${dish.spice}\u00a0of\u00a05`, what: `Spice ${dish.spice} of 5`, why: `You asked for ${asked.max_spice} or less` });
  // The filter is about the kitchen, so the kitchen's rating is the one that is named.
  if (asked.min_rating && dish.restaurant_rating !== undefined && dish.restaurant_rating >= asked.min_rating) out.push({ icon: 'star', short: `kitchen rated ${dish.restaurant_rating.toFixed(1)}`, what: `Kitchen rated ${dish.restaurant_rating.toFixed(1)}`, why: `You asked for ${asked.min_rating} or more` });
  // After what was asked for. That it is affordable is the least of the reasons.
  if (Number.isFinite(most) && spare >= 0) out.push({ icon: 'rupee', short: spare ? `leaves ${inr(spare)} of your\u00a0${inr(whole(most))}` : `exactly your\u00a0${inr(whole(most))}`, what: `${inr(dish.price)}, ${within(most)}`, why: spare ? `${inr(spare)} left with this dish alone` : 'Nothing left over' });
  if (avoided.length) out.push({ icon: 'check', short: `no ${none} listed`, what: `No ${none} listed`, why: dish.allergens.length ? `The kitchen lists ${listed(dish.allergens)}` : 'The kitchen lists no allergens' });
  if (asked.suits?.length) { const said = asked.suits.map(s => FITS[s]).filter(Boolean); if (said.length) out.unshift({ icon: 'check', short: said.join(', '), what: capital(said.join(', ')), why: 'By the kind of dish. Portion sizes are not listed' }); }
  if (diet && diet !== 'nonveg') out.push({ icon: 'check', short: DIETS[diet].toLowerCase(), what: DIETS[diet], why: order?.diet ? 'You asked for this order' : 'From your profile' });
  if (group.length > 1) {
    const words: Record<string, [Reason['icon'], string]> = { 'Lowest price': ['rupee', 'cheapest'], Fastest: ['clock', 'fastest'], 'Highest rated': ['star', 'best rated'] };
    const all = wins(group), tied = (label: string) => group.filter(d => all.get(d.id)?.includes(label)).length > 1 ? 'joint ' : '';
    for (const label of all.get(dish.id) ?? []) { const [icon, word] = words[label]!; out.push({ icon, short: `${tied(label)}${word} of these ${group.length}`, what: `The ${tied(label)}${word} of these ${group.length}`, why: icon === 'clock' ? trip : '' }); }
  }
  return out;
}

/** What a choice moves, in the direction it moves. The limit that was set stays readable beside it. */
export const moved = ({ limit, from, to, by }: Change): { icon: 'rupee' | 'clock' | 'star' | 'chilli', text: string } => limit === 'price' ? { icon: 'rupee', text: by > 0 ? `${inr(by)} over your ${inr(whole(from))}` : `Not under ${inr(whole(from))}` }
  : limit === 'time' ? { icon: 'clock', text: `${by} min over your ${from}` } : limit === 'rating' ? { icon: 'star', text: `Kitchen rated ${to}, you asked for ${from}` } : { icon: 'chilli', text: `Spice ${to}, you asked for ${from}` };

/** What an answer says besides its list, which the cards show. The empty lines around the list go with it. */
export function prose(text: string) {
  const lines = text.split('\n'), listed = (line?: string) => line !== undefined && /^\s*(?:\d+[.)]|Checked:|Check kiya:)\s/.test(line);
  const said = (from: number, step: 1 | -1) => { let i = from + step; while (lines[i]?.trim() === '') i += step; return lines[i]; };
  return lines.filter((line, i) => !listed(line) && (line.trim() || !listed(said(i, 1)) && !listed(said(i, -1)))).join('\n').trim();
}
/** The first line above a list, from the listed facts only. */
export function opening(dishes: Dish[], hi: boolean) {
  const [first] = dishes;
  if (!first) return '';
  const time = (d: Dish) => d.minutes === undefined ? '' : hi ? `, lagbhag ${d.minutes} minute` : `, about ${d.minutes} minutes`;
  const lead = hi ? `${first.name} sabse sahi match hai: ${inr(first.price)}${time(first)}.` : `${first.name} is the closest match at ${inr(first.price)}${time(first)}.`;
  const won = wins(dishes), other = (label: string) => won.get(first.id)?.includes(label) ? undefined : dishes.find(d => won.get(d.id)?.includes(label));
  const cheap = other('Lowest price'), quick = other('Fastest');
  if (cheap && cheap === quick) return lead + (hi ? ` ${cheap.name} in sab mein sasta hai aur jaldi aayega.` : ` ${cheap.name} is cheaper and faster.`);
  const more = [cheap && (hi ? `${cheap.name} in sab mein sabse sasta hai, ${inr(cheap.price)}` : `${cheap.name} is the cheapest of these at ${inr(cheap.price)}`), quick && (hi ? `${quick.name} in sab mein sabse jaldi aayega, ${quick.minutes} minute mein` : `${quick.name} is the fastest of these at ${quick.minutes} minutes`)].filter(Boolean);
  return more.length ? `${lead} ${more.join(hi ? ', aur ' : ', and ')}.` : lead;
}
/** The same cart as in the card below, so the words leave it out and never contradict a later change. */
export const withoutCart = (text: string) => text.replace(/(?:^|\s)(?:Your cart has|Aapke cart mein)\s[^\n]*?Total ₹[\d,]+(?:\.\d+)?\./g, '').trim();
/** The first sentence of a reply where it can stand as its heading, and what follows it. Long ones and lists have none. */
export function headline(text: string): [string, string] {
  const all = text.trim(), end = all.indexOf('\n'), line = end < 0 ? all : all.slice(0, end), below = end < 0 ? '' : all.slice(end + 1);
  if (/^\s*(?:[-*•|#]|\d+[.)]\s)/.test(line)) return ['', all];
  // A point inside a number or before a small letter ends no sentence.
  const cut = /[.!?](?=\s+[\p{Lu}₹“"'\d]|\s*$)/u.exec(line), first = (cut ? line.slice(0, cut.index + 1) : line).trim();
  return first.length > 120 ? ['', all] : [first.replace(/:$/, ''), [line.slice(first.length).trim(), below].filter(Boolean).join('\n').trim()];
}
/** At most two sentences stand together. Lines that are lists or tables stay as they are. */
export const airy = (text: string) => text.split('\n').flatMap(line => /^\s*(?:[-*•|#]|\d+[.)]\s)|\|/.test(line) ? [line] : (line.match(/.+?[.!?](?=\s+[\p{Lu}₹“"'\d])\s+|.+$/gu) ?? [line]).reduce<string[]>((out, s, i) => { if (i % 2) out[out.length - 1] += s; else out.push(s); return out; }, []).flatMap((p, i) => i ? ['', p.trim()] : [p.trim()])).join('\n');
/** Words that change what was there before and say nothing by themselves. */
const follows = /^(?:please\s+)?(?:(?:show me |give me )?something (?:else|cheaper|new)|(?:make it |thoda |aur )?(?:cheap|sast|fast|quick|jaldi|less|more|mild|spicier|kam)|another|others?\b|kuch aur|koi aur|aur dikha|compare|add\b|remove|replace|swap|order\b|surprise|yes\b|no\b|not now|haan|nahi|ok|the (?:first|second|third|cheap|fast)|why\b|meal \d|plan \d|kitchen \d|[a-d]\b)/i;
/** The words that look for the same food again in another city: the last whole request before it, without the city it named. Where nobody made one,
    it is put together from what the cards record. */
export function similar(turns: { message: string, result?: Pick<Reply, 'city' | 'options' | 'meals' | 'plans' | 'looking'> }[], at: number, cities: readonly string[]) {
  const now = turns[at]?.result;
  if (!now) return '';
  for (let i = at; i >= 0 && turns[i]!.result?.city === now.city; i--) {
    const words = turns[i]!.message.trim(), r = turns[i]!.result!;
    if ((r.options?.length || r.meals?.length || r.plans?.options.length) && words.split(/\s+/).length > 1 && !follows.test(words))
      return cities.reduce((all, c) => all.replace(new RegExp(`\\s*\\b(?:in|at|near|from)\\s+${c}\\b|\\b${c}\\s+(?:mein|me|main)\\b\\s*`, 'gi'), ' '), words).replace(/\s+/g, ' ').trim();
  }
  const under = now.looking ? ` under ${inr(whole(now.looking.max_price))}` : '', parts = now.meals?.[0] ? [now.meals[0]] : now.plans?.options[0]?.parts ?? [];
  if (parts.length) {
    const items = parts.flatMap(p => p.items), mains = items.filter(i => i.role === 'whole' || i.role === 'curry').reduce((n, i) => n + i.quantity, 0);
    return `${items.every(i => i.veg_type === 'veg') ? 'vegetarian ' : ''}meal for ${mains || 1}${items.some(i => i.role === 'sweet') ? ' with dessert' : ''}${under || ` under ${inr(Math.ceil(now.meals?.[0]?.limit ?? now.plans!.limit))}`}`;
  }
  return now.options?.[0] ? foodName(now.options[0].name) + under : '';
}
/** Steps one after the other with the same name are one line that counts. All of them stay in "What Genie did". */
export function grouped<T extends { label: string, done: boolean, ok?: boolean, ms?: number }>(steps: T[]) {
  const out: (T & { times: number })[] = [];
  for (const s of steps) {
    const last = out.at(-1);
    if (last?.label === s.label && last.ok !== false && s.ok !== false) Object.assign(last, s, { times: last.times + 1, ms: s.ms === undefined ? undefined : (last.ms ?? 0) + s.ms });
    else out.push({ ...s, times: 1 });
  }
  return out;
}
export const label = (d: Pick<Dish, 'name'>) => version(d.name) ?? 'Regular listing';

export const ended = (s?: Status) => s === 'DELIVERED' || s === 'CANCELLED';
/** An order only moves forward. Of two copies the one with more steps counts, so a slow answer never takes a step back, and a repeated one changes nothing. */
export const later = (known: Order | undefined, next: Order) => known && known.history.length >= next.history.length ? known : next;
/** A reply keeps the words it was given. Once the order has moved on, only the sentence that names its old state is left out. */
export function current(text: string, then?: Order, now?: Order) {
  if (!then || !now || then.status === now.status) return text;
  const line = [`Your order from ${then.restaurant.name} is `, `${then.restaurant.name} ka order `];
  return text.split('\n').filter(l => !line.some(start => l.startsWith(start))).join('\n').replace(` Status ${then.status}.`, '');
}
