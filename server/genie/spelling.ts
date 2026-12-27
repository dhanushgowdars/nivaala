// Hinglish has no fixed spelling. The usual ways to write a common word become one here, so every rule needs only that one.
// Listed are words that cannot mean anything else in a message about food. What is unclear ("na", "haa", "me") is left as it is.
const variants: Record<string, string> = {
  nahi: 'nhi|nhin|nahii|nahee|naheen', hai: 'h', hoon: 'hu|hun', zyada: 'jyada|zyaada|jyaada|ziyada|jada|zada', chahiye: 'chaiye|chaiyye|chahie|chahye|chiye|chahiyen', mujhe: 'mujhey|muje|mjhe', kuch: 'kch|kuchh',
  kar: 'kr', karo: 'kro', kardo: 'krdo', karna: 'krna', jaldi: 'jldi|jaldee', bahut: 'bhot|bohot|bohat|bahot|bhut', theek: 'thk|theak', tak: 'tk', pehla: 'phela|pehela', pehle: 'phele|pehele', pehli: 'pheli|peheli',
  'up to': 'under or equal to|less than or equal to|equal to or (?:less than|under|below)|not exceeding|no higher than|no greater than', dedh: 'derh|dhed|dedhh', sadhe: 'saadhe|saadhey|sarhe|saarhe|saare(?= (?:teen|char|chaar|paanch|panch|chhe|saat|aath|nau) (?:sau|so))', dhai: 'dhaai|dhayi|dhaiyi|adhaai',
  dosa: 'doza|dhosa|dosaa|dossa|doosa', masala: 'masalaa|massala|masaala|msala|masla', heavy: 'hevy|hevi|haevy|heavey', light: 'lite|lyt|ligt', namkeen: 'namkin|nimkeen', vasool: 'wasool|vasul|wasul', paisa: 'paise(?= (?:vasool|wasool|vasul|wasul))',
  under: 'undr|undar|uner|udner', within: 'witin|withn|wthin', below: 'belw|bellow', vegetarian: 'vejetarian|vegitarian|vegeterian|vegetarion', veg: 'vej|vegg?ie', accha: 'acha|achha|achcha|achchha|achaa|acchha', acchi: 'achi|achhi|achchi', acche: 'ache|achhe|achche',
  bhook: 'bhukh|bhuk|bhookh', baare: 'bare', mein: 'mei', doodh: 'dudh', ande: 'anday|andey', jhinga: 'jheenga|jhingha', haanji: 'hanji|haanjee', kaunsa: 'kaun sa|kon sa', kaunsi: 'kaun si|kon si', weather: 'vedar|wedar|veather|wheather|weathar', mausam: 'mosam|mausum|mosum', mazedaar: 'majedar|majedaar|mazedar|mazzedar', moongfali: 'm(?:oo|u)(?:ng|n|m)(?:ph|f)al+i'
};
const lists = Object.entries(variants).map(([word, list]) => [word, new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, 'giu')] as const);
export const respell = (text: string) => lists.reduce((t, [word, pattern]) => t.replace(pattern, word), text)
  // "Mithai chhod ke dikhao", "doodh wale hata kar batao": all but those are to be shown. In "isko hata ke woh daal do" a dish is exchanged.
  .replace(/(?<![\p{L}\p{N}])(?:(?:hata|nikal|chhod|chod) ?(?:ke|kar|kr)|(?:avoid|skip|exclude) ?(?:kar ke|karke|kar|krke))(?= (?:[\p{L}\p{N}]+ ){0,4}(?:dikha|bata|suggest|options|chahiye))/giu, 'ke alawa')
  // "40 minute se pehle" is a time and not the first of the list.
  .replace(/(\d ?(?:min\w*|ghant\w*|hours?)) se pehle(?![\p{L}\p{N}])/giu, '$1 se kam')
  // After an amount "mai" is "mein", as in "300 mai". Elsewhere it is "I".
  .replace(/(\d(?: ?(?:rs|rupaye|rupees?|rupay|₹))?) mai(?![\p{L}\p{N}])/giu, '$1 mein');

const units: Record<string, number> = { ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, paach: 5, chhe: 6, che: 6, chhah: 6, saat: 7, aath: 8, aat: 8, nau: 9,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, dedh: 1.5, dhai: 2.5, adhai: 2.5, dhaai: 2.5 };
/** "Twelve hundred" and "barah sau". Only in front of a hundred: "twelve" by itself is no price. */
const teens: Record<string, number> = { das: 10, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, gyarah: 11, gyaarah: 11, baarah: 12, barah: 12, bara: 12, baara: 12, terah: 13, tera: 13, chaudah: 14, chauda: 14, pandrah: 15, pandra: 15, solah: 16, sola: 16, satrah: 17, satra: 17, atharah: 18, atthara: 18, unnis: 19 };
const tens: Record<string, number> = { das: 10, pandrah: 15, bees: 20, pachees: 25, pachis: 25, tees: 30, chalis: 40, chalees: 40, pachas: 50, pachaas: 50, pachattar: 75, assi: 80, nabbe: 90,
  ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const unit = `(?:(sadhe) )?(\\d{1,2}|${Object.keys(units).join('|')})`, ten = `(${Object.keys(tens).join('|')})`;
const ones = 'one|two|three|four|five|six|seven|eight|nine', round = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
const hundred = `(?:(?:a|${unit}) )?(?:sau|hundred)(?: (?:and )?${ten}(?:[ -](${ones})\\b)?)?`;
const notTime = '(?! ?-?(?:min|mins|minutes?|hours?|hrs?|ghant\\w*)\\b)';
const thousand = new RegExp(`\\b(?:(?:a|${unit}) )?(?:hazaar|hazar|hajaar|hajar|thousand)(?: (?:and )?${hundred})?\\b`, 'g');
const count = (half?: string, n?: string) => n === undefined ? 1 : (units[n] ?? Number(n)) + (half ? .5 : 0);
/** "Do sau" is 200, "dhai sau" 250 and "ek hazaar do sau" 1200. Tens alone count only before a currency. Lower case in, lower case out. */
export const digits = (text: string) => text
  .replace(new RegExp(`\\b(${Object.keys(teens).join('|')}) (?=(?:sau|so|hundred)\\b)`, 'g'), (_, n) => `${teens[n]} `)
  // A phone writes "sau" down as "so". Behind a Hindi number it is that, and in "please do so" it is not.
  .replace(/\b(ek|teen|char|chaar|paanch|panch|chhe|saat|aath|nau|dedh|dhai|do(?= so (?:rup\w*|rs|tak|se|mein|me|ke|ka|ki)\b)) so\b/g, '$1 sau')
  .replace(thousand, (all, h, n, h2, n2, t, u) => String(count(h, n) * 1000 + (/ .*(?:sau|hundred)/.test(all) ? count(h2, n2) * 100 : 0) + (t ? tens[t]! : 0) + (u ? units[u]! : 0)))
  .replace(new RegExp(`\\b${hundred}\\b`, 'g'), (_, h, n, t, u) => String(count(h, n) * 100 + (t ? tens[t]! : 0) + (u ? units[u]! : 0)))
  // Prices are also said without the hundred: "two fifty", "one twenty five". A time is not, and "for two, thirty minutes" is none.
  .replace(new RegExp(`\\b(${ones}) (${round})(?:[ -](${ones}))?\\b${notTime}`, 'g'), (_, n, t, u) => String(units[n]! * 100 + tens[t]! + (u ? units[u]! : 0)))
  // Tens by themselves are an amount beside a word that makes them a limit.
  .replace(new RegExp(`\\b(under|below|within|max|maximum|upto|up to|at most|less than|not more than|not over) (${round})\\b${notTime}`, 'g'), (_, w, t) => `${w} ${tens[t]}`)
  .replace(new RegExp(`\\b(${round})(?= (?:max|maximum|tops|at most|or less|tak|se kam)\\b)`, 'g'), (_, t) => String(tens[t]))
  .replace(new RegExp(`\\b${ten}(?= (?:rup|rs\\b))`, 'g'), (_, t) => String(tens[t]));
/** Lower case, one spelling and amounts as digits, with the punctuation kept. */
export const plain = (message: string) => digits(respell(message.normalize('NFKC').toLowerCase().replace(/['’]/g, '')));
