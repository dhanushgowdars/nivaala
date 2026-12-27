// What kind of food a dish is. The dataset has no field for this: it knows the cuisine of a kitchen, not of a dish, so a
// thali from a seafood kitchen would count as seafood. Everything here is derived from the name of the food by one table, the
// same in every city, and changes nothing in the catalogue. "Filling" and "light" are what the dish usually is on a table, a
// curry or a salad. They say nothing about portions, ingredients or nutrition, which no menu lists.

export const suitable = ['breakfast', 'lunch', 'dinner', 'snacks', 'late', 'dessert', 'filling', 'light', 'meal', 'savoury'] as const;
/** meal: something to eat for breakfast, lunch or dinner. savoury: anything but a dessert. Both follow from the others. */
export type Suit = typeof suitable[number];
export type Kind = { /** Dishes that are the same kind of food: two dosas, two biryanis. */ family: string,
  /** Where a person would look for it. The first is what it is, the others are where it is also at home. */ categories: string[], suits: Suit[] };

const marks: Record<string, Suit> = { b: 'breakfast', l: 'lunch', d: 'dinner', s: 'snacks', n: 'late', x: 'dessert', F: 'filling', L: 'light' };
/** A starter such as chilli paneer is eaten before or beside a meal and is no lunch by itself. o: plain rice, which needs something with it. */
const table: Record<string, [family: string, categories: string, marks: string]> = {
  'egg biryani': ['biryani', 'Biryani', 'ldnF'], 'hyderabadi chicken biryani': ['biryani', 'Biryani', 'ldnF'], 'mutton biryani': ['biryani', 'Biryani', 'ldnF'],
  'paneer biryani': ['biryani', 'Biryani', 'ldnF'], 'veg dum biryani': ['biryani', 'Biryani', 'ldnF'],
  'chilli paneer': ['chilli paneer', 'Chinese', 's'], 'egg fried rice': ['fried rice', 'Chinese', 'ldnF'], 'schezwan fried rice': ['fried rice', 'Chinese', 'ldnF'],
  'kung pao chicken': ['chicken curry', 'Chinese', 'ldF'],
  // Both are sold from carts as much as in restaurants. Fried rice and kung pao are not what people mean by street food.
  'veg hakka noodles': ['noodles', 'Chinese,Street Food', 'ldsnF'], 'veg manchurian': ['manchurian', 'Chinese,Street Food', 'sn'],
  'chocolate brownie': ['cake', 'Desserts', 'x'], 'fruit custard': ['custard', 'Desserts', 'x'], 'gulab jamun': ['indian sweet', 'Desserts', 'x'],
  'rasmalai': ['indian sweet', 'Desserts', 'x'], 'peanut chikki': ['chikki', 'Desserts', 'xs'],
  'grilled chicken bowl': ['bowl', 'Healthy', 'ldL'], 'millet khichdi': ['khichdi', 'Healthy', 'ldnL'], 'paneer tikka salad': ['salad', 'Healthy', 'ldL'],
  'quinoa salad': ['salad', 'Healthy', 'ldL'], 'sprouts chaat': ['chaat', 'Healthy,Street Food', 'bsL'],
  'aloo paratha': ['paratha', 'North Indian', 'bldF'], 'butter chicken': ['chicken curry', 'North Indian', 'ldF'], 'rogan josh': ['mutton curry', 'North Indian', 'ldF'],
  'chole bhature': ['chole bhature', 'North Indian,Street Food', 'bldF'], 'dal makhani': ['dal', 'North Indian', 'ldF'], 'jeera rice': ['rice', 'North Indian', 'o'],
  'kadai paneer': ['paneer curry', 'North Indian', 'ldF'], 'paneer butter masala': ['paneer curry', 'North Indian', 'ldF'],
  'crab masala': ['seafood curry', 'Seafood', 'ldF'], 'prawn curry': ['seafood curry', 'Seafood', 'ldF'], 'fish fry': ['fish fry', 'Seafood', 's'],
  // Seafood kitchens sell it, and there is no seafood in it.
  'veg thali': ['thali', 'Thali', 'ldF'],
  'chettinad chicken': ['chicken curry', 'South Indian', 'ldF'], 'idli sambar': ['idli', 'South Indian', 'bL'], 'lemon rice': ['rice', 'South Indian', 'ld'],
  'masala dosa': ['dosa', 'South Indian', 'bd'], 'mysore masala dosa': ['dosa', 'South Indian', 'bd'], 'medu vada': ['vada', 'South Indian', 'bs'], 'rava upma': ['upma', 'South Indian', 'bL'],
  'bhel puri': ['chaat', 'Street Food', 's'], 'pani puri': ['chaat', 'Street Food', 's'], 'dabeli': ['pav', 'Street Food', 's'], 'vada pav': ['pav', 'Street Food', 's'],
  'pav bhaji': ['pav', 'Street Food', 'sn'], 'chicken kathi roll': ['roll', 'Street Food', 'sn']
};
/** Words that settle what an unknown dish is, in this order. The table above covers the whole dataset, so this only serves a dish added later. */
const hints: [RegExp, string, string][] = [
  [/biryani/, 'biryani', 'ldnF'], [/thali/, 'thali', 'ldF'], [/fried rice/, 'fried rice', 'ldnF'], [/noodle/, 'noodles', 'ldsnF'], [/dosa/, 'dosa', 'bd'], [/idli/, 'idli', 'bL'],
  [/vada pav|pav bhaji|dabeli/, 'pav', 's'], [/vada/, 'vada', 'bs'], [/chaat|bhel|pani puri/, 'chaat', 's'], [/roll/, 'roll', 'sn'], [/upma|poha/, 'upma', 'bL'], [/paratha/, 'paratha', 'bldF'], [/khichdi/, 'khichdi', 'ldnL'],
  [/salad/, 'salad', 'ldL'], [/gulab|rasmalai|halwa|kheer|barfi|laddu/, 'indian sweet', 'x'], [/brownie|cake/, 'cake', 'x'], [/ice cream|kulfi/, 'ice cream', 'x'],
  [/samosa|pakora/, 'fritters', 's'], [/dal|rajma|chole/, 'dal', 'ldF'], [/paneer (?:butter|masala|curry)|kadai paneer/, 'paneer curry', 'ldF'], [/curry|masala/, 'curry', 'ldF'], [/rice/, 'rice', 'ld']];

/** What a food usually is within a meal (8E.2). whole: eaten on its own. curry: eaten with something from `base`. side: beside a main.
 * sweet: after it. A habit of the table, like the rest of this file: no menu says what comes with a dish. */
export type Role = 'whole' | 'curry' | 'base' | 'side' | 'sweet';
const roles: Record<string, Role[]> = Object.fromEntries((([
  [['whole'], 'egg biryani,hyderabadi chicken biryani,mutton biryani,paneer biryani,veg dum biryani,chole bhature,veg thali,masala dosa,mysore masala dosa,rava upma,grilled chicken bowl,millet khichdi,pav bhaji,chicken kathi roll'],
  [['whole', 'base'], 'egg fried rice,schezwan fried rice,veg hakka noodles,aloo paratha,lemon rice'],
  [['curry'], 'kung pao chicken,butter chicken,rogan josh,dal makhani,kadai paneer,paneer butter masala,crab masala,prawn curry,chettinad chicken'],
  [['base'], 'jeera rice'], [['whole', 'side'], 'idli sambar,paneer tikka salad,quinoa salad'],
  [['side'], 'chilli paneer,veg manchurian,sprouts chaat,fish fry,medu vada,bhel puri,pani puri,dabeli,vada pav'],
  [['sweet'], 'chocolate brownie,fruit custard,gulab jamun,rasmalai,peanut chikki']
]) as [Role[], string][]).flatMap(([role, names]) => names.split(',').map(name => [name, role])));
/** A dish the table does not know is only a sweet or a meal of its own. Nothing is said to go with it. */
export function rolesOf(name: string, cuisine = ''): Role[] {
  const known = Object.hasOwn(roles, base(name)) ? roles[base(name)] : undefined;
  if (known) return known;
  const { suits } = kindOf(name, cuisine);
  return suits.includes('dessert') ? ['sweet'] : suits.includes('meal') ? ['whole'] : ['side'];
}
/** The food without its size or region: "Dal Makhani (Large)" is dal makhani. */
export const foodOf = (name: string) => base(name);

const kinds = new Map<string, Kind>();
const base = (name: string) => name.replace(/ \(.*$/, '').trim().toLowerCase();
/** The kind of a dish. The size or the region in brackets never changes it. */
export function kindOf(name: string, cuisine = ''): Kind {
  const food = base(name), key = food + '|' + cuisine, known = kinds.get(key);
  if (known) return known;
  const row = table[food], hint = row ? undefined : hints.find(([word]) => word.test(food));
  const letters = row?.[2] ?? hint?.[2] ?? (cuisine === 'Desserts' ? 'x' : cuisine === 'Street Food' ? 's' : cuisine === 'Healthy' ? 'L' : '');
  const suits = [...letters].flatMap(l => marks[l] ?? []);
  // An unknown dish of any other kitchen is a meal, and nothing says for what time of day.
  if (/[bld]/.test(letters) || !/[xso]/.test(letters)) suits.push('meal');
  if (!letters.includes('x')) suits.push('savoury');
  const kind = { family: row?.[0] ?? hint?.[1] ?? food, categories: row?.[1].split(',') ?? (cuisine ? [cuisine] : []), suits };
  // Names come from the catalogue, so this stays small. A flood of invented ones must not fill the memory.
  if (kinds.size < 5000) kinds.set(key, kind);
  return kind;
}
/** Whether a dish is of a cuisine: by what it is, not by who cooks it. A vegetable thali from a seafood kitchen is no seafood. */
export const isOf = (name: string, kitchen: string | undefined, cuisine: string) => kindOf(name, kitchen).categories.some(c => c.toLowerCase() === cuisine.toLowerCase());
/** Whether a food that was only named can be the main dish of a meal: biryani can, pani puri and gulab jamun cannot. */
export const isMainFood = (name: string) => rolesOf(name).some(r => r === 'whole' || r === 'curry');
export const suitsAll = (kind: Kind, wanted: readonly Suit[]) => wanted.every(s => kind.suits.includes(s));
/** What dishes can be browsed by, in the order of the site. Kitchens are browsed by their cuisine. */
export const categories = ['Biryani', 'Chinese', 'Desserts', 'Healthy', 'North Indian', 'Seafood', 'South Indian', 'Street Food', 'Thali'] as const;
/** Kinds of food many people like in some weather (8E.3). A habit, written down here and nowhere else: fried snacks, noodles and dal when it rains,
 * curries, dal and parathas when it is cool, salads, idlis, rice dishes and chaat when it is hot. No menu says how a dish is served, and nothing here does. */
const weathers = {
  rainy: ['vada', 'pav', 'fritters', 'manchurian', 'noodles', 'khichdi', 'dal', 'chole bhature'],
  cool: ['chicken curry', 'mutton curry', 'paneer curry', 'seafood curry', 'curry', 'dal', 'paratha', 'khichdi', 'chole bhature'],
  hot: ['salad', 'bowl', 'idli', 'upma', 'rice', 'chaat', 'custard', 'ice cream']
};
export const familiesFor = (weather: keyof typeof weathers): readonly string[] => weathers[weather];
/** Every other kind, for a search that leaves them out. */
export const familiesBeside = (weather: keyof typeof weathers) => [...new Set([...Object.values(table).map(row => row[0]), ...hints.map(hint => hint[1])])].filter(f => !weathers[weather].includes(f));
/** How a food usually feels or tastes (Stage B). No menu records it: this is what the kind of dish is on most tables, written down here and nowhere else,
 * and every reply that uses it says so. It names no ingredient and says nothing about how one kitchen cooks. Heat is not here, because the catalogue has a spice level. */
const feels = {
  crunchy: 'medu vada,bhel puri,pani puri,vada pav,veg manchurian,chilli paneer,fish fry,peanut chikki,masala dosa,mysore masala dosa,sprouts chaat',
  tangy: 'bhel puri,pani puri,dabeli,pav bhaji,sprouts chaat,lemon rice,chole bhature',
  creamy: 'butter chicken,paneer butter masala,dal makhani,fruit custard,rasmalai',
  soft: 'idli sambar,rava upma,millet khichdi,gulab jamun,rasmalai,fruit custard,chocolate brownie',
  fresh: 'quinoa salad,paneer tikka salad,sprouts chaat,fruit custard',
  smoky: 'grilled chicken bowl,paneer tikka salad,chicken kathi roll',
  comforting: 'millet khichdi,dal makhani,idli sambar,pav bhaji,aloo paratha,butter chicken,veg dum biryani,paneer butter masala'
} as const;
export type Feel = keyof typeof feels;
export const feelings = Object.keys(feels) as Feel[];
export const feelsLike = (name: string, feel: Feel) => feels[feel].split(',').includes(base(name));
/** The foods the table knows by name. A test compares them with the dataset. */
export const classified = Object.keys(table);
