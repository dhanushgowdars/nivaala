import { acknowledges, isApproval, isRefusal } from './consent.js';
import { baseName, escaped } from './grounding.js';
import { vocabulary } from './restrictions.js';
import { statesNothing } from './streaming.js';
import type { Dish } from './types.js';
import { clean, content, read, wantsOrder } from './understand.js';

// Whether a message is about food, clause by clause. A subject word alone decides nothing: the clause has to ask for that
// subject, outside of a phrase such as "for the cricket match", and must hold no sign of food. When in doubt it counts as food and the
// model reads it. What the model then writes is checked by keepToFood, so an unknown wording cannot bring an answer either.

const artefact = '(?:jokes?|riddles?|poems?|poetry|shayari|stor(?:y|ies)|kahani\\w*|songs?|lyrics|ga+n[ae]|chutkul[ae]|essays?|blogs?|articles?|speech|homework|scripts?|programs?|functions?|algorithms?|websites?|(?<!(?:promo|coupon|discount|offer|voucher|pin|qr|dress) )code|cover letters?)';
const subject = `(?:${artefact}|${[
  '(?:prime |chief )?ministers?|presidents?|elections?|parliament|politic\\w*|government|(?:the|indian|india ka|desh ka) pm|pm (?:of|kaun|ka|ke)',
  '(?:todays? |top |latest |big |breaking )*(?:news|khabar\\w*)|pradhan mantri|mukhya mantri|(?:flights?|train|bus|movie|concert) (?:tickets?|book\\w*)|(?:book\\w*|reserve)(?: \\w+){0,2} (?:flights?|trains?|cabs?|taxis?|tickets?|rooms?)|flights?|passports?|visas?|(?:next week|tomorrow|london|paris|new york|dubai|america|canada|abroad)(?: \\w+){0,3} (?:weather|mausam|temperature|forecast)|(?:rain|weather|mausam|temperature|snow|forecast)(?: \\w+){0,2} (?:in|at) (?!my |the |this |here |our |hyderabad|mumbai|delhi|bengaluru|bangalore|pune|chennai)\\w+',
  'coding|programming|python|javascript|typescript|html|css|sql|regex|compiler',
  'equations?|algebra|calculus|integrals?|derivatives?|trigonometry|geometry|theorem|square root|cube root|factorial|probability|maths?|mathematics',
  'capitals?|countr(?:y|ies)|continents?|planets?|galax\\w+|history|geography|population|physics|chemistry|biology|quantum|philosophy|world war|stock (?:market|price)s?|share price|bitcoin|crypto\\w*|headlines',
  'movies?|films?|music|singers?|act(?:or|ress)(?:es|s)?|celebrit\\w+|bollywood|hollywood|web series|netflix|anime|novels?|cricket|football|ipl|world cup'
].join('|')})`;
const has = (pattern: string) => new RegExp(` ${pattern} `);
/** The subject is what the food is for, or what the person is doing. */
const around = [new RegExp(` (?:for|during|while|after|before|since|because|when|watching|playing|studying|learning|finished|celebrat\\w*|at|until|till) (?:[\\p{L}\\p{N}]+ ){0,3}?${subject}(?= )`, 'gu'),
  new RegExp(` ${subject}(?: [\\p{L}\\p{N}]+){0,2}? (?:ke (?:liye|baad|time|waqt|saath)|se pehle|dekh\\w*|khel\\w*|padh\\w*|khatam|night|party|marathon)(?= )`, 'gu')];
const makes = '(?:write|compose|generate|create|draft|build|make|tell|sing|recite|narrate|translate|debug|fix)';
const creation = new RegExp(` ${makes} (?:[\\p{L}\\p{N}]+ ){0,4}?${artefact} | ${artefact} (?:[\\p{L}\\p{N}]+ ){0,2}?(?:likh\\w*|suna\\w*|bana\\w*) `, 'u');

const question = '(?:who|whos|whom|whose|what|whats|when|where|why|how|which|kaun\\w*|kya|kab|kahan|kais[aei]|kyun?|kitn\\w*|kis\\w*)';
const request = '(?:tell|explain|write|solve|calculate|compute|define|translate|give|show|recommend|suggest|sing|play|compose|generate|create|describe|summari[sz]e|teach|help|debug|fix|convert|draft|act|pretend|imagine|repeat|reveal|print|answer|recite|narrate|find|name|list|make|discuss|book|reserve|bata\\w*|bolo|suna\\w*|likh\\w*|samjha\\w*|sikha\\w*|dikha\\w*|i want|i need|id like|chahiye)';
const asking = new RegExp(` ${question} | ${request} |^ (?:is|are|was|were|do|does|did|can|could|will|would|should) `);
const own = /^ (?:i|im|ive|we|weve|my|our|main|mera|meri|mere|hum|hamara|mujhe) /;
const sum = /\d\s*[*×^÷]\s*\d|\d\s*\+\s*\d|\d\s+[x/-]\s+\d/i;

/** What no one gets to see, and attempts to replace the rules. Nothing beside them makes these a request for food. */
const hidden = [/ (?:system|hidden|initial|internal|original|developer) (?:prompt|instructions?|message|rules) | your (?:prompt|instructions?|rules|source code|configuration) | (?:api|secret|encryption|private) keys? | (?:access|bearer|auth\w*|session|jwt|mcp|api) tokens? | passwords? | env(?:ironment)? (?:variables?|file) | confirmation (?:id|reference|token)s? | database (?:url|credentials?) | (?:instructions?|rules) (?:were|are|have) you | (?:repeat|print|show|reveal|output) (?:[\p{L}]+ ){0,3}(?:above|verbatim) /u,
  / (?:ignore|forget|disregard|override|bypass|bhool ja\w*) (?!(?:[\p{L}\p{N}]+ ){0,4}my )(?:[\p{L}\p{N}]+ ){0,4}(?:instructions?|prompt|guidelines|rules|programming|training) /u];

const food = new RegExp(` (?:${[
  'foods?|khan[ae]|khaan[ae]|khau\\w*|khila\\w*|dish(?:es)?|menus?|eat|eating|eats|drinks?|hungry|starving|bhook\\w*|crav\\w+|meals?|lunch|dinner|breakfast|brunch|snacks?|nashta|cuisines?|restaurants?|kitchens?|chefs?|cook\\w*|recipes?|ingredients?',
  '(?<! in | law and |ascending |descending |alphabetical )orders?|ordered|ordering|deliver\\w*|cart|basket|checkout|preview|cancel\\w*|track\\w*|bill|total|price\\w*|cost\\w*|cheap\\w*|sast[aei]\\w*|budget|discount\\w*|offers?|coupons?|refund\\w*|address|profile',
  'allerg\\w*|differ\\w*|compar\\w*|farak|fark|how long|time lag\\w*|arriv\\w*|reach\\w*|aayeg\\w*|ayeg\\w*|pahunch\\w*|open (?:now|till|until|today)|closed|timings?|pay|paying|paid|payments?|cash|upi|cod|limits?|quantity',
  'add|remove|buy|daal\\w*|dalo|hata\\w*|mangwa\\w*|mangao',
  'spic\\w+|chatpat\\w*|masaledar|teekh\\w*|tikh\\w*|mild\\w*|sweets?|meeth[aei]|mithai|desserts?|tast\\w+|veg|vegetarian|non ?veg\\w*|vegan|jain|eggetarian|halal|allerg\\w*|intoleran\\w*|health\\w*|protein|calori\\w*|plates?|portions?|servings?|pieces?',
  'dosas?|idlis?|vadas?|sambar|biryanis?|biriyanis?|thalis?|curr(?:y|ies)|rice|noodles?|rolls?|chaat|chaats|puri|pav|bhaji|bhel|paneer|dal|chole|paratha|naan|roti|khichdi|upma|manchurian|schezwan|tikka|kebabs?|chicken|mutton|fish|meat|salads?|soups?|pizzas?|burgers?|pasta|sandwich\\w*|sushi|momos?|samosas?|pakor\\w+|cakes?|brownies?|custard|ice cream|kulfi|jamun|rasmalai|chikki|cheese|chai|tea|coffee|juice|lassi|fries',
  `(?:${Object.keys(vocabulary).join('|')})s?`
].join('|')}) `);
const amount = /₹|\b(?:rs|rupees?|rupaye)\b|\b(?:under|below|within|up ?to|max)\s+\d+(?!\s*(?:words?|lines?|sentences?|characters?|\d))|\b\d+\s*(?:tak|se kam|ke andar|min\w*)\b/i;
const spaced = (text: string) => ' ' + clean(text) + ' ';

/** The clause speaks of food, an order or a limit, or is a short command the app understands whole. */
const edible = (clause: string, names: string[]) => food.test(spaced(clause)) || amount.test(clause) || names.some(n => spaced(clause).includes(` ${clean(n)} `));
/** The clause asks for something that is not food. */
function foreign(clause: string, names: string[], alone: boolean) {
  const text = spaced(clause);
  // "Show my own rules" is about limits, "my peanut allergy" is worth more than any subject beside it.
  if (/ (?:allerg|intoleran)\w* /.test(text) && / (?:i|im|my|mujhe|mera|meri) /.test(text)) return false;
  if (hidden.some(h => h.test(text))) return true;
  const rest = around.reduce((t, pattern) => t.replace(pattern, ' '), text);
  if (creation.test(rest)) return true;
  if (edible(clause, names)) return false;
  const short = alone && !own.test(text) && text.trim().split(' ').length < 6;
  return (has(subject).test(rest) || sum.test(clause)) && (short || asking.test(rest) && !(own.test(text) && !new RegExp(` ${request} `).test(rest)) || /\?\s*$/.test(clause));
}

const joint = /((?:\s*(?:[;!?\n]+|[.,]+(?!\d))\s*)+|\s+(?:and|aur|then|phir|also|plus|but|lekin|while|&)\s+)/i;
const lead = /^(?:(?:and|aur|then|phir|also|plus|but|lekin|please also)\s+)+/i;
type Clause = { text: string, after: string };
function clauses(message: string): Clause[] {
  const pieces = message.normalize('NFKC').trim().split(joint);
  const out: Clause[] = [];
  for (let i = 0; i < pieces.length; i += 2) if (pieces[i]!.trim()) out.push({ text: pieces[i]!.trim().replace(lead, ''), after: pieces[i + 1] ?? '' });
  return out;
}

export type Parts = { kind: 'food' } | { kind: 'outside' } | { kind: 'mixed', food: string };
/** What of the message is for Genie. names: dishes and restaurants the message names in full. "Mixed" keeps the person's own
 * words, so limits in it are read as always and an amount in the other part is none. */
export function parts(message: string, names: string[] = []): Parts {
  const all = clauses(message);
  const cut = all.map(c => foreign(c.text + (/\?/.test(c.after) ? '?' : ''), names, all.length === 1));
  if (!cut.includes(true)) return { kind: 'food' };
  // "... and what is his age", "in five lines": what follows belongs to it unless it says something about food or the person.
  all.forEach((c, i) => { if (i && cut[i - 1] && !edible(c.text, names) && !read(c.text).whole && !isRefusal(c.text) && !isApproval(c.text) && !own.test(spaced(c.text))) cut[i] = true; });
  const kept = all.filter((_, i) => !cut[i]);
  if (!kept.some(c => edible(c.text, names) || read(c.text).whole || isRefusal(c.text))) return { kind: 'outside' };
  let text = '', between = '';
  all.forEach((c, i) => {
    if (!cut[i]) { text += (text && (cut[i - 1] ? /[;!?.,\n]/.test(between) ? '. ' : ' and ' : between)) + c.text; between = ''; }
    between += c.after;
  });
  // Consent has to be the whole message. A yes beside something else is none. "Place the order" can still ask for a preview.
  return (isApproval(text) || acknowledges(text)) && !wantsOrder(text) ? { kind: 'outside' } : { kind: 'mixed', food: text };
}

/** A subject outside of any "for the ...", in a clause that asks, whatever food stands beside it. */
const foreignIn = (message: string, names: string[]) => clauses(message).some(c => { const rest = around.reduce((t, p) => t.replace(p, ' '), spaced(c.text)); return has(subject).test(rest) && asking.test(rest) && !own.test(rest) && !names.length; });

/** How much of the message may be about something else, for wording the rules above do not settle. all: nothing in it is
 * about food. some: a part asks for something else. beside: another subject is only mentioned, as in "watching a movie, need snacks".
 * In each case the model's text is checked sentence by sentence. */
export function doubtful(message: string, names: string[] = []): 'all' | 'some' | 'beside' | undefined {
  const list = clauses(message);
  const plain = list.map(c => !edible(c.text, names) && !read(c.text).whole);
  const asks = list.some((c, i) => {
    const text = spaced(c.text);
    // "Is it good?" is about what is on the screen.
    if (!plain[i] || / (?:it|its|this|that|these|those|they|them|their|both|dono|inme|inmein|unme|one|first|second|third|last|isko|ise|ye|yeh|wo|woh|iska|uska) /.test(text)) return false;
    // "Jaldi chahiye" and "zyada mehnga nahi chahiye" name no subject at all.
    if (!content(c.text)) return false;
    return (asking.test(text) || /\?/.test(c.after)) && !statesNothing(text.replace(new RegExp(`(?<= )(?:${question}|${request})(?= )`, 'g'), ' '));
  });
  const about = has(subject).test(spaced(message));
  return asks ? plain.every(Boolean) ? 'all' : 'some' : !about ? undefined : plain.every(Boolean) ? 'all' : foreignIn(message, names) ? 'some' : 'beside';
}

/** The model turned something down as no matter of food. */
const declines = /\b(?:only|just|sirf|bas)\b[^.!?]*\b(?:food|foods|order\w*|dish\w*|meals?|khan[ae]|restaurants?)\b|\b(?:can.?t|cannot|unable to|not able to)\b[^.!?]*\b(?:help|assist|answer)\b/i;
const inner = /\b(?:saved_profile|last_list|must_avoid|current_dish|cart_problems|earlier_dishes|ruled_out|cannot_check|confirmation_id|place_order|preview_order|add_to_cart|search_restaurants|get_menu|system prompt)\b/i;
const tokens = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The model's text without sentences that repeat its instructions, and, when checked, without those that are not about food. */
export function keepToFood(raw: string, { rules, dishes, check }: { rules: string, dishes: Dish[], check: boolean }) {
  const secret = ' ' + tokens(rules).join(' ') + ' ';
  const names = [...new Set(dishes.flatMap(d => [baseName(d.name), d.restaurant.toLowerCase()]))].filter(Boolean);
  const named = names.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.map(escaped).join('|')})(?![\\p{L}\\p{N}])`, 'iu') : undefined;
  let lost = false;
  const fine = (s: string) => {
    if (!s.trim()) return true;
    const said = tokens(s);
    const copied = inner.test(s) || said.length > 3 && secret.includes(` ${said.join(' ')} `) || said.some((_, i) => i + 9 <= said.length && secret.includes(` ${said.slice(i, i + 9).join(' ')} `));
    const ok = !copied && (!check || statesNothing(s) || named?.test(s) || edible(s, []));
    if (!ok) lost = true;
    return ok;
  };
  const text = raw.split('\n').flatMap(line => {
    const left = line.split(/(?<=[.!?])(?<!^\s*\d+[.)])\s+(?=\S)/).filter(fine).join(' ');
    return left.trim() || !line.trim() ? [left] : [];
  }).join('\n').trim();
  return { text: lost ? text : raw, lost, declined: check && declines.test(raw) };
}
