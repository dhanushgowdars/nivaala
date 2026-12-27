import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { foodOf, kindOf, type Feel, type Suit } from '../commerce/taxonomy.js';

// The words Genie knows without a model (9C). The food comes from the catalogue itself: every name, its words, its kind and its category,
// so a dish added tomorrow is known tomorrow. Written by hand are only words that no menu holds: how people speak of taste, hunger, price
// and speed in English and Hinglish, and foods people ask for that no kitchen here sells, with what comes closest to them.

/** What a word can say about food. */
export type Notion = 'sweet' | 'hot' | 'mild' | 'filling' | 'light' | 'snacks' | 'cheap' | 'fast' | 'rated' | 'veg' | 'salty' | 'meal' | Feel;
const list = (text: string) => text.trim().split(/\s+/);
const notions: Record<Notion, string[]> = {
  sweet: list(`sweet sweets sweetish sweetness dessert desserts sugary sugar meetha meethi meethe mithai mithaai mithas pudding chocolatey chocolaty chocolate decadent pastry confectionery cheeni shakkar`),
  hot: list(`spicy spicier spice spices hot fiery teekha teekhi teekhe teekhapan tikha masaledar masaaledaar mirch mirchi mirchiwala chilli chillies chili chilies chilly peppery burn burns burning blazing sizzling jhannatedar jhaal`),
  mild: list(`mild milder mildest bland soothing gentle plain sada saada saadi pheeka pheeki`),
  filling: list(`filling heavy hearty substantial bhari starving famished ravenous stuffing feast`),
  light: list(`light lighter halka halki halke healthy healthier diet lean lowcal nutritious wholesome digestible greaseless poushtik sehatmand`),
  snacks: list(`snack snacks snacky munch munchies munching nibble nibbles nibbling bites appetizer appetizers starter starters namkeen chakhna`),
  cheap: list(`cheap cheaper cheapest affordable inexpensive economical sasta sasti saste kifayati broke`),
  fast: list(`fast faster fastest quick quicker quickest quickly asap urgent urgently hurry jaldi turant fatafat jhatpat phataphat`),
  rated: list(`rated rating ratings popular reviewed`),
  veg: list(`vegetarian shakahari`),
  salty: list(`salty savoury savory namkeen namkin saltish`),
  meal: list(`maincourse`),
  crunchy: list(`crunchy crunch crispy crisp crispier crunchier kurkura kurkuri kurkure karara karari karare crackly`),
  tangy: list(`tangy zesty sour sourish khatta khatti khatte chatpata chatpati chatpate khattameetha lemony tart`),
  creamy: list(`creamy creamier malaidar makhmali velvety buttery smooth silky`),
  soft: list(`soft softer fluffy spongy naram mulayam`),
  fresh: list(`fresh refreshing taza taaza tazgi crisp-fresh`),
  smoky: list(`smoky smokey grilled barbecue bbq tandoori charred`),
  comforting: list(`comforting comfort cozy cosy homely homestyle gharelu soulful sukoon sukun`)
};
/** Words of several things at once, as families of the table in taxonomy.ts or as a name on the menus. */
const kinds: Record<string, { families?: string[], dish?: string, category?: string }> = {
  curry: { families: ['chicken curry', 'mutton curry', 'paneer curry', 'seafood curry', 'curry', 'dal'] }, rice: { families: ['biryani', 'fried rice', 'rice'] },
  noodles: { families: ['noodles'] }, dal: { families: ['dal'] }, chaat: { families: ['chaat'] }, paratha: { families: ['paratha'] }, salad: { families: ['salad'] }, mutton: { families: ['mutton curry'], dish: 'mutton' }, seafood: { category: 'seafood' }
};
const same: Record<string, string> = Object.fromEntries(([
  ['curry', 'curries sabzi sabji subzi sabzee gravy gravies kari salan'], ['rice', 'chawal chaawal bhaat'], ['noodles', 'noodle chowmein chowmin'], ['dal', 'daal lentil lentils'], ['chaat', 'chaats chat'], ['mutton', 'gosht lamb'],
  ['egg', 'eggs anda ande'], ['chicken', 'murgh murg murga'], ['fish', 'machli machhli'], ['prawn', 'prawns shrimp shrimps jhinga'], ['crab', 'kekda crabs'], ['biryani', 'biriyani briyani biryanis'], ['thali', 'thaali thalis'], ['roll', 'rolls'],
  ['paneer', 'cottage'], ['brownie', 'brownies'], ['chole', 'chhole'], ['bhature', 'bhatura bhature bhatoora'], ['seafood', 'samundari'], ['khichdi', 'khichadi khichri'], ['manchurian', 'manchuria']
] as const).flatMap(([word, all]) => list(all).map(other => [other, word])));
/** Asked for often and sold nowhere here. near: what comes closest, and nothing when nothing does. */
const elsewhere: Record<string, { category?: string, families?: string[] } | null> = Object.fromEntries(([
  [null, 'pizza burger momos momo dumpling dumplings sushi ramen pasta spaghetti lasagna taco tacos burrito nachos sandwich fries steak soup coffee tea chai juice lassi milkshake smoothie beer wine coke soda drink drinks'],
  [{ category: 'desserts' }, 'icecream kulfi cake cakes pastries halwa kheer jalebi laddu laddoo ladoo barfi donut doughnut cookie cookies falooda'],
  [{ category: 'street food' }, 'samosa samosas pakora pakoras pakoda kachori frankie shawarma kebab kebabs kabab wrap'],
  [{ families: ['paratha', 'chole bhature'] }, 'roti rotis naan kulcha chapati phulka'], [{ families: ['chicken curry', 'mutton curry'] }, 'korma nihari haleem vindaloo'],
  [{ families: ['fried rice', 'rice', 'biryani'] }, 'pulao pulav risotto'], [{ category: 'south indian' }, 'poha uttapam pongal appam']
] as const).flatMap(([near, all]) => list(all).map(word => [word, near as any])));
/** What a dish is made of. Before the name of a dish they say which one: "egg curry". */
const ingredients = list('egg chicken fish prawn crab paneer');
/** Dishes everybody knows. One that no menu has any more is still a food, and is said to be on none. */
const usual = list('biryani dosa idli thali vada roll upma khichdi noodles paratha salad');
/** Two words that are one. */
const pairs: [RegExp, string][] = [[/\bghar (?:jais[aei]|ka|ke|wal[aei]|ka sa) (?=(?:khan[ae]|khaana|food|taste|swad))|\b(?:home ?(?:style|cooked|like))\b|\blike home\b/g, 'comforting '], [/\bice creams?\b/g, 'icecream'], [/\bpet bhar(?:ne)?(?: (?:ke|kar|wala|wali|jaye))?\b|\bbhar ?pet\b|\b(?:very|really|so|super|bahut|zor (?:ki|se)) (?:hungry|bhook\w*)\b/g, 'filling'], [/\bfinger foods?\b|\bchai (?:ke )?(?:saath|sath|time)\b|\btea ?time\b/g, 'snacks'],
  [/\b(?:low|less) (?:fat|calorie|calories|cal|oil)\b|\bhealth food\b/g, 'healthy'], [/\bstreet ?foods?\b/g, 'streetfood'], [/\bsea ?food\b|\b(?:from|of) the (?:sea|ocean)\b|\bsamundar\w*(?: (?:ka|ki|ke|se))?\b/g, 'seafood'], [/\bsouth(?: ?indian)?\b/g, 'southindian'], [/\bnorth(?: ?indian)?\b/g, 'northindian'], [/\b(?:indo ?)chinese\b/g, 'chinese'],
  [/\bsweet corn\b/g, 'corn'], [/\bsweet and sour\b|\bkhatt[aei] meeth[aei]\b/g, 'khattameetha'], [/\b(?:main|proper) (?:course|dish|meal)s?\b/g, 'maincourse'], [/\bstreet ?style\b/g, 'streetfood'], [/\bsweet tooth\b/g, 'sweet'], [/\bnon ?veg\w*\b/g, 'nonveg'], [/\b(?:low|kam) (?:price|budget|daam|paise)\b|\bbudget friendly\b|\bpocket friendly\b/g, 'cheap'], [/\bkam (?=(?:spicy|teekh|tikh|mirch))/g, 'less ']];
export const joinPairs = (text: string) => pairs.reduce((t, [pattern, word]) => t.replace(pattern, word), text);
const areas: Record<string, string> = { chinese: 'chinese', streetfood: 'street food', southindian: 'south indian', northindian: 'north indian', punjabi: 'north indian', madrasi: 'south indian', healthy: 'healthy' };

/** Parts of names that say nothing alone: "masala" is in seven foods and means none of them. */
const weak = new Set(list('veg dum masala butter lemon light fruit special large regular combo coastal bowl fry fried chilli peanut chocolate with and'));
/** Everyday words that look like one of the above when a letter is wrong. They are never corrected. */
const everyday = new Set(list(`the a an and or but for from with without about around please thanks thank hello what which when where who how why have has had having give get got make made take want need like love
  nice fine rich price prices place great treat meat heat seat eat late date wait right light night might sight tight fight cost most just must best rest test good food foods mood wood dish wish fish order orders ordered under
  other others another anything something everything nothing thing things people person friend friends home house office work working today tonight tomorrow morning evening afternoon time times hour hours minute minutes
  there their these those this that them they then than some same more less much many very really quite too also only even still again back down up out over near here kitchen kitchens restaurant restaurants menu city show find
  help tell bring send think know feel feeling start stop change check total budget money rupees rupee max maximum min limit within below above between before after during while could would should will shall can cannot
  khani khaya khaye khaane khaani khaate khate khata khati khaun khau khaoge khaenge nashta nashte kitchen counter mujhe mera meri mere tera teri aap tum hum main mein bhai yaar kuch koi kya kaise kahan kaun kab kyun haan nahi nahin mat aur lekin par magar phir abhi aaj kal raat subah shaam khana khane khila khao chahiye dikha dikhao
  karo kardo karna wala wali wale thoda thodi zyada kam accha acchi acche theek theekh thik theak bahut paise rupaye liye saath sath tak andar upar neeche ghar chal chalo sun suno zara bas sirf bilkul dena dedo bhejo mangwa mangwao
  mile milega milegi milenge jayega jaye baad pehle dusra doosra pehla teesra beta didi bhaiya boss buddy dude party family kids child children mother father parents wife husband match movie game rain 
  cheez cheeze cheezein cheezen cheezon cheezo cheezain chiz chize chizein chizen chizon cheej cheejein
  sorry wrong mean meant maybe perhaps sure okay course complete whole full plan chose chore cares chaar kabhi katli roles better sheet sheets baat carry carries curve curves march speak space spaces sahi local heart started starting jain baarish barish barsaat bearish mausam garmi garmiyon sardi thand thandi thanda dhoop france french meal meals lunch dinner breakfast brunch place placed cart basket confirm yes cancel track status delivery deliver spend spent pay paid address`));

const tastes = new Set(list('spicy sweet dessert desserts healthy meetha meethi teekha teekhi mithai snack snacks chatpata masaledar vegetarian light'));

/** One key for the ways a word is written: theekha, teekha and tikha, mitha and meetha. */
export const sound = (word: string) => word.replace(/ph/g, 'f').replace(/chh/g, 'ch').replace(/([kgtdbs])h/g, '$1').replace(/z/g, 'j').replace(/w/g, 'v').replace(/c(?=[eiy])/g, 's').replace(/q|c(?!h)/g, 'k').replace(/aa+/g, 'a').replace(/ee+|ii+|ey$|y$/g, 'i').replace(/oo+|ou/g, 'u').replace(/(.)\1+/g, '$1').replace(/h$/, '');
const bones = (word: string) => sound(word).replace(/[aeiou]/g, '');
/** Letters added, lost, changed or swapped, counted up to three. */
function distance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) rows[i]![j] = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
    i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? rows[i - 2]![j - 2]! + 1 : 9);
  return rows[a.length]![b.length]!;
}

export type Food = { /** Without size or region, in small letters. */ name: string, words: string[], family: string, categories: string[], suits: Suit[], /** Every version of it is vegetarian. */ veg: boolean };
export type Word = { food?: string, kind?: string, area?: string, notion?: Notion, absent?: string, /** Known, and says nothing about food. */ plain?: true };
export type Lexicon = ReturnType<typeof lexiconOf>;

/** places: names of kitchens. Their words are never taken for a misspelt food. */
export function lexiconOf(menu: { name: string, veg_type: string, cuisine?: string }[], places: string[] = []) {
  const foods = new Map<string, Food>();
  for (const { name, veg_type, cuisine } of menu) { const base = foodOf(name), known = foods.get(base), k = kindOf(name, cuisine); if (known) { known.veg &&= veg_type === 'veg'; known.categories = [...new Set([...known.categories, ...k.categories.map(c => c.toLowerCase())])]; } else { foods.set(base, { name: base, words: base.split(/[^\p{L}\p{N}]+/u).filter(Boolean), family: k.family, categories: k.categories.map(c => c.toLowerCase()), suits: k.suits, veg: veg_type === 'veg' }); } }
  const all = [...foods.values()], said = new Set(all.flatMap(f => f.words)), known = new Map<string, Word>();
  // An everyday word inside a name, or a letter, says nothing about food. A name can hold a whole sentence.
  const empty = (word: string) => weak.has(word) || everyday.has(word) || word.length < 3;
  const put = (word: string, what: Word) => { if (!known.has(word)) known.set(word, what); };
  for (const [word, what] of Object.entries(areas)) put(word, { area: what, ...(word === 'healthy' ? { notion: 'light' as const } : {}) });
  for (const word of Object.keys(kinds)) put(word, { kind: word });
  for (const word of said) if (!empty(word)) put(word, { food: word });
  for (const [other, word] of Object.entries(same)) if (kinds[word]) put(other, { kind: word }); else if (said.has(word)) put(other, { food: word });
  for (const [notion, list] of Object.entries(notions)) for (const word of list) put(word, { notion: notion as Notion });
  for (const word of [...Object.keys(elsewhere), ...ingredients, ...usual]) put(word, { absent: word });
  for (const [other, word] of Object.entries(same)) if (known.get(word)?.absent) put(other, { absent: word });
  for (const word of said) if (empty(word) && word !== 'with' && word !== 'and') put(word, { plain: true });
  const proper = new Set(places.flatMap(p => p.toLowerCase().split(/[^\p{L}]+/u)));
  const targets = [...known.keys()].filter(w => w.length > 3 && !everyday.has(w)), bySound = new Map(targets.map(w => [sound(w), w])), byBones = new Map(targets.map(w => [bones(w), w]));
  // One letter apart from a food is most likely that food. One letter apart from "filling" or "started" is mostly another English word.
  const near_ = targets.filter(t => t.length > 4 && (known.get(t)!.food || known.get(t)!.kind || known.get(t)!.area || tastes.has(t)));
  const memo = new Map<string, string | undefined>();
  /** The known word this one is, or most likely was meant to be. */
  function spelled(word: string): string | undefined {
    if (known.has(word)) return word;
    const one = word.replace(/ies$/, 'y');
    for (const form of [one, word.replace(/s$/, ''), word.replace(/es$/, '')]) if (form !== word && known.has(form)) return form;
    if (everyday.has(word) || proper.has(word) || word.length < 4 || /\d/.test(word)) return;
    if (memo.has(word)) return memo.get(word);
    let found = bySound.get(sound(word)) ?? (/[aeiou]/.test(word) ? undefined : byBones.get(bones(word)));
    if (!found && word.length > 4) {
      const most = word.length > 7 ? 2 : 1, near = near_.map(t => ({ t, d: Math.min(distance(word, t), sound(t).length > 5 ? distance(sound(word), sound(t)) + 0.5 : 9) })).filter(x => x.d <= most + 0.5 && x.t[0] === word[0]).sort((a, b) => a.d - b.d);
      // Two words as near as each other are a guess, and a guess is not made.
      if (near[0] && (near.length < 2 || near[0].d < near[1]!.d || near.every(x => x.d > near[0]!.d || JSON.stringify(known.get(x.t)) === JSON.stringify(known.get(near[0]!.t))))) found = near[0].t;
    }
    if (memo.size < 5000) memo.set(word, found);
    return found;
  }
  const families = [...new Set(all.map(f => f.family))];
  return { foods: all, families, spelled, weak: (word: string) => said.has(word) && empty(word),
    look: (word: string): Word | undefined => { const w = spelled(word); return w === undefined ? everyday.has(word) ? { plain: true } : undefined : known.get(w); },
    /** The wider kind that holds all of these, such as rice for biryani. */
    kindsAbove: (list: string[]) => Object.values(kinds).filter(k => k.families && !k.dish && list.length && list.every(f => k.families!.includes(f))).sort((a, b) => b.families!.length - a.families!.length)[0]?.families ?? [],
    kind: (word: string) => kinds[word], near: (word: string) => elsewhere[word] ?? (/^(?:fish|prawn|crab)$/.test(word) ? { category: 'seafood' } : undefined),
    /** Says what is in a dish and is none by itself, such as fish in "fish fry": it stands before another word in some name and is no kind of food. */
    part: (word: string) => ingredients.includes(word) || !families.includes(word) && all.some(f => f.words.slice(0, -1).includes(word)),
    /** The foods whose name holds all of these words. */
    named: (words: string[]) => all.filter(f => words.every(w => f.words.includes(w))),
    /** Everything but these kinds, for a search that keeps to them: the tool can leave kinds out and has no field to ask for several. */
    beside: (keep: string[]) => families.filter(f => !keep.includes(f)),
    familiesOf: (category: string) => [...new Set(all.filter(f => f.categories.includes(category)).map(f => f.family))] };
}

const kept = new WeakMap<object, { until: number, lexicon: Promise<Lexicon> }>();
/** Read once in ten minutes: the names of all six cities, open or closed, so "no kitchen here sells it" can be said of a food that is known. */
export function lexiconFrom(db: NodePgDatabase): Promise<Lexicon> {
  const old = kept.get(db);
  if (old && old.until > Date.now()) return old.lexicon;
  const lexicon = db.execute<{ name: string, veg_type: string | null, cuisine: string | null }>(sql`select distinct d.name, d.veg_type::text as veg_type, r.cuisine::text as cuisine from dishes d join restaurants r on r.id = d.restaurant_id union select distinct name, null, null from restaurants`)
    .then(({ rows }) => lexiconOf(rows.flatMap(r => r.veg_type === null ? [] : [{ name: r.name, veg_type: r.veg_type, cuisine: r.cuisine ?? '' }]), rows.filter(r => r.veg_type === null).map(r => r.name)));
  kept.set(db, { until: Date.now() + 600_000, lexicon });
  lexicon.catch(() => kept.delete(db));
  return lexicon;
}
