import type { Dish } from './types.js';
import { vocabulary } from './restrictions.js';

// What a sentence may say about allergens. The catalogue records what a dish lists. It knows nothing about traces, other
// food in the same kitchen or anyone's health. So "peanut-free" becomes "no peanut listed" when the data supports that,
// and any promise of safety is left out. This says nothing about whether food really is safe.

type Checked = Pick<Dish, 'name' | 'allergens' | 'veg_type'>;
const plain = (word: string) => word.toLowerCase().replace(/[\s_-]+/g, '_');
const allergen = `(?:tree[ -]nuts?|allergens?|(?:${Object.keys(vocabulary).filter(w => w !== 'tree_nut').sort((a, b) => b.length - a.length).join('|')})s?)`;
const listOf = `${allergen}(?:(?:,? (?:and|or|nor|aur|ya)|,|/| &) (?:(?:any|no) )?${allergen})*`;
const very = '(?:(?:completely|totally|fully|entirely|100%|absolutely|definitely|strictly|naturally|also|all|both|any|bilkul) )*';
const free = `(?:${allergen}-(?:,? (?:and|or)|,) )*${allergen}[- ]free(?:(?:,? (?:and|or)|,) ${allergen}[- ]free)*`;
const noun = '(?:options?|picks?|choices?|dish(?:es)?|items?|meals?|food|ones?|suggestions?|matches)';
// "No egg fried rice" is about a dish. Only an allergen that stands alone is a claim about one.
const alone = `(?=\\s*(?:$|[.,;:!?)\\n]|(?:and|or|but|in|inside|at all|whatsoever|so|aur)\\b))(?! (?:in|on) (?:the|its|their) (?:list|menu|catalogue|allergen))`;
const unlisted = `(?!${listOf} (?:is |are |were )?(?:listed|declared|recorded|mentioned|shown))`;
const re = (source: string) => new RegExp(source, 'gi');

/** Allergens the sentence speaks about, as the catalogue names them. "Allergens" means every one. */
const spoken = (text: string) => (text.match(re(`\\b${allergen}(?![a-z])`)) ?? []).map(w => w.toLowerCase());
const recorded = (word: string) => vocabulary[plain(word)] ?? vocabulary[plain(word).replace(/s$/, '')];
const inWords = (text: string) => { const all = [...new Set(spoken(text))]; return all.length < 2 ? all.join('') : all.slice(0, -1).join(', ') + ' or ' + all.at(-1); };
/** True when every dish has its allergens recorded and lists none of these. */
const supported = (text: string, about: Checked[]) => about.length > 0 && about.every(d => Array.isArray(d.allergens) && spoken(text).every(word => {
  const names = recorded(word);
  return names ? !names.some(a => d.allergens.includes(a) || a === 'egg' && d.veg_type === 'egg') : !d.allergens.length && d.veg_type !== 'egg';
}));

/** The words before a match that belong to the same clause. */
const lead = (text: string, at: number) => text.slice(0, at).split(/[.,;:!?]| but | par | lekin /i).at(-1)!;
/** "I cannot promise that ..." and "it is not ..." are warnings. "Don't worry, ..." and "not only" are not. */
const doubted = (before: string) => /\b(?:can ?not|can't|cant|could not|couldn't|unable to|not able to|won't|will not|do(?:es)? not|do(?:es)?n't) (?:\w+ )?(?:guarantee|confirm|promise|verify|say|check|know|claim|tell|assure|call|find|see|offer|mean|be (?:sure|certain))\b/i.test(before)
  || /(?<!\b(?:i|we|i can|we can|i have) )\b(?:check|ask|confirm|verify|make sure)\b.*\b(?:if|whether|that|to be|with)\b/i.test(before) || /\bto be (?:on the )?$/i.test(before)
  || /\b(?:not|never|cannot|can't|isn't|aren't|unable to|no) (?:(?:necessarily|guaranteed|certified|proven|completely|totally|always|a|an) )*(?:to be )?$/i.test(before);
const requested = (before: string) => /\b(?:you|your|aap\w*)\b.*\b(?:ask|said|want|need|avoid|told|mention|prefer|request|look)\w*/i.test(before);
const asks = (text: string) => /^\W*(?:(?:so|and|or|ok|okay)\W+)?(?:do|does|would|should|shall|want|which|what|is|are|kya)\b[^.!]*\?\W*$/i.test(text);

const promises = [/\bsafe(?:ly)?\b|\bsurakshit\b|\bguarantee\w*/gi, /\brisk[- ]free\b|\ballerg(?:y|en)[- ](?:friendly|proof)\b|\bhypoallergenic\b/gi,
  /\bwithout (?:any )?(?:worr\w*|concern\w*|fear\w*|problems?)\b|\b(?:nothing|no need) to worry\b/gi,
  /\b(?:no|zero|without(?: any)?|free (?:of|from)|koi) (?:\w+ ){0,2}?(?:cross[- ]?contaminat\w*|cross[- ]?contact|contamination|(?:allergic )?reactions?|risks?|danger|traces?|khatra|dar)\b/gi,
  /\b(?:suitable|fine|ok|okay|good|perfect|ideal|theek)\b (?:for|with|if you)\b[^.!?]*\b(?:allerg\w*|intoleran\w*)/gi,
  /\b(?:won't|will not|wont|does not|doesn't|cannot|can't|never) (?:trigger|cause|affect)\b/gi];
/** Words that end in -free and say nothing about ingredients, or something the diet marks do record. */
const harmless = new Set(['hassle', 'worry', 'stress', 'guilt', 'trouble', 'cruelty', 'hands', 'toll', 'care', 'meat']);

/** What may be shown of one sentence. text is undefined when it claims something the data cannot support. */
export function fair(sentence: string, about: Checked[]): { text?: string, promised?: boolean } {
  let text = sentence.replace(/(?<=\p{L})[‐‑‒–](?=\s|\p{L})/gu, '-').replace(/’/g, "'");
  let wrong = false;
  const question = asks(text);
  const reword = (pattern: string, to: (...parts: string[]) => string, bare = false) => {
    text = text.replace(re(pattern), (...all) => {
      const [whole] = all as string[];
      const before = lead(all.at(-1), all.at(-2));
      if (doubted(before) || question || bare && requested(before) || /\b(?:lists?|shows?|declares?) $/i.test(before)) return whole!;
      if (!supported(whole!, about)) wrong = true;
      return to(...all.slice(0, -2) as string[]);
    });
  };
  const verb = (word: string) => /^(?:are|'re|contain|have|include|use)$/i.test(word) ? 'list' : 'lists';
  // Where and how food is made is not in the data at all.
  if (new RegExp(`\\b(?:${free} (?:kitchen|restaurant|place|facility|environment)|(?:made|cooked|prepared|fried) (?:without|with no) ${very}${listOf})\\b`, 'i').test(text)) wrong = true;
  text = text.replace(re(`\\bnon[- ](${allergen})\\b(?! veg)`), '$1-free');
  reword(`(?:\\b(ye|yeh|isme|wo|woh) |(\\S+) )${very}(${free}) (?:hai|hain)\\b`, (_, it, other, what) => `${it ? /^w/i.test(it) ? 'Usme' : 'Isme' : `${other} mein`} ${inWords(what!).replace(/ or /, ' ya ')} listed nahi hai`);
  reword(`\\bneither (?:of (?:them|these|those) |dish )?(contains?|has|have|includes?|uses?) ${very}(${listOf})`, (whole, _, what) => `${whole!.slice(0, 7)} lists ${inWords(what!)}`);
  reword(`(?<!\\b(?:to|i|i'll|we|will|please|should|must|and|or) )\\b(avoid|exclude|omit|skip)(s?) ${very}(${listOf})${alone}`, (_, __, s, what) => `list${s} no ${inWords(what!)}`, true);
  reword(`\\b(${listOf}) (is|are) not (?:used|included|present|added|in (?:it|this|them|these))\\b`, (_, what, is) => `${what} ${is} not listed`);
  reword(`\\b(${allergen}: ?(?:none|nil|no))\\b(?! (?:listed|declared))`, (_, none) => `${none} listed`);
  reword(`(\\ban? )${very}(${free}) (${noun})\\b`, (_, a, what, thing) => `${/^[aeiou]/i.test(thing!) ? 'an' : 'a'} ${thing} with no ${inWords(what!)} listed`, true);
  reword(`(,? and |, |\\b)${very}(${free}) (${noun})\\b`, (_, sep, what, things) => `${sep ? ' ' : ''}${things} with no ${inWords(what!)} listed`, true);
  reword(`( ?)(\\bis|\\bare|'s|'re) ${very}(${free}|free (?:of|from) ${very}${listOf})`, (_, __, is, what) => ` ${verb(is!)} no ${inWords(what!)}`);
  reword(`,? and ${very}(${free}|free (?:of|from) ${very}${listOf})`, (_, what) => ` with no ${inWords(what!)} listed`, true);
  reword(`\\b${very}(${free}|free (?:of|from) ${very}${listOf})`, (_, what) => `no ${inWords(what!)} listed`, true);
  reword(`\\b(contains?|has|have|includes?|uses?) ${very}(?:no|zero) ${unlisted}${very}(${listOf})${alone}`, (_, has, what) => `${verb(has!)} no ${inWords(what!)}`);
  reword(`\\b(does not|doesn't|do not|don't) (?:contain|have|include|use) ${very}(${listOf})${alone}`, (_, not, what) => `${not} list ${inWords(what!)}`);
  reword(`\\bwithout ${very}(${listOf})${alone}`, (_, what) => `with no ${inWords(what!)} listed`, true);
  reword(`\\b(no|zero) ${unlisted}${very}(${listOf})${alone}`, (_, no, what) => `${no} ${inWords(what!)} listed`, true);
  reword(`\\b(allergens?: ?(?:none|nil))\\b(?! (?:listed|declared))`, (_, none) => `${none} listed`);
  reword(`\\b(${listOf}) (?:(?:bilkul|koi|bhi) )*(nahin?)(?= (?:hai|hain|hota|hoti|milega|dala|daala)\\b)`, (_, what, no) => `${what} listed ${no}`);
  if (!question) for (const match of text.matchAll(re(`\\bbina (?:kisi )?${listOf}|\\b${listOf} (?:ke|k) bina\\b|\\b${listOf} se free\\b`))) if (!requested(lead(text, match.index))) wrong = true;
  for (const [, word] of text.matchAll(/\b([a-z]+)-free\b/gi)) if (!recorded(word!) && !/^allergens?$/i.test(word!) && !harmless.has(word!.toLowerCase())) wrong = true;
  const promised = promises.some(pattern => [...text.matchAll(pattern)].some(m =>
    !doubted(lead(text, m.index)) && !/^ ?(?:ki |hai ya )?(?:nahi|nahin)\b/i.test(text.slice(m.index + m[0].length))))
  // "Safe nahi hai" is a warning. "Koi khatra nahi hai" is a promise.
    || /\b(?:khatra|risk|dar|milawat|contamination|reaction|problem) (?:bilkul |bhi )?nahin?\b(?! (?:bata|keh|pata))/i.test(text) && /\bkoi\b|allerg|bilkul/i.test(text);
  if (/^\W*[A-Z]/.test(sentence)) text = text.replace(/^\W*[a-z]/, start => start.toUpperCase());
  return wrong || promised ? { promised } : { text: text.replace(/’/g, "'") === sentence.replace(/[‐‑‒–]/g, '-').replace(/’/g, "'") ? sentence : text };
}

/** Anything about allergens, ingredients, diet or health. Its meaning can hang on the words around it. */
export const delicate = (text: string) => re(`\\b${allergen}\\b`).test(text) ||
  /\b(?:allerg\w*|intoleran\w*|safe\w*|surakshit|health\w*|diet\w*|jain|veg\w*|vegan|nonveg|halal|kosher|lists?|listed|contain\w*|ingredient\w*|includ\w*|traces?|contamin\w*|risk\w*|worr\w*|suit\w*|fine|okay|avoid\w*|\w+-free|doctor|pregnan\w*|diabet\w*|medic\w*|react\w*|guarantee\w*|promise\w*)\b/i.test(text);

/** The user wants to know about traces or safety, which no answer from the menu can settle. */
export const asksSafety = (message: string) => /\b(?:safe\w*|surakshit|traces?|cross[- ]?conta\w*|contaminat\w*)\b/i.test(message);
