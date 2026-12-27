import { holdsBack, clean } from './understand.js';
import { digits } from './spelling.js';

// What a message does in the conversation, before anybody looks for food in it: a greeting, a question about Genie, a recipe, a wish the
// app cannot fulfil, a yes to what was just shown, a number of plates, a look back at the list. Rules decide only when the whole message
// is one of these, so a wish for food beside it is never lost. None of this approves an order. That is consent.ts alone.

export type Talk = 'greeting' | 'thanks' | 'bye' | 'identity' | 'capability' | 'recipe' | 'payment' | 'refund' | 'coupon' | 'schedule' | 'contact' | 'tip' |
  // Questions about the app and about food in general (Stage B). Each has one true answer, whatever else is known.
  'nutrition' | 'foodfact' | 'rival' | 'fee' | 'privacy' | 'memory' | 'nofood' | 'invite' | 'frustrated' | 'together' | 'remote' | 'split' | 'shared' | 'lock' | 'ready' | 'planpage' | 'cities' | 'real' | 'cure';

const spaced = (message: string) => ` ${clean(message)} `;
const any = (list: string[]) => new RegExp(` (?:${list.join('|')}) `);
/** Words that address somebody or soften a request. They change nothing about what it is. */
const soft = /^(?:please|pls|plz|hey|hi|hello|hii+|oye?|arre?y?|o|ok|okay|so|well|genie|nivaala|bhai|bhaiya|bhaiyya|bro|dude|yaar|yar|ji|sir|madam|na|to|toh|zara|just|and|aur|dear|buddy|mate|man|yo|sun|suno|sunna|acch?a|by the way|btw|then|now|ab)$/;
const core = (message: string) => { const all = clean(message).split(' ').filter(Boolean), left = all.filter(w => !soft.test(w)); return ` ${left.join(' ')} `; };

const you = '(?:tum|tu|aap|you|u|ya|genie|nivaala)', your = '(?:your|ur|tumhar[aei]|ter[aei]|aap ?k[aei]|apn[aei])', is = '(?:is|are|s|r|hai|ho|hain)';
const identity = any([`(?:what|whats|tell|say|do you have|bata\\w*|kya)(?: me)?(?: is)? (?:a |${your} )name`, `${your} (?:naam|name)(?: \\w+){0,3}`, '(?:naam|name) (?:kya|bata\\w*|please)(?: hai| do)?', `who (?:exactly )?(?:${is} )?${you}(?: ${is})?`,
  `(?:what|which) ${is} ${you}`, `(?:aap|tum|tu) (?:kaun|kon|kya cheez) (?:ho|hai|hain)`, 'who (?:am|is) (?:i|this) ?(?:talking|speaking|chatting|texting)?(?: to| with)?', '(?:kis ?se|kiske saath) (?:baat|bat) (?:kar|ho)\\w*(?: \\w+){0,3}',
  `(?:are|is|kya) (?:${you}|this|it)(?: (?:really|actually|even|ek|a|an|the))*(?: (?:real|actual|live))? (?:human|person|people|robot|bot|chat ?bot|ai|machine|computer|insaan|insan|aadmi|real|assistant|gpt|program)(?: (?:being|or|ya|a|an|ek|ho|hai|human|robot|bot|person|machine|insaan))*`,
  // Another assistant's name, "a bot or a person", a conversation "with a human".
  `(?:are|r|is|kya|r u) ?(?:${you}|this|it)?(?: \\w+)? (?:siri|alexa|chat ?gpt|gpt|gemini|google|claude|copilot|cortana|bixby)(?: \\w+){0,2}`, `(?:${you}|this|it|yeh?|main?|i)(?: \\w+){0,5} (?:human|person|bot|robot|machine|insaan|insan|ai|computer) (?:or|ya)(?: (?:a|an|ek))? (?:human|person|bot|robot|machine|insaan|insan|ai|computer)(?: \\w+)?`,
  '(?:talking|speaking|chatting|texting)(?: \\w+)? (?:to|with) (?:a |an |some )?(?:real |actual )?(?:human|person|bot|robot|machine|ai|computer|someone|somebody)(?: \\w+){0,4}', `(?:what|how) (?:should|do|can|may|shall) (?:i|we) (?:call|address|name) ${you}`,
  'introduce (?:yourself|you)', 'apna (?:parichay|introduction|intro)(?: \\w+){0,2}', '(?:tell|know) (?:me )?(?:about|more about) (?:yourself|you)', `apne (?:baare|bare) (?:mein|me)(?: \\w+){0,2}`, '(?:who|kisne|kisko) (?:made|created|built|banaya)(?: \\w+){0,2}']);
const capability = any([`what (?:all )?(?:can|could|do|does|will|would) (?:${you}|this|it|the app)(?: (?:do|help|offer|actually do))+(?: \\w+){0,4}`, `how (?:can|could|do|does|will|would) (?:${you}|this|it|the app|genie)(?: \\w+)? (?:help|assist|work|function)(?: \\w+){0,3}`,
  '(?:how|kaise) (?:do|can|to|should) (?:i |we )?(?:use|start|begin)(?: \\w+){0,3}', `what ${is} ${you} (?:good at|capable of|for|able to do|made for)`, `(?:what|whats)(?: ${is})? ${your} (?:\\w+ )?(?:work|job|role|purpose|use|function|features?|skills?|abilit\\w+|capabilit\\w+)(?: \\w+){0,5}`,
  `${your} (?:kaam|kam|use|role)(?: \\w+){0,3}`, `(?:meri |hamari |mera )?(?:kya |kaise |kis tarah )?(?:kya )?(?:madad|help) (?:kar|karo|karoge|kar sakt\\w*|karta|karte)(?: \\w+){0,4}`, `(?:${you} )?(?:kya kya|kya) (?:kya )?kar(?:te)? (?:sakt[aei]|sakta|skt[aei]|ho|hai|hain|loge|lete)(?: \\w+){0,3}`,
  '(?:is ?ko|ise|isko|iska|ye|yeh|app|ye app|yeh app) (?:ko )?(?:use |istem?aa?l |chala\\w* )?kaise (?:use |istem?aa?l |chala\\w* )?(?:kar\\w*|hota|hoti|chalta|kaam)(?: \\w+){0,3}',   '(?:list|show|tell|give|explain|name)(?: \\w+){0,2} (?:all )?(?:your|the|apne) (?:features?|skills?|abilit\\w+|capabilit\\w+|functions?|commands?|powers?)(?: \\w+){0,2}', '(?:what|which) (?:kinds?|sorts?|types?|all|other)?(?: of)? ?(?:things?|questions?|stuff|requests?|commands?|tasks?) (?:can|could|may|do|should|are) (?:i|you|we)(?: \\w+){0,4}',
  `(?:${you} )?(?:kya kya|kya|kaun kaun se kaam|kis kis cheez) (?:kaam |mein )?(?:kar|karna|madad|help)(?: \\w+)? (?:lete|leta|leti|sakt[aei]|jaante|jante|janta|aata|ata|pate|paoge)(?: \\w+){0,2}`,
  'show (?:me )?(?:what|how) (?:you|it|this) (?:can|do|does|works?)(?: \\w+)?', 'what (?:else )?(?:can|should) i (?:ask|say|tell|do)(?: \\w+){0,3}']);
const greeting = /^ (?:(?:hi+|hello+|hey+|heya|hiya|yo|sup|namaste|namaskar\w*|namaskaram|vanakkam|salaam|salam|assalam\w*|adaab|pranam|sat sri akal|ram ram|jai \w+(?: \w+)?|good (?:morning|afternoon|evening|day)|shubh \w+|suprabhat|there|again|everyone|genie|whats up|wassup|how (?:are|r) (?:you|u|things)(?: \w+)?|hows it going|how do you do|nice to meet you|kya hal(?: chaal)?(?: hai)?|kya haal(?: chaal)?(?: hai)?|(?:aur )?(?:aap |tum |tu )?kais[aei] (?:ho|hai|hain)(?: (?:aap|tum))?|kya chal raha(?: hai)?|sab (?:theek|badhiya|changa)(?: hai)?|bhai|bhaiya|yaar|bro|ji|aur|dost|sir|madam|dear|buddy|to|today|aaj)[ ]*)+ ?$/;
const greets = / (?:hi+|hello+|hey+|heya|hiya|yo|sup|namas\w+|vanakkam|salaam|salam|adaab|pranam|ram|jai|morning|afternoon|evening|shubh|suprabhat|whats up|wassup|how|hows|haa?l|kais[aei]|chal|nice to meet|sab) /;
const gratitude = /(?:thanks?|thank (?:you|u)|thanku|thankyou|thx|tysm|ty|shukriya|dhanyava?a?d|meherbani|much appreciated|appreciate (?:it|that))/;
const thanks = new RegExp(`^ (?:(?:${gratitude.source}|a lot|so much|very much|lots?|tons|a ton|bahut|bahut bahut|badhiya|mast|great|good|nice|perfect|awesome|cool|wow|that (?:was|is|helped|helps|helped a lot|was very)|its|it was|you (?:are|re) (?:great|the best|awesome|helpful)|very|really|so|for (?:the |your )?(?:help|that|this|everything|suggestions?|info)|helpful|useful|genie|bhai|yaar|bro|ji|aapka|tumhara|ok|okay|again|man|dude|karo|hai|tha) ?)+ ?$`);
const bye = /^ (?:(?:ok|okay|bye+|bye bye|goodbye|good night|good ?bye|see (?:you|ya|u)(?: (?:later|soon|again|tomorrow))?|catch you later|talk (?:to you )?later|later|alvida|phir mil\w+(?: hain?)?|chalta hoon|chalti hoon|chalo|take care|tata|cya|ttyl|gn|shubh ratri|genie|bhai|yaar|ji|now|then|for now|thats all) ?)+ ?$/;
const parts = / (?:bye|goodbye|good night|see (?:you|ya|u)|catch you|talk (?:to you )?later|alvida|phir mil\w+|chalta hoon|chalti hoon|take care|tata|cya|ttyl|gn|shubh ratri) /;

/** What a kitchen would cook is a dish. How to cook it at home is something else. "How do I make a change to my order" is neither. */
const app = / (?:orders?|cart|basket|payment|account|profile|group|change|changes|address|plan|list|budget|limit|reservation|booking) /;
const recipe = any(['recip(?:e|es|ie|y)', 'how (?:do|can|to|should|would|could)(?: (?:i|we|you|one|u))? (?:\\w+ )?(?:cook|make|prepare|bake|fry|boil)', '(?:teach|show|tell|explain|guide|help) (?:me |us )?(?:how )?to (?:cook|make|prepare|bake)', '(?:kaise|kese) (?:ban\\w+|pak\\w+)', '(?:banane|pakane|banaane) (?:ka|ki|ke) (?:tar[ie]*ka|vidhi|recipe|steps?|liye)', 'vidhi', '(?:steps?|method|process|procedure|way|directions|instructions) (?:to|of|for) (?:cook|make|prepare|bake|cooking|making|preparing|baking)', 'how (?:long|much time|many minutes)(?: \\w+){0,3} (?:cook|boil|bake|fry|steam|marinate|soak|knead)', '(?:ghar|home) (?:pe|par|mein|me) (?:\\w+ ){0,2}?kaise (?:ban|pak|kar)\\w*',
  '(?:list|what are|give|which)(?: \\w+){0,2} ingredients? (?:for|of) (?:\\w+ ){0,2}?(?:home ?made|home made)(?: \\w+){0,4}', '(?:ghar|home) (?:pe|par|mein|me) (?:\\w+ ){0,3}?(?:pak\\w+|banane|banana)(?: \\w+){0,6}', '(?:cook|make|prepare|bake) (?:\\w+ ){1,4}?(?:at home|myself|ourselves|on my own|from scratch)', '(?:ingredients?|samagri|saaman) (?:\\w+ ){0,5}?(?:prepare|make|cook|bake|banane|ban\\w+|pakane)', '(?:ghar pe|ghar par|khud) (?:\\w+ ){0,3}?(?:bana\\w*|paka\\w*)', '(?:prepare|make|cook|bake) (?:\\w+ ){1,3}?(?:ingredients?|steps?|method)']);

/** "How do I cook dal, and which dosas can I get": the part that asks for food a kitchen makes. */
export function besideRecipe(message: string) {
  const all = message.split(/\s+(?:and|but|aur|lekin|par|magar)\s+|[,.;]+/i).map(p => p.trim()).filter(Boolean), cook = (p: string) => recipe.test(` ${clean(p)} `);
  return all.length > 1 && all.some(cook) ? all.find(p => !cook(p) && / (?:show|find|dikha\w*|options?|available|order|mangwa\w*|mangao|get me|bring|chahiye) /.test(` ${clean(p)} `)) : undefined;
}

const eaters = '(?:friends?|colleagues?|team|roommates?|flatmates?|family|dost\\w*|yaaron)', others = '(?:others?|other (?:people|users?|persons?|members?|customers?)|anyone|anybody|somebody else|someone else|everyone|third part\\w+|advertis\\w*|doosr[aei](?: log\\w*)?|dusr[aei](?: log\\w*)?|aur (?:koi|log\\w*)|koi aur|kisi aur)';
/** In this order the first that fits decides. */
const facts: [Talk, RegExp][] = [
  ['nutrition', any(['(?:how (?:many|much)|kitn[aei]|what|batao|count|content|value|info|information|details?)(?: \\w+){0,5} (?:calor\\w*|kcal|proteins?|carbs?|carbohydrates?|fat|fats|nutrition\\w*|macros|vitamins?|fib(?:re|er))(?: \\w+){0,6}', '(?:calor\\w*|kcal|proteins?|carbs?|nutrition\\w*|macros|fib(?:re|er))(?: \\w+){0,2} (?:kitn[aei]|content|count|value|info|batao|hai|hain|in)(?: \\w+){0,5}'])],
  ['foodfact', any(['(?:where|when|who|how|kahan|kab|kisne|kaise)(?: \\w+){0,5} (?:invent\\w*|originat\\w*|discover\\w*|first made|come from originally|banayi thi|shuru hu[aei])(?: \\w+){0,3}', '(?:origins?|history|itihaa?s) of (?:\\w+ ?){1,4}', '\\w+ (?:ka|ki|ke) (?:history|itihaa?s|origin)(?: \\w+){0,3}'])],
  ['cities', any(['(?:which|what|kaun\\w*|kons[aei]|kin|kis|kitn[aei]|how many|list|all|supported|available)(?: \\w+){0,2} (?:cit(?:y|ies)|shehr?on?|shehar\\w*|sheher\\w*|shahar\\w*|places|areas)(?: \\w+){0,8}', '(?:do|can|does|will) (?:you|u|nivaala|it|this)(?: \\w+){0,2} (?:deliver|serve|available|operate) (?:in|to) (?!(?:my|the|me|a|an|time|under|half|one|two|three|less|minutes?|hours?|groups?|friends?) |\\d)\\w+(?: \\w+)?'])],
  ['real', any(['(?:is|are|kya|does|do|will)(?: \\w+){0,4} (?:fake|simulat\\w*|demo|asli|nakli|real)(?: \\w+)? (?:deliver\\w*|orders?|app|site|website|payment)(?: \\w+){0,3}', '(?:is|are|kya)(?: \\w+){0,2} (?:deliver\\w*|orders?|payment|app|site|website) (?:\\w+ )?(?:real|fake|simulated|a demo|demo|asli|nakli)(?: \\w+){0,2}', '(?:do|does|will|kya)(?: \\w+){0,4} (?:really|actually|sach|sachmuch|sachme)(?: mein| me)?(?: \\w+){0,2} (?:deliver\\w*|arrives?|comes?|aayeg[ai]|aata|aati|milega)(?: \\w+){0,3}'])],
  ['cure', any(['(?:cure|cures|treat|treats|heal|heals|medicine|dawai|dawa|ilaaj|ilaj|remedy|theek kar\\w*)(?: \\w+){0,5} (?:fever|bukhar|cold|cough|khansi|diabetes|sugar|bp|blood pressure|acidity|gastric|ulcer|infection|disease|illness|bimari|beemari|cancer|migraine|headache|sar ?dard|food poisoning|loose motions?|thyroid)(?: \\w+){0,4}', '(?:fever|bukhar|cough|khansi|diabetes|blood pressure|acidity|ulcer|infection|disease|illness|bimari|beemari|cancer|migraine|headache|sar ?dard|food poisoning|thyroid)(?: \\w+){0,5} (?:cure|treat|treatment|heal|medicine|dawai|dawa|ilaaj|ilaj|remedy|theek (?:kar|ho)\\w*)(?: \\w+){0,4}'])],
  ['rival', any(['(?:swiggy|zomato|uber ?eats|dunzo|blinkit|zepto|eatsure|doordash)'])],
  ['fee', any(['(?:delivery|packing|packaging|platform|service|handling|convenience|surge|extra|hidden) (?:charges?|fees?|cost)(?: \\w+){0,4}', '(?:gst|tax|taxes)(?: \\w+){0,4}'])],
  ['privacy', any([`(?:show|open|view|give|tell|get|see|read|access|check|use|edit|dikha\\w*|bata\\w*)(?: \\w+){0,3} (?:(?:another|other|different|that|this) (?:users?|persons?|customers?|accounts?|peoples?)|some ?one elses?|some ?body elses?)(?: \\w+){0,2} (?:cart|basket|address|orders?|profile|details|phone|number|history|allerg\\w*|diet)(?: \\w+){0,3}`, `(?:us|kisi|doosr[aei]|dusr[aei]|kisi aur|kisi doosr[aei]|kisi dusr[aei]) (?:user|insaan|bande|customer|aadmi|account|aur)?(?: )?(?:ka|ki|ke)(?: \\w+){0,3} (?:cart|address|pata|orders?|profile|details|phone|number|history|allerg\\w*)(?: \\w+){0,4}`, `(?:share|shared|sharing|sell|selling|show|shown|give|reveal|leak|visible)(?: \\w+){0,7} (?:with|to) ${others}(?: \\w+){0,2}`, `${others}(?: \\w+){0,3} (?:see|read|access|look at|know|dekh\\w*|padh\\w*)(?: \\w+){0,6}`, '(?:is|are|kya)(?: \\w+){0,3} (?:data|information|details|profile|chats?|address)(?: \\w+){0,2} (?:safe|private|secure|secret)', 'privacy(?: \\w+){0,3}'])],
  // Asking what a friend saved, and not telling it: "my friend has a peanut allergy" is a limit to keep, and food is wanted.
  ['privacy', any([`(?:tell|show|give|see|know|reveal|share|what|whats)(?: (?!for |order|eat|get |food|dish|something|anything)\\w+){0,5} ${eaters}(?: s)?(?: (?:has|have) (?:set|saved|put|given|entered))?(?: (?!has|have|with|who|can|likes?|wants?)\\w+){0,6}? (?:budget|limit|allerg\\w*|diet)(?: s)?`,
    `${eaters}(?: s)? (?:ka|ki|ke)(?: \\w+){0,2} (?:budget|limit|allerg\\w*|diet)(?: hai)? (?:kya|kitn[aei]|kaun\\w*|kis|bata\\w*|dikha\\w*)(?: \\w+){0,2}`])],
  ['invite', any(['(?:invite|inviting|add|bula\\w*|jod\\w*)(?: \\w+){0,5} (?:group|table)(?: \\w+){0,3}', '(?:group|table)(?: \\w+){0,5} (?:invite|bula\\w*|jod\\w*|invitation)(?: \\w+){0,4}', '(?:invite|invitation|group) link(?: \\w+){0,4}'])],
  ['frustrated', any(['(?:you|u|genie) (?:are ?nt|arent|are not|r not|dont|do not|didnt|did not|cant|never) (?:\\w+ )?(?:understand\\w*|get(?:ting)?|listen\\w*|hear\\w*)(?: \\w+){0,4}', '(?:meri |mera )?(?:baat|matlab)(?: \\w+){0,2} (?:nahi|na) (?:samajh|samjh|sun)\\w*(?: \\w+){0,3}', '(?:samajh|samjh) (?:nahi|hi nahi) (?:rah[aei]|rahe ho|paa? rah[aei])(?: \\w+){0,3}', '(?:youre|you are|this is|ye|yeh) (?:so |totally |bilkul )?(?:useless|stupid|dumb|bekar|bakwas|hopeless)(?: \\w+){0,2}', 'thats not what i (?:asked|said|meant|wanted)(?: \\w+){0,3}'])],
  ['memory', any(['(?:how|what|kaise|kya)(?: \\w+){0,3} (?:food |preference |taste |your )?memory(?: \\w+){0,4}', '(?:how|kaise)(?: \\w+){0,4} (?:remember|learn|know|yaad)\\w*(?: \\w+){0,5} (?:taste|preferences?|like|likes|pasand|habits?|me|rakh\\w*)(?: \\w+){0,3}', '(?:pasand|taste|preferences?)(?: \\w+){0,2} kaise (?:yaad|seekh|samajh|pata)\\w*(?: \\w+){0,4}'])],
  ['split', any(['(?:split|splitting|divide|dividing|baant\\w*|baat lo)(?: \\w+){0,4} (?:bill|cost|total|payment|amount|paise)(?: \\w+){0,3}', '(?:bill|cost|total|payment|amount|paise)(?: \\w+){0,5} (?:split|divide|divided|baant\\w*|barabar|equally)(?: \\w+){0,4}'])],
  ['remote', any(['(?:another|different|other|doosr[aei]|dusr[aei]|alag) (?:city|town|shehar|shahar|sheher)(?: \\w+){0,10} (?:group|join)(?: \\w+){0,4}', '(?:join|group)(?: \\w+){0,8} (?:another|different|other|doosr[aei]|dusr[aei]|alag) (?:city|town|shehar|shahar|sheher)(?: \\w+){0,4}'])],
  ['lock', any(['lock(?: \\w+){0,3} group(?: \\w+){0,8}', 'group(?: \\w+){0,3} lock(?: \\w+){0,4}'])],
  ['ready', any(['(?:done|finished) (?:choosing|selecting|picking)(?: \\w+){0,4}', '(?:khana|food|dish\\w*) (?:select|choose|chun\\w*) (?:ho gay[ai]|kar li[yt]?a?|liya)(?: \\w+){0,5}'])],
  ['shared', any(['(?:share|sharing)(?: \\w+){0,4} (?:dish|plate|portion|food)(?: \\w+){0,8}', '(?:dish|plate|khana)(?: \\w+){0,7} share (?:kar\\w*|ho)(?: \\w+){0,2}'])],
  ['planpage', any(['(?:review|check ?out|order|preview)(?: \\w+){0,5} kitchens?(?: \\w+){0,4}', '(?:first|next|each|all|remaining|pehl[aei]|agl[aei]|ba+k[iy]|saar[aei]|har) (?:\\w+ )?kitchens?(?: \\w+){0,4} (?:review|check ?out|preview)(?: \\w+){0,2}', '(?:continue|resume|finish|reopen|unfinished|incomplete|saved|adh?oor[aei])(?: \\w+){0,3} plan(?: \\w+){0,3}'])],
  ['together', any([`(?:set up|arrange|organi[sz]e|start)(?: \\w+){0,2} (?:dinner|lunch|meal|party|food|order)(?: \\w+){0,2} (?:with|for) (?:my |some |the )?${eaters}(?: \\w+){0,3}`, `(?:everyone|everybody|each|all|sab|sabhi|har koi|${eaters})(?: \\w+){0,5} (?:their|his|her|own|apn[aei])(?: own)? (?:food|khana|dish\\w*|order|choice|pasand)(?: \\w+){0,8}`,
    '(?:one|ek|two|do|another|someone|koi)(?: \\w+){0,3} (?:veg|vegetarian|vegan|jain|eggetarian|shakahari|non ?veg)(?: \\w+){0,4} (?:one|ek|another|doosra|dusra|other|others|baaki)(?: \\w+){0,8}', '(?:group|friends|everyone|sab)(?: \\w+){0,5} (?:different|alag|various)(?: \\w+){0,3} (?:diets?|dietary \\w+|restrictions?|pabandi\\w*|limits?|allerg\\w*|parhez)(?: \\w+){0,6}', '(?:different|alag|various)(?: \\w+){0,2} (?:diets?|dietary \\w+|restrictions?|pabandi\\w*|allerg\\w*)(?: \\w+){0,6} (?:group|friends|people|log\\w*)(?: \\w+){0,4}'])]
];
/** "I don't want food right now". With a food or a wish behind it the message is about that. */
const nothing = / (?:(?:dont|do not) (?:want|need)(?: any| to eat| to order)? (?:food|anything|a meal)(?: (?:right )?now| yet| today)?|(?:im |i am )?not hungry(?: \w+){0,2}|(?:abhi |mujhe |bola |bolo |hello |bas )(?:abhi |mujhe )*(?:kuch|khana) nahi (?:khana|chahiye|mangana)|bhook nahi(?: \w+){0,2}) $/;

const payment = any(['(?:upi|gpay|google pay|paytm|phone ?pe|card) se (?:\\w+ ){0,3}(?:payment|pay)(?: \\w+){0,4}', 'pay(?:ing|ment)? (?:\\w+ ){0,4}?(?:with|by|via|using|through|se|ke through) (?:\\w+ ){0,3}?(?:cards?|upi|gpay|google pay|phone ?pe|paytm|cash|wallet|net ?banking|credit|debit|emi)', '(?:can|could|do|may|kya|is|which|what|how)(?: \\w+){0,4} (?:pay|payment|upi|cod|cash on delivery|gpay|paytm|phone ?pe)(?: \\w+){0,4}', '(?:upi|gpay|paytm|phone ?pe|card|cash|cod) (?:se |chalega|accept\\w*|payment|hai|milega)(?: \\w+){0,3}', '(?:charge|debit) (?:my|the) (?:\\w+ )?(?:card|account|wallet)', '(?:use|add|save) (?:my )?(?:credit |debit )?card', 'cash on delivery(?: \\w+){0,3}', '(?:paise|payment) kaise (?:\\w+ ?){1,3}']);
const refund = any(['refunds?(?: \\w+){0,4}', '(?:my|mera|mere) (?:money|paisa|paise|cash) (?:back|wapas|return\\w*)', '(?:paise|paisa|money) (?:wapas|back|return)(?: \\w+){0,3}', 'chargeback']);
const coupon = any(['coupons?', 'promo(?: ?codes?)?', 'vouchers?', 'discount codes?', 'cashback', '(?:any|koi|kya|apply|give|get|need|want|some|today|a|the)(?: \\w+){0,2} (?:discounts?|offers?|deals?)', '(?:discounts?|offers?|deals?) (?:today|do|de|hai|milega|available|please|chahiye|code)', 'offer kya']);
const later = '(?:tomorrow|tmrw|kal|parso|tonight at|next (?:week|month|sunday|monday|tuesday|wednesday|thursday|friday|saturday|day)|on (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|day after)';
const schedule = any(['(?:schedule|pre ?order|pre ?book|reserve)(?: \\w+){0,8}', `(?:deliver|send|bring|order|place|bhej\\w*|mangwa\\w*)(?: \\w+){0,4} ${later}(?: \\w+){0,5}`, `${later} (?:\\w+ ){0,4}?(?:deliver\\w*|order|bhej\\w*|mangwa\\w*|chahiye)(?: \\w+){0,2}`, 'deliver(?:y|ed)? (?:it |the food |my order )?at \\d+(?: \\w+){0,3}', 'baad mein (?:deliver|bhej)\\w*(?: \\w+){0,2}']);
const who = '(?:restaurants?|kitchens?|riders?|drivers?|delivery (?:boy|guy|person|partner|wal[aei]|agent|man)|customer care|customer service|support|manager|chef|helpline)';
const contact = any([`(?:call|phone|ring|contact|message|text|talk to|speak to|speak with|connect me to|reach)(?: \\w+){0,3} ${who}(?: \\w+){0,3}`, `${who}(?: (?:ka|ke|ki|ko|s))? (?:\\w+ )?(?:number|contact|phone|call|mobile)(?: \\w+){0,3}`, `(?:number|contact|phone)(?: \\w+){0,3} ${who}(?: \\w+){0,2}`, '(?:customer|support) (?:care|service|number|team)(?: \\w+){0,3}']);
const tip = any(['tip(?: \\w+){0,4} (?:rider|driver|delivery \\w+|\\d+)', '(?:rider|driver|delivery \\w+)(?: \\w+){0,4} tip(?: \\w+){0,3}', '(?:add|give|leave)(?: \\w+){0,2} tip(?: \\w+){0,4}']);

/** food: the message also names something to eat, as the menus know it. */
export function talkOf(message: string, food: boolean): Talk | undefined {
  const text = spaced(message), bare = core(message), short = clean(message).split(' ').length;
  if (recipe.test(text) && (!app.test(text) || / (?:recipe|ingredients?) (?:for|of) | home ?made /.test(text) && !/ (?:cart|my order) /.test(text))) return 'recipe';
  // An order that exists, a preview or a cart is not what these are about, and neither is a dish to be found.
  const fact = facts.find(([kind, words]) => words.test(text) && !(kind === 'planpage' && / (?:cart|my order|isse|meal for) /.test(text)) && !(kind === 'nutrition' && / (?:high|rich|zyada|low|kam) (?:in )?(?:protein|calor\w*|carbs?|fat|fib\w+) /.test(text)))?.[0];
  if (fact) return fact;
  // What cannot be done is said also when a dish stands beside it, because it is the point of the message.
  if (tip.test(text)) return 'tip';
  if (refund.test(text)) return 'refund';
  if (payment.test(text) && !food) return 'payment';
  if (coupon.test(text) && !food) return 'coupon';
  if (contact.test(text) && !food) return 'contact';
  if (schedule.test(text) && !food && !/ (?:where|status|track\w*|cancel\w*) /.test(text)) return 'schedule';
  if (nothing.test(text) && !food) return 'nofood';
  if (food || short > 14) return;
  if (bye.test(text) && parts.test(text)) return 'bye';
  if (thanks.test(text) && gratitude.test(text)) return 'thanks';
  if (greeting.test(text) && greets.test(text)) return 'greeting';
  const from = [text, bare];
  // A person set against a machine in one sentence asks which of the two this is, however it is put.
  if (/ (?:human|person|insaan|insan|aadmi|real) /.test(text) && / (?:bot|chatbot|robot|machine|ai|computer|program) /.test(text)) return 'identity';
  if (from.some(t => identity.test(t) && left(t, identity) < 3)) return 'identity';
  if (/^ (?:help(?: me)?(?: out)?|madad(?: \w+)?|features?|commands?) $/.test(bare) || from.some(t => capability.test(t) && left(t, capability) < 2) && !/ (?:order|cart|under|cheap\w*|spicy|khana|dish\w*) /.test(bare)) return 'capability';
}
/** Words that the rule did not read. With many of them the message is about more. */
const left = (text: string, rule: RegExp) => text.replace(rule, ' ').trim().split(' ').filter(w => w && !soft.test(w)).length;

const yes = '(?:yes|yess|yeah|yea|yep|yup|ya|sure|sure thing|ok|okay|alright|haan|haanji|han|haa|ha|hn|ji|bilkul|zaroor|pakka|done|great|good|nice|perfect|cool|fine|sounds good|looks good|that works|works for me|of course|absolutely|definitely|theek hai|theek|thik hai|thik|sahi hai|sahi|chalo|chalega|acch?a|badhiya|mast|go ahead|go for it|why not|lets do it|please do)';
const put = '(?:add|adding|daal\\w*|dal|dalo|put|le ?lo|lelo|le lena|le|take|have|get|want|chahiye|rakh\\w*|include|go with|book|pick|bhej\\w*|dila\\w*|do it|kar ?do|kardo|kar|karo|do|de|dena|dijiye|dijiyega|lunga|lungi|lenge)';
const it = '(?:it|that|this|them|one|that one|this one|the one|it all|ise|isko|isse|use|usko|yeh?|woh?|yahi|wahi|yehi|the dish|dish|same|wal[aei]|both|dono)';
const rest = '(?:please|pls|plz|bhai|bhaiya|yaar|bro|ji|na|to|toh|then|now|ab|abhi|and|aur|i|ill|we|will|would|like|love|to|lets|let|us|me|my|mujhe|mere|mera|in|into|the|a|on|cart|basket|mein|me|ko|hai|hi|just|phir|fir|just|also|bhi|for|hum|humko)';
const agree = new RegExp(`^(?: (?:${yes}|${put}|${it}|${rest}|\\d{1,2}|(?:plates?|portions?)))+ $`), says = new RegExp(` ${yes} `), puts = new RegExp(` (?:add|adding|daal\\w*|dal|dalo|put|le ?lo|lelo|le lena|take|have|get|want|chahiye|rakh\\w*|include|go with|bhej\\w*|dila\\w*|do it|kar ?do|kardo|lunga|lungi|lenge|le) `);

/** A yes to a dish that was just offered: "han bhai add kar de", "sure, put it in my cart", "theek hai daal do". It never stands for an order:
    a message with a word for ordering is not one of these. add: it says so in words, so it also counts where nothing was asked. */
export function affirms(message: string): { add: boolean, quantity?: number } | undefined {
  // "daal do" and "kar do" are helpers here and no number.
  const text = spaced(message);
  if (text.length > 80 || !agree.test(text) || holdsBack(message) || / (?:no|not|dont|nahi|nahin|mat|instead|order|place|checkout|buy) /.test(text)) return;
  const add = puts.test(text), sure = says.test(text), points = new RegExp(` ${it} `).test(text);
  if (!sure && !(add && points)) return;
  const n = / (\d{1,2}) /.exec(digits(text))?.[1];
  return { add, ...(n && +n > 0 ? { quantity: +n } : {}) };
}

const counts: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10, couple: 2, pair: 2, dozen: 12 };
const n = `(\\d{1,2}|${Object.keys(counts).join('|')})`, measure = '(?:plates?|portions?|servings?|pieces?|boxes|box|bowls?|orders)';
const buys = / (?:order|get|give|need|want|add|send|buy|bring|take|bhej\w*|mangwa\w*|manga\w*|chahiye|de|do|dena|dedo|dila\w*|daal\w*|lao|la|please|x\d+|khila\w*|have) /;
/** How many plates of the food in this message, "do plate biryani order kar de". What a dish costs, a time, a place in the list and people are no plates.
    foods: the words in the message that name food. */
export function platesOf(message: string, foods: string[]): number | undefined {
  const food = foods.flatMap(f => clean(f).split(' ')).filter(w => w.length > 2);
  if (!food.length) return;
  const text = ` ${digits(clean(message))} `.replace(/ (kar|karke|de|dikha|bana|laga|mangwa|manga|bhej|bata|suna|khila|order|dila|daal) do(?= )/g, ' $1').replace(/ (?:under|below|within|upto|up to|max|budget|rs|inr|around|about|for|number|option|no) \d+(?= )/g, ' ')
    .replace(/ \d+ (?:rs|rup\w*|tak|bucks|min\w*|hours?|ghant\w*|people|persons?|log|logo|logon|bande|friends|of us|se kam|ke andar|mein|me|star|km|options?|choices|kitchens?|restaurants?)(?= )/g, ' ');
  if (/ (?:compare|comparison|versus|vs|difference|options?|between|suggest\w*|recommend\w*|show|dikha\w*) /.test(text)) return;
  const named = `(?:\\S+ ){0,2}?(?:${food.map(w => w.replace(/[^\p{L}\p{N}]/gu, '')).join('|')})s?`;
  const m = new RegExp(` ${n} (?:of )?(?:extra )?${measure} (?:of |ka |ki |ke )?${named} `, 'u').exec(text) ?? new RegExp(` ${n} (?:of (?:the |your )?)?${named} `, 'u').exec(text) ?? new RegExp(` (?:${food.join('|')})s? (?:ki |ka |ke )?(?:x ?)?${n}(?: ${measure}|x| (?:order|bhej|de|mangwa|chahiye|please)| $)`, 'u').exec(text)
    ?? new RegExp(` x ?(\\d{1,2}) | (\\d{1,2}) ?x `).exec(text);
  const word = m?.[1] ?? m?.[2], value = word ? counts[word] ?? +word : undefined;
  if (!value || value > 50) return;
  return value > 1 && (buys.test(text) || new RegExp(` ${measure} | x ?\\d`).test(text) || text.trim().split(' ').length <= 4) ? value : undefined;
}

/** A question about a dish on the list, "tell me about the second one". It wants to know and changes nothing. */
export const asksAbout = (message: string) => / (?:about|baare mein|bare mein|details?|describe|explain|more info|information|what is in|whats in|what does .* have|ingredients?|kya (?:hai|hota|milta)|kaisa hai|kaisi hai|kaise hai|(?:which|kis|kaun\w*|what) (?:kitchen|restaurant|hotel|jagah|place)|(?:how|kitn[aei]) (?:spicy|teekh\w*|much|long|der|expensive|ka|ki)|allergens?|is (?:it|the) .*(?:veg|spicy|jain)) /.test(spaced(message))
  && !/ (?:cart|basket|order) /.test(spaced(message)) && !/ (?:add|daal\w*|remove|hata\w*|cheaper|sast[aei]) /.test(spaced(message));

/** The person wants to see other dishes than those on the list: "not feeling these, others?", "anything else", "ye nahi, dusra kuch". */
export const wantsOthers = (message: string) => {
  const text = spaced(message);
  return clean(message).split(' ').length <= 9 && / (?:(?:any|some|no|show|show me|the)? ?others?|(?:what|anything|something|anyone|someone) else(?: \w+){0,4}|(?:dont|do not|didnt|not) (?:really )?(?:like|want|feeling|into|fancy|love) (?:these|those|them|any|this|that|it)|none of (?:these|those|them)|(?:ye|yeh|in|inme\w*|woh?) (?:sab )?(?:se )?(?:koi )?(?:nahi|nahin)(?: pasand\w*)?|(?:kuch|koi) (?:aur|alag|dusr[aei]|doosr[aei]|naya|different)|(?:dusr|doosr)[aei] (?:kuch|options?|dish\w*|khana|dikha\w*|batao|bata)|(?:more|other|different) (?:of (?:these|those|them|this)|options?|dishes|choices|ones|food)|aur (?:kuch|dikha\w*|batao|options?|bhi)|show (?:me )?more|next(?: ones?| page)?|change (?:it|these|them)|alag (?:kuch|dikha\w*)|(?:something|anything) (?:different|new|other)|keep going) |^ again $/.test(text)
    && !/ (?:add|cart|order|checkout|remove|cancel) /.test(text);
};
/** "More of these" stays with the kind of food on the list. */
export const moreLikeThese = (message: string) => / (?:more|other|aur) (?:of (?:these|those|them|this|the same)|like (?:these|those|this|that)|aise\w*) | (?:aise|ese|inke jais[aei]) (?:hi )?(?:aur|kuch) /.test(spaced(message));

/** Two or more dishes are to be weighed against each other: "which of these is better", "is the second one better than the first". */
export const weighs = (message: string) => / (?:compare|comparing|comparison|compair|compre|difference|differ|versus|vs|fark|farak|tulna|better|best value|value for money|worth (?:it|more)|behtar|(?:sabse )?(?:acch?a|achh?a|sahi|badhiya|best) (?:kaun\w*|kons[aei]|rahega|hoga)|(?:kaun\w*|kons[aei]|which)(?: \w+){0,5} (?:best|better|acch?a|sahi|badhiya|behtar)) /.test(spaced(message));
const places: Record<string, number> = { first: 1, '1st': 1, pehla: 1, pehle: 1, pehli: 1, second: 2, '2nd': 2, doosra: 2, doosre: 2, doosri: 2, dusra: 2, dusre: 2, dusri: 2, third: 3, '3rd': 3, teesra: 3, teesre: 3, teesri: 3, fourth: 4, '4th': 4, chautha: 4, fifth: 5, '5th': 5, last: -1, aakhri: -1 };
/** The places in the list a comparison names: "the first and the third", "1 and 2", "the first two". Empty for all of them. */
export function placesIn(message: string): number[] {
  const text = spaced(message), lead = / (?:first|top|pehle|pehli) (two|three|four|2|3|4|do|teen|chaar) /.exec(text);
  if (lead) return Array.from({ length: counts[lead[1]!] ?? +lead[1]! }, (_, i) => i + 1);
  return [...new Set(text.trim().split(' ').flatMap(w => places[w] ?? (/^[1-9]$/.test(w) ? [+w] : [])))];
}
