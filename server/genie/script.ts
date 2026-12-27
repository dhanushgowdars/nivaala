// Hindi in its own letters reaches every rule in the letters the rules know (Stage B). Common words have their usual Hinglish or English form
// here, and every other word is written out sound by sound, so a dish name such as "मसाला डोसा" is found by the catalogue's own spelling check.
// Signs nobody can see and letters of another script that only look Latin go as well, because they hide a word from every rule.
// Nothing here is consent: whether a message approves an order is read from what was really written, see controller.ts.

const bare = (text: string) => text.normalize('NFD').replace(/\u093C/g, '').replace(/\u0901/g, '\u0902').replace(/ये(?![\p{M}])/gu, 'ए').replace(/यी(?![\p{M}])/gu, 'ई').normalize('NFC');
/** Hindi forms behind the word the rules know. A form may hold more than one word. */
const known: [string, string][] = Object.entries({
  // Asking for something
  dikhao: 'दिखाओ|दिखाइए|दिखाना|दिखा|दिखाव|दिखाएं', batao: 'बताओ|बताइए|बताना|बता', suggest: 'सुझाओ|सुझाइए|सुझा', suggestion: 'सुझाव', paas: 'पास', dekh: 'देख|देक', aakar: 'आकार', banaane: 'बनाने', chahiye: 'चाहिए', khana: 'खाना|भोजन|आहार|फूड', khane: 'खाने', dish: 'व्यंजन|व्यंजनों|डिश|पकवान', dishes: 'डिशेज', options: 'विकल्प|विकल्पों|ऑप्शन|ओप्शन|ऑप्शंस|ऑप्शन्स', option: 'ऑप्शनवाला',
  milega: 'मिलेगा', milegi: 'मिलेगी', milte: 'मिलते|मिलता|मिलती', mil: 'मिलसकता', available: 'उपलब्ध', number: 'नंबर|नम्बर', zero: 'शून्य|जीरो', poora: 'पूरा|पूरी', mumbai: 'मुंबई|मुम्बई', delhi: 'दिल्ली', suggested: 'सुझाया|सुझाई', mangata: 'मंगाता|मंगाती|मंगवाता', mangaya: 'मंगाया|मंगवाया', rakhna: 'रखना|रखो', mangao: 'मंगाओ|मंगवाओ', mangaun: 'मंगाऊं|मंगवाऊं', khaun: 'खाऊं', mann: 'मन', karo: 'करो|कीजिए|करें', kar: 'कर|करके', do: 'दो|दीजिए', karna: 'करना', compare: 'तुलना', decide: 'तय', plan: 'योजना|प्लान', banao: 'बनाओ|बनाइए', banana: 'बनाना', bana: 'बना', chuno: 'चुनो|चुनें|चुनकर', order: 'ऑर्डर|आर्डर|ओर्डर', 'book karo': 'बुक',
  add: 'जोड़ो|जोड़ें|जोड़|जोड़ना|ऐड|एड', daalo: 'डालो|डालें|डालिए', daal: 'डाल', hatao: 'हटाओ|हटाएं|हटाइए|निकालो', hatake: 'हटाकर|हटाके', hata: 'हटा|निकाल', badlo: 'बदलो|बदलें', badal: 'बदल', cart: 'कार्ट|टोकरी', khali: 'खाली', cancel: 'रद्द|कैंसल|कैंसिल', preview: 'प्रीव्यू|प्रिव्यू', confirm: 'पुष्टि|कन्फर्म', track: 'ट्रैक', status: 'स्टेटस|स्थिति', total: 'कुल|टोटल', quantity: 'मात्रा', plate: 'प्लेट|प्लेटें', kitchen: 'रसोई|रसोइयों|रसोईघर|किचन', restaurant: 'रेस्तरां|रेस्टोरेंट|रेस्टोरेन्ट|रेस्टोरंट|होटल', restaurants: 'रेस्तरांओं', menu: 'मेनू|मेन्यू',
  // Small words
  mujhe: 'मुझे|मुझको', main: 'मैं', mera: 'मेरा', mere: 'मेरे', meri: 'मेरी', hum: 'हम', humein: 'हमें', tum: 'तुम', aap: 'आप', yeh: 'यह|ये', woh: 'वह|वो|वे', wahi: 'वही', isko: 'इसे|इसको', ise: 'इसीको', usko: 'उसे|उसको', iska: 'इसका', is: 'इस', us: 'उस', unhe: 'उन्हें', unmein: 'उनमें', jinme: 'जिनमें|जिसमें', jo: 'जो', kya: 'क्या', kaun: 'कौन', kaise: 'कैसे', kab: 'कब', kahan: 'कहां', kyun: 'क्यों', kitna: 'कितना', kitne: 'कितने', kitni: 'कितनी', kuch: 'कुछ', koi: 'कोई|किसी', bhi: 'भी', hi: 'ही', to: 'तो', aur: 'और|व|तथा|एवं', ya: 'या', lekin: 'लेकिन|किंतु|मगर|परंतु', par: 'पर', mein: 'में', ka: 'का', ke: 'के', ki: 'की|कि', ko: 'को', se: 'से', ne: 'ने', hai: 'है|हैं', ho: 'हो|हों', hoon: 'हूं', tha: 'था|थे|थी', hona: 'होना', wala: 'वाला', wali: 'वाली', wale: 'वाले|वालों', sirf: 'सिर्फ|केवल', bas: 'बस', 'ke liye': 'केलिए', liye: 'लिए', saath: 'साथ', baad: 'बाद', pehle: 'पहले', pehla: 'पहला|पहली|पहलावाला', doosra: 'दूसरा|दूसरी|दूसरे', teesra: 'तीसरा|तीसरी|तीसरे', aakhri: 'आखिरी|आखरी|अंतिम', 'ek aur': 'एकऔर', ek: 'एक', teen: 'तीन', chaar: 'चार', paanch: 'पांच', chhe: 'छह|छः|छे|छ', saat: 'सात', aath: 'आठ', nau: 'नौ', das: 'दस', bees: 'बीस', tees: 'तीस', chalis: 'चालीस', pachas: 'पचास', sau: 'सौ|सो', hazaar: 'हजार', dhai: 'ढाई|ढाइ', dedh: 'डेढ|डेड', sadhe: 'साढे', two: 'टू', fifty: 'फिफ्टी', hundred: 'हंड्रेड',
  nahi: 'नहीं|नही', mat: 'मत', na: 'ना|न', bina: 'बिना|बगैर', haan: 'हां', ji: 'जी', 'chhod ke': 'छोडकर|छोडके', chhodo: 'छोडो', 'ke alawa': 'केअलावा', alawa: 'अलावा|सिवाय|अतिरिक्त', free: 'रहित|मुक्त', abhi: 'अभी|फिलहाल', aaj: 'आज', kal: 'कल', raat: 'रात', 'subah': 'सुबह', dopahar: 'दोपहर', shaam: 'शाम', dinner: 'डिनर', lunch: 'लंच', breakfast: 'ब्रेकफास्ट', nashta: 'नाश्ता|नाश्ते|नाश्तेवाला', snack: 'स्नैक|स्नैक्स', meal: 'मील', starter: 'स्टार्टर', 'main course': 'मुख्यभोजन|मेनकोर्स', course: 'कोर्स|चरणों|चरण', theek: 'ठीक', accha: 'अच्छा|बढिया|उम्दा', acchi: 'अच्छी', acche: 'अच्छे', sabse: 'सबसे', bahut: 'बहुत|काफी', zyada: 'ज्यादा|अधिक', kam: 'कम', thoda: 'थोडा|थोडी|थोडे|जरा', alag: 'अलग|भिन्न', naya: 'नया|नई|नए', hatke: 'हटके|हटकर', dobara: 'दोबारा|दुबारा', phir: 'फिर', wapas: 'वापस', pichla: 'पिछला|पिछले', pichli: 'पिछली', baar: 'बार', 'jaisa': 'जैसा|जैसी|जैसे', tarah: 'तरह|प्रकार', 'har roz': 'रोज', usually: 'अक्सर|आमतौर', purani: 'पुरानी|पुराने|पुराना', pasand: 'पसंद',
  'hisaab se': 'हिसाबसे', hisaab: 'हिसाब|अनुसार|आधार', farak: 'फर्क|अंतर', samajh: 'समझ', chalega: 'चलेगा|चलेगी', 'log': 'लोग|लोगों|जन', dost: 'दोस्त|दोस्तों', group: 'समूह|ग्रुप', sab: 'सभी|सब', apna: 'अपना|अपनी|अपने',
  // Money, time and rating
  rupaye: 'रुपये|रुपए|रुपया|रूपये|रूपए|रुपयों', budget: 'बजट', limit: 'सीमा|लिमिट', price: 'कीमत|दाम|मूल्य', paise: 'पैसे|पैसा', vasool: 'वसूल', max: 'अधिकतम|मैक्स', minimum: 'न्यूनतम', tak: 'तक', andar: 'अंदर|भीतर', beech: 'बीच', upar: 'ऊपर', sasta: 'सस्ता|किफायती', sasti: 'सस्ती', saste: 'सस्ते', mehenga: 'महंगा|महंगी|महंगे', jaldi: 'जल्दी|शीघ्र|तुरंत', minute: 'मिनट|मिनटों', ghante: 'घंटे|घंटों', ghanta: 'घंटा', aadhe: 'आधे', aadha: 'आधा', time: 'समय|वक्त|टाइम', delivery: 'डिलीवरी|डिलिवरी', delivered: 'डिलीवर|डिलिवर', rating: 'रेटिंग', estimated: 'अनुमानित',
  // Taste and kinds
  bhook: 'भूख', 'pet bhar': 'पेटभर', pet: 'पेट', bhar: 'भर|भरने', heavy: 'भारी|हैवी', halka: 'हल्का|हलका|हल्की|हल्के|लाइट', phulka: 'फुल्का|फुलका', meetha: 'मीठा|मीठी|मीठे', mithai: 'मिठाई|मिठाइयां|मीठाई|डेजर्ट|स्वीट्स|स्वीट|मिष्ठान्न', teekha: 'तीखा|तीखी|तीखे|तीखापन|तीखेपन|स्पाइसी', mirch: 'मिर्च|मिर्ची', medium: 'मध्यम|मीडियम', masaledar: 'मसालेदार', masala: 'मसाला|मसला', chatpata: 'चटपटा|चटपटी|चटपटे', khatta: 'खट्टा|खट्टी|खट्टे', namkeen: 'नमकीन', kurkura: 'कुरकुरा|कुरकुरी|कुरकुरे|करारा|करारे|करारी|क्रिस्पी', malaidar: 'मलाईदार|क्रीमी', naram: 'नरम|मुलायम', taste: 'स्वाद', healthy: 'हेल्दी|स्वास्थ्यवर्धक|सेहतमंद|पौष्टिक', category: 'श्रेणी|कैटेगरी', mausam: 'मौसम', weather: 'वेदर|वेडर', barish: 'बारिश|बरसात', thand: 'ठंड|सर्दी', thandi: 'सर्द|ठंडी', garmi: 'गर्मी', garam: 'गरम|गर्म|गर्माहट',
  // Food and what may not be in it
  vegetarian: 'शाकाहारी|वेजिटेरियन', veg: 'वेज', 'non veg': 'मांसाहारी|नॉनवेज', jain: 'जैन', meat: 'मांस|मीट', chicken: 'चिकन|मुर्गा|मुर्गी', mutton: 'मटन', machli: 'मछली', fish: 'फिश', anda: 'अंडा|अण्डा|एग', ande: 'अंडे|अण्डे|अंडों', seafood: 'समुद्री|सीफूड', jhinga: 'झींगा|झींगे|प्रॉन', crab: 'केकडा', paneer: 'पनीर', noodles: 'नूडल्स|नूडल|चाऊमीन', rice: 'चावल|राइस', biryani: 'बिरयानी|बिरियानी', thali: 'थाली', dosa: 'डोसा|डोसे|दोसा|दोसे|डोशा|दोशा', idli: 'इडली', vada: 'वडा', dal: 'दाल', roll: 'रोल', chaat: 'चाट', chinese: 'चाइनीज|चीनी|चायनीज', 'north indian': 'उत्तरभारतीय|नॉर्थइंडियन', 'south indian': 'दक्षिणभारतीय|साउथइंडियन', 'street food': 'स्ट्रीटफूड',
  moongfali: 'मूंगफली', dairy: 'डेयरी|डेरी|दुग्ध', doodh: 'दूध', product: 'उत्पाद|उत्पादों|पदार्थ|पदार्थों', cheese: 'चीज', ghee: 'घी', butter: 'मक्खन|बटर', dahi: 'दही', cream: 'मलाई|क्रीम', gluten: 'ग्लूटेन', gehun: 'गेहूं|गेंहू', maida: 'मैदा', soya: 'सोया', kaju: 'काजू', badam: 'बादाम', akhrot: 'अखरोट', pista: 'पिस्ता', nuts: 'मेवा|मेवे|नट्स', onion: 'प्याज', garlic: 'लहसुन', sesame: 'तिल', allergy: 'एलर्जी|ऐलर्जी|एलर्जिक', parhez: 'परहेज', problem: 'दिक्कत|परेशानी|समस्या', khata: 'खाता|खाती|खाते', 'kha sakta': 'खासकता|खासकती', listed: 'लिखी|लिखा|लिखे|सूचीबद्ध',
  // Talk
  namaste: 'नमस्ते|नमस्कार', shukriya: 'शुक्रिया|धन्यवाद', naam: 'नाम', recipe: 'रेसिपी', vidhi: 'विधि', history: 'इतिहास', news: 'खबरें|खबर|समाचार', 'pradhan mantri': 'प्रधानमंत्री', flight: 'फ्लाइट|उडान', joke: 'चुटकुला|जोक', cricket: 'क्रिकेट', match: 'मैच', kaun_: 'कौनसी', payment: 'भुगतान|पेमेंट', madad: 'मदद|सहायता', pakane: 'पकाने', ghar: 'घर', lagta: 'लगता', lagi: 'लगी', lag: 'लग', rahi: 'रही', raha: 'रहा', sakte: 'सकते', sakta: 'सकता', sakti: 'सकती', bahar: 'बाहर', bada: 'बडा', badi: 'बडी', calories: 'कैलोरी', bharat: 'भारत', baaki: 'बाकी', kiya: 'किया', hua: 'हुआ|हुए|हुई', dono: 'दोनों', milakar: 'मिलाकर|मिला', aane: 'आने', lene: 'लेने', alag_: 'अलगअलग'
}).map(([word, forms]) => [word.replace(/_$/, ''), forms]);
/** Forms of several words come first, so "उत्तर भारतीय" is one thing. */
const phrases: [RegExp, string][] = ([['(कोई|हर|वाली|कुछ|एक|इस|उस|अच्छी|दूसरी|सारी) चीज', '$1 cheez'], ['सीलिएक|सिलिएक|सीलियक|सिलियक|सीलिअक', 'celiac'], ['लैक्टोज|लैक्टोस', 'lactose'], ['चिंराट|चिंगड़ी|श्रिंप|प्रॉन|प्रॉन्स|प्रौन', 'jhinga'], ['इंजेक्शन|इन्जेक्शन', 'injection'], ['अस्पताल|हॉस्पिटल', 'hospital'], ['चेकआउट|चैकआउट|चेक आउट', 'checkout'], ['उत्तर भारतीय', 'north indian'], ['नॉर्थ इंडियन', 'north indian'], ['दक्षिण भारतीय', 'south indian'], ['साउथ इंडियन', 'south indian'], ['स्ट्रीट फूड', 'street food'], ['समुद्री (?:भोजन|व्यंजन|व्यंजनों|खाना)', 'seafood'], ['मुख्य (?:भोजन|व्यंजन|खाना|कोर्स)', 'main course'], ['मेन कोर्स', 'main course'], ['रात (?:का|के|को) (?:भोजन|खाने|खाना)', 'dinner'], ['दोपहर (?:का|के) (?:भोजन|खाने|खाना)', 'lunch'], ['सुबह (?:का|के) (?:भोजन|खाने|खाना)', 'breakfast'],
  ['खा सक(?:ता|ती|ते)', 'kha sakta'], ['कौन ?सा', 'kaunsa'], ['कौन ?सी', 'kaunsi'], ['कौन ?से', 'kaunse'], ['कम से कम', 'at least'], ['ज्यादा से ज्यादा|अधिक से अधिक', 'max'], ['प्रधान ?मंत्री', 'pradhan mantri'], ['मुख्य ?मंत्री', 'chief minister'], ['अंडा रहित|अंडे रहित', 'bina ande ke'], ['मिनट से पहले की?', 'minute se kam'], ['मिल चाहिए', 'meal chahiye'], ['आधार पर', 'hisaab se'], ['कुछ नया', 'kuch naya'], ['नॉन ?वेज', 'non veg'], ['हिसाब से', 'hisaab se'], ['(?:के )?अनुसार|के आधार पर', 'ke hisaab se'], ['पहले जैसा', 'same as before']] as const)
  .map(([form, word]) => [new RegExp(`(?<![\\p{L}\\p{M}])(?:${bare(form)})(?![\\p{L}\\p{M}])`, 'gu'), word]);
const forms = new Map(known.flatMap(([word, all]) => all.split('|').map(form => [bare(form), word] as const)));

const consonants: Record<string, string> = Object.fromEntries('क k ख kh ग g घ gh ङ n च ch छ chh ज j झ jh ञ n ट t ठ th ड d ढ dh ण n त t थ th द d ध dh न n प p फ f ब b भ bh म m य y र r ल l ळ l व v श sh ष sh स s ह h'.split(' ').reduce<[string, string][]>((all, x, i, list) => i % 2 ? [...all, [list[i - 1]!, x]] : all, []));
const vowels: Record<string, string> = { अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e' };
const signs: Record<string, string> = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e' };
/** A word as it is said. The "a" nobody says, at the end and before a vowel sign two letters on, is left out. */
function sounded(word: string) {
  const all = [...word];
  let out = '';
  all.forEach((c, i) => {
    const next = all[i + 1];
    if (signs[c]) out += signs[c];
    else if (vowels[c]) out += vowels[c];
    else if (c === 'ं') out += 'n';
    else if (consonants[c]) {
      const inherent = next !== '्' && !(next && signs[next]) && next !== undefined;
      // "समझना": the middle letter closes its syllable when a full one follows.
      const closes = i > 0 && next !== undefined && !!consonants[next] && !!all[i + 2] && !!signs[all[i + 2]!] && all[i - 1] !== '्' && !/[aeiou]$/.test(out) === false;
      out += consonants[c] + (inherent && !closes ? 'a' : '');
    }
  });
  return out;
}
/** Latin letters by their look in other scripts, for words that mix both. */
const alike: Record<string, string> = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ѕ: 's', ԁ: 'd', к: 'k', м: 'm', т: 't', н: 'h', в: 'b', ο: 'o', α: 'a', ε: 'e', ι: 'i', ν: 'v', ρ: 'p', τ: 't', υ: 'u', κ: 'k' };

/** The message in Latin letters. Without Hindi letters or hidden signs it comes back as it was. */
export function romanized(message: string) {
  let text = message.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g, '');
  if (/[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(text)) text = text.replace(/[\p{L}]+/gu, w => /[a-z]/i.test(w) ? [...w].map(c => alike[c.toLowerCase()] ?? c).join('') : w);
  if (!/\p{Script=Devanagari}/u.test(text)) return text;
  text = bare(text).replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966)).replace(/।/g, '.');
  for (const [form, word] of phrases) text = text.replace(form, word);
  // Joined with a dash, "खट्टा-चटपटा" is two words.
  return text.replace(/(?<=\p{Script=Devanagari}\p{M}*)-(?=\p{Script=Devanagari})/gu, ' ').replace(/[\p{Script=Devanagari}]+/gu, w => forms.get(w) ?? sounded(w));
}
