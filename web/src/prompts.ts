import type { Cart, Dish, Food, Limits } from './api.ts';
import { foodName, isKind, slug } from './words.ts';

/* Starting words for Genie, chosen from what this person could really order now. No AI is asked for them. */
export type Prompt = { text: string, icon: 'chilli' | 'rupee' | 'clock' | 'check' | 'star' | 'pot' | 'bag' | 'repeat', kind: string };
export type Known = { hour: number, /** The weather there now, when it is known. */ sky?: string, foods: Food[], limits?: Limits, cart?: Cart, last?: string, seen?: string[] };

const cuisineOf = (foods: Food[], cuisine: string) => foods.filter(f => isKind(f.best, cuisine));
/** Every prompt that would find something, the most fitting kinds first. */
export function prompts({ hour, sky, foods, limits, cart, last, seen = [] }: Known): Prompt[] {
  const out: Prompt[] = [], add = (kind: string, icon: Prompt['icon'], ...texts: (string | false | undefined)[]) => { for (const text of texts) if (text) out.push({ kind, icon, text }); };
  const budget = Math.min(limits?.saved.budget ?? Infinity, limits?.order.max_total ?? Infinity);
  const from = Math.min(...foods.map(f => f.from)), has = (test: (f: Food) => boolean) => foods.some(test);
  const under = (n: number) => from < n && n <= budget, meatless = ['veg', 'jain'].includes(limits?.order.diet ?? limits?.saved.diet ?? '');
  const late = hour >= 19 || hour < 4, called = (word: string) => foods.filter(f => f.name.toLowerCase().includes(word));
  if (cart?.items.length) {
    const top = [...cart.items].sort((a, b) => b.line_total - a.line_total)[0]!;
    // The kitchen's own menu is read when this is asked, so only a full budget rules it out.
    add('cart', 'bag', cart.remaining >= 60 && `What else can I add from ${top.restaurant_name}?`, `Is there something cheaper than ${foodName(top.name)}?`, top.spice_level > 1 && 'Find a less spicy alternative', 'Help me keep this order within my budget');
  }
  if (last && has(f => f.name === last)) add('again', 'repeat', `${last} again, like last time`);
  const recent = seen.map(s => foods.find(f => f.slug === s)).filter(f => !!f && f.kitchens > 1)[0];
  if (recent) add('seen', 'star', `Compare ${recent.name} from different kitchens`);
  const light = foods.filter(f => isKind(f.best, 'Healthy') || isKind(f.best, 'South Indian'));
  add('meal', 'pot', hour >= 5 && hour < 11 && (cuisineOf(foods, 'South Indian').length ? 'South Indian breakfast, not too spicy' : 'Suggest something for breakfast'), hour >= 11 && hour < 16 && under(300) && 'A filling lunch under ₹300',
    hour >= 11 && hour < 16 && under(200) && 'Lunch, 200 tak', hour >= 16 && hour < 19 && cuisineOf(foods, 'Street Food').length > 0 && 'Shaam ka street food, zyada teekha nahi', late && light.some(f => f.from < 250) && under(250) && 'Find me a light dinner under ₹250', late && called('biryani').length > 0 && 'Biryani for dinner, well rated');
  add('meal', 'pot', from * 2 <= 500 && under(500) && 'A complete meal under ₹500', late && from * 2 <= budget && 'Dinner for two');
  if (sky && sky !== 'neutral') add('weather', 'pot', 'Something good for this weather', { rainy: 'Baarish ho rahi hai, kuch accha dikhao', cool: 'Thand lag rahi hai, kuch accha dikhao', hot: 'Garmi hai, kuch halka dikhao' }[sky]);
  const quick = Math.ceil(Math.min(...foods.map(f => f.fastest)) / 5) * 5;
  add('time', 'clock', quick <= 40 && `What can I get in ${quick} minutes?`, 'What arrives fastest right now?', has(f => f.fastest <= 30) && 'Bhook lagi hai, 30 minute mein kya aayega?');
  add('taste', 'chilli', has(f => f.best.spice >= 3) && 'Aaj kuch spicy khana hai', has(f => f.best.spice >= 3) && under(300) && 'Something spicy under ₹300', has(f => f.best.spice <= 1) && 'Something mild and comforting');
  const sweet = cuisineOf(foods, 'Desserts');
  if (sweet.length) add('sweet', 'pot', hour >= 18 && 'Suggest something sweet after dinner', sweet.some(f => f.from <= 150) && budget >= 150 && 'Meetha kuch, 150 tak');
  add('price', 'rupee', under(150) && 'What is good under ₹150?', under(200) && 'Kuch accha, 200 tak');
  add('rated', 'star', meatless ? 'Show me the best-rated dishes' : has(f => f.best.veg_type === 'veg') && 'Show me the best-rated vegetarian dishes', called('paneer').length > 1 && 'Compare paneer dishes from nearby kitchens');
  return out;
}
/** A few at once, each about something different. `turn` moves on to others when the person asks for more, and never by itself. */
export function choose(all: Prompt[], count: number, turn: number) {
  const kinds = [...new Set(all.map(p => p.kind))];
  const by = (kind: string) => all.filter(p => p.kind === kind);
  // The order in hand and the hour matter most, so their kinds stay in front. The rest take turns.
  const front = kinds.filter(k => ['cart', 'again', 'weather', 'meal'].includes(k)), rest = kinds.filter(k => !front.includes(k));
  const turned = rest.map((_, i) => rest[(i + turn * Math.max(1, count - front.length)) % rest.length]!);
  return [...front, ...turned].slice(0, count).map((k, i) => by(k)[(turn + (i > front.length ? 1 : 0)) % by(k).length]!);
}
/* Kept under the person's own id, so the next one to sign in on this device never gets ideas from it. */
const mine = (user: string) => 'nivaala.seen:' + user;
export const seen = (user?: string): string[] => { try { return user ? JSON.parse(sessionStorage.getItem(mine(user)) ?? '[]') as string[] : []; } catch { return []; } };
export const see = (d: Pick<Dish, 'name'>, user?: string) => { try { if (user) sessionStorage.setItem(mine(user), JSON.stringify([...new Set([slug(d.name), ...seen(user)])].slice(0, 6))); } catch { /* private windows may refuse */ } };
