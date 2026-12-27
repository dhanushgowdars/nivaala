import { strengthOf, type Order } from './choice.js';
import type { Change, Choice, Tradeoff } from './tradeoffs.js';
import type { Time } from './daytime.js';
import type { Weather } from '../weather.js';
import type { Season } from './sky.js';
/** Why there is no model: false it does not answer, true it is busy, limit the calls of the day are used up, share only this person's. */
export type Without = boolean | 'limit' | 'share';
import { isMain, type Meal, type Reason } from './meals.js';
import type { Learned, Memory, Why } from './memory.js';
import type { Dish } from './types.js';
import type { Receipt } from '../orders/receipt.js';
import { sum, type Adding, type Problem, type RepeatLine, type RepeatPlan } from '../orders/repeat.js';
import type { Finding, Need, Plan } from './plan.js';
import type { Evidence } from './surprise.js';
import type { Talk } from './dialogue.js';
import { city as cityNames } from '../db/schema.js';

// Every reply that code writes, in the user's language. Prices, times, items and status come from tool results only.
export type Language = 'en' | 'hi';
export const rupees = (n: number) => '₹' + n;
/** "Under ₹300" is stored as 299.99, the most that is still under it. People are shown the amount they said. */
const strict = (n: number) => Math.round(n * 100) % 100 === 99;
export const saidAs = (n: number) => strict(n) ? Math.round(n) : n;
export const spoken = (list: string[], join: string) => list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' ' + join + ' ' + list.at(-1);
// A menu name is data. Keeping it to one short line stops it from posing as a message.
const short = (text: string) => text.replace(/[\p{Cc}\s]+/gu, ' ').slice(0, 60);
const capital = (text: string) => short(text).replace(/\b\p{L}/gu, l => l.toUpperCase());
/** One thing a plan has to have, as it is called in a sentence. */
export const needSaid = (name: string, kind?: Need['kind']) => kind === 'cuisine' ? `${capital(name)} main dish` : name === 'second main course' ? 'main course from another kitchen' : short(name);
const cities: string[] = [...cityNames.enumValues];
const names = (list: string[]) => list.map(x => x === 'jain' ? 'onion, garlic and root vegetables' : x.replaceAll('_', ' '));
const lines = (cart: any) => cart.items.map((i: any) => `${i.quantity} × ${i.name} (${rupees(i.line_total)})`).join(', ');
const stages: Record<string, [string, string]> = {
  PLACED: ['is placed. The restaurant has not accepted it yet.', 'place ho gaya hai. Restaurant ne abhi accept nahi kiya hai.'],
  ACCEPTED: ['is accepted by the restaurant.', 'restaurant ne accept kar liya hai.'],
  PREPARING: ['is being prepared.', 'ban raha hai.'],
  OUT_FOR_DELIVERY: ['is out for delivery.', 'delivery ke liye nikal chuka hai.'],
  DELIVERED: ['is delivered.', 'deliver ho gaya hai.'],
  CANCELLED: ['is cancelled.', 'cancel ho chuka hai.']
};

type Limit = { limit: string, source: string, values: string[] };

/** "Under 30 minutes" is kept as 29, and said as it was meant. */
const inside = (m: number): [string, string] => m % 5 === 4 ? [`in under ${m + 1} minutes`, `${m + 1} minute se kam mein`] : [`within ${m} minutes`, `${m} minute ke andar`];
export function replies(lang: Language) {
  const t = (en: string, hi: string) => lang === 'hi' ? hi : en;
  const and = t('and', 'aur');
  const or = t('or', 'ya');
  const most = (n: number) => t(`${strict(n) ? 'under' : 'up to'} ${rupees(saidAs(n))}`, `${rupees(saidAs(n))} ${strict(n) ? 'se kam' : 'tak'}`);
  const cart = (c: any) => c.items.length ? t(`Your cart has ${lines(c)}. Total ${rupees(c.total)}.`, `Aapke cart mein ${lines(c)} hai. Total ${rupees(c.total)}.`)
    : t('Your cart is empty.', 'Aapka cart khali hai.');
  /** plates: how many were asked for, so the sum stands beside the price of one. */
  const option = (d: Dish, i: number, plates = 1) => `${i + 1}. ${short(d.name)}, ${short(d.restaurant)}: ${rupees(d.price)}${plates > 1 ? t(` each, ${rupees(+(d.price * plates).toFixed(2))} for ${plates}`, ` ek, ${plates} ke ${rupees(+(d.price * plates).toFixed(2))}`) : ''}, spice ${d.spice}/5` +
    (d.minutes === undefined ? '' : t(`, about ${d.minutes} minutes`, `, lagbhag ${d.minutes} minute`));
  const reason = ({ limit, source, values }: Limit) => {
    const v = names(values).join(', ');
    const saved = source === 'profile';
    switch (limit) {
      case 'closed': return t('the restaurants that sell it are closed now', 'jo restaurant yeh bechte hain woh abhi band hain');
      case 'allergen': return saved ? t(`it lists ${v}, which your saved profile avoids`, `usmein ${v} hai, jo aapki saved profile mein mana hai`)
        : t(`it lists ${v}, which you asked to avoid`, `usmein ${v} hai, jo aapne mana kiya hai`);
      case 'diet': return saved ? t(`it does not fit your saved ${v} diet`, `woh aapki saved ${v} diet ke hisaab se nahi hai`)
        : t(`it is not ${v}`, `woh ${v} nahi hai`);
      case 'budget': return t(`it costs more than the order limit in your profile, ₹${saidAs(+v)}`, `woh aapke profile ki order limit ₹${saidAs(+v)} se mehenga hai`);
      case 'max_price': return strict(+v) ? t(`nothing matching costs under ₹${saidAs(+v)}`, `₹${saidAs(+v)} se kam mein koi match nahi hai`) : t(`nothing matching costs ₹${v} or less`, `₹${v} tak mein koi match nahi hai`);
      case 'max_eta_minutes': return t(`nothing matching arrives ${inside(Number(v))[0]}`, `${inside(Number(v))[1]} koi match nahi pahunchega`);
      case 'spice': return t('nothing matching has that spice level', 'us spice level mein kuch nahi hai');
      case 'rating': return t('nothing matching has that rating', 'us rating mein kuch nahi hai');
      default: return t('the only matches are ones you ruled out', 'jo match hain unhe aapne mana kiya hai');
    }
  };
  /** Counts only, each one a number of this person's own delivered orders. */
  const habits = (l: Pick<Learned, 'cuisines' | 'spice' | 'dishes'>) => [...l.cuisines.map(c => t(`${c.orders} ${c.orders === 1 ? 'was' : 'were'} ${short(c.name)}`, `${c.orders} ${short(c.name)} ke the`)),
    ...(l.spice ? [t(`${l.spice.orders} were ${l.spice.level}`, `${l.spice.orders} ${l.spice.level === 'spicy' ? 'teekhe' : 'halke'} the`)] : []),
    ...l.dishes.map(d => t(`${d.orders} had ${short(d.name)}`, `${d.orders} mein ${short(d.name)} tha`))];
  const deliveries = (n: number) => t(`Of your last ${n} delivered orders, `, `Aapke pichle ${n} delivered orders mein `);
  return {
    lang, t, cart, option,
    /** Why past orders moved some of the listed dishes up. Only what counted for these dishes is named. */
    remembered(l: Learned, raised: { name: string, why: Why }[]) {
      const used = { cuisines: l.cuisines.filter(c => raised.some(r => r.why.cuisine === c.name)), spice: raised.some(r => r.why.spice) ? l.spice : undefined, dishes: l.dishes.filter(d => raised.some(r => r.why.dish === d.name)) };
      const which = spoken([...new Set(raised.map(r => short(r.name)))], and);
      return deliveries(l.orders) + spoken(habits(used), and) + t(`, so I put ${which} a little higher. You can switch this off in your profile.`, `, isliye ${which} ko thoda upar rakha. Yeh profile mein band kar sakte ho.`);
    },
    /** Why the time of day moved some of the listed dishes up. */
    timely({ meal, said }: Time, city: string, raised: string[]) {
      const which = spoken([...new Set(raised.map(short))], and);
      const [food, moment, hindi] = { breakfast: ['breakfast', 'breakfast time', 'breakfast ka time'], lunch: ['lunch', 'lunch time', 'lunch ka time'], snacks: ['evening snack', 'evening snack time', 'shaam ke snacks ka time'],
        dinner: ['dinner', 'dinner time', 'dinner ka time'], late: ['late-night', 'late at night', 'der raat'] }[meal] as [string, string, string];
      return said ? t(`As typical ${food} food, ${which} came a little higher.`, `${which} ko ${food} ke hisaab se thoda upar rakha.`)
        : t(`It is ${moment} in ${city}, so I put ${which} a little higher.`, `${city} mein abhi ${hindi} hai, isliye ${which} ko thoda upar rakha.`);
    },
    /** What the weather did to the list, and who says what it is. The provider's words stay the provider's, the person's stay theirs. */
    weather(s: Season, city: string, raised: string[], fit: string[]) {
      const which = spoken([...new Set((raised.length ? raised : fit).map(short))], and), r = s.report;
      const [kind, hindi] = { rainy: ['rainy-day', 'baarish wala'], cool: ['cool-weather', 'thand wala'], hot: ['hot-weather', 'garmi wala'] }[s.sky] as [string, string];
      const [is, hai] = { rainy: ['it is raining', 'baarish ho rahi hai'], cool: ['it is cold', 'thand hai'], hot: ['it is hot', 'garmi hai'] }[s.sky] as [string, string];
      const lead = r ? t(`${r.source.name} reports ${r.condition.toLowerCase()} and ${Math.round(r.temperature)} °C in ${city}`, `${r.source.name} ke hisaab se ${city} mein ${Math.round(r.temperature)} °C hai (${r.condition})`) : t(`You said ${is}`, `Aapne kaha ${hai}`);
      if (raised.length) return lead + (s.asked ? t(`, so usual ${kind} food comes first: ${which}.`, `, isliye ${hindi} khana pehle hai: ${which}.`) : t(`, so I put ${which} a little higher.`, `, isliye ${which} ko thoda upar rakha.`));
      return lead + (which ? t(`. Usual ${kind} food in this list: ${which}.`, `. Is list mein ${hindi} khana: ${which}.`) : t(`. Nothing I found within your limits is usual ${kind} food, so this is simply what fits.`, `. Aapki limits mein ${hindi} khana nahi mila, isliye yeh wahi hai jo limits mein aata hai.`));
    },
    /** They asked for food for "this weather", and the report names nothing special or there is none. */
    plainSky: (city: string, r?: Weather) => r ? t(`${r.source.name} reports ${r.condition.toLowerCase()} and ${Math.round(r.temperature)} °C in ${city}. That is neither rainy, cool nor hot, so the weather changed nothing here.`, `${r.source.name} ke hisaab se ${city} mein ${Math.round(r.temperature)} °C hai (${r.condition}). Na baarish, na thand, na garmi, isliye mausam se yahan kuch nahi badla.`)
      : t(`I cannot see the weather in ${city} right now, so it changed nothing here. Tell me if it is raining, cold or hot and I will go by that.`, `${city} ka mausam abhi mujhe nahi dikh raha, isliye usse yahan kuch nahi badla. Baarish, thand ya garmi hai toh batao, main usi hisaab se dikhaunga.`),
    memory(m: Memory, known: boolean) {
      const rule = t('It only changes the order of my suggestions. What you ask for now, your diet, allergies and budget always come first. You can switch it off or clear it in your profile.',
        'Isse sirf mere suggestions ka order badalta hai. Aap abhi jo bolo, aapki diet, allergies aur budget hamesha pehle hain. Profile mein ise band ya clear kar sakte ho.');
      if (!m.enabled) return t('Preference memory is off, so your past orders change nothing here. You can switch it on in your profile.', 'Preference memory band hai, isliye purane orders se yahan kuch nahi badalta. Profile mein ise chalu kar sakte ho.');
      if (!known) return t('I have not learned anything about your taste yet. That takes at least two delivered orders with something in common.', 'Maine abhi aapki pasand ke baare mein kuch nahi seekha. Uske liye kam se kam do delivered orders chahiye jinme kuch common ho.');
      return `${deliveries(m.orders)}${spoken(habits(m), and)}. ${rule}`;
    },
    unsureYes: t('That was not heard clearly, so I did nothing. Say it again, or type or press your answer.', 'Awaaz saaf nahi aayi, isliye maine kuch nahi kiya. Dobara boliye, ya jawab type ya press kijiye.'),
    memoryPlace: t('Only you can do that, in your profile under “What Genie remembers”. I changed nothing.', 'Yeh sirf aap kar sakte ho, profile mein “What Genie remembers” ke neeche. Maine kuch nahi badla.'),
    options: (dishes: Dish[], lead = t('Here is what I found:', 'Yeh mila:'), plates = 1) => [lead, ...dishes.map((d, i) => option(d, i, plates))].filter(Boolean).join('\n'),
    which: (dishes: number, plates = 1) => plates > 1 ? dishes === 1 ? t(`Shall I add ${plates} of it?`, `${plates} plate add kar doon?`) : t(`Which one should I add ${plates} of?`, `Kaunsi dish ki ${plates} plate daalun?`)
      : dishes === 1 ? t('Shall I add it?', 'Add kar doon?') : t('Which one would you like?', 'Kaunsa chahiye?'),
    /** What Genie answers when nothing to eat was asked for. It says only what the app does. */
    talk(kind: Talk, city: string, live: number): string {
      const next = t('What would you like to eat?', 'Kya khana hai?');
      switch (kind) {
        case 'greeting': return t(`Hello! I am Genie. I can find food in ${city}, plan a meal or look after an order. ${next}`, `Namaste! Main Genie hoon. ${city} mein khana dhoondh sakta hoon, meal plan kar sakta hoon ya order dekh sakta hoon. ${next}`);
        case 'thanks': return t('Happy to help. Tell me when you want something else.', 'Khushi hui madad karke. Kuch aur chahiye toh bata dena.');
        case 'bye': return t('Goodbye! Your cart and this chat stay as they are.', 'Alvida! Aapka cart aur yeh chat aise hi rahenge.');
        case 'identity': return t('I am Genie, Nivaala’s food assistant. I am a program and not a person. I find dishes on real menus and order only after you approve.', 'Main Genie hoon, Nivaala ka food assistant. Main ek program hoon, insaan nahi. Menu se dishes dhoondhta hoon aur order sirf aapke approve karne par karta hoon.');
        case 'capability': return [t(`I help you order food in ${city}:`, `Main ${city} mein khana order karne mein madad karta hoon:`),
          t('• find dishes by name, taste, diet, price or time: “spicy paneer under ₹300”', '• naam, taste, diet, price ya time se khana dhoondhna: “300 tak teekha paneer”'), t('• compare dishes and suggest one', '• dishes compare karna aur ek suggest karna'),
          t('• plan a meal for several people: “dinner for 4 under ₹1500”', '• kai logon ka meal plan karna: “4 logon ka dinner 1500 mein”'), t('• fill your cart, show a preview, and order after you approve', '• cart bharna, preview dikhana, aur aapke approve karne par order karna'),
          t('• track, cancel or repeat an order', '• order track, cancel ya repeat karna'), next].join('\n');
        case 'recipe': return t('I can’t give recipes. I only find food that a kitchen can bring you. Name the dish if you want to order it.', 'Main recipe nahi de sakta, sirf kitchen se khana mangwa sakta hoon. Order karna ho toh dish ka naam bolo.');
        case 'payment': return t('Nothing is paid here. Orders on Nivaala are simulated, so no card, UPI or cash is needed or taken.', 'Yahan koi payment nahi hoti. Nivaala ke orders simulated hain, isliye card, UPI ya cash ki zaroorat nahi, aur kuch kat-ta nahi.');
        case 'refund': return t('There is nothing to refund: orders here are simulated and no money was taken.', 'Refund ke liye kuch nahi hai: orders simulated hain aur koi paisa nahi liya gaya.') + (live ? ' ' + t('If you want to stop an order, say “cancel my order”.', 'Order rokna ho toh “order cancel karo” bolo.') : '');
        case 'coupon': return t('There are no coupons or discounts on Nivaala, only the menu prices. I can look for the cheapest dishes if you like.', 'Nivaala par coupon ya discount nahi hain, sirf menu ke price. Chaho toh sabse sasti dishes dikha sakta hoon.');
        case 'schedule': return t('I cannot schedule an order for later. It starts as soon as you approve it. You can fill the cart now and order when you are ready.', 'Order baad ke liye schedule nahi ho sakta. Approve karte hi shuru hota hai. Cart abhi bhar lo aur jab chaho tab order karo.');
        case 'contact': return t('I cannot call or message anybody, and there is no phone number for a kitchen or a rider here.', 'Main kisi ko call ya message nahi kar sakta, aur kitchen ya rider ka number yahan nahi hai.') + ' ' + (live ? t('I can track your order: ask “where is my order?”', 'Order track kar sakta hoon: “order kahan hai” poocho.') : t('Once you have an order I can track or cancel it.', 'Order hone ke baad use track ya cancel kar sakta hoon.'));
        case 'nutrition': return t('Menus here list no calories, protein or other nutrition, so I cannot tell you that. The Healthy category and lighter dishes are what I can look for.', 'Menu mein calories, protein ya koi nutrition nahi likha hota, isliye yeh nahi bata sakta. Healthy category aur halka khana dhoondh sakta hoon.');
        case 'foodfact': return t('I have no source for the history of a dish, so I would only be guessing. I know what kitchens here serve today, and can look one up if you want to order.', 'Dish ke itihaas ki mere paas koi jaankari nahi hai, isliye andaza nahi lagaunga. Yahan ke kitchens aaj kya dete hain, woh dhoondh sakta hoon.');
        case 'cities': return t(`Nivaala covers ${spoken(cities, and)}. You are set to ${city} now. You can change the city in your profile, and then I look only at kitchens there.`, `Nivaala ${spoken(cities, and)} mein hai. Abhi aapka sheher ${city} hai. Profile mein sheher badal sakte hain, phir main wahin ke kitchens dekhunga.`);
        case 'real': return t('This is a demonstration. The menus come from a sample dataset, and orders, delivery and payment are simulated. No food arrives and no money is taken.', 'Yeh ek demo hai. Menu ek sample dataset se hai, aur order, delivery aur payment simulated hain. Khana sach mein nahi aata aur paise nahi kat-te.');
        case 'cure': return t('I cannot say what treats an illness. Please ask a doctor. If you know what you want to eat or avoid, tell me and I will look for that.', 'Kis cheez se bimari theek hogi, yeh main nahi bata sakta. Doctor se poochiye. Kya khana hai ya kis cheez se bachna hai, yeh bataiye, main wahi dhoondhunga.');
        case 'rival': return t(`I cannot compare Nivaala with other apps, because I only see the menus here. What I do: find food in ${city} within your diet, allergies and budget, and order only after you approve.`, `Dusre apps se tulna nahi kar sakta, mujhe sirf yahan ke menu dikhte hain. Main ${city} mein aapki diet, allergy aur budget ke andar khana dhoondhta hoon, aur aapke approve karne par hi order karta hoon.`);
        case 'fee': return t('No. A total here is the menu prices added up, with no delivery charge, tax or other fee. Orders are simulated and no money is taken.', 'Nahi. Yahan total sirf menu ke daam ka jod hai, koi delivery charge, tax ya fee nahi. Orders simulated hain aur koi paisa nahi liya jaata.');
        case 'privacy': return t('No other user can see your saved preferences, limits, address or orders. In a group order the members see your name, what you chose and what it costs. For shared food the host also sees what has to be left out, as one list without names. When the AI assistant answers, it gets your message and food limits, without your name or address.', 'Koi aur user aapki pasand, limits, address ya orders nahi dekh sakta. Group order mein members ko aapka naam, aapki dishes aur unka daam dikhta hai. Shared khane ke liye host ko yeh bhi dikhta hai ki kya nahi hona chahiye, bina naam ke ek list mein. AI assistant ko aapka message aur khane ki limits milti hain, naam ya address nahi.');
        case 'memory': return t('I look at your newest delivered orders, 20 at most, each time I suggest something, and move dishes you tend to order further up. It only changes the order of my suggestions. What you ask for now, your diet, allergies and budget always come first. You can switch it off or clear it in your profile.', 'Suggest karte waqt main aapke naye delivered orders dekhta hoon, zyada se zyada 20, aur jo aap aksar mangate ho use upar rakhta hoon. Isse sirf suggestions ka order badalta hai. Aap abhi jo bolo, aapki diet, allergies aur budget hamesha pehle hain. Profile mein ise band ya clear kar sakte ho.');
        case 'nofood': return t('No problem, I will not look for anything. I am here when you want something.', 'Koi baat nahi, kuch nahi dhoondh raha. Jab man ho, bata dena.');
        case 'together': return t('That is what a group order is for: everybody chooses their own food from one kitchen, each within their own diet, allergens and budget, and you check and approve the whole order at the end. Start it on the group order page and share the link. If you would rather choose for everybody yourself, tell me the number of people and what nobody may have, and I will plan one meal.', 'Iske liye group order hai: sab ek kitchen se apna khana khud chunte hain, har ek apni diet, allergy aur budget ke andar, aur end mein aap poora order check karke approve karte ho. Group order page par shuru karo aur link bhejo. Khud sabke liye chunna ho toh batao kitne log hain aur kya nahi hona chahiye, main ek meal plan karunga.');
        case 'remote': return t('Yes. Anybody with the link can join a group from another city. The food goes to the host in the group’s city, and you confirm that before you join.', 'Haan. Link se doosre shehar se bhi group join kar sakte ho. Khana host ke paas, group ke shehar mein jaata hai, aur join karne se pehle aap yeh confirm karte ho.');
        case 'split': return t('In a group order each person’s own food is their share of the bill. Food for the table is split equally, or the host pays for it, or you set the portions, on the group’s page. It only shows who owes what. No money is taken here.', 'Group order mein har ek ka apna khana uska hissa hai. Shared khane ka bill barabar baant sakte ho, host de sakta hai, ya hisse khud set karo, group ke page par. Yeh sirf hisaab dikhata hai, yahan koi paisa nahi kat-ta.');
        case 'shared': return t('A dish can be shared in a group order: the host adds it for the table and picks who eats it, for example only two of you, and how its price is split. It has to fit everybody who eats it. That is done on the group’s page.', 'Group order mein dish share ho sakti hai: host use table ke liye add karta hai aur chunta hai kaun khayega, jaise sirf do log, aur daam kaise bantega. Dish un sabki diet aur allergy mein fit honi chahiye. Yeh group ke page par hota hai.');
        case 'invite': return t('The host invites people on the group’s page: make a link there and send it. Anybody with the link can join until it expires or the group is locked. I cannot send it from here.', 'Host group ke page se invite karta hai: wahan link banao aur bhej do. Link expire hone ya group lock hone tak koi bhi us link se join kar sakta hai. Main yahan se nahi bhej sakta.');
        case 'frustrated': return t('Sorry, I got that wrong. Tell me three things in a few words: the dish or taste, the most it may cost, and how soon. For example “paneer, under ₹250, in 30 minutes”.', 'Maaf karna, main galat samjha. Bas teen cheezein batao: dish ya taste, kitne tak, aur kitni jaldi. Jaise “paneer, ₹250 tak, 30 minute mein”.');
        case 'lock': return t('Only the host locks a group, on the group’s page. If somebody is still choosing, the page says so and asks whether to go on without waiting. I locked nothing.', 'Group sirf host lock karta hai, group ke page par. Koi abhi chun raha ho toh page batata hai aur poochta hai ki bina ruke aage badhna hai ya nahi. Maine kuch lock nahi kiya.');
        case 'ready': return t('If this is about a group order, say that you are done on the group’s page, so the host sees it. I cannot do that from here, and nothing was ordered.', 'Group order ki baat hai toh group ke page par done bolo, tabhi host ko dikhega. Main yahan se nahi kar sakta, aur kuch order nahi hua.');
        case 'planpage': return t('A plan of several kitchens has its own page. There you review one kitchen now and the others later, or all that remain together, and change or skip a kitchen. Open it from your plans. Nothing is ordered until you approve it there.', 'Kai kitchens ke plan ka apna page hai. Wahan ek kitchen abhi aur baaki baad mein review kar sakte ho, ya bache hue sab ek saath, aur kisi kitchen ko badal ya chhod sakte ho. Apne plans se kholo. Wahan approve karne tak kuch order nahi hota.');
        case 'tip': return t('I cannot add a tip. Deliveries here are simulated and no money is taken.', 'Tip nahi de sakte. Delivery simulated hai aur koi paisa nahi liya jaata.');
      }
    },
    /** One dish, as the menu has it. */
    about: (d: Dish) => t(`${short(d.name)} is from ${short(d.restaurant)}${d.restaurant_rating ? `, a kitchen rated ${d.restaurant_rating}` : ''}. It costs ${rupees(d.price)}, spice ${d.spice}/5${d.minutes === undefined ? '' : `, about ${d.minutes} minutes`}${d.rating ? `, rated ${d.rating}` : ''}.`,
        `${short(d.name)} ${short(d.restaurant)} ki dish hai${d.restaurant_rating ? ` (kitchen ki rating ${d.restaurant_rating})` : ''}. ${rupees(d.price)}, spice ${d.spice}/5${d.minutes === undefined ? '' : `, lagbhag ${d.minutes} minute`}${d.rating ? `, rating ${d.rating}` : ''}.`) + ' ' +
      ({ veg: t('It is vegetarian', 'Yeh veg hai'), egg: t('It has egg', 'Isme anda hai'), nonveg: t('It is not vegetarian', 'Yeh non-veg hai') }[d.veg_type] ?? '') + (d.jain_friendly ? t(' and Jain friendly', ' aur Jain friendly') : '') + '. ' +
      (d.allergens.length ? t(`Listed allergens: ${names(d.allergens).join(', ')}.`, `Menu mein likhe allergens: ${names(d.allergens).join(', ')}.`) : t('The menu lists no allergens for it.', 'Menu mein iske koi allergen nahi likhe.')) + ' ' + t('The menu does not list ingredients.', 'Menu mein ingredients nahi likhe hote.'),
    /** Nothing in the message was understood as food, and it is not guessed at. */
    unread: (kinds: string[]) => t(`I am not sure what you mean, so I have not guessed. You can name a dish, a taste or a budget${kinds.length ? `, or start with ${spoken(kinds, or)}` : ''}. Which would you like?`, `Mujhe samajh nahi aaya, isliye maine andaza nahi lagaya. Dish, taste ya budget bolo${kinds.length ? `, ya ${spoken(kinds, or)} se shuru karo` : ''}. Kya chahiye?`),
    /** A comparison of which only one side is there. */
    onlyOne: (what: string, city: string) => t(`Only one ${what ? `“${what}” dish` : 'dish'} fits your limits in ${city} right now, so there is nothing to compare it with.`, `${city} mein abhi aapki limits mein ${what ? `“${what}” ki` : ''} ek hi dish hai, isliye compare karne ko kuch nahi.`),
    others: t('Here are some others:', 'Yeh kuch aur hain:'),
    /** Against what was on the screen, in rupees or minutes. */
    against: (kind: 'cheaper' | 'faster' | 'milder', was: number, now: number) => kind === 'cheaper' ? t(`From ${rupees(now)}. The cheapest before was ${rupees(was)}.`, `${rupees(now)} se shuru. Pehle sabse sasta ${rupees(was)} tha.`)
      : kind === 'faster' ? t(`From about ${now} minutes. The fastest before was ${was}.`, `Lagbhag ${now} minute se shuru. Pehle sabse jaldi ${was} minute tha.`) : t(`Spice ${now}/5 or more gentle than before, when the mildest was ${was}/5.`, `Spice ${now}/5, pehle sabse halka ${was}/5 tha.`),
    /** What was applied to a list, so the user can see why these dishes fit. */
    checked(q: Record<string, any>, extra: { diet?: string, allergens: string[], /** The amount may still mean the whole order. */ open?: boolean }) {
      const order: Record<string, [string, string]> = { fastest: ['fastest first', 'sabse jaldi pehle'], lowest_price: ['cheapest first', 'sabse sasta pehle'], highest_rated: ['best rated first', 'sabse acchi rating pehle'], best_value: ['best rating for the price first', 'daam ke hisaab se sabse acchi rating pehle'] };
      const avoid = names([...new Set([...extra.allergens, ...q.allergens ?? []])]);
      const parts = [extra.diet && extra.diet !== 'nonveg' && extra.diet, avoid.length && t(`no ${spoken(avoid, or)} listed`, `${spoken(avoid, or)} listed nahi`),
        // While it is open whether an amount is for a dish or for the order, the line does not decide it.
        q.max_price && (extra.open ? t(most(q.max_price), most(q.max_price)) : t(`${most(q.max_price)} each`, `har dish ${most(q.max_price)}`)),
        q.max_eta_minutes && t(...inside(q.max_eta_minutes)),
        q.min_rating && t(`rated ${q.min_rating} or more`, `rating ${q.min_rating} ya zyada`), order[q.mode] && t(...order[q.mode]!)].filter(Boolean);
      return parts.length ? t('Checked: ', 'Check kiya: ') + parts.join(', ') + '.' : '';
    },
    refused(subject: string, { reason: why, limits, combined }: { reason: string, limits: Limit[], combined?: boolean }, city: string) {
      const what = subject ? `“${subject}”` : t('that', 'woh');
      if (why === 'other_city') return t(`I can only order in ${city}, the city in your profile.`, `Main sirf ${city} mein order kar sakta hoon, jo aapki profile mein hai.`);
      if (why === 'not_listed') return t(`I could not find ${what} on any menu in ${city}.`, `${city} ke kisi menu mein ${what} nahi mila.`);
      return t(`I can't offer ${what}: `, `${what} nahi de sakta: `) + spoken(limits.map(reason), combined === false ? or : and) + '.';
    },
    instead: (similar: boolean) => similar ? t('These share part of that name and fit your limits:', 'Inke naam mein wahi shabd hai aur yeh aapki limits mein hain:')
      : t('Other food that fits your limits:', 'Aur khana jo aapki limits mein hai:'),
    /** Food of the same kind as what could not be had. */
    likeIt: (subject: string) => subject ? t(`Closest to it within your limits:`, `Uske sabse kareeb, aapki limits mein:`) : t('Closest to that within your limits:', 'Uske sabse kareeb, aapki limits mein:'),
    /** A word nobody here knows stands before "food". What is shown is said not to rest on it. */
    unclear: (word: string) => t(`I did not understand “${word}”, so these are popular dishes in general. Tell me a dish, a cuisine or a taste and I will be more exact.`, `“${word}” mujhe samajh nahi aaya, isliye yeh aam pasand ki dishes hain. Dish, cuisine ya taste batao toh theek se dhoondhunga.`),
    /** Nothing like it can be had, so nothing else is put in its place. */
    otherKinds: (kinds: string[]) => t(`Nothing like it fits your limits right now, so I did not pick something unrelated. Would you like ${spoken(kinds, or)} instead?`, `Uske jaisa kuch abhi aapki limits mein nahi hai, isliye maine kuch aur nahi thopa. Kya uski jagah ${spoken(kinds, or)} chalega?`),
    /** A dish that shares a word with food no menu has, and what it would take to have it. */
    relative(d: Dish, word: string, q: Record<string, any>) {
      const over = q.max_price === undefined ? 0 : +(d.price - saidAs(q.max_price)).toFixed(2), later = q.max_eta_minutes === undefined ? 0 : (d.minutes ?? 0) - q.max_eta_minutes;
      const by = [over > 0 && t(`${rupees(over)} over your ${rupees(saidAs(q.max_price))} limit`, `aapki ${rupees(saidAs(q.max_price))} ki limit se ${rupees(over)} zyada`),
        later > 0 && t(`${later} minutes more than you asked for`, `aapke time se ${later} minute zyada`)].filter(Boolean) as string[];
      return t(`There is ${short(d.name)} at ${rupees(d.price)} with “${word}” in its name${by.length ? `, but it is ${spoken(by, and)}` : ''}. I have not added it.`,
        `${short(d.name)} hai, ${rupees(d.price)}, jiske naam mein “${word}” hai${by.length ? `, par ${spoken(by, and)}` : ''}. Maine add nahi kiya.`);
    },
    /** The dish Genie would choose and why. best: what it alone is best at among `count` dishes. named: the answer already names it. */
    pick(d: Dish, best: string[], count: number, named = false) {
      const won: Record<string, string> = { highest_rated: t(`it is rated highest of the ${count} I compared, at ${d.rating}`, `in ${count} mein iski rating sabse acchi hai, ${d.rating}`),
        lowest_price: t(`it is the cheapest of the ${count} I compared, at ${rupees(d.price)}`, `in ${count} mein yeh sabse sasta hai, ${rupees(d.price)}`), fastest: t(`it is the fastest of the ${count} I compared, at about ${d.minutes} minutes`, `in ${count} mein yeh sabse jaldi aayega, lagbhag ${d.minutes} minute`),
        best_value: t(`it has the best rating for its price of the ${count} I compared`, `in ${count} mein daam ke hisaab se iski rating sabse acchi hai`) };
      const told = best.slice(0, 2);
      const facts = [!told.includes('highest_rated') && d.rating !== undefined && t(`is rated ${d.rating}`, `rating ${d.rating}`), !told.includes('lowest_price') && t(`costs ${rupees(d.price)}`, `daam ${rupees(d.price)}`),
        !told.includes('fastest') && d.minutes !== undefined && t(`takes about ${d.minutes} minutes`, `lagbhag ${d.minutes} minute`)].filter(Boolean) as string[];
      const reasons = told.length ? spoken(told.map(b => won[b]!), and) : count === 1 ? t('it is the only dish that matched', 'sirf yahi match hua') : '';
      return (named ? t(`Why ${short(d.name)} from ${short(d.restaurant)}: `, `${short(d.name)} (${short(d.restaurant)}) kyun: `)
        : t(`I would pick ${short(d.name)} from ${short(d.restaurant)}: `, `Main ${short(d.name)} (${short(d.restaurant)}) lunga: `)) + (reasons ? `${reasons}. ${t('It ', '')}` : t('it ', '')) + spoken(facts, and) + '.';
    },
    /** A taste no menu records. The person is told where it comes from. */
    feels: (feels: readonly string[]) => { const hindi: Record<string, string> = { crunchy: 'kurkura', tangy: 'khatta-chatpata', creamy: 'creamy', soft: 'naram', fresh: 'fresh', smoky: 'smoky', comforting: 'comfort food' };
      return t(`Menus here do not list taste or texture. “${spoken([...feels], and)}” is what these kinds of dish usually are, so the kitchen’s own may differ.`, `Menu mein nahi likha hota ki khana kaisa lagta hai. Yeh dishes aam taur par “${spoken(feels.map(f => hindi[f] ?? f), and)}” hoti hain, par kitchen ki apni alag ho sakti hai.`); },
    /** The range they named has nothing, so its lower end was left out. */
    noneFrom: (from: number) => t(`Nothing I found costs ${rupees(from)} or more within your limits, so these cost less.`, `Aapki limits mein ${rupees(from)} ya usse upar kuch nahi mila, isliye yeh usse saste hain.`),
    compared: t('What I compared:', 'Yeh dekhe:'),
    /** Other dishes share the last place of a ranking with those shown. */
    tied: (order: Order, d: Dish) => order === 'lowest_price' ? t(`There are more dishes at ${rupees(d.price)} than the ones shown.`, `${rupees(d.price)} mein inke alawa aur dishes bhi hain.`)
      : order === 'fastest' ? t(`There are more dishes that take about ${d.minutes} minutes than the ones shown.`, `Lagbhag ${d.minutes} minute wali aur dishes bhi hain.`) : order === 'best_value' ? '' : t(`There are more dishes rated ${d.rating} than the ones shown.`, `Rating ${d.rating} wali aur dishes bhi hain.`),
    /** How the listed dishes differ, from their recorded price, time and rating only. */
    contrast(dishes: Dish[]) {
      const [a, b] = dishes as [Dish, Dish], own = new Set(dishes.map(d => short(d.name))).size === dishes.length;
      const name = (d: Dish) => own ? short(d.name) : `${short(d.name)} (${short(d.restaurant)}, ${rupees(d.price)})`;
      if (dishes.length > 2) {
        const top = (o: Order) => { const s = strengthOf(dishes, o); return s && name(s); };
        const [price, time, rating] = [top('lowest_price'), top('fastest'), top('highest_rated')];
        return [price && t(`Cheapest of these: ${price}.`, `Inme sabse sasta: ${price}.`), time && t(`Fastest of these: ${time}.`, `Inme sabse jaldi: ${time}.`), rating && t(`Highest rated of these: ${rating}.`, `Inme sabse acchi rating: ${rating}.`)].filter(Boolean).join(' ');
      }
      const first = own ? short(a.name) : t('The first one', 'Pehla wala'), second = own ? short(b.name) : t('the second one', 'doosra wala');
      const lines = [a.price === b.price ? t(`Both cost ${rupees(a.price)}.`, `Dono ${rupees(a.price)} ke hain.`)
        : t(`${first} costs ${rupees(+Math.abs(a.price - b.price).toFixed(2))} ${a.price < b.price ? 'less' : 'more'} than ${second}.`, `${first} ${second} se ${rupees(+Math.abs(a.price - b.price).toFixed(2))} ${a.price < b.price ? 'sasta' : 'mehenga'} hai.`)];
      if (a.minutes !== undefined && b.minutes !== undefined) {
        const by = Math.abs(a.minutes - b.minutes), sooner = a.minutes < b.minutes ? first : second.replace(/^the/, 'The');
        lines.push(!by ? t(`Both take about ${a.minutes} minutes.`, `Dono mein lagbhag ${a.minutes} minute lagenge.`) : t(`${sooner} arrives about ${by} minute${by > 1 ? 's' : ''} sooner.`, `${sooner} lagbhag ${by} minute pehle aayega.`));
      }
      if (a.rating !== undefined && b.rating !== undefined && a.rating !== b.rating) lines.push(t(`They are rated ${a.rating} and ${b.rating}.`, `Rating ${a.rating} aur ${b.rating} hai.`));
      return lines.join(' ');
    },
    /** What the button of a choice says and sends. */
    adjust(changes: Change[]) {
      const one = ({ limit, to, from, scope }: Change) => limit === 'price' ? scope === 'dish' ? t(`Raise the limit for a dish to ${rupees(to)}`, `Ek dish ki limit ${rupees(to)} kar do`)
        : scope === 'order' ? t(`Raise the limit for this order to ${rupees(to)}`, `Is order ki limit ${rupees(to)} kar do`) : t(`Raise the price limit to ${rupees(to)}`, `Price limit ${rupees(to)} kar do`)
        : limit === 'time' ? t(`Allow ${to} minutes`, `${to} minute tak chalega`)
          : limit === 'rating' ? t(`Accept a kitchen rated ${to}`, `Rating ${to} wala kitchen chalega`)
            : t(`Accept spice ${to} instead of ${from}`, `Spice ${from} ki jagah ${to} chalega`);
      return changes.map((c, i) => i ? one(c).replace(/^\p{Lu}(?!s )/u, x => x.toLowerCase()) : one(c)).join(` ${and} `);
    },
    /** One line for each way out, with what it gives and what it costs. Every figure is that of the dish or the difference to a limit. */
    choices(list: Choice[], fixed: Tradeoff['fixed']) {
      const cost = ({ limit, from, by }: Change) => limit === 'price' ? by > 0 ? t(`${rupees(by)} over your ${rupees(saidAs(from))} limit`, `${rupees(saidAs(from))} ki limit se ${rupees(by)} zyada`) : t(`not under ${rupees(saidAs(from))}`, `${rupees(saidAs(from))} se kam nahi`)
        : limit === 'time' ? t(`${by} more than your ${from}`, `aapke ${from} se ${by} zyada`)
          : limit === 'rating' ? t(`${by} below the ${from} you asked for`, `aapke ${from} se ${by} kam`) : t(`you asked for ${from}`, `aapne ${from} kaha tha`);
      const line = ({ id, say, dish: d, changes }: Choice) => {
        const with_ = (limit: Change['limit']) => { const c = changes.find(c => c.limit === limit); return c ? `, ${cost(c)}` : ''; };
        return `${id}. ${say}: ${short(d.name)}, ${short(d.restaurant)}, ${rupees(d.price)}${with_('price')}` + (d.minutes === undefined ? '' : t(`, about ${d.minutes} minutes`, `, lagbhag ${d.minutes} minute`) + with_('time')) +
          (with_('rating') && t(`, kitchen rated ${d.restaurant_rating}`, `, kitchen rating ${d.restaurant_rating}`) + with_('rating')) + (with_('spice') && `, spice ${d.spice}/5` + with_('spice')) + '.';
      };
      const stays = [fixed.diet, fixed.allergens.length && t(`no ${spoken(names(fixed.allergens), or)} listed`, `${spoken(names(fixed.allergens), or)} listed nahi`), t(`the order limit in your profile, ${rupees(fixed.budget)}`, `profile ki order limit, ${rupees(fixed.budget)}`)].filter(Boolean) as string[];
      return [list[0]!.changes.length > 1 ? t('No single change is enough here. It would take two, and only you decide that:', 'Yahan ek badlaav kaafi nahi hai. Do chahiye, aur yeh sirf aap tay karte ho:')
        : list.length > 1 ? t('These limits exclude each other here. One of them can give way, and only you decide which:', 'Yeh limits yahan ek saath nahi ho sakti. Kaunsi badle, yeh sirf aap tay karte ho:') : t('It would work with this change, and only you decide that:', 'Is badlaav ke saath ho sakta hai, aur yeh sirf aap tay karte ho:'),
        ...list.map(line), t(`What never changes: ${spoken(stays, and)}. I have not added anything.`, `Yeh kabhi nahi badlega: ${spoken(stays, and)}. Maine kuch add nahi kiya.`)].join('\n');
    },
    adjusted: (changes: Change[]) => t('Okay, as you chose: ', 'Theek hai, jaisa aapne chuna: ') + spoken(changes.map(({ limit, to, scope }) => limit === 'price' ? scope === 'dish' ? t(`up to ${rupees(to)} for a dish`, `ek dish ${rupees(to)} tak`) : scope === 'order' ? t(`up to ${rupees(to)} for this order`, `yeh order ${rupees(to)} tak`) : t(`up to ${rupees(to)}`, `${rupees(to)} tak`)
      : limit === 'time' ? t(`up to ${to} minutes`, `${to} minute tak`) : limit === 'rating' ? t(`kitchens rated ${to} or more`, `rating ${to} ya zyada`) : t(`spice ${to}`, `spice ${to}`)), and) + '. ' + t('I changed no other limit, and nothing is in your order from this yet.', 'Maine aur koi limit nahi badli, aur isse abhi kuch add nahi hua.'),
    choiceStale: t('Something changed since I offered that, so I changed nothing. This is how it looks now.', 'Mere batane ke baad kuch badal gaya, isliye maine kuch nahi badla. Ab aisa hai.'),
    choiceGone: t('That choice is no longer open, so nothing changed. Tell me what you would like and I will look again.', 'Woh option ab khula nahi hai, isliye kuch nahi badla. Batao kya chahiye, main phir se dekhunga.'),
    choiceWhich: (ids: string[]) => ids.length > 1 ? t(`That does not say which one, so nothing changed. Say ${spoken(ids, or)}, or name a dish.`, `Isse pata nahi chala ki kaunsa, isliye kuch nahi badla. ${spoken(ids, or)} bolo, ya dish ka naam.`)
      : t(`Only you can move that limit, so nothing changed yet. Say ${ids[0]} to choose it, or name a dish.`, `Yeh limit sirf aap badal sakte ho, isliye abhi kuch nahi badla. Chunne ke liye ${ids[0]} bolo, ya dish ka naam.`),
    choiceOpen: (ids: string[]) => t(`Your choice is still open: ${spoken(ids, or)}.`, `Aapka option abhi khula hai: ${spoken(ids, or)}.`),
    choiceRange: (ids: string[]) => t(`I offered ${spoken(ids, and)}. Nothing changed.`, `Maine ${spoken(ids, and)} bataye the. Kuch nahi badla.`),
    takenBack: (limit: 'time' | 'rating') => limit === 'time' ? t('Okay, no time limit any more.', 'Theek hai, ab time ki koi limit nahi.') : t('Okay, no rating limit any more.', 'Theek hai, ab rating ki koi limit nahi.'),
    nothingFits: t('Nothing else on the menus fits your limits right now. You can change a limit, and I will look again.', 'Abhi menu mein aur kuch aapki limits mein nahi hai. Limit badlo toh main phir se dekhunga.'),
    nothingNew(kind: string, base?: Dish) {
      const than = base ? base.name : '';
      const text: Record<string, [string, string]> = {
        cheaper: [`I found nothing cheaper than ${than} (${base && rupees(base.price)}) that fits your limits.`, `${than} (${base && rupees(base.price)}) se sasta kuch nahi mila jo aapki limits mein ho.`],
        milder: [`I found nothing milder than ${than} (spice ${base?.spice}/5) that fits your limits.`, `${than} (spice ${base?.spice}/5) se kam teekha kuch nahi mila.`],
        spicier: [`I found nothing spicier than ${than} (spice ${base?.spice}/5) that fits your limits.`, `${than} (spice ${base?.spice}/5) se zyada teekha kuch nahi mila.`],
        faster: [`I found nothing faster than ${than} (about ${base?.minutes} minutes) that fits your limits.`, `${than} (lagbhag ${base?.minutes} minute) se jaldi kuch nahi mila.`],
        different: ['I found nothing of another kind that fits your limits.', 'Aapki limits mein kisi aur tarah ka kuch nahi mila.'],
        similar: [`I found nothing else like ${than} that fits your limits.`, `${than} jaisa aur kuch nahi mila jo aapki limits mein ho.`],
        another: ['You have seen everything that fits that search.', 'Is search mein jo fit tha woh sab dekh liya.'],
        skip: ['No other restaurant has a match for that search.', 'Kisi aur restaurant mein is search ka match nahi hai.']
      };
      return t(...text[kind]!) + ' ' + t('Tell me what else you would like.', 'Batao aur kya chahiye.');
    },
    sameKind: t('No other kind of food fits your limits, so these are more of the same kind:', 'Aapki limits mein kisi aur tarah ka khana nahi hai, isliye usi tarah ke aur:'),
    otherKitchen: t('That was every kind of it. These are other food:', 'Usme aur koi kism nahi hai. Yeh alag khana hai:'),
    similar: (name: string) => t(`More like ${short(name)}:`, `${short(name)} jaise aur:`),
    /** The kind of food that was asked for could not be had within the limits. */
    noneSuit(suits: readonly string[]) {
      const kind = suits.includes('filling') ? t('a filling main dish', 'pet bharne wali main dish') : suits.includes('light') ? t('something light', 'kuch halka') : suits.includes('snacks') ? t('a snack', 'snack') : suits.includes('breakfast') ? t('breakfast food', 'breakfast ka khana') : t('that kind of food', 'us tarah ka khana');
      return t(`I found no match for ${kind} within your limits. These fit your limits, but they are not that:`, `Aapki limits mein ${kind} nahi mila. Yeh limits mein hain, par waise nahi hain:`);
    },
    /** An amount said now is above what this order may cost. */
    stricter: (kept: number, said: number, order: boolean) => t(`Your ${order ? 'current order has' : 'current order has, for each dish,'} a limit of ${most(kept)}, so I kept to that and not to ${rupees(saidAs(said))}. Only you can raise it: use “Review budget”, or say “raise my limit to ₹${Math.ceil(saidAs(said))}”.`,
      `Is order ki limit abhi ${most(kept)} hai${order ? '' : ' har dish ke liye'}, isliye maine ${rupees(saidAs(said))} nahi, wahi rakhi. Ise sirf aap badha sakte ho: “Review budget” dabao, ya bolo “meri limit ₹${Math.ceil(saidAs(said))} kar do”.`),
    now: (total: number) => t(`Your order stays at ${rupees(total)}`, `Aapka order ${rupees(total)} par hi hai`),
    moved: (from: string, to: string) => t(`You now order in ${to}. What I showed earlier was for ${from} and cannot be ordered here, so I start fresh. Your cart and your limits are unchanged.`,
      `Ab aap ${to} mein order kar rahe ho. Pehle jo dikhaya tha woh ${from} ka tha aur yahan order nahi ho sakta, isliye nayi shuruaat. Cart aur limits waise hi hain.`),
    home: (restaurant: string) => t(`${restaurant} comes first because your cart is from there.`, `${restaurant} pehle hai kyunki aapka cart wahin se hai.`),
    swapHint: (name: string) => t(`Pick one and I will swap it for ${name}.`, `Ek chuno, main ${name} ki jagah daal doonga.`),
    exchange: {
      /** Names both dishes and both numbers, so a yes can mean nothing else. */
      one: (n: number, name: string, left: number, to: string, price: number) => t(`Shall I replace ${n} × ${name} with ${n} × ${to} (${rupees(+(n * price).toFixed(2))})? ${left ? `The other ${left} × ${name} stays. ` : ''}Nothing has changed yet.`,
        `${n} × ${name} ki jagah ${n} × ${to} (${rupees(+(n * price).toFixed(2))}) kar doon? ${left ? `Baaki ${left} × ${name} rahega. ` : ''}Abhi kuch nahi badla.`),
      many: (n: number, name: string, left: number) => t(`Pick one, and ${n} × it takes the place of ${n} × ${name}. ${left ? `The other ${left} × ${name} stays. ` : ''}Nothing has changed yet.`,
        `Ek chuno, uski ${n} plate ${n} × ${name} ki jagah aayegi. ${left ? `Baaki ${left} × ${name} rahega. ` : ''}Abhi kuch nahi badla.`),
      howMany: (name: string, of: number) => t(`You have ${of} × ${name}. Shall I replace ${of === 2 ? 'one or both' : `one, or how many of the ${of}`}?`, `Cart mein ${of} × ${name} hai. ${of === 2 ? 'Ek badlun ya dono' : `${of} mein se kitne badlun`}?`),
      home: (kitchen: string) => t(`Your other food stays, so these are from ${short(kitchen)} too:`, `Baaki khana rahega, isliye ye bhi ${short(kitchen)} se hain:`),
      sameKind: (kitchen: string) => t(`${short(kitchen)} has nothing of another kind within your limits. The closest is:`, `${short(kitchen)} mein aapki limits mein kisi aur tarah ka kuch nahi hai. Sabse kareeb:`),
      dearer: (price: number, kitchen: string) => t(`${short(kitchen)} has nothing else within your limits for ${rupees(price)} or less. The nearest in price:`, `${short(kitchen)} mein aapki limits mein ${rupees(price)} ya kam ka aur kuch nahi hai. Daam mein sabse kareeb:`),
      none: (name: string, kitchen: string, what?: string) => t(`${short(kitchen)} has ${what ? `no ${short(what)}` : 'nothing like that'} within your limits, and one order comes from one kitchen. ${name} stays as it is.`, `${short(kitchen)} mein aapki limits mein ${what ? short(what) : 'aisa kuch'} nahi hai, aur ek order ek hi kitchen se aata hai. ${name} waisa hi hai.`)
    },
    /** A food that is enforced as the declared allergen it belongs to. */
    broad: (list: { said: string, as: string }[]) => t(`Menus list ${spoken(names([...new Set(list.map(x => x.as))]), and)} and not ${spoken(list.map(x => x.said), or)}, so I leave out every dish that lists ${spoken(names([...new Set(list.map(x => x.as))]), or)}.`,
      `Menu mein ${spoken(list.map(x => x.said), or)} alag se nahi likha hota, sirf ${spoken(names([...new Set(list.map(x => x.as))]), and)}. Isliye jis dish mein ${spoken(names([...new Set(list.map(x => x.as))]), or)} listed hai, woh nahi dikhaunga.`),
    /** An allergy the menus do not record. It is never passed over in silence. */
    /** An unclear limit is asked about before any food is chosen. */
    mayAvoid: (list: string[]) => list.length ? t(`Before I choose any food: must I leave out everything with ${spoken(names(list), or)}? Say yes, or say no if you can have it.`, `Khana chunne se pehle ek baat: kya ${spoken(names(list), or)} wali har cheez hata doon? Haan boliye, ya nahi boliye agar aap kha sakte hain.`)
      : t('Before I choose any food: what must I leave out? Name it, for example milk, egg, meat or peanuts, or say none.', 'Khana chunne se pehle ek baat: kaun si cheez hata doon? Naam boliye, jaise doodh, anda, meat ya moongfali, ya boliye kuch nahi.'),
    leftOutSafe: (list: string[]) => t(`You did not say, so I leave out everything with ${spoken(names(list), or)} to be safe. It stays in your order limits, where you can remove it.`, `Aapne bataya nahi, isliye suraksha ke liye ${spoken(names(list), or)} wali har cheez hata raha hoon. Yeh aapke order ki limits mein hai, wahan se hata sakte hain.`),
    notedLimit: (list: string[], diet?: string) => t(`Noted. From now on I leave out ${spoken([...(diet === 'jain' ? ['dishes that are not marked Jain-friendly'] : diet ? ['dishes with meat'] : []), ...(list.length ? ['dishes that list ' + spoken(names(list), or)] : [])], and)}.`, `Theek hai. Ab se ${spoken([...(diet === 'jain' ? ['bina Jain mark'] : diet ? ['meat'] : []), ...names(list)], or)} wali dishes nahi dikhaunga.`),
    noted: (list: string[]) => t(`From now on I leave out dishes that list ${spoken(names(list), or)}.`, `Ab se woh dishes nahi dikhaunga jinmein ${spoken(names(list), or)} listed hai.`),
    cannotCheck: (list: string[]) => t(`I cannot check for ${spoken(list, or)}, because menus here do not record it. I leave out dishes with ${spoken(list, or)} in the name. Any other dish may still contain it, so please ask the restaurant before you order.`,
      `${spoken(list, or)} main check nahi kar sakta, kyunki yahan menu mein yeh likha nahi hota. Jis dish ke naam mein ${spoken(list, or)} hai, woh nahi dikhaunga. Baaki dishes mein phir bhi ho sakta hai, isliye order se pehle restaurant se zaroor pooch lo.`),
    leftOutFood: (list: string[]) => t(`I leave out dishes with ${spoken(list, or)} in the name. Menus do not list ingredients, so I cannot rule it out in the others.`, `Jis dish ke naam mein ${spoken(list, or)} hai, woh nahi dikhaunga. Menu mein ingredients nahi likhe hote, isliye baaki mein hone ki guarantee nahi de sakta.`),
    skipped: (restaurant: string) => t(`Okay, I will leave out ${restaurant}.`, `Theek hai, ${restaurant} nahi dikhaunga.`),
    changed(before: any, after: any) {
      const was = new Map<string, any>(before.items.map((i: any) => [i.dish_id, i]));
      const now = new Map<string, any>(after.items.map((i: any) => [i.dish_id, i]));
      const notes = [...after.items.filter((i: any) => was.get(i.dish_id)?.quantity !== i.quantity).map((i: any) => was.has(i.dish_id)
        ? t(`${i.name} is now ${i.quantity}.`, `${i.name} ab ${i.quantity} hai.`) : t(`Added ${i.quantity} × ${i.name} from ${i.restaurant_name}.`, `${i.quantity} × ${i.name} add kiya, ${i.restaurant_name} se.`)),
        ...before.items.filter((i: any) => !now.has(i.dish_id)).map((i: any) => t(`Removed ${i.name}.`, `${i.name} hata diya.`))];
      return [...notes, cart(after)].join(' ');
    },
    ready: t('Say "order" when you want the preview, or tell me what to change.', 'Preview ke liye "order" bolo, ya batao kya badalna hai.'),
    /** Whole meals. Every price, sum and time is one the tools returned, or a sum of those. */
    repeat: {
      plan(plan: RepeatPlan, chosen: string[], add: Adding[], usual: boolean, missing?: string) {
        const on = new Date(plan.placed_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
        const why: Record<Problem, string> = { gone: t('is no longer sold', 'ab milta nahi'), closed: t('the kitchen is closed now', 'kitchen abhi band hai'), city: t('that kitchen does not deliver to your city', 'woh kitchen aapki city mein deliver nahi karta'),
          diet: t('does not fit your diet now', 'ab aapki diet mein nahi aata'), allergen: t('lists an allergen you avoid', 'mein woh allergen listed hai jo aap avoid karte ho'), dish_limit: t('is above your limit for one dish', 'ek dish ki limit se zyada hai'), avoided: t('is something you asked me to leave out', 'aapne nikalne ko kaha tha') };
        const line = (i: RepeatLine) => {
          const price = i.price === undefined || i.problems.length ? '' : i.price === i.was ? `, ${rupees(i.price)}` : t(`, now ${rupees(i.price)}, was ${rupees(i.was)}`, `, ab ${rupees(i.price)}, pehle ${rupees(i.was)}`);
          const r = i.replacement;
          return `- ${i.quantity} × ${short(i.name)}${price}${i.problems.length ? ': ' + spoken(i.problems.map(p => why[p]), and) : ''}${i.in_cart ? t(`. Your cart already has ${i.in_cart}`, `. Cart mein pehle se ${i.in_cart} hai`) : ''}`
            + (r ? t(`. Instead: ${short(r.name)}, ${rupees(r.price)}${r.restaurant_id === plan.restaurant.id ? '' : `, from ${short(r.restaurant)}, another kitchen`}`, `. Iski jagah: ${short(r.name)}, ${rupees(r.price)}${r.restaurant_id === plan.restaurant.id ? '' : `, ${short(r.restaurant)} se, doosra kitchen`}`) : '');
        };
        const total = sum(add), over = +(total + plan.beside - plan.budget).toFixed(2), held = plan.items.filter(i => chosen.includes(i.dish_id));
        const stands = held.some(i => i.problems.length && i.replacement?.restaurant_id === plan.restaurant.id);
        const limit = { saved: t(`the ${rupees(saidAs(plan.budget))} an order you saved in your profile`, `profile mein saved ${rupees(saidAs(plan.budget))} ki limit`), order: t(`the ${rupees(saidAs(plan.budget))} limit set for your current order`, `is order ki ${rupees(saidAs(plan.budget))} ki limit`), now: t(`the ${rupees(saidAs(plan.budget))} you just named`, `abhi bole gaye ${rupees(saidAs(plan.budget))}`) }[plan.limited_by];
        const more = +(total + plan.beside - saidAs(plan.budget)).toFixed(2), less = held.filter(i => !i.problems.length && i.cheaper), offers = less.filter(i => i.cheaper!.restaurant_id === plan.restaurant.id), away = less.find(i => !offers.includes(i))?.cheaper, cheap = offers.filter(i => add.some(a => a.dish_id === i.cheaper!.dish_id));
        return [usual ? t(`Your usual, from ${short(plan.restaurant.name)}, last delivered ${on}:`, `Aapka usual, ${short(plan.restaurant.name)} se, pichli delivery ${on}:`)
          : t(`Your order from ${short(plan.restaurant.name)}, ${on}, checked again today:`, `${short(plan.restaurant.name)} se aapka ${on} ka order, aaj dobara check kiya:`),
          missing ? t(`That order had no “${missing}”.`, `Us order mein “${missing}” nahi tha.`) : '', ...held.map(line),
          over <= 0 ? cheap.map(i => t(`${short(i.cheaper!.name)} (${rupees(i.cheaper!.price)}) takes the place of ${short(i.name)}.`, `${short(i.name)} ki jagah ${short(i.cheaper!.name)} (${rupees(i.cheaper!.price)}).`)).join(' ') : '',
          !add.length ? t('None of it can be added as it is, so I added nothing.', 'Ismein se kuch waise add nahi ho sakta, isliye maine kuch add nahi kiya.')
            : over > 0 ? [plan.beside ? t(`With the ${rupees(plan.beside)} in your cart that makes ${rupees(+(total + plan.beside).toFixed(2))}, ${rupees(more)} over ${limit}.`, `Cart ke ${rupees(plan.beside)} ke saath ${rupees(+(total + plan.beside).toFixed(2))} hota hai, ${limit} se ${rupees(more)} zyada.`) : t(`${rupees(total)} is ${rupees(more)} over ${limit}.`, `${rupees(total)}, ${limit} se ${rupees(more)} zyada hai.`),
                offers.length ? t(`The same kitchen has ${spoken(offers.map(i => `${short(i.cheaper!.name)} at ${rupees(i.cheaper!.price)} in place of ${short(i.name)}`), and)}. Say “add with replacements” to take ${offers.length > 1 ? 'what is needed of these' : 'it'}.`, `Isi kitchen mein ${spoken(offers.map(i => `${short(i.name)} ki jagah ${short(i.cheaper!.name)}, ${rupees(i.cheaper!.price)}`), and)} hai. Lene ke liye “replacement ke saath add karo” bolo.`) : away ? t(`That kitchen has nothing like it within the limit. ${short(away.restaurant)} has ${short(away.name)} at ${rupees(away.price)}, which would be a new order from there.`, `Us kitchen mein aisa kuch sasta nahi hai. ${short(away.restaurant)} mein ${short(away.name)} ${rupees(away.price)} ka hai, woh wahan se alag order hoga.`) : t('Nothing like it costs less right now.', 'Aisa kuch abhi isse sasta nahi hai.'),
                held.length > 1 ? t('Or say “add only” and a dish.', 'Ya “sirf” aur dish ka naam bolo.') : '', t(`I added nothing and changed no limit. ${plan.limited_by === 'now' ? 'Repeat it without an amount to lift this one.' : 'Only you can change that limit, under Review budget.'}`, `Maine kuch add nahi kiya aur koi limit nahi badli. ${plan.limited_by === 'now' ? 'Bina amount ke dobara bolo to yeh limit hat jayegi.' : 'Woh limit sirf aap badal sakte ho, Review budget mein.'}`)].filter(Boolean).join(' ')
              : add.length > 8 ? t('I can add at most 8 dishes at once. Say “only” and the ones you want.', 'Ek baar mein zyada se zyada 8 dishes add hoti hain. “Sirf” aur dish bolo.')
                : [t(`Ready to add: ${add.map(i => `${i.quantity} × ${short(i.name)}`).join(', ')}, total ${rupees(total)} at today’s prices.`, `Add ho sakta hai: ${add.map(i => `${i.quantity} × ${short(i.name)}`).join(', ')}, aaj ke price par total ${rupees(total)}.`),
                  plan.cart_from ? t(`Your cart holds food from ${short(plan.cart_from)}, which adding this would replace. Say yes to start over, or no to keep it.`, `Aapke cart mein ${short(plan.cart_from)} ka khana hai, woh hat jayega. Naya shuru karne ke liye yes bolo, rakhne ke liye no.`)
                    : t('Shall I add it? Say yes, or “add only” and a dish. Nothing is added yet.', 'Add kar doon? Yes bolo, ya “sirf” aur dish. Abhi kuch add nahi kiya.')].join(' '),
          stands && add.length && over <= 0 ? t('A replacement is added only if you say “add with replacements”.', 'Replacement tabhi add hoga jab aap “replacement bhi add karo” bolo.') : ''].filter(Boolean).join('\n');
      },
      none: (grouped: boolean) => t(`You have no delivered order of your own to repeat.${grouped ? ' Group orders are not repeated, because they hold other people’s choices.' : ''}`,
        `Repeat karne ke liye aapka koi delivered order nahi hai.${grouped ? ' Group order repeat nahi hote, kyunki usme doosron ki choices hoti hain.' : ''}`),
      over_: t('That offer is over. Ask me to repeat the order again.', 'Woh offer khatam ho gaya. Order repeat karne ko dobara bolo.'),
      changed: t('Something changed since I showed that, so I added nothing. This is how it is now.', 'Mere dikhane ke baad kuch badal gaya, isliye kuch add nahi kiya. Ab aisa hai.')
    },
    receipt(r: Receipt | null, order: { restaurant: string, placed_at: Date, cancelled: boolean }) {
      const on = (d: Date | string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
      if (!r) return t(`No checks were recorded for your order from ${short(order.restaurant)}, ${on(order.placed_at)}. It was placed before receipts were kept, and I will not work them out afterwards.`,
        `${short(order.restaurant)} wale ${on(order.placed_at)} ke order ke checks record nahi hue the. Woh receipts shuru hone se pehle ka hai, aur main baad mein anumaan nahi lagaunga.`);
      // "Under ₹600" is kept as 599.99, and is said as it was asked.
      const limit = Math.round(r.budget.limit * 100) % 100 === 99 ? Math.ceil(r.budget.limit) : r.budget.limit;
      return [t(`Checks recorded when your order from ${short(r.kitchen.name)} was placed, ${on(r.checked_at)}${order.cancelled ? ' (it was cancelled later)' : ''}:`, `${short(r.kitchen.name)} ka order ${on(r.checked_at)} ko place hote waqt ye checks hue${order.cancelled ? ' (baad mein cancel hua)' : ''}:`),
        `- ${t(`Kitchen open and delivering to ${r.kitchen.city}`, `Kitchen khula tha aur ${r.kitchen.city} mein deliver karta tha`)}`,
        r.group ? `- ${t(`Group order of ${r.group.people}: each dish fits the diet and allergens of those who eat it, shared dishes fit everybody, and everybody’s own limit held`, `${r.group.people} logon ka group order: har dish khane walon ke liye check hui, aur sabki apni limit mein raha`)}` : '',
        r.diet && r.diet.applied !== 'nonveg' ? `- ${t(`Diet: every dish is ${r.diet.applied}`, `Diet: har dish ${r.diet.applied} thi`)}` : '',
        r.allergens ? `- ${r.allergens.length ? t(`No dish listed ${spoken(names(r.allergens.map(a => a.name)), or)}`, `Kisi dish mein ${spoken(names(r.allergens.map(a => a.name)), or)} listed nahi tha`) : t('No allergen was set to avoid', 'Koi allergen avoid karne ko set nahi tha')}` : '',
        `- ${t(`Total ${rupees(r.budget.total)} within ${rupees(limit)}`, `Total ${rupees(r.budget.total)}, limit ${rupees(limit)} ke andar`)}`,
        `- ${t(`Prices: ${r.prices.map(p => `${p.quantity} × ${short(p.name)} at ${rupees(p.unit_price)}`).join(', ')}, the same as in the check you approved`, `Price: ${r.prices.map(p => `${p.quantity} × ${short(p.name)} ${rupees(p.unit_price)}`).join(', ')}, jo aapne approve kiya wahi`)}`,
        `- ${r.approvals.length > 1 ? t(`Above ₹2,000, so you approved twice: ${r.approvals.map(on).join(' and ')}`, `₹2,000 se upar, isliye aapne do baar approve kiya: ${r.approvals.map(on).join(' aur ')}`) : t(`You approved it: ${on(r.approvals[0]!)}`, `Aapne approve kiya: ${on(r.approvals[0]!)}`)}`,
        t('This is how it was then. Prices, menus and your limits may differ now. Menus list declared allergens only, nothing was checked for traces or shared kitchens, and the order and delivery are simulated.',
          'Ye us waqt ki baat hai. Price, menu aur aapki limits ab alag ho sakti hain. Menu mein sirf declared allergens hote hain, traces ya shared kitchen check nahi hue, aur order aur delivery simulated hain.')].filter(Boolean).join('\n');
    },
    surprise: {
      /** mostly: the kinds of food most of those orders held, when there are such. */
      lead: (orders: number | undefined, mostly: string[]) => orders === undefined ? t('Something different. Your past orders were not read, because memory is off, so this is new only against what we looked at here.', 'Kuch alag. Memory band hai, isliye purane orders nahi dekhe. Ye sirf is chat ke hisaab se naya hai.')
        : !orders ? t('You have no delivered orders yet, so here is a mix of different food:', 'Aapka abhi koi delivered order nahi hai, isliye yeh alag alag tarah ka khana hai:')
          : mostly.length ? t(`Your last ${orders} delivered orders were mostly ${spoken(mostly, and)}. Here is something different:`, `Aapke pichle ${orders} delivered orders mein zyada ${spoken(mostly, and)} tha. Yeh kuch alag hai:`)
            : t(`Something different from your last ${orders > 1 ? `${orders} delivered orders` : 'delivered order'}:`, `Aapke pichle ${orders} delivered order${orders > 1 ? 's' : ''} se kuch alag:`),
      known: t('Everything that fits and you have not seen here is food you have ordered before, so these are not new to you.', 'Jo fit hota hai aur yahan nahi dikha, woh sab aap pehle mangwa chuke ho, isliye ye naya nahi hai.'),
      /** Why these, once for all of them. What several dishes share is one sentence and not one for each. */
      why(found: { name: string, why: Evidence[] }[], /** The sentence before this one named the orders. */ named: boolean, limit?: number) {
        const of = (why: Evidence['why']) => found.filter(f => f.why.some(e => e.why === why)), values = (list: typeof found, why: Evidence['why']) => [...new Set(list.map(f => f.why.find(e => e.why === why)!.value!))];
        const all = (list: typeof found) => list.length === found.length && list.length > 1, who = (list: typeof found) => all(list) ? list.length > 2 ? t('All of them', 'Yeh sab') : t('Both', 'Yeh dono') : spoken(list.map(f => short(f.name)), and), one = (list: typeof found) => list.length === 1;
        const kinds = of('new_kind'), foods = of('new_food').filter(f => !kinds.includes(f)), taste = of('cuisine'), time = of('time'), sky = of('weather'), meal = time[0]?.why.find(e => e.why === 'time')!.value;
        const them = kinds.length ? t('them', 'unmein') : named ? t('those orders', 'un orders mein') : t('your delivered orders', 'aapke delivered orders mein');
        return [kinds.length && t(`You had no ${spoken(values(kinds, 'new_kind'), or)} in ${named ? 'those orders' : 'your delivered orders'}.`, `${named ? 'Un' : 'Aapke delivered'} orders mein ${spoken(values(kinds, 'new_kind'), or)} nahi tha.`),
          foods.length && t(`${who(foods)} ${one(foods) ? 'was' : 'were'} not in ${them}${kinds.length ? ' either' : ''}.`, `${who(foods)} ${kinds.length ? 'bhi ' : ''}${them} nahi tha.`),
          ...values(taste, 'cuisine').map(c => { const those = taste.filter(f => f.why.some(e => e.value === c)); return t(`${who(those)} ${one(those) ? 'is' : 'are'} ${c}, which you order often.`, `${who(those)} ${c} hai, jo aap aksar mangwate ho.`); }),
          time.length && t(`${who(time)} ${one(time) ? 'suits' : 'suit'} ${{ snacks: 'a snack', late: 'a late meal' }[meal!] ?? meal}.`, `${who(time)} ${{ snacks: 'snack', late: 'der raat' }[meal!] ?? meal} ke liye theek hai.`),
          sky.length && t(`${who(sky)} ${one(sky) ? 'suits' : 'suit'} the ${values(sky, 'weather')[0]} weather.`, `${who(sky)} is mausam ke liye theek hai.`),
          limit !== undefined && t(`Each fits your ${rupees(limit)} limit for an order.`, `Har dish aapki ${rupees(limit)} order limit ke andar hai.`)].filter(Boolean).join(' ');
      },
      already: (kind: 'cheaper' | 'faster', d: Dish, more: boolean) => (kind === 'cheaper' ? t(`${short(d.name)} at ${rupees(d.price)} is already the cheapest that fits here.`, `${short(d.name)}, ${rupees(d.price)}, yahan sabse sasta hai jo fit hota hai.`)
        : t(`${short(d.name)}, about ${d.minutes} minutes, is already the fastest that fits here.`, `${short(d.name)}, lagbhag ${d.minutes} minute, yahan sabse jaldi hai.`)) + (more ? kind === 'cheaper' ? t(' The next lowest prices:', ' Iske baad ke kam daam:') : t(' The next fastest:', ' Iske baad jaldi wale:') : ''),
      mains: (names_: string[]) => t(`New to you in these meals: ${spoken(names_.map(short), and)}.`, `In meals mein aapke liye naya: ${spoken(names_.map(short), and)}.`),
      ask: t('Does one of these sound good?', 'Inme se kuch pasand aaya?'),
      none: t('I found nothing different that keeps your limits. Nothing changed.', 'Aapki limits mein kuch alag nahi mila. Kuch nahi badla.')
    },

    /** What was shown before was meant, and it is not clear which. */
    refer: {
      none: t('None of the meals I showed is that one, so I changed nothing. These are the last ones:', 'Jo meals maine dikhaye unmein woh nahi hai, isliye kuch nahi badla. Pichle wale yeh hain:'),
      noPlan: (n: number) => t(`None of the plans I showed is that one, so I changed nothing. Say “plan 1”${n > 1 ? ` to “plan ${n}”` : ''}, or name its kitchen and price.`, `Jo plans maine dikhaye unmein woh nahi hai, isliye kuch nahi badla. “Plan 1”${n > 1 ? ` se “plan ${n}”` : ''} bolo, ya kitchen aur price batao.`),
      which: (n: number) => t(`${n} of the meals I showed fit those words. Which one?`, `Maine jo dikhaye unmein se ${n} aise hain. Kaunsa?`),
      plans: (of: number[]) => t(`That fits plan ${spoken(of.map(String), or)}. Which one?`, `Yeh plan ${spoken(of.map(String), or)} mein aata hai. Kaunsa?`)
    },
    notCounted: (list: string[]) => t(`This is a new request, so I left out ${spoken(list, and)} from before. Say it again if it still counts.`, `Yeh nayi request hai, isliye pehle wali baat, ${spoken(list, and)}, nahi gini. Ab bhi chahiye to dobara bolo.`),
    earlierTime: (n: number) => t(`the ${n} minutes`, `${n} minute`),
    earlierRating: (n: number) => t(`the rating of ${n}`, `rating ${n}`),
    earlierAmount: (n: number) => t(`the ${rupees(n)}`, rupees(n)),
    amountStays: (n: number) => t(`Still within ${rupees(n)}, as you said before. Say “any price” if that no longer counts.`, `Pehle wali ${rupees(n)} ki limit abhi bhi hai. Ab nahi chahiye to boliye “koi bhi price”.`),
    version: {
      already: (name: string) => t(`${name} is that version already, so nothing changed.`, `${name} wahi version hai, isliye kuch nahi badla.`),
      none: (name: string, version: string, kitchen: string) => t(`${kitchen} has no ${version} version of ${name} within your limits, so nothing changed.`, `${kitchen} mein ${name} ka ${version} version aapki limits mein nahi hai, isliye kuch nahi badla.`)
    },
    lastOrder: {
      none: t('You have no delivered order here yet, so there is nothing to compare with. Name a dish or an amount.', 'Abhi tak koi delivered order nahi hai, isliye tulna kisse karoon. Dish ya amount bolo.'),
      less: (items: string, total: number) => t(`Your last delivered order was ${items} for ${rupees(total)}. These cost less:`, `Aapka pichla delivered order ${items} tha, ${rupees(total)} ka. Yeh usse saste hain:`),
      nothing: (items: string, total: number) => t(`Your last delivered order was ${items} for ${rupees(total)}. Nothing within your limits costs less than that right now.`, `Aapka pichla delivered order ${items} tha, ${rupees(total)} ka. Abhi aapki limits mein usse sasta kuch nahi hai.`)
    },
    onlySnacks: t('Few full meals fit, so these are snacks and small dishes:', 'Poore meal kam fit hote hain, isliye ye snacks aur chhoti dishes hain:'),
    smaller: t('No full meal fits. These are snacks or small dishes that do, not a whole lunch or dinner:', 'Koi poora meal fit nahi hota. Yeh snacks ya chhoti dishes hain, poora khana nahi:'),

    plan: {
      name: (kind: Plan['kind'], kitchens: number) => ({ recommended: t('Recommended', 'Meri salah'), one: t('From one kitchen', 'Ek hi kitchen se'), cheaper: t('Cheaper', 'Sasta'), faster: t('Faster', 'Jaldi'), other: t('Different food', 'Alag khana'),
        partial: t('Only part of it', 'Sirf ek hissa'), alternative: t('Closest alternative', 'Sabse kareeb') })[kind] +
        `: ${kitchens === 1 ? t('1 kitchen, 1 order', '1 kitchen, 1 order') : t(`${kitchens} kitchens, ${kitchens} separate orders`, `${kitchens} kitchens, ${kitchens} alag order`)}`,
      /** Only what the numbers and the menus that were read can show. */
      why(p: Plan, best: Plan, apart = false, city = ''): string[] {
        const list = (of: string[]) => spoken(of.map(short), and), more = p.covers.filter(c => !best.covers.includes(c));
        return [
          ...(p.kind === 'recommended' && p.parts.length === 1 && !p.missing.length ? [t('one kitchen has all of it, so there is one order and one delivery', 'ek hi kitchen mein sab hai, to ek order aur ek delivery')] : []),
          ...(p.kind === 'recommended' && p.parts.length > 1 ? [apart ? t(`${list(p.covers)} from different kitchens, as you asked`, `${list(p.covers)} alag kitchens se, jaisa aapne kaha`) : t(`no single kitchen I checked had ${list(p.covers)} together within your limits`, `jo kitchen maine dekhe unmein kisi ek ke paas aapki limits mein ${list(p.covers)} saath nahi mila`), t('each order needs its own approval and arrives on its own', 'har order ka alag approval aur alag delivery')] : []),
          ...(p.kind === 'cheaper' ? [t(`${rupees(+(best.total - p.total).toFixed(2))} less`, `${rupees(+(best.total - p.total).toFixed(2))} kam`)] : []),
          ...(p.kind === 'faster' ? [t(`the last delivery about ${best.minutes - p.minutes} minutes sooner`, `aakhri delivery lagbhag ${best.minutes - p.minutes} minute pehle`)] : []),
          ...(p.instead?.length ? [t(`${list(p.instead)} in place of ${list(p.missing)}`, `${list(p.missing)} ki jagah ${list(p.instead)}`)] : p.missing.length ? [t(`without ${list(p.missing)}`, `${list(p.missing)} ke bina`)] : []), ...(more.length && p.kind !== 'recommended' ? [] : [])];
      },
      part: (n: number, of: number, kitchen: string, items: string, total: number, minutes: number, ordered: boolean) =>
        `${of > 1 ? t(`Kitchen ${n}, `, `Kitchen ${n}, `) : ''}${short(kitchen)}: ${items}. ${rupees(total)}, ${t(`about ${minutes} min`, `lagbhag ${minutes} min`)}${ordered ? t(', already ordered', ', order ho chuka') : ''}`,
      total: (total: number, limit: number, spent: number, orders = 2) => orders === 1 && !spent ? t(`Order total ${rupees(total)}, ${rupees(+(limit - total).toFixed(2))} left of ${rupees(limit)}.`, `Order total ${rupees(total)}, ${rupees(limit)} mein se ${rupees(+(limit - total).toFixed(2))} bachega.`) : t(`Combined total ${rupees(total)}, ${rupees(+(limit - total - spent).toFixed(2))} left of ${rupees(limit)}${spent ? `, after ${rupees(spent)} already ordered` : ''}.`,
        `Sab milakar ${rupees(total)}, ${rupees(limit)} mein se ${rupees(+(limit - total - spent).toFixed(2))} bachega${spent ? `, ${rupees(spent)} ke order ke baad` : ''}.`),
      lead: t('I compared one kitchen with several, and these fit.', 'Maine ek kitchen aur kai kitchens compare kiye. Yeh fit hote hain.'),
      ask: (several: boolean, limit: number) => several ? t('Nothing is ordered yet. Say “order plan 1” to review all of it, or “add kitchen 1” to start with one.',
        'Abhi kuch order nahi hua. Poora plan dekhne ke liye “plan 1 order karo” bolo, ya ek se shuru karne ke liye “add kitchen 1”.')
        + ' ' + t(`I keep all its kitchens together within ${rupees(limit)} for the next hour, in this chat only.`, `Agle ek ghante tak, sirf isi chat mein, main sab kitchens milakar ${rupees(limit)} ke andar rakhunga.`)
        : t('Nothing is added yet. Say “add kitchen 1” to put it in your cart.', 'Abhi kuch add nahi hua. Cart mein daalne ke liye “add kitchen 1” bolo.'),
      /** Each missing thing with its own reason, from every menu of the city. */
      lacking: (list: Finding[], city: string, limit: number) => {
        const each = (f: Finding): string => { const n = needSaid(f.need, f.kind), food = f.kind === 'cuisine' ? capital(f.need) : short(f.need); switch (f.why) {
          case 'not_sold': return t(`no kitchen in ${city} lists a ${n}`, `${city} ke kisi kitchen ke menu mein ${n} nahi hai`);
          case 'not_meal': return t(`${food} food is sold in ${city}, but none of it is a main dish for this meal`, `${city} mein ${food} khana milta hai, par is meal ke liye main dish nahi`);
          case 'spice': return t(`no ${n} in ${city} is as mild or as hot as you asked`, `${city} mein aapke bataye spice level ka ${n} nahi hai`);
          case 'closed': return t(`every kitchen in ${city} with a ${n} is closed now`, `${city} mein ${n} wale saare kitchen abhi band hain`);
          case 'diet': return t(`no open kitchen has a ${n} that fits your diet`, `kisi khule kitchen mein aapki diet wala ${n} nahi hai`);
          case 'allergen': return t(`every ${n} that fits your diet lists an allergen you avoid`, `har ${n} mein woh allergen listed hai jo aap avoid karte ho`);
          case 'excluded': return t(`every ${n} is something you asked me to leave out`, `har ${n} woh hai jo aapne nikalne ko kaha`);
          case 'late': return t(`the soonest ${n} takes about ${f.soonest} minutes`, `sabse jaldi ${n} lagbhag ${f.soonest} minute mein aayega`);
          case 'price': return t(`the ${n} alone would cost at least ${rupees(f.least!)}, above ${rupees(limit)}`, `sirf ${n} hi kam se kam ${rupees(f.least!)} ka hai, ${rupees(limit)} se zyada`);
          case 'together': return f.least === undefined ? t(`there is no ${n} that fits with the rest`, `baaki ke saath ${n} fit nahi hota`) : t(`with a ${n} it would cost at least ${rupees(f.least)}, above ${rupees(limit)}`, `${n} ke saath kam se kam ${rupees(f.least)} lagenge, ${rupees(limit)} se zyada`);
        } };
        return t(`I could not find all of it: ${spoken(list.map(each), and)}.`, `Sab kuch nahi mila: ${spoken(list.map(each), and)}.`);
      },
      closest: (p: Plan) => t(`The closest I can offer has ${spoken(p.instead!.map(i => 'a ' + i), and)} instead. I did not change your diet, allergens or limit.`, `Sabse kareeb plan mein uski jagah ${spoken(p.instead!, and)} hai. Aapki diet, allergens aur limit maine nahi badli.`),
      rest: t('Here is what does fit. I did not change your diet, allergens or limit.', 'Yeh fit hota hai. Aapki diet, allergens aur limit maine nahi badli.'),
      nothingAdded: t('I added nothing. Change one of these, or tell me another dish.', 'Maine kuch add nahi kiya. Inmein se kuch badlo ya koi aur dish batao.'),
      none: t('No kitchen I checked has any of that within your diet, allergens and limits. I added nothing.', 'Jo kitchen maine dekhe unmein aapki diet, allergens aur limits mein yeh nahi mila. Maine kuch add nahi kiya.'),
      added: (n: number, of: number) => n < of ? t(`That is kitchen ${n} of ${of}. Check out and approve it, then say “next kitchen”.`, `Yeh ${of} mein se kitchen ${n} hai. Ise check out karke approve karo, phir “next kitchen” bolo.`)
        : t(`That is kitchen ${n} of ${of}.`, `Yeh ${of} mein se kitchen ${n} hai.`),
      opened: (kitchens: number, total: number, limit: number) => t(`Your plan is ready to review: ${kitchens} kitchens, a combined total of ${rupees(total)}, within ${rupees(limit)}. Open it to check or change each kitchen, then approve each order by itself. Nothing is ordered yet, and your cart is as it was.`, `Aapka plan review ke liye taiyaar hai: ${kitchens} kitchens, milakar ${rupees(total)}, limit ${rupees(limit)}. Plan kholkar har kitchen dekho ya badlo, phir har order alag se approve karo. Abhi kuch order nahi hua, aur aapka cart waisa hi hai.`),
      refused: (why: string) => t(`I could not open that plan. ${why} Nothing was added or ordered.`, `Woh plan nahi khul paya. ${why} Kuch add ya order nahi hua.`),
      over_: t('That plan is over, because prices and kitchens may have changed. I no longer count its kitchens together. Ask again and I will compare afresh.', 'Woh plan khatam ho gaya. Ab main uske kitchens ko milakar nahi ginta. Dobara maango, main naya compare karunga.'),
      done: (spent: number) => t(`Every kitchen of the plan has been ordered, ${rupees(spent)} in all.`, `Plan ke saare kitchens order ho chuke, kul ${rupees(spent)}.`),
      stale: (names_: string[]) => t(`${spoken(names_.map(short), and)} can no longer be had as planned, so I added nothing. Ask again and I will compare afresh.`, `${spoken(names_.map(short), and)} ab plan jaisa nahi mil sakta, isliye kuch add nahi kiya. Dobara maango.`),
      price: (moved: { name: string, was: number, now: number }[]) => t(`A price changed: ${moved.map(m => `${short(m.name)} is now ${rupees(m.now)}, was ${rupees(m.was)}`).join('; ')}. I added nothing. Say it again to add at this price.`,
        `Daam badla: ${moved.map(m => `${short(m.name)} ab ${rupees(m.now)}, pehle ${rupees(m.was)}`).join('; ')}. Kuch add nahi kiya. Is daam par chahiye to dobara bolo.`),
      over: (total: number, spent: number, limit: number) => t(`The rest of the plan costs ${rupees(total)}${spent ? ` and ${rupees(spent)} is already ordered` : ''}, over ${rupees(limit)}. I added nothing.`, `Baaki plan ${rupees(total)} ka hai${spent ? ` aur ${rupees(spent)} ka order ho chuka` : ''}, ${rupees(limit)} se zyada. Kuch add nahi kiya.`),
      which: (of: number) => t(`This plan has ${of} ${of === 1 ? 'kitchen' : 'kitchens'}. Which one?`, `Is plan mein ${of} kitchen hain. Kaunsa?`)
    },

    meal: {
      reason(r: Reason): string {
        const main = 'main' in r ? spoken(r.main.map(short), and) : '';
        switch (r.why) {
          case 'base': return t(`${short(r.base)} goes with the ${main}`, `${main} ke saath ${short(r.base)} jamta hai`);
          case 'alone': return t(`usually eaten on ${'main' in r && r.main.length > 1 ? 'their' : 'its'} own`, 'aam taur par akele hi khaya jaata hai');
          case 'plain': return t(`${main} without rice or bread, which such a dish usually goes with`, `${main} bina chawal ya roti ke, jo aam taur par saath mein khaye jaate hain`);
          case 'suits': return t(({ filling: 'the main is a filling dish', light: 'a lighter kind of food' } as Record<string, string>)[r.suit] ?? `usual food for ${r.suit}`, ({ filling: 'main dish pet bharne wali hai', light: 'halka khana' } as Record<string, string>)[r.suit] ?? `${r.suit} ka aam khana`);
          case 'hot': return t('spice 3 or more in the main', 'main dish mein spice 3 ya zyada');
          case 'mild': return t('spice 2 or less in the main', 'main dish mein spice 2 ya kam');
          case 'cheapest': case 'fastest': case 'rated': return '';
          case 'home': return t('from the kitchen of your cart', 'aapke cart wale kitchen se');
        }
      },
      /** What sets a meal apart is one phrase, not "of these" three times. */
      whys(list: Reason[]): string[] {
        const best = { cheapest: t('the lowest total', 'sabse kam total'), fastest: t('the quickest', 'sabse jaldi'), rated: t('the best rated kitchen', 'sabse acchi rating wala kitchen') } as Record<string, string>;
        const top = list.filter(r => best[r.why]);
        return [...(top.length ? [t(`${spoken(top.map(r => best[r.why]!), and)} of these`, `inmein ${spoken(top.map(r => best[r.why]!), and)}`)] : []), ...list.filter(r => !best[r.why]).map(this.reason)];
      },
      name: (m: Meal) => m.items.map(i => `${i.quantity > 1 ? i.quantity + ' × ' : ''}${short(i.name)}`).join(' + '),
      cheapest: (m: Meal, city: string) => t(`${rupees(m.total)} at ${short(m.restaurant)} is the least I found in ${city} for this, within your limits.`, `${short(m.restaurant)} ka ${rupees(m.total)} wala ${city} mein aapki limits ke andar sabse sasta mila.`),
      line(m: Meal & { left: number, limit: number, why: string[] }, i?: number) {
        const each = m.items.map(d => `${d.quantity > 1 ? d.quantity + ' × ' : ''}${short(d.name)} ${rupees(+(d.price * d.quantity).toFixed(2))}`).join(' + ');
        return `${i === undefined ? '' : i + 1 + '. '}${each}, ${short(m.restaurant)}: total ${rupees(m.total)}, ${m.left < 0 ? t(`about ${m.minutes} minutes, ${rupees(-m.left)} over ${rupees(saidAs(m.limit))}`, `lagbhag ${m.minutes} minute, ${rupees(saidAs(m.limit))} se ${rupees(-m.left)} zyada`) : t(`about ${m.minutes} minutes, ${rupees(m.left)} left of ${rupees(saidAs(m.limit))}`, `lagbhag ${m.minutes} minute, ${rupees(saidAs(m.limit))} mein se ${rupees(m.left)} bachenge`)}. ${m.why.length ? t('Why: ', 'Kyun: ') + m.why.join(', ') + '.' : ''}`.trim();
      },
      lead: (n: number, people: number) => n === 1 ? t(`Here is a meal${people > 1 ? ` for ${people}` : ''} from one kitchen:`, `${people > 1 ? `${people} logon ke liye ` : ''}ek kitchen se yeh meal ban sakta hai:`)
        : t(`Here are ${n} meals${people > 1 ? ` for ${people}` : ''}, each from one kitchen:`, `${people > 1 ? `${people} logon ke liye ` : ''}${n} meals, har ek apne ek kitchen se:`),
      counted: (people: number) => t(`That is one main dish for each of ${people} people. Menus do not list portion sizes, so say if you want more or less.`, `${people} logon ke liye ek-ek main dish hai. Menu mein portion size nahi likha hota, kam ya zyada chahiye to batao.`),
      ask: (n: number) => n === 1 ? t('Shall I add this whole meal? You can also replace or remove one dish.', 'Yeh poora meal add kar doon? Ek dish badal ya hata bhi sakte ho.') : t('Which one shall I add? You can also replace or remove a dish.', 'Kaunsa add karun? Kisi mein ek dish badal ya hata bhi sakte ho.'),
      which: (n: number) => t(`Which meal do you mean, 1 to ${n}?`, `Kaunsa meal, 1 se ${n}?`),
      range: (n: number) => t(`I offered ${n} ${n === 1 ? 'meal' : 'meals'}. Which one do you mean?`, `Maine ${n} meal dikhaye hain. Kaunsa?`),
      noSweet: t('No kitchen that can make this meal within your limits has a dessert that fits too, and one order comes from one kitchen, so there is none in it.', 'Jo kitchen yeh meal aapki limits mein bana sakta hai, uske paas saath mein dessert nahi hai, aur ek order ek hi kitchen se aata hai. Isliye dessert nahi joda.'),
      /** Another kitchen's food is in the cart. */
      elsewhere: (kitchen: string) => t(`Your cart holds food from ${short(kitchen)}. I would ask before a meal from another kitchen replaces it.`, `Aapke cart mein ${short(kitchen)} ka khana hai. Doosre kitchen ka meal uski jagah lene se pehle main puchunga.`),
      over: (least: number, limit: number, people: number) => t(`I could not put a meal${people > 1 ? ` for ${people}` : ''} together under your limit. The lowest total I found is ${rupees(least)}, ${rupees(+(least - saidAs(limit)).toFixed(2))} over ${rupees(saidAs(limit))}. I added nothing.`,
        `Aapki limit mein ${people > 1 ? `${people} logon ka ` : ''}meal nahi bana. Sabse kam total ${rupees(least)} mila, jo ${rupees(saidAs(limit))} se ${rupees(+(least - saidAs(limit)).toFixed(2))} zyada hai. Maine kuch add nahi kiya.`),
      none: (city: string) => t(`No open kitchen I checked in ${city} has dishes that make such a meal within your diet, allergens and limits. I added nothing. Tell me a dish, or change what you asked for.`, `${city} mein jo khule kitchen maine dekhe, unmein aapki diet, allergens aur limits ke andar aisa meal nahi banta. Maine kuch add nahi kiya. Koi dish batao, ya apni request badlo.`),
      noFood: (foods: string[]) => t(`I found no meal with ${spoken(foods.map(short), and)} that keeps your limits. These do:`, `${spoken(foods.map(short), and)} wala koi meal aapki limits mein nahi mila. Yeh limits mein hain:`),
      noOther: t('I have no other combination that fits your limits. The last one still stands.', 'Aapki limits mein aur koi combination nahi hai. Pichla wala abhi bhi hai.'),
      over_: t('That meal offer is over, because prices and kitchens may have changed. Ask for a meal again and I will put it together afresh.', 'Woh meal offer khatam ho gaya, kyunki daam aur kitchen badal sakte hain. Meal dobara maango, main naya bana dunga.'),
      gone: (list: string[]) => t(`${spoken(list.map(short), and)} can no longer be ordered within your limits, so I added nothing.`, `${spoken(list.map(short), and)} ab aapki limits mein order nahi ho sakta, isliye maine kuch add nahi kiya.`),
      price: (list: { name: string, was: number, now: number }[]) => t(`The price changed, so I added nothing yet: ${list.map(x => `${short(x.name)} was ${rupees(x.was)} and is now ${rupees(x.now)}`).join(', ')}.`, `Daam badal gaya, isliye abhi kuch add nahi kiya: ${list.map(x => `${short(x.name)} ${rupees(x.was)} tha, ab ${rupees(x.now)} hai`).join(', ')}.`),
      cart: t('Your cart changed since I asked, so I changed nothing.', 'Mere puchne ke baad aapka cart badal gaya, isliye maine kuch nahi badla.'),
      only: (name: string) => t(`${short(name)} is the only dish in it. Ask for another combination instead.`, `Usmein sirf ${short(name)} hai. Koi aur combination maango.`),
      noPart: (said: string) => t(`I see no “${short(said)}” in that meal. Name one of its dishes.`, `Us meal mein “${short(said)}” nahi hai. Usi ki koi dish batao.`),
      removed: (name: string) => t(`Without ${short(name)}:`, `${short(name)} ke bina:`),
      replaced: (old: string, now: string) => t(`${short(now)} in place of ${short(old)}:`, `${short(old)} ki jagah ${short(now)}:`),
      noSwap: (old: string, kitchen: string, wish = '') => wish ? t(`${short(kitchen)} has no “${short(wish)}” that fits your limits and this meal, so ${short(old)} stays.`, `${short(kitchen)} mein “${short(wish)}” nahi hai jo aapki limits aur is meal mein aaye, isliye ${short(old)} wahi hai.`)
        : t(`${short(kitchen)} has nothing else that fits in place of ${short(old)}, so it stays.`, `${short(kitchen)} mein ${short(old)} ki jagah aur kuch fit nahi hota, isliye woh wahi hai.`),
      swapOver: (now: string, total: number, limit: number) => t(`With ${short(now)} the meal and your cart would cost ${rupees(total)}, ${rupees(+(total - saidAs(limit)).toFixed(2))} over ${rupees(saidAs(limit))}, so I left it as it was.`, `${short(now)} ke saath meal aur cart ${rupees(total)} ka hoga, ${rupees(saidAs(limit))} se ${rupees(+(total - saidAs(limit)).toFixed(2))} zyada. Isliye pehle jaisa rakha.`),
      replace: (m: Meal, items: any[]) => t(`Your cart has ${items.map(i => `${i.quantity} × ${short(i.name)}`).join(', ')} from ${short(items[0].restaurant_name)}, and one order comes from one kitchen. Shall I empty it and add this whole meal instead (${rupees(m.total)})?`,
        `Aapke cart mein ${short(items[0].restaurant_name)} ka ${items.map(i => `${i.quantity} × ${short(i.name)}`).join(', ')} hai, aur ek order ek hi kitchen se aata hai. Cart khali karke yeh poora meal (${rupees(m.total)}) daal doon?`),
      mains: (m: Meal) => m.items.filter(isMain).map(i => short(i.name))
    },
    together: t('In a group order everybody chooses their own food from one kitchen. You start it and share a link. Each person adds dishes within their own diet, allergens and budget, and you check and approve the whole order at the end. Start it on the group order page. Nothing is ordered here.',
      'Group order mein sab ek hi kitchen se apna khana khud chunte hain. Aap shuru karke link bhejte ho. Har koi apni diet, allergens aur budget ke andar dishes daalta hai, aur aakhir mein aap poora order check karke approve karte ho. Group order page par shuru karo. Yahan kuch order nahi hua.'),
    /** A group that is going on, in numbers. Nobody is named, and nothing is changed or approved from a conversation. */
    group: {
      now: (g: { title: string | null, kitchen: string, status: 'open' | 'locked', host: boolean, people: number, chosen: number, friends: number, done: number, total: number, limit: number }) => [
        t(`${g.title ? `“${short(g.title)}”` : 'Your group order'} is ${g.status === 'open' ? 'open' : 'locked'} at ${short(g.kitchen)}.`, `${g.title ? `“${short(g.title)}”` : 'Aapka group order'} ${short(g.kitchen)} par ${g.status === 'open' ? 'open' : 'lock'} hai.`),
        t(`${g.chosen} of ${g.people} ${g.people === 1 ? 'person has' : 'people have'} food in it${g.friends ? `, and ${g.done} of ${g.friends} ${g.friends === 1 ? 'friend says' : 'friends say'} they are done` : ''}.`, `${g.people} mein se ${g.chosen} logon ka khana usmein hai${g.friends ? `, aur ${g.friends} mein se ${g.done} dost done bol chuke hain` : ''}.`),
        t(`It comes to ${rupees(g.total)} of ${rupees(g.limit)}.`, `Total ${rupees(g.total)} hai, limit ${rupees(g.limit)}.`),
        g.status === 'open' ? g.host ? t('On the group’s page you can compare plans for everybody and lock it. Nothing is ordered yet.', 'Group ke page par aap sabke liye plan compare aur lock kar sakte ho. Abhi kuch order nahi hua.') : t('Choose your food on the group’s page. The host approves the order.', 'Apna khana group ke page par chuno. Order host approve karega.')
          : g.host ? t('Check it out from the group’s page. Nothing is ordered until you approve it there.', 'Group ke page se check out karo. Wahan approve karne tak kuch order nahi hoga.') : t('The host checks the order now.', 'Ab host order check kar raha hai.')].join(' '),
      already: (g: { kitchen: string }) => t(`You have a group open at ${short(g.kitchen)} already.`, `${short(g.kitchen)} par aapka ek group pehle se open hai.`),
      none: t('You have no group order going on. You can start one on the group order page.', 'Aapka koi group order abhi chal nahi raha. Group order page par shuru kar sakte ho.')
    },
    /** partial: an earlier step of the same message did change the cart. */
    problem(code: string, data: { cart: any, proposal?: any, dish?: Dish | any, quantity?: number, details?: string, partial?: boolean }) {
      const { dish, proposal, quantity } = data;
      const same = data.partial ? '' : t('Nothing changed.', 'Kuch nahi badla.');
      switch (code) {
        case 'budget_exceeded': {
          const price = dish?.price ?? dish?.unit_price;
          const others = proposal ? proposal.total - (quantity ?? 1) * (price ?? 0) : 0;
          const fits = proposal && price ? Math.floor((proposal.budget - others) / price + 1e-9) : 0;
          const limit = proposal && saidAs(proposal.budget), over = proposal && +(proposal.total - limit).toFixed(2);
          return (over === 0 ? t(`That would cost ${rupees(proposal.total)}, and your limit is under ${rupees(limit)}.`, `Yeh ${rupees(proposal.total)} hoga, aur aapki limit ${rupees(limit)} se kam hai.`)
            : t(`That would cost ${rupees(proposal?.total)}, which is ${rupees(over)} over your ${rupees(limit)} limit.`,
              `Yeh ${rupees(proposal?.total)} hoga, aapki ${rupees(limit)} limit se ${rupees(over)} zyada.`)) + ' ' + same +
            (data.cart?.items?.length && !data.partial ? ' ' + t(`Your order stays at ${rupees(data.cart.total)}.`, `Aapka order ${rupees(data.cart.total)} par hi hai.`) : '') +
            (fits > 0 && quantity && fits < quantity ? ' ' + t(`Up to ${fits} would fit.`, `${fits} tak aa sakta hai.`) : '');
        }
        case 'restaurant_conflict': return t(`One order can only come from one restaurant, and your cart has ${data.cart.items[0]?.restaurant_name}.`,
          `Ek order ek hi restaurant se ho sakta hai, aur cart mein ${data.cart.items[0]?.restaurant_name} ka khana hai.`) + ' ' + same;
        case 'changed_price': return t('The price changed.', 'Price badal gaya hai.') + ' ' + same;
        case 'address_missing': return t('I need your delivery address before I can order. Add it here or under Profile, then say “order it” again.', 'Order karne se pehle mujhe aapka delivery address chahiye. Yahin ya Profile mein add karo, phir bolo “order kar do”.') + ' ' + same;
        case 'address_city': return t('Your saved address names another city than your delivery city. Please check it under Profile, then ask me again.', 'Aapke saved address mein delivery city se alag city likhi hai. Profile mein use check kar lo, phir mujhe batao.') + ' ' + same;
        case 'closed': return t('That restaurant is closed now.', 'Woh restaurant abhi band hai.') + ' ' + same;
        case 'quantity_limit': case 'invalid_input': return t('I can set 1 to 99 of a dish.', 'Ek dish 1 se 99 tak ho sakti hai.') + ' ' + same;
        case 'stale_version': return t('Your cart changed somewhere else, so I left it alone.', 'Aapka cart kahin aur se badla hai, isliye maine kuch nahi kiya.') + ' ' + cart(data.cart);
        case 'diet': return t('That dish does not fit your saved diet.', 'Woh dish aapki saved diet mein nahi aati.') + ' ' + same;
        case 'allergen': return t('That dish lists something your saved profile avoids.', 'Us dish mein aisi cheez hai jo aapki profile mein mana hai.') + ' ' + same;
        case 'stated_limit': return `${(data.details ?? '').replace(/^./, c => c.toUpperCase())}. ${same}`;
        case 'personal_budget': return t('Somebody in the group would pay more than their own limit.', 'Group mein kisi ka hissa unki apni limit se zyada ho jayega.') + ' ' + same;
        case 'uncertain': return t('I got no answer for that change, so I checked your cart.', 'Us badlaav ka jawab nahi mila, isliye maine cart check kiya.') + ' ' + cart(data.cart);
        default: return t('I could not make that change.', 'Main woh badlaav nahi kar paya.') + ' ' + same;
      }
    },
    violation: { avoid: (name: string, list: string[]) => t(`${name} lists ${names(list).join(', ')}, which you asked to avoid`, `${name} mein ${names(list).join(', ')} hai, jo aapne mana kiya hai`),
      named: (name: string, list: string[]) => t(`${name} has ${spoken(list, and)} in its name, which you asked to avoid`, `${name} ke naam mein ${spoken(list, and)} hai, jo aapne mana kiya hai`),
      diet: (name: string, diet: string) => t(`${name} is not ${diet}`, `${name} ${diet} nahi hai`),
      cap: (total: number, cap: number) => total === saidAs(cap) ? t(`the total ${rupees(total)} is not under ${rupees(total)}`, `total ${rupees(total)} hai, ${rupees(total)} se kam nahi`)
        : t(`the total ${rupees(total)} is over your ${rupees(saidAs(cap))} limit`, `total ${rupees(total)} aapki ${rupees(saidAs(cap))} limit se zyada hai`),
      each: (name: string, price: number, cap: number) => price === saidAs(cap) ? t(`${name} costs ${rupees(price)}, which is not under ${rupees(price)}`, `${name} ${rupees(price)} ka hai, ${rupees(price)} se kam nahi`)
        : t(`${name} at ${rupees(price)} is over your ${rupees(saidAs(cap))} limit for a dish`, `${name} ${rupees(price)} ka hai, aapki ek dish ki ${rupees(saidAs(cap))} limit se zyada`) },
    ask: {
      quantity: (name?: string) => name ? t(`How many ${name} would you like?`, `${name} kitne chahiye?`) : t('How many would you like, and of which dish?', 'Kaunsi dish, aur kitni chahiye?'),
      which: (list: string[]) => t('Which dish do you mean?', 'Kaunsi dish?') + '\n' + list.map((name, i) => `${i + 1}. ${name}`).join('\n'),
      nothing: t('There is nothing to change yet. Which dish would you like, and how many?', 'Abhi cart mein kuch nahi hai. Kaunsi dish chahiye, aur kitni?'),
      noList: t('I have not shown you any dishes yet. What would you like to eat?', 'Maine abhi koi dish nahi dikhayi. Kya khana hai?'),
      range: (n: number) => t(`I showed ${n} ${n === 1 ? 'dish' : 'dishes'}. Which number would you like?`, `Maine ${n} dish dikhayi hain. Kaunsa number chahiye?`),
      craving: t('What are you in the mood for? For example a dish or cuisine, spicy or mild, or a price limit.', 'Kya khane ka mann hai? Jaise koi dish ya cuisine, teekha ya halka, ya kitne tak.'),
      change: (name: string) => t(`What should I change about ${name}: how many, or a different dish?`, `${name} mein kya badlun: kitni, ya koi aur dish?`),
      portions: (name: string, people: number) => t(`For ${people} people, how many ${name} should I add?`, `${people} logon ke liye ${name} kitni plate daalun?`),
      more: (name: string) => t(`Do you want one more ${name}, or a different dish?`, `Ek aur ${name} chahiye, ya koi alag dish?`),
      whichMany: (n: number, list: string[]) => t(`${n} of which dish?`, `Kaunsi dish ${n} chahiye?`) + '\n' + list.map((name, i) => `${i + 1}. ${name}`).join('\n'),
      scope: (cap: number) => t(`Is ${strict(cap) ? 'under ' : ''}${rupees(saidAs(cap))} the limit for one dish or for the whole order?`, `${rupees(saidAs(cap))}${strict(cap) ? ' se kam' : ''} ek dish ki limit hai ya poore order ki?`),
      replace: (dish: string, quantity: number, total: number) => { const what = `${quantity > 1 ? `${quantity} × ` : ''}${dish} (${rupees(total)})`;
        return t(`Shall I empty the cart and add ${what} instead?`, `Cart khali karke ${what} daal doon?`); },
      restaurant: (list: string[]) => t('Which restaurant should I leave out?', 'Kaunsa restaurant hata doon?') + '\n' + list.map((name, i) => `${i + 1}. ${name}`).join('\n'),
      previous: (dish: string) => t(`Do you mean ${dish}? Shall I add it?`, `${dish} ki baat kar rahe ho? Add kar doon?`),
      cancel: (list: string[]) => list.length === 1 ? t(`Do you want to cancel your order of ${list[0]}?`, `${list[0]} wala order cancel karna hai?`)
        : t('Which order should I cancel?', 'Kaunsa order cancel karun?') + '\n' + list.map((x, i) => `${i + 1}. ${x}`).join('\n')
    },
    order(o: any) { return `${lines(o)}. Total ${rupees(o.total)}.`; },
    placed: (o: any) => t(`Your simulated order is placed. ${lines(o)}. Total ${rupees(o.total)}. It should take about ${o.eta.minutes} minutes. Ask me to track it any time.`,
      `Aapka simulated order place ho gaya. ${lines(o)}. Total ${rupees(o.total)}. Delivery lagbhag ${o.eta.minutes} minute. Track karne ke liye kabhi bhi pucho.`),
    status(o: any) {
      return t(`Your order from ${o.restaurant.name} `, `${o.restaurant.name} ka order `) + t(...stages[o.status]!) + ` Total ${rupees(o.total)}.` +
        (o.can_cancel ? ' ' + t('You can still cancel it.', 'Abhi cancel ho sakta hai.') : '');
    },
    cancelled: (o: any) => t(`Your order from ${o.restaurant.name} for ${rupees(o.total)} is cancelled.`, `${o.restaurant.name} ka ${rupees(o.total)} wala order cancel ho gaya.`),
    tooLate: (o: any) => t(`I could not cancel it because preparation has started.`, `Cancel nahi ho paya kyunki khana banna shuru ho gaya hai.`),
    noOrder: t('There is no order in this conversation or in your account. If you have an order ID, send it to me.', 'Is baatcheet ya aapke account mein koi order nahi hai. Order ID ho toh bhej do.'),
    unknownOrder: t('I could not find that order in your account.', 'Aapke account mein woh order nahi mila.'),
    running: (n: number) => t(`Here are your ${n} orders, each with its own number.`, `Yeh rahe aapke ${n} orders, har ek apne number ke saath.`),
    cancelRule: t('An order can be cancelled until preparation starts, about 35 seconds after it is placed.', 'Order banna shuru hone tak cancel ho sakta hai, yaani place hone ke lagbhag 35 second tak.'),
    previewCancelled: t('The earlier preview is cancelled, so nothing was ordered.', 'Pehla preview cancel ho gaya, kuch order nahi hua.'),
    nothingOrdered: t('Okay, nothing was ordered.', 'Theek hai, kuch order nahi hua.'),
    unavailable: (busy: boolean) => (busy ? t('The assistant is busy right now.', 'Assistant abhi busy hai.') : t('The assistant is unavailable right now.', 'Assistant abhi available nahi hai.')) + ' ' +
      t('Nothing was ordered.', 'Kuch order nahi hua.'),
    /** Found by the code alone, because the model could not be asked. */
    direct: (busy: Without) => (busy === 'share' ? t('Your share of the assistant for today is used up, so this comes straight from the menus.', 'Aaj ke liye assistant ka aapka hissa poora ho gaya, isliye yeh seedha menu se hai.')
      : busy === 'limit' ? t('The assistant has reached its limit for today, so this comes straight from the menus.', 'Assistant ki aaj ki limit poori ho gayi, isliye yeh seedha menu se hai.') : busy ? t('The assistant is busy right now, so this comes straight from the menus.', 'Assistant abhi busy hai, isliye yeh seedha menu se hai.')
      : t('The assistant is unavailable right now, so this comes straight from the menus.', 'Assistant abhi available nahi hai, isliye yeh seedha menu se hai.')),
    /** A plain change, taken word for word while no model could be asked. */
    literal: (busy: Without) => busy === 'share' ? t('Your share of the assistant for today is used up, so I went by your exact words.', 'Aaj ke liye assistant ka aapka hissa poora ho gaya, isliye maine aapke shabdon ke hisaab se kiya.')
      : busy === 'limit' ? t('The assistant has reached its limit for today, so I went by your exact words.', 'Assistant ki aaj ki limit poori ho gayi, isliye maine aapke shabdon ke hisaab se kiya.') : busy ? t('The assistant is busy right now, so I went by your exact words.', 'Assistant abhi busy hai, isliye maine aapke shabdon ke hisaab se kiya.') : t('The assistant is unavailable right now, so I went by your exact words.', 'Assistant abhi available nahi hai, isliye maine aapke shabdon ke hisaab se kiya.'),
    canRead: t('Until it is back I can look food up by dish, cuisine, meal, taste, price, rating or time. Try “spicy paneer under ₹300” or “light dinner in 30 minutes”.', 'Tab tak main dish, cuisine, meal, taste, price, rating ya time se khana dhoondh sakta hoon. Jaise “₹300 tak spicy paneer” ya “30 minute mein halka dinner”.'),
    dailyLimit: t('The assistant has reached its limit for today.', 'Assistant ki aaj ki limit poori ho gayi.'),
    ownLimit: t('You have used your share of the assistant for today. Everybody gets one, so that it lasts for all.', 'Aaj ke liye assistant ka aapka hissa poora ho gaya. Sabko ek hissa milta hai, taaki sabke liye chale.'),
    stillWorks: t('You can still change quantities, say "order" to check out, or browse the menu.', 'Aap ab bhi quantity badal sakte ho, "order" bolkar checkout kar sakte ho, ya menu dekh sakte ho.'),
    browse: t('You can still browse the menu and order from there.', 'Aap ab bhi menu dekh sakte ho aur wahan se order kar sakte ho.'),
    limitSet: (cap: number, dish: boolean) => dish ? t(`Okay, ${most(cap)} for each dish.`, `Theek hai, har dish ${most(cap)}.`)
      : t(`Okay, ${most(cap)} for the whole order.`, `Theek hai, poora order ${most(cap)}.`),
    limitShare: (each: number, people: number, total: number) => t(`Okay, ${rupees(each)} for each of ${people} people, so ${rupees(total)} for the whole order.`, `Theek hai, ${people} logon ke liye ${rupees(each)} har ek, yaani poora order ${rupees(total)} tak.`),
    profileBudget: (budget: number) => t(`Your profile budget is ${rupees(saidAs(budget))}, and only you can change it, in your profile. Nothing changed.`,
      `Aapki profile ka budget ${rupees(saidAs(budget))} hai, aur ise sirf aap apni profile mein badal sakte ho. Kuch nahi badla.`),
    limitKept: t('I could not change the limit, so it stays as it was.', 'Limit nahi badal paya, isliye pehle wali hi hai.'),
    /** Answers about the list, the cart and earlier orders that need nothing looked up in a menu (Stage B). */
    ordered: (o: { items: string, kitchen: string, total: number, at: Date, state: 'delivered' | 'cancelled' | 'running' }) => t(`Your last ${o.state === 'delivered' ? 'delivered ' : ''}order was ${o.items} from ${short(o.kitchen)}, ${rupees(o.total)} in total${o.state === 'cancelled' ? ', and it was cancelled' : o.state === 'running' ? ', and it is still on its way' : ''}.`, `Aapka pichla ${o.state === 'delivered' ? 'delivered ' : ''}order tha ${o.items}, ${short(o.kitchen)} se, kul ${rupees(o.total)}${o.state === 'cancelled' ? ', aur woh cancel hua tha' : o.state === 'running' ? ', aur woh abhi raaste mein hai' : ''}.`),
    neverOrdered: t('No, there is no order in your account yet.', 'Nahi, aapke account mein abhi tak koi order nahi hai.'),
    notInCart: (name: string) => t(`${name} is not in your cart, so there was nothing to remove.`, `${name} aapke cart mein nahi hai, isliye hatane ko kuch nahi tha.`),
    noneOfThem: (what: string) => t(`None of the dishes I showed you is “${what}”, so I added nothing. Say “show ${what}” and I will look for it.`, `Jo dishes maine dikhayi unmein “${what}” nahi hai, isliye kuch add nahi kiya. “${what} dikhao” bolo toh dhoondhta hoon.`),
    larger: (names_: string[]) => t(`Which one do you mean${names_.length > 1 ? `: ${spoken(names_, or)}` : `, ${names_[0]}`}? I can add plates of it. A bigger size is a dish of its own on the menu, so name it if you want that.`, `Kaunsi dish${names_.length > 1 ? `: ${spoken(names_, or)}` : `, ${names_[0]}`}? Uski plates badha sakta hoon. Bada size menu mein alag dish hota hai, woh chahiye toh naam bolo.`),
    planDropped: t('Okay, I dropped that plan. Nothing was ordered.', 'Theek hai, woh plan chhod diya. Kuch order nahi hua.'),
    /** One dish for each of two wishes that no single one may meet. */
    twoWays: (fast: Dish, rated: Dish) => fast.id === rated.id ? t(`${short(fast.name)} is both: the quickest here, about ${fast.minutes} minutes, and rated ${fast.rating}.`, `${short(fast.name)} dono hai: yahan sabse jaldi, lagbhag ${fast.minutes} minute, aur rating ${fast.rating}.`) : t(`${short(fast.name)} is the quickest, about ${fast.minutes} minutes. ${short(rated.name)} is the best rated, at ${rated.rating}, and takes about ${rated.minutes}.`, `${short(fast.name)} sabse jaldi aayega, lagbhag ${fast.minutes} minute. ${short(rated.name)} ki rating sabse acchi hai, ${rated.rating}, aur lagbhag ${rated.minutes} minute lagenge.`),
    oneByOne: (c: any) => t(`I read more than one change there and am not sure of all of them, so I changed nothing. ${t(`Your cart: ${lines(c)}.`, `Aapka cart: ${lines(c)}.`)} Tell me one change at a time, by name or number.`, `Isme ek se zyada badlaav hain aur sab pakka samajh nahi aaya, isliye kuch nahi badla. ${t(`Your cart: ${lines(c)}.`, `Aapka cart: ${lines(c)}.`)} Ek baar mein ek badlaav batao, naam ya number se.`),
    whichCuisines: t('Which two cuisines shall I put together? For example North Indian and Chinese, for how many people.', 'Kaunse do cuisines milaun? Jaise North Indian aur Chinese, aur kitne logon ke liye.'),
    limitStays: (amount?: number) => amount === undefined ? t('No spending limit was given for this search, so only your profile budget counts.', 'Is search ke liye koi limit nahi di thi, isliye sirf profile ka budget lagta hai.') : t(`The limit stays: ${most(amount)}.`, `Limit wahi hai: ${most(amount)}.`),
    because: (d: Dish, first: boolean) => t(`I put ${short(d.name)} ${first ? 'first' : 'on the list'} because it fits what you asked for and your limits. ${d.rating ? `It is rated ${d.rating}, costs` : 'It costs'} ${rupees(d.price)}, has spice ${d.spice}/5${d.minutes === undefined ? '' : ` and takes about ${d.minutes} minutes`}. That is all I go by, together with the kitchen’s rating and your past orders if memory is on.`, `${short(d.name)} ${first ? 'pehle' : 'list mein'} isliye hai kyunki yeh aapki request aur limits mein fit hai. ${d.rating ? `Rating ${d.rating}, ` : ''}daam ${rupees(d.price)}, spice ${d.spice}/5${d.minutes === undefined ? '' : `, lagbhag ${d.minutes} minute`}. Main inhi baaton se chunta hoon, saath mein kitchen ki rating, aur memory on ho toh purane orders.`),
    apart: (a: Dish, b: Dish, why: boolean) => { const one = (d: Dish) => t(`${short(d.name)} (${short(d.restaurant)}): ${rupees(d.price)}${d.rating ? `, rated ${d.rating}` : ''}, spice ${d.spice}/5${d.minutes === undefined ? '' : `, about ${d.minutes} minutes`}.`, `${short(d.name)} (${short(d.restaurant)}): ${rupees(d.price)}${d.rating ? `, rating ${d.rating}` : ''}, spice ${d.spice}/5${d.minutes === undefined ? '' : `, lagbhag ${d.minutes} minute`}.`), gap = +Math.abs(a.price - b.price).toFixed(2), low = a.price < b.price ? a : b;
      return [one(a), one(b), gap ? t(`${short(low.name)} costs ${rupees(gap)} less.`, `${short(low.name)} ${rupees(gap)} sasta hai.`) : t('Both cost the same.', 'Dono ka daam same hai.'), why && t('The menu gives no reason for a price.', 'Menu daam ki wajah nahi batata.')].filter(Boolean).join('\n'); },
    declared: t('The menu only shows declared allergens. It cannot rule out traces from the kitchen, so ask the restaurant if that matters to you.',
      'Menu mein sirf bataye gaye allergens hote hain. Kitchen mein milawat na hone ki guarantee nahi hai, isliye zaroori ho toh restaurant se pooch lo.'),
    noPraise: t('The menu does not say what a kitchen recommends or what is popular.', 'Menu yeh nahi batata ki kitchen kya recommend karta hai ya kya popular hai.'),
    outside: t('I can only help with food and orders here.', 'Main yahan sirf khane aur orders mein madad kar sakta hoon.'),
    leftOut: t('I can only help with food here, so I left the rest out.', 'Main sirf khane mein madad kar sakta hoon, isliye baaki chhod diya.'),
    hungry: t('What would you like to eat?', 'Kya khana hai?'),
    whatElse: t('What else would you like?', 'Aur kya chahiye?'),
    okay: t('Okay.', 'Theek hai.'),
    interrupted: t('I was interrupted while handling that message and will not repeat it.', 'Us message ke beech mein rukawat aa gayi, main use dohraunga nahi.'),
    whatNext: t('What would you like to change?', 'Kya badalna hai?'),
    notPlaced: t('I did not place the order.', 'Maine order place nahi kiya.'),
    unsure: t('I could not confirm whether the order went through. Send any message and I will check before doing anything else.', 'Pakka nahi hai ki order gaya ya nahi. Koi bhi message bhejo, main pehle check karunga.'),
    again: { unverified: t('I could not verify the earlier preview, so nothing was ordered from it.', 'Pehla preview verify nahi ho paya, isliye usse kuch order nahi hua.'),
      cart: t('Your cart changed after the preview. Please check it again.', 'Preview ke baad aapka cart badal gaya. Phir se dekh lo.'),
      expired: t('That preview expired, so nothing was ordered.', 'Woh preview expire ho gaya, isliye kuch order nahi hua.'),
      profile: t('Your profile changed after the preview, so nothing was ordered.', 'Preview ke baad aapki profile badal gayi, isliye kuch order nahi hua.'),
      invalid: t('That preview is no longer valid, so nothing was ordered.', 'Woh preview ab valid nahi hai, isliye kuch order nahi hua.'),
      check: t('Please check it again before I place it.', 'Place karne se pehle phir se dekh lo.') },
    earlier: { done: (o: any) => t(`Your earlier order did go through. Total ${rupees(o.total)}, status ${o.status}.`, `Aapka pehla order ho gaya tha. Total ${rupees(o.total)}, status ${o.status}.`),
      unknown: t('I could not confirm the result of your earlier order.', 'Pehle order ka result confirm nahi ho paya.'),
      not: t('Your earlier order was not placed.', 'Aapka pehla order place nahi hua tha.') },
    needsChange: (list: string[]) => t(`Your cart needs a change before checkout: ${list.join('. ')}.`, `Checkout se pehle cart mein badlaav chahiye: ${list.join('. ')}.`),
    remind: (total: number, restaurant: string) => t(`Nothing is ordered yet. Shall I place this order from ${restaurant} for ${rupees(total)}? Reply "yes" to order, or tell me what to change.`,
      `Abhi kuch order nahi hua hai. ${restaurant} se ${rupees(total)} ka yeh order place karun? Order ke liye "haan" likho, ya batao kya badalna hai.`),
    cutOff: t('My answer broke off there.', 'Mera jawab yahin ruk gaya.'),
    noneOrdered: t('Nothing has been ordered yet.', 'Abhi tak kuch order nahi hua hai.'),
    noneChanged: t('Nothing in your cart changed.', 'Cart mein kuch nahi badla.'),
    stopped: t('I stopped before finishing that. Nothing was ordered.', 'Main woh poora nahi kar paya. Kuch order nahi hua.'),
    simpler: t('Could you say it more simply?', 'Thoda simple karke bata sakte ho?'),
    preview(p: any, stage: number, reason: string, allergens: string[], untracked: string[]) {
      return [reason,
        stage === 2 ? t(`This order is above ₹2,000, so I need a second approval for ${rupees(p.total)}.`, `Yeh order ₹2,000 se zyada hai, isliye ${rupees(p.total)} ke liye doosri baar haan chahiye.`) : 'Order preview',
        ...p.items.map((i: any) => `${i.quantity} × ${i.name}: ${rupees(i.line_total)}`),
        p.destination.source === 'profile' ? t(`From ${p.restaurant.name} to your address in ${p.destination.city}, about ${p.eta.minutes} minutes`, `${p.restaurant.name} se ${p.destination.city} mein aapke address tak, lagbhag ${p.eta.minutes} minute`)
          : t(`From ${p.restaurant.name} to ${p.destination.city}, about ${p.eta.minutes} minutes from the city centre`, `${p.restaurant.name} se ${p.destination.city} tak, sheher ke centre se lagbhag ${p.eta.minutes} minute`),
        `Total ${rupees(p.total)}`,
        allergens.length && t(`None of these dishes list ${names(allergens).join(', ')}.`, `In dishes mein ${names(allergens).join(', ')} listed nahi hai.`),
        untracked.length && t(`I cannot check for ${untracked.join(', ')}. The menu data does not record it.`, `${untracked.join(', ')} main check nahi kar sakta. Menu data mein yeh likha nahi hota.`),
        t('Nothing is ordered yet. Reply "yes" or "haan" to place this order. Asking for a change cancels this preview.', 'Abhi kuch order nahi hua hai. Order karne ke liye "haan" ya "yes" likho. Kuch badalne par yeh preview cancel ho jayega.')
      ].filter(Boolean).join('\n');
    }
  };
}
export type Replies = ReturnType<typeof replies>;
