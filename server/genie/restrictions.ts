import { avoided, bareEatables, carries, doubted, eatables, foodsOf, ingredientOf, isAllergen, isDish, isAnimal, latin, mayMean, onMenus, permits, type Avoided, type Doubt } from './allergies.js';
import { isApproval, isRefusal } from './consent.js';
import { romanized } from './script.js';
import { stricter } from '../commerce/limits.js';
import { compatible } from '../commerce/search.js';
import { replies, type Replies } from './replies.js';
import { revised } from './interpret.js';
import { limitScope, oneOfMany, perDish, people, unread } from './understand.js';
import { plain, respell } from './spelling.js';
import type { Diet, Restrictions } from './types.js';

// Reads limits straight from the user's words, so they hold even when the model omits them.
// It only recognizes clear statements, and only ever tightens. Unrecognized wording is left to the model. Allergies are in allergies.ts.
export { mentionsAvoidance, vocabulary } from './allergies.js';
export { stricter };

function statedDiet(text: string, noFlesh = false): Diet | undefined {
  // "Non-Jain" is no Jain limit, and turned down it is one. "Jain nahi hoon" and "need not be Jain" say that nothing is limited.
  const words = text.replace(/\b(jain|vegetarian|vegan)s\b/g, '$1').replace(/\b(?:sirf|only|just|khali) (?:pure )?(?:veg|vegetarian|shakahari) (?:hi )?nahin?\b|\bnot (?:only|just) (?:veg|vegetarian)\b/g, ' ').replace(/\b(?:no|not|without|avoid|nothing|never|bina) (?:any |a |the )?non[ -]?jain\b|\bnon[ -]?jain(?: \w+){0,2} (?:nahin?|mat|avoid)\b/g, ' jain ')
    .replace(/\b(non[ -]?(veg(etarian)?|jain|vegan)|(?:not|isnt|arent)(?: strictly)? (a )?(pure )?(veg|vegetarian|vegan|jain))\b/g, ' ')
    .replace(/\b(?:need not|neednt|(?:doesnt|dont|does not|do not) (?:have to|need to)|not necessarily) be (?:\w+ )?(?:jain|veg|vegetarian|vegan)\b|\b(?:jain|veg|vegetarian|vegan|shakahari)(?: (?:bilkul|to|bhi|hi))? nahin? (?:hoon|hai|hain|hu|hun)\b/g, ' ');
  const flesh = '(?:non[ -]?veg(?:etarian)?|meat|gosht)', and = '(?: (?:aur|ya|or|and) (?:fish|machh?li|chicken|egg|eggs|anda|ande))?';
  // "No chicken, mutton dikhao" asks for other meat.
  const animal = '(?:mutton|lamb|gosht|fish|machh?li|prawns?|jhinga|crab|seafood)', other = new RegExp(`\\b(?:show|want|order|get|give|find) (?:me )?(?:\\w+ )?${animal}\\b|\\b${animal}(?: \\w+)? (?:dikha\\w*|chahiye|bata\\w*|bhej\\w*|mangwa\\w*|lao|chaleg\\w*)\\b(?! (?:nahi|mat))`).test(text) && !new RegExp(flesh).test(text);
  const meatless = noFlesh || !other && new RegExp(`\\b(?:no (?:${flesh}|chicken)|without (?:any )?${flesh}|(?:avoid|skip|nothing|not) (?:any |the |all )?${flesh}|(?:dont|do not|cant|cannot|never|wont) (?:\\w+ ){0,2}?(?:want|eat|like|have|need|take|touch)(?: (?:to|any|eat|have|the|a|order))* ${flesh}|${flesh}${and} (?:(?:bilkul|to|bhi|khana|khata|khati) )*(?:nahi|mat))\\b`).test(text) && !/\b(?:dont|do not) (?:mind|avoid|skip)\b/.test(text);
  // "Anda chalega, lekin meat nahi" draws the line at eggs.
  const eggs = /\b(?:anda|ande|eggs?) (?:(?:is|are|to|toh|bhi|sab|hai) )*(?:chaleg[ai]|chalte|chalta|ok|okay|fine|allowed|theek|khat[aie]|kha (?:leta|leti|sakt[ai]))\b|\b(?:i |only |but |can |do )*(?:eat|have|take) eggs?\b(?<!(?:dont|not|never|cant|cannot) (?:eat|have|take) eggs?)/.test(text) && !/\b(?:anda|ande|eggs?) (?:(?:bhi|to|bilkul) )*(?:nahi|mat)\b/.test(text);
  return stricter(/\bjain\b/.test(words) ? 'jain' : undefined,
    // "veg biryani" names a dish. It is a filter for that search, not a lasting diet.
    meatless && !eggs || /\b(vegetarian|vegan|shakahari|(pure|only|sirf|am|main|hoon) veg|veg (hoon|hi|only|khata|khati))\b/.test(words) ? 'veg' : undefined,
    meatless && eggs || /\beggetarian\b/.test(words) ? 'eggetarian' : undefined);
}

/** Every amount the text gives as a limit, and what it covers. Words straight after an amount decide for that amount alone. */
function statedAmounts(text: string) {
  // Two hundred beside so many minutes is an amount: "do sau aur 25 minute ki limit".
  const money = text.replace(/(?<![\d.,])([1-9]\d{2,3})\s+(?=(?:aur|and)\s+\d{1,2}\s*min)/g, '$1 tak ').replace(/\b\d+\s*(ghant[aei]|hours?|min|mins|minutes?|minat|km|kms|star|stars|people|log|persons?)\b/g, ' ');
  const currency = 'bucks?|rup(?:ees?|aye|ay|aiye|ey?|iy[ae]|y[ae])';
  const amount = `(?:₹|rs\\.?|inr)?\\s*((?:\\d{1,3}(?:,\\d{2,3})+|\\d{2,7})(?:\\.\\d{1,2})?)(?:\\s*(?:/-|rs\\.?|${currency}|inr))?`;
  const limits = new Map<number, { paise: number, scope?: 'dish' | 'order' }>();
  let rest = money;
  const read = (pattern: string, below: boolean, bare = false) => {
    for (const match of money.matchAll(new RegExp(pattern, 'dg'))) {
      const at = match.indices![1]![0];
      if (bare && limits.has(at)) continue;
      const end = match.index + match[0].length;
      const after = money.slice(end);
      const own = new RegExp('^\\s*' + perDish).exec(after)?.[0];
      const all = /^\s*(?:in total|in all|total|altogether|overall|for (?:the )?(?:whole|entire|full|everything)\b(?: order)?)/.exec(after)?.[0];
      if (own || all) rest = rest.replace(money.slice(match.index, end) + (own ?? all), ' ');
      const paise = Math.round(Number(match[1]!.replaceAll(',', '')) * 100) - (below ? 1 : 0);
      if (paise > 0 && paise <= (limits.get(at)?.paise ?? Infinity)) limits.set(at, { paise, scope: own ? 'dish' : all ? 'order' : undefined });
    }
  };
  read('\\b(?:under|below|less than|cheaper than)\\s+' + amount, true);
  // "300 se kam nahi" is a lower bound, "300 se zyada nahi" is a limit.
  read(amount + '\\s*(?:se|ke)\\s*(?:kam|neeche|niche)\\b(?!\\s+(?:nahi|na|mat)\\b(?!\\s+(?:hai|mil\\w*)\\b))', true);
  read(amount + '\\s*se\\s+(?:zyada|upar|adhik)\\s+(?:(?:ka|ki|ke|mein|me)\\s+)?(?:nahi|na|mat)\\b', false);
  read('\\b(?:zyada se zyada|mere paas(?: (?:sirf|bas|only))?)\\s+' + amount, false);
  // "Bas 450 hai, hum dono ka pet bhar do", "we are hungry, only 450 left". "Dosa sirf 450 hai?" asks about a price.
  read('(?:^|[,.;!]|\\b(?:but|lekin|par|magar|and|aur)\\b)\\s*(?:bas|sirf|only|just)\\s+(?=(?:₹|rs\\.?|inr)?\\s*\\d{3}|(?:₹|rs)|\\d+\\s*(?:rs|rup))' + amount + '\\s*(?:(?:hi )?(?:hain?|bacha hai|bache hain?)|left)\\b(?!\\s*(?:kya|\\?))', false);
  // "250 me kya milega". Two digits before "me" may as well be minutes.
  read('(?<![\\d.,])(?=(?:₹|rs\\.?|inr)?\\s*\\d{3}|(?:₹|rs)|\\d+\\s*(?:rs|rup))' + amount + '\\s*(?:mein|me)\\b(?!\\s+nahi)', false);
  read('\\b(?:up ?to|within|max(?:imum)?|at most|not more than|no more than|not over|not above|spend(?:ing)?(?: only| just)?|afford(?: only| just)?|stay (?:under|below|within)|budget(?: is| of| hai)?)\\s+' + amount, false);
  // "No single dish above 300", "nothing over 350 a plate": turned down is what costs more.
  read('\\b(?:no|nothing|not|never|none|dont|avoid|without)\\b[^,.;!?\\d₹]{0,40}?\\b(?:above|over|more than|beyond|exceed(?:s|ing)?|costlier than|pricier than|expensive than|higher than)\\s+' + amount, false);
  // "Reduce the budget for the whole meal to 500", "budget ghata ke 500 karo".
  read('\\b(?:budget|limit|cap|ceiling)\\b[^,.;!?\\d₹]{0,30}?\\b(?:to|at|as|ko|ke|karke|kar|down|now)\\s+' + amount, false);
  read(amount + '\\s*(?:tak|ke (?:andar|under|bhitar)|max(?:imum)?|tops|at (?:the )?most|or (?:less|under|below)|and (?:under|below)|between (?:us|the)|(?:ka )?budget)\\b', false);
  read('(?:<|≤)\\s*=?\\s*' + amount, false);
  // "150 is all I have", "150 hi hai mere paas".
  read(amount + '\\s*(?:is|are|hi) (?:all (?:that )?(?:i|we)(?: have|ve got| can spend)|hain? (?:mere|hamare) paas)', false);
  // "Between 200 and 300", "200 to 300 rupees", "400 limit". The lower amount is no limit here, and only the upper one can be kept.
  read('\\b(?:between|from)\\s+(?:₹|rs\\.?|inr)?\\s*\\d{2,7}\\s*(?:and|to|se|-|–|aur)\\s*' + amount, false);
  read('(?<![\\d.,])\\d{2,7}\\s*(?:to|-|–|se)\\s*(?=(?:₹|rs\\.?|inr)?\\s*\\d{3})' + amount + '(?!\\s*(?:min|se|ghant))', false);
  read(amount + '\\s*(?:(?:is |as |ka |ki |hai |aur |and |rupees? )*(?:the |my |meri )?(?:limit|cap|ceiling)|ke beech)\\b', false);
  // Three digits or a currency make a number an amount here. "I have 450", "dosa for 150", and an amount that is a clause of its own.
  const money_ = '(?=(?:₹|rs\\.?|inr)?\\s*\\d{3}|(?:₹|rs)|\\d+\\s*(?:rs|rup|bucks))';
  read('\\b(?:i|we|ive|weve|ill)(?: only| just)?(?: have| got|)(?: got)?(?: only| just)?\\s+(?<=(?:have|got|ive|weve)(?: only| just)?\\s+)' + money_ + amount, false);
  read('(?<!\\b(?:paid|costs?|was|is|priced|charged?|sold)\\b[^,.;!?]*)\\bfor\\s+' + money_ + amount + '(?!\\s*(?:people|persons?|log|of|min))', false);
  if (/[a-z]{3}/.test(money.replace(new RegExp(amount, 'g'), ' '))) read('(?:^|(?<!\\d),|,(?=\\s)|[;!?]|\\.(?=\\s))\\s*' + money_ + amount + '\\s*(?=$|[,;!?]|\\.(?!\\d))', false);
  // "Dosa, 300 a plate" is a limit too. "It costs 300 a plate" and "above 300 a plate" are not.
  if (!/^\s*(?:is|are|was|does|do|why|how|kya)\b/.test(money))
    read('(?<!\\b(?:above|over|than|least|min|minimum|costs?|is|was|are|at|from|starting|exceeds?|its|priced|paid|pay)\\s*(?:₹|rs\\.?|inr)?\\s*)(?<![\\d.,])' + amount + '(?=\\s*' + perDish + '(?!\\s*(?:se (?:zyada|jyada|upar)|or more|and (?:above|up)|plus)))', false, true);
  if (!/^\s*(?:is|are|was|does|do|why|how|what|kya)\b/.test(money))
    read('(?<!\\b(?:above|over|than|least|min|minimum|costs?|is|was|are|at|exceeds?|its|paid|pay)\\s*(?:₹|rs\\.?|inr)?\\s*)(?<![\\d.,])' + amount + '(?=\\s*(?:in )?(?:total|all|altogether|overall)\\b)', false, true);
  // "Dinner for three at 200 each" and "teen log, 200 per head": the share of everybody who eats.
  read('(?<!\\b(?:above|over|than|least|min|minimum|costs?|paid|pay)\\s*(?:₹|rs\\.?|inr)?\\s*)(?<![\\d.,])(?=(?:₹|rs\\.?|inr)?\\s*\\d{3})' + amount + '(?=\\s*(?:per (?:person|head|banda)|a head|each person' + (people(text) ? '|each\\b' : '') + '|(?:har|prati|ek) (?:bande|aadmi|insaan|person|vyakti)))', false, true);
  // "Find a biryani under 300 and put two of it in": the amount is what one of them may cost, because one was described and more than one is wanted.
  const scope = limitScope(rest) ?? (oneOfMany(rest) ? 'dish' : undefined);
  const lowest = (kind: 'dish' | 'order') => [...limits.values()].filter(l => (l.scope ?? scope ?? 'order') === kind).map(l => l.paise).sort((a, b) => a - b)[0];
  return { cap: lowest('order'), each: lowest('dish'), unclear: ![...limits.values()].some(l => l.scope === 'order') && scope !== 'order' || undefined };
}

export const none = (): Restrictions => ({ allergens: [], untracked: [] });

export function tighten(old: Restrictions, more: Partial<Restrictions>): Restrictions {
  const diet = stricter(old.diet, more.diet);
  const cap = Math.min(old.cap ?? Infinity, more.cap ?? Infinity);
  const each = Math.min(old.each ?? Infinity, more.each ?? Infinity);
  // The newest statement about the active limit decides whether its scope is still open.
  const unclear = more.cap !== undefined && (more.cap <= (old.cap ?? Infinity) || !more.unclear) ? more.unclear : old.unclear;
  return { allergens: [...new Set([...old.allergens, ...more.allergens ?? []])],
    untracked: [...new Set([...old.untracked, ...more.untracked ?? []])],
    ...(diet ? { diet } : {}), ...(Number.isFinite(cap) ? { cap } : {}), ...(Number.isFinite(each) ? { each } : {}),
    ...(unclear && Number.isFinite(cap) ? { unclear } : {}) };
}

/** The words make an amount a limit of the order itself: a budget, a total, the whole order. "Dosa under 200" only says what to look for. */
export const lasting = (message: string) => limitScope(message) === 'order' || /\b(?:budget|limit|mere paas|i (?:only |just )?have (?:only |just )?(?=\W*(?:rs|inr)?\W*\d))/i.test(respell(message));

/** held: names of the dishes in the cart, see allergies.ts. */
export function stated(message: string, held: string[] = []): Partial<Restrictions> & Pick<Avoided, 'broad' | 'leave'> {
  // "No, egg fried rice" answers a question. It is no limit.
  const text = plain(latin(message)).replace(/^\s*(no|nahi|nahin)\s*[,.!]/, ' ');
  // "Under 200, sorry, I mean under 300" says 300.
  const last = statedAmounts(revised(text).now), { cap, each, unclear } = last.cap !== undefined || last.each !== undefined ? last : statedAmounts(text);
  // "300 each" limits a dish. Without such words the amount limits the basket until the user says otherwise.
  const { flesh, ...limits } = avoided(message, held);
  return { ...limits, diet: statedDiet(text, flesh),
    cap, ...(each !== undefined ? { each } : {}), ...(cap !== undefined && unclear ? { unclear } : {}) };
}

/** The words say that a dish need not be Jain, so a model may not make it a limit. */
export const notJain = (message: string) => statedDiet(plain(latin(message))) !== 'jain' && /\bjain\b/i.test(latin(message));
/** A diet or an allergy that may have been meant and could not be read for sure. A diet that was read settles meat and nothing else. */
export function unclearLimit(message: string): Doubt | undefined {
  const known = avoided(message), diet = statedDiet(plain(latin(message)), known.flesh);
  // Menus record no onion, garlic or root vegetable. The one thing they vouch for is the Jain mark, so whoever turns down both is asked about it.
  const both = ['onion', 'garlic'].every(x => [...known.leave, ...known.untracked].some(y => ingredientOf(y) === x));
  if (both && diet !== 'jain' && !/\b(?:chicken|mutton|fish|prawn|egg|anda|nonveg)\b/.test(plain(latin(message)))) return { foods: [{ said: 'onion', as: 'jain' }] };
  return (diet ? undefined : doubted(message, known)) ?? untold(message, known, !!diet) ?? unnamed(message, known, !!diet);
}

// Food of an allergen that a message names is either asked for, asked about or praised in words known here, or something is said about it that
// nobody here understood. The second is asked about. Lists of ways to say "it makes me ill" always miss one, so none is needed: these lists
// hold the ordinary words, and a word missing from them costs a question and never a dish somebody cannot eat.
const list = (text: string) => text.trim().split(/\s+/);
const words = (text: string) => `\\b(?:${list(text).join('|')})\\b`;
/** Said in front of the food in English. */
const asking = `show see find get give bring order ordering ordered add want wanted need needs suggest recommend try make cook prepare send serve include choose pick deliver craving crave craves have having eat eating mood feel fancy love loves loved adore adores
  like likes enjoy enjoys prefer prefers obsessed addicted fond fan favourite favorite missing looking search searching`;
/** Said behind the food in Hindi. */
const asking_ = `dikha\\w* chahiy\\w* chahie chaiye khila\\w* mangwa\\w* manga\\w* mangau\\w* bhej\\w* daal\\w* dal dalo laga\\w* lena lelo lunga lungi lenge lao pasand man mann mood khana khani khaana khane\\s(?:hai|hain|ka) khaunga khaungi khayenge khaenge khalu khalun kha\\s?lu\\w* chaleg\\w* chalta chalti
  bata\\w* sujha\\w* dila\\w* pila\\w* pilao order craving try btao btana milega milegi milta milti mil le dijiye dedo dena talab tadap deewana deewani diwana diwani shaukeen shauqeen`;
const praise = `love loves loved adore adores favou?rite pasand tasty delicious yummy yum best mast badhiya lajawab lajavab zabardast swadisht swadist amazing awesome heavenly superb perfect fantastic wonderful gazab kamaal khatarnaak\\s(?:tasty|swad)`;
const denied = /\b(?:not|never|no|none|cannot|cant|dont|doesnt|didnt|wont|isnt|arent|without|nahin?|mat|na|hardly|barely|neither|nor)\b/;
const asks_ = /^(?:is|are|does|do|can|could|which|what|whats|how|where|any|kya|kaun\w*|kons\w*|kitn\w*|kahan|kis)\b|\?\s*$|\b(?:kya hai|hai kya|milega|milegi|milta|kitne ka|kitna)\b/;
/** Things a body does and a doctor says. */
const body = /\b(?:throat|gala|gale|lips?|hoth|honth|tongue|jeebh|skin|chamdi|tvacha|face|chehra|eyes?|aankh\w*|stomach|tummy|pet|belly|gut|chest|seene|breath\w*|sa+ns\w*|saa?s|airway|lungs?|body|badan|shareer|sharir|doctor|doktar|docter|hospital|aspatal|medicine|dawai?|epipen|inhaler|diagnos\w*|test(?:ed)?|report|ill|sick|bimaar?|bimar|tabiyat|tabiyet|taklif|takleef|swell\w*|sooj\w*|suj\w*|itch\w*|khujl\w*|rash\w*|welts?|blotch\w*|hives|eczema|asthma|dama|migraines?|headaches?|fog|joints?|jodo|fever|bukhar|toilet|loo|washroom|bathroom|potty|latrine|injections?|injekshan|sui|immune|immunity|acne|pimples?|muha\w*|behosh\w*|coma|ambulance|emergency|numb|sunn|vomit\w*|ulti\w*|marod\w*|cramps?|bloat\w*|gas|loose motions?|dast|chakkar|dizzy|faint\w*|die|dead|mar ja\w*|kuch (?:hota|hoti|ho jat\w*|hone lagt\w*)|tablets?|pills?|epipens?|allergist|dietitian|dietician)\b/;
/** The ordinary words around food: people, occasions, times, places, how it is cooked and how it tastes. No word about a body, a rule or a dislike belongs here. */
const plainWords = list(`masala curry rice biryani roll sandwich pizza burger pasta noodles? toast bhurji tikka gravy shake tea chai coffee kheer dish\\w* items? wal[aei] north south east west indian chinese punjabi bengali gujarati coastal
  friends? dost\\w* party family guests? mehma+n\\w* mahma+n\\w* office colleagues? team boss relatives? rishted\\w* bachch?[aeo]n? bach+\\w* kids? child\\w* son daughter bet[aei] mum mom mummy mother maa papa dad father parents? wife husband patni pati bhai behen sister brother didi dadi dada nana nani grandma grandpa grandmother grandfather uncle aunty cousin roommates? flatmates? neighbou?rs? everyone everybody sabko sabke sabhi hum hamare humare
  dinner lunch breakfast brunch nashta nasht[ae] snacks? evening morning afternoon night tonight today tomorrow yesterday kal parson shaam subah dopahar raat weekend sunday monday tuesday wednesday thursday friday saturday week month roz rozana daily always hamesha usually often sometimes kabhi kabhar once twice again phir wapas dobara
  birthday anniversary wedding shaadi festival diwali holi eid christmas puja celebration celebrat\\w* picnic trip match movie film game gym exam padhai kaam work ghar home hostel hotel restaurants? dhaba dukaan shop street market place places kitchen counter menu
  plates? katori bowl glass extra double single full half large regular combo special small big bada badi bade chhot\\w* chot\\w* more less zyada jyada kam thoda thodi little bit lots? lot plenty dher bharpur bharke bhar full loaded topped stuffed filled bharwan dipped swimming floating dripping oozing melting melted gooey smoky smoked tandoor\\w* grilled roasted roast bhun\\w* fried fry tala tali steamed boiled ubl\\w* baked creamy cheesy milky buttery crispy crunchy crisp kurkur\\w* soft naram thick gad\\w* thin juicy rasil\\w* tangy khatt\\w* chatpat\\w* spicy teekh\\w* tikh\\w* mirch\\w* mild halk\\w* light heavy bhaari sweet sweets meeth\\w* namkeen salty rich richer smooth silky fluffy flaky fresh taz\\w* taaz\\w* garam\\w* thand\\w* hot cold warm chilled piping homely homemade gharel\\w* desi authentic asli classic simple saad[aei] fancy proper real solid serious seriously
  healthy protein high low veg nonveg cheap\\w* sast\\w* quick\\w* jaldi fast faster fatafat turant asap filling heavy value deal offers? price budget paisa vasool hundred
  spoon fork bite sip taste tastes tasted flavou?rs? flavou?rful swad\\w* zaika aroma smell khushbu recipe style type jais[aei] combination together saath sang side main course starter starters dessert desserts topping toppings filling layers? cubes? pieces? chunks? tukd\\w* chicken mutton lamb fish machh?li meat keema kebabs? gosht seafood vegetables? sabz\\w* sabji fruits? dal roti naan paratha\\w* dosa idli bread chawal pulao
  happy khush\\w* khushi excited ready taiyaar waiting come coming comes aa aaye aayenge aane aana aata aati aate aayega aayegi rahe raha rahi visiting over stay staying watching sitting tired thak\\w* bored hungry bhook\\w* bhukh\\w* starving famished long day din time waqt samay hours? minutes?
  love loves loved loving adore adores adoring obsessed addicted crazy pagal deewan\\w* diwan\\w* shaukeen shauqeen shauk shauq fan fond die[- ]?hard favou?rites? comfort soul heart dil jaan cravings? craving crave mood feel feeling feels wish hope dream dreaming sapne yaad missing miss tooth weakness kamzori
  says? said bola boli bole kehta kehti kehte told tell asks? asked asking wants? wanted wanting likes? liked eats? eating ate eaten had having have khaya khayi khaye khata khati khate khaun khaya\\w* piya peena peeta peeti peete pee drink drinks drank ordered ordering bought cooked cook cooks cooking made makes make making banaya banayi bana bani bane banate served serves serve comes came gets got gave given take takes took taken bring brings brought put puts goes went going gone lets start end finish try tried trying new nay[aei] naya old puran\\w* first pehl\\w* last pichhl\\w* pichl\\w* next agl\\w* before after baad pehle
  contain contains containing include includes including inside andar upar under above top bottom base based usually known famous mashhoor popular local best better good great nice fine perfect amazing awesome superb excellent wonderful fantastic lovely decent worth mast badhiya zabardast lajawab kamaal gazab swadisht yummy tasty delicious heavenly divine wow yaar arre arey oh ah hey hello hi boss buddy dude bro
  how what which who whose whom why when where kaise kais[aei] kitn[aei] kaun\\w* kahan kab kyun kyu any anything something everything nothing koi kuch sab sabse saari sari saare every each both dono teeno all whole poora puri pura pure single one two three four five ek do teen char chaar paanch another other others doosr\\w* dusr\\w* else aur more only bas sirf also too very really bahut bohot bohat ekdum bilkul absolutely definitely totally zaroor zarur must should shall may might could would will hona hoga hogi honge hota hoti hote hua hui tha thi the thee hoon hun hain hai ho h main mai mujhko mujhe mera mere meri apna apni apne unko unke unki usko uske uski inko iska iske iski jisme jismein jinme jinmein isme ismein usme usmein yahan wahan yaha waha near nearby paas around city town area bangalore bengaluru mumbai delhi pune hyderabad chennai kolkata jaipur ahmedabad lucknow
  shahi weakness happier kehne kya kah\\w* baat alag maz[ae] mazaa? khoob khub ma+r mithai gaadha house mates? part finger lick\\w* licking
  okay alright sure thanks thank please pls plz kindly maybe perhaps shayad think guess know knows believe sorry actually basically honestly literally simply btw anyway chalo haan yes yeah hmm accha acha achha theek thik sahi not never no nahin? nahi mat na dont doesnt didnt cant cannot wont isnt
  than then there here where that this these those they them she he her his him we our us you your it its im ive id ill be been being is are am was were do does did done has just still even while of off out up down on at by to into onto or if so as from with about between among per
  kar karo karna karke karta karti karte kiya kiye kari de dena deta deti dete di diya diye le lena leta leti lete li liya liye rakh\\w* laga\\w* lag\\w* nikal\\w* hata\\w* badal\\w* badl\\w* chal chala chali chale chalo chalta chalti chalte ja jaa jao jaye jaaye jaata jata jati jate jaega jayega jayegi gaya gayi gaye sakta sakti sakte wahi yahi waisa waisi aisa aisi aise itn\\w* utn\\w* jab tab agar par pe tak bina wagera wagaira vagera etc type wal[ie] wale
    ya athva either kisi kiski kiska kisko konsa jiski jiska jiske bich bahar yani matlab waise vaise sach sachmuch bohut during until till within upon yet already later early many most least enough several somebody someone anybody himself herself ourselves yourself itself myself look looked seems? seemed quite pretty almost nearly possibly probably
  without possible chutney chutneys drizzl\\w* outside dollop dhaar dhar tairt\\w* tair saheli\\w* farma\\w* khol dala dali dale mot[aei] slathered smothered
  earth world costs? jan acch\\w* second final complete repeat group kitchens looks things? thats spicier delivery previous quiet kadahi kadhai karahi chhole khud properly exactly mausam ba+rish garmi people cake milder sooner daam pay included remind maja jae bat sev puri juhu kin grew dads mums moms nanis makhni karne rahne honi hone hue ne whichever such mornings meals theyre kaafi kafi much rather potato spice spices sugary hottest scorching chakhna mithaiyon chahta chahti melts yours ours hers bun buns nuts nutty extra-\\w+ gluten soya egg eggs jug kilo gram handful mutthi chutki chammach chamach gilas pyala lunchbox tiffin dabba potluck housewarming farewell promotion reunion hostel guest hosting invited throwing evenings nights craving-\\w+ comforting indulgent decadent velvety silken golden sizzling saucy buttered cheesiest creamiest spiciest crispiest
  kari gravies pasandid\\w* gyi gya aaya ayi sabko
`);
/** As typed, and as the shared spelling rules write them: "baat" and "bat". */
const ordinary = new RegExp(`^(?:${[...plainWords, ...plainWords.filter(w => /^[a-z]+$/.test(w)).map(plain)].join('|')})$|\\d`);
const wishful = new RegExp(`${words(asking)}|${words(asking_)}`);
/** Words of a sentence that nothing here knows. */
export const strange = (said: string) => unread(said).filter(w => !eatables([w]).length && !ordinary.test(w) && !wishful.test(w) && !onMenus(w));
/** Whether something said beside another subject may be about what a person can eat: "prawns nearly killed me. Who won the match?" */
export const ofThem = (message: string) => { const text = plain(latin(message)); return body.test(text) || denied.test(text); };
const before_ = new RegExp(words(asking), 'g'), after_ = new RegExp(words(asking_), 'g'), praised = new RegExp(words(praise));
/** What says of a food that it is something or does something: "eggs are", "prawns and I", "paneer se". */
const predicate = /^(?:is|are|was|were|s|and i|makes?|does|do|has|have|will|would|can|always|se|ko|ne)\b/;
/** Somebody the food may do something to. "Prawns floored my son, show seafood" is asked about although seafood is wanted. */
const someone = /\b(?:i|me|my|myself|us|our|him|his|her|them|mujh\w*|mera|meri|mere|main|ham\w*|hum\w*|apn[aei]|use|usko|unko|unhe|inko|isko|son|daughter|bet[aei]|bach+\w*|kids?|child\w*|baby|mum|mom|mummy|mother|maa|papa|dad|father|wife|husband|patni|pati|bha+[iey]+|behen|sister|brother|friends?|dost\w*|didi|dad[aiu]|nan[aiu]|grand\w+|uncle|aunt\w*|cousin|guests?|mehma+n\w*|stomach|body)\b/;
/** "I want" speaks of the wish and not of what the food does. */
const own = new RegExp(`\\b(?:i|we|id|ill)(?= (?:would |will |really |just |also |do |am |so )*${words(asking)})`, 'g');
function untold(message: string, known: Avoided, diet: boolean): Doubt | undefined {
  const text = plain(latin(message)).replace(/tree[ -]?nuts?/g, 'tree_nut').replace(/\bnon ?veg(?:etarian)?\b/g, 'nonveg');
  const settled = (f: { said: string, as: string }) => known.allergens.includes(f.as) || known.leave.includes(f.said) || known.leave.includes(f.as) || known.untracked.includes(f.said) || diet && !isAllergen(f.as) && isAnimal(f.as) || f.as === 'meat' && (diet || !!known.flesh);
  type Part = { said: string, all: string[], foods: { said: string, as: string }[], ask: boolean, but: boolean };
  const parts: Part[] = [];
  let but = false;
  for (const piece of text.split(/([,;:!\n।()]+|\.(?!\d)|(?<=\?)|\s[-–—]+\s|\b(?:but|lekin|magar|though|although|warna|varna|otherwise|because|since|kyunki|kyonki|kyuki|cause|coz|while|whereas|jabki|so|isliye|islie|toh|aur phir|and|aur)\b)/)) {
    if (/^(?:but|lekin|magar|though|although|warna|varna|otherwise|because|since|kyunki|kyonki|kyuki|cause|coz)$/.test(piece?.trim() ?? '')) { but = true; continue; }
    const all = (piece ?? '').replace(/[^\p{L}\p{N}_]+/gu, ' ').trim().split(' ').filter(Boolean);
    if (!all.length || all.length === 1 && /^(?:and|aur|so|isliye|islie|toh|while|whereas|jabki)$/.test(all[0]!)) continue;
    parts.push({ said: all.join(' '), all, foods: bareEatables(all), ask: asks_.test((piece ?? '').trim()), but }); but = false;
  }
  const wishes = (p: Part) => wishful.test(p.said);
  /** The food is what the wish is about: nothing unknown stands between the two. */
  const about = (said: string) => someone.test(said.replace(own, ' '));
  const wanted = (p: Part) => {
    const at = p.all.map((w, i) => eatables([w]).length ? i : -1).filter(i => i >= 0), first = at[0]!, last = at.at(-1)!;
    const front = p.all.slice(0, first).join(' '), back = p.all.slice(last + 1).join(' ');
    if (strange(p.all.slice(first, last + 1).join(' ')).length) return false;
    const lead = [...front.matchAll(before_), ...front.matchAll(after_)].sort((a, b) => a.index - b.index).at(-1), tail = [...back.matchAll(after_)][0];
    // "Anda khana maine chhod diya": nothing unknown may follow either.
    if (tail && !strange(back).length) return true;
    if (lead && !strange(front.slice(lead.index)).length) return !(predicate.test(back) && strange(back).length);
    // "Idli pe ghee chamakta hua chahiye": it is asked for in words nobody here knows, and they are about the food. Nobody is spoken of whom it may harm.
    if ((lead || tail) && !about(p.said) && !((predicate.test(back) || /\b(?:se|ne)\b/.test(back)) && strange(back).length) && !(tail && strange(back.slice(tail.index)).length)) return true;
    // "Bread pakora khilao": a dish no menu has, asked for by its name. Nobody and nothing else is spoken of.
    if (p.all.length < 6 && tail && !strange(back.slice(tail.index)).length && !about(p.said) && !/\b(?:se|ko|ne|is|are|was|and|i|hai|hain)\b/.test(p.said)) return true;
    return !strange(p.said).length && wishes(p);
  };
  /** Allergens a part of the message plainly asks for, also inside the name of a dish: "Eggs, eggs, eggs. Find egg biryani". */
  const asked = new Set(parts.filter(p => eatables(p.all).length && !denied.test(p.said) && !body.test(p.said) && (p.ask || wishes(p)) && wanted(p)).flatMap(p => eatables(p.all).map(f => f.as)));
  const back = parts.some(p => !p.foods.length && wishes(p) && !denied.test(p.said) && /\b(?:with|of) (?:it|them|that|those)\b|\b(?:uske|unke|iske|inke|us|usi) (?:saath|sath|wal[aei])\b/.test(p.said));
  const odd = (p?: Part) => !!p && !p.foods.length && !wishes(p) && !p.ask && (strange(p.said).length > 0 || /^(?:never|not|no|nahin?|kabhi nahin?)\b/.test(p.said) || body.test(p.said) && !/\b(?:pet bhar|pet puja|bhook)\b/.test(p.said));
  const doubts = parts.flatMap((p, at) => {
    const no = denied.test(p.said), unknown = strange(p.said).length > 0;
    const foods = p.foods.filter(f => !settled(f) && !(isDish(f.said) && wishes(p) && !no && !body.test(p.said)));
    // In "noodles without egg" the no belongs to the egg, and that was read.
    if (!foods.length || no && !unknown && p.foods.some(settled)) return [];
    // "Bored of paneer", "milk is fine for me" and "no problem with egg" limit nothing.
    if (/\b(?:bored|tired|sick|fed up) (?:of|with)\b|\b(?:bor|bore|ub|thak) (?:ho |ga)|\bbina (?:\w+ ){0,3}(?:p[ou]+r[aie]|adh[ou]+r\w*|ma[zj]a|suna|soon[ai]|incomplete)\b|\b(?:incomplete|nothing|boring|dull) without\b/.test(p.said) || /\bkoi (?:\w+ ){0,3}nahin?\b|\b(?:no|not|without) (?:\w+ ){0,2}(?:allerg\w*|problem\w*|issues?|restrictions?)\b|\b(?:allerg\w*|problem\w*|dikkat|issues?|parhez) (?:\w+ )?nahin?\b/.test(p.said)) return [];
    if (permits(p.said) && (praised.test(p.said) || !strange(p.said.replace(new RegExp(body, 'g'), ' ').replace(/\bthe system\b/g, ' ')).length)) return p.but || !odd(parts[at + 1]) || !parts[at + 1]!.but ? [] : foods;
    if (body.test(p.said)) return foods;
    // "Cashews? Never again."
    if (p.ask) return unknown && no || p.all.length < 3 && odd(parts[at + 1]) ? foods : [];
    const other = someone.test(p.said) || someone.test(parts[at + 1]?.said ?? '') && odd(parts[at + 1]);
    if (no) return unknown && (other || !back) || !unknown && !wanted(p) ? foods : [];
    if (wanted(p)) return parts[at + 1]?.but && odd(parts[at + 1]) ? foods : [];
    // "Show me paneer and egg dishes": the wish reaches over the "and".
    if (!unknown && at && wishes(parts[at - 1]!) && !predicate.test(p.all.slice(p.all.findIndex(w => eatables([w]).length) + 1).join(' '))) return odd(parts[at + 1]) && parts[at + 1]!.but ? foods : [];
    if (back && !other) return [];
    // "Gold noodles": a dish by its name, whatever stands in front of it. What is said against a dish comes behind it.
    const last = p.all.map(w => eatables([w]).length > 0).lastIndexOf(true);
    if (foods.every(f => isDish(f.said)) && last === p.all.length - 1 && !about(p.said) && !odd(parts[at + 1]) && !odd(parts[at - 1])) return [];
    return unknown || odd(parts[at + 1]) || odd(parts[at - 1]) ? foods.filter(f => other || !asked.has(f.as)) : [];
  });
  return doubts.length ? { foods: doubts.filter((f, i) => doubts.findIndex(x => x.as === f.as) === i).slice(0, 4) } : undefined;
}

/** A limit is spoken of and what it is about is not: a doctor's orders, a fast, a food no menu here knows. Genie asks what to leave out. */
function unnamed(message: string, known: Avoided, diet: boolean): Doubt | undefined {
  if (diet || known.flesh || known.allergens.length || known.untracked.length || known.leave.length) return;
  const text = plain(latin(message));
  if (/\b(?:no|not|nahin?|koi|without|dont have|never) (?:\w+ ){0,3}(?:allerg\w*|problem\w*|dikkat|issues?|parhez|restrict\w*|fast\w*|vrat)\b|\b(?:allerg\w*|problem\w*|dikkat|issues?|parhez|vrat|fast) (?:\w+ ){0,2}(?:nahin?|khatam|khatm|over|khul\w*)\b/.test(text) || foodsOf(text.split(/[^\p{L}\p{N}_]+/u)).length) return;
  const open = { foods: [] };
  if (/\b(?:parhez|(?:restricted|elimination|strict|special|medical) diet|diet(?:ary)? (?:restriction|chart|plan|limit)\w*|(?:fasting|on a fast|my fast|a fast|roza|vrat|upv?aas|upvas|ekadashi|navratr\w*|paryushan|during lent|for lent|kosher|sat+vi[ck]))\b/.test(text)) return open;
  if (/\b(?:doctor|doktar|docter|dietitian|dietician|allergist|nutritionist|hospital|surgery|operation|pregnan\w*|garbhvati|epipens?)\b/.test(text) && /\b(?:mana|manaa|not allowed|cut|strict\w*|avoid\w*|band|bann?ed|forbid\w*|forbade|not to|cant|cannot|careful|told|said|says|bola|kaha|carry|because|safe|chhud\w*|chhod\w*|pregnan\w*|garbhvati)\b/.test(text)) return open;
  if (/\b(?:certain|some|many|few|kuch|kai|specific|particular) (?:foods?|things|items|ingredients|cheez\w*|khane)\b/.test(text) && (body.test(text) || /\b(?:careful|mana|allowed|avoid)\b/.test(text))) return open;
  // "X khake honth sooj jate hain": what it does is plain, and X is no word of these menus. Too hot or too oily is a taste.
  if (/\b(?:throat|gala|gale|lips?|hoth|honth|tongue|jeebh|sa+ns\w*|breath\w*|swell\w*|sooj\w*|suj\w*|itch\w*|khujl\w*|rash\w*|welts?|hives|vomit\w*|ulti\w*|marod\w*|cramps?|hospital|behosh\w*|ambulance|emergency)\b/.test(text) && /\b(?:se|khat[ei]|kha|khane|khake|khakar|after|when\w*|if|from|makes?|gives?|gave|made|sends?|sent|causes?|closes?|because)\b/.test(text)
    && !/\b(?:spic\w*|mirch\w*|teekh\w*|tikh\w*|oil\w*|tel|sour|khatt\w*|cold|flu|zukaam|khansi|cough|sard\w*|thand\w*)\b/.test(text) && strange(text.replace(new RegExp(body, 'g'), ' ')).length) return open;
}

/** The answer to Genie's question about an unclear limit. foods: what it asked about. Any other message leaves the food out, which is the safe reading. */
export function answered(message: string, foods: { said: string, as: string }[]): { limit: Partial<Restrictions>, open?: true, other?: true } {
  const text = romanized(message), said = stated(text), named = mayMean(text), limits = (as: string[]): Partial<Restrictions> =>
    ({ allergens: as.filter(a => a !== 'meat' && isAllergen(a)), ...(as.some(a => a !== 'jain' && !isAllergen(a)) ? { untracked: as.filter(a => a !== 'jain' && !isAllergen(a)) } : {}), ...(as.includes('jain') ? { diet: 'jain' as const } : as.includes('meat') ? { diet: 'veg' as const } : {}) });
  // "Yes, egg", "only milk": the food they name decides. "Egg is fine, milk is not" is read by the words themselves.
  if (said.allergens?.length || said.untracked?.length || said.diet) return { limit: { allergens: said.allergens, untracked: said.untracked, diet: said.diet } };
  if (isRefusal(text) || !!named.length && permits(text) || /^\W*(?:no|none|nothing|nahin?|kuch nahi|koi nahi|na)\b/i.test(plain(text)) && !named.length) return { limit: {} };
  if (named.length && text.split(/\s+/).length < 6) return { limit: limits(named.map(f => f.as)) };
  if (!foods.length) {
    // They name a food no menu records. It is kept by its name, and Genie says that nothing more can be checked.
    const all = plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean), food = strange(plain(text));
    return all.length < 4 && food.length && !wishful.test(plain(text)) && !/\b(?:check ?out|cart|basket|bill|preview|status|track|help|cancel)\b/.test(plain(text)) ? { limit: { untracked: food.slice(0, 3) } } : { limit: {}, open: true, other: true };
  }
  // Another food may be named beside the answer: "yes, and prawns do me in as well".
  const more = unclearLimit(text)?.foods ?? [];
  return { limit: limits([...new Set([...foods, ...more].map(f => f.as))]), ...(isApproval(text) || agreed.test(plain(text)) ? {} : { other: true as const }) };
}
const agreed = /^\W*(?:yes|yeah|yep|haan?|haa|ji|sure|ok|okay|please|right|correct|bilkul|theek|sahi|leave|avoid|hata\w*)\b/;

/** A limit the user explicitly raised, such as "increase my limit to 600". Repeating a higher number is not enough. */
export function raised(message: string): number | undefined {
  const text = plain(message);
  // "Don't raise my limit to 600" and "budget mat badhao".
  if (/\b(?:dont|do not|not|never|mat|nahi|na)\b/.test(text)) return;
  const set = /\b(?:budget|limit)(?: ko| ki| ka)? (?:₹|rs\.? ?)?(\d{2,7})(?: rup\w*| rs)?(?: tak)? (?:kar|karo|kardo|karna|rakh\w*)\b/.exec(text.replaceAll(',', ''));
  if (set) return Number(set[1]) * 100;
  if (!/\b(raise|increase|change|update|extend|badha\w*|badla\w*|badal\w*)\b/.test(text) || !/\b(budget|limit)\b/.test(text)) return;
  const amounts = [...text.replaceAll(',', '').matchAll(/\d{2,7}(?:\.\d{1,2})?/g)].map(m => Number(m[0]));
  return amounts.length ? Math.round(amounts.at(-1)! * 100) : undefined;
}

export const mentionsPrice = (message: string) =>
  /\b(under|below|less|max\w*|budget|kam|tak|andar|within|upto|up to|limit|hundred|sau|rs|rupees?|rupaye|upar|zyada)\b|₹/i.test(respell(message)) &&
  limitScope(message) !== 'dish';

type Line = { name: string, veg_type: string, jain_friendly: boolean, allergens: string[], unit_price?: number };
/** Checks a basket with the shared commerce rule. Returns plain reasons, or nothing when it fits. */
export function violations(items: Line[], total: number, limits: Restrictions, say: Replies['violation'] = replies('en').violation) {
  const reasons = items.flatMap(item => {
    const held = limits.allergens.filter(a => item.allergens.includes(a) || (a === 'egg' && item.veg_type === 'egg'));
    const line = item as Parameters<typeof compatible>[0];
    if (held.length) return [say.avoid(item.name, held)];
    if (!compatible(line, limits.diet ?? 'nonveg', limits.allergens)) return [say.diet(item.name, limits.diet ?? 'veg')];
    // The menu does not record this allergy, but a name that says it is enough.
    const named = limits.untracked.filter(food => carries(item.name, food));
    if (named.length) return [say.named(item.name, named)];
    return limits.each !== undefined && Math.round((item.unit_price ?? 0) * 100) > limits.each ? [say.each(item.name, item.unit_price!, limits.each / 100)] : [];
  });
  if (limits.cap !== undefined && Math.round(total * 100) > limits.cap)
    reasons.push(say.cap(total, limits.cap / 100));
  return reasons;
}
