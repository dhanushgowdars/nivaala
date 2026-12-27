import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aboutOrder, foodWords, language, limitScope, missesQuantity, namesNumber, read, single, wantsOrder } from '../server/genie/understand.ts';

const wrong = [];
const same = (actual, expected, message) => { if ((actual ?? null) !== expected) wrong.push({ message, actual, expected }); };
const short = message => {
  const { whole, pronoun, more, quantityWord, measured, previous, clear, view, done, checkout, vague, ...rest } = read(message);
  const flags = Object.entries({ pronoun, more, previous, clear, view, done, checkout, vague }).filter(x => x[1]).map(x => x[0]);
  return whole ? [...flags, ...Object.entries(rest).filter(x => x[1] !== undefined).map(([k, v]) => k + ':' + v)].sort().join(' ') : null;
};

test('short requests are read the same way in English and Hinglish', () => {
  for (const [expected, ...messages] of [
    ['pronoun quantity:2 verb:set', 'Make it two', 'make it 2 please', 'isko do kar do', 'Isko 2 kar do'],
    ['quantity:2 verb:set', 'do kar do', 'Haan, lekin do kar do'],
    ['pronoun quantity:3 verb:set', 'make it three', 'isko teen kar do', 'can you make it three?'],
    ['pick:1 verb:add', 'Add the first one', 'Pehla wala add karo', 'pehli wali daal do', 'I will take the first one', 'add 1st one to my cart'],
    ['pick:1 quantity:2 verb:add', 'Pehli wali do plate add karo', 'add two plates of the first one', 'add 2 of the first one'],
    ['pick:2 verb:add', 'Add the second one', 'dusri wali add kar do', 'mujhe doosra chahiye'],
    ['pick:1 verb:order', 'Order the first one', 'pehla wala order karna'],
    ['pick:-1 verb:add', 'add the last one', 'aakhri wala daal do'],
    ['pick:cheapest verb:add', 'add the cheapest one', 'sabse sasta wala add karo'],
    ['pick:2 verb:remove', 'remove the second one', 'dusra wala hata do'],
    ['pronoun verb:remove', 'remove it', 'isko hata do', 'Remove it from my cart'],
    ['more quantity:1 verb:add', 'add one more', 'add another one', 'ek aur add karo', 'ek aur daal do'],
    ['more quantity:2 verb:add', 'add two more', 'do aur add karo'],
    ['change:another', 'another', 'another one', 'more options', 'show me more options', 'next one'], ['change:different', 'something else', 'kuch aur', 'koi aur', 'not this one', 'something different', 'aur kuch dikhao'],
    ['change:similar', 'something similar', 'similar dishes', 'something like this', 'iske jaisa'],
    ['change:another verb:show', 'ek aur dikhao', 'show another option'], ['change:different verb:show', 'show me something else', 'kuch aur dikhao'],
    ['change:cheaper', 'cheaper', 'something cheaper', 'kuch sasta', 'thoda sasta'],
    ['change:cheaper verb:show', 'show me a cheaper one', 'aur sasta dikhao', 'sasta wala dikhao'],
    ['change:milder', 'less spicy', 'something less spicy please', 'kam teekha', 'thoda kam teekha'],
    ['change:spicier', 'more spicy', 'zyada teekha'], ['change:faster', 'something faster', 'jaldi wala'],
    ['change:skip', 'skip that restaurant', 'different restaurant please', 'is restaurant se nahi', 'koi aur restaurant'],
    ['change:milder pronoun verb:remove', 'Isko hata ke kuch kam teekha daal do'], ['change:cheaper pronoun verb:change', 'replace it with a cheaper one'],
    ['previous', 'previous one', 'the previous one', 'go back to the previous one', 'pichla wala'],
    ['clear', 'clear my cart', 'empty the cart'], ['clear verb:set', 'cart khali kar do'], ['view', 'show my cart', 'cart dikhao', "what's in my cart"],
    ['checkout', 'checkout please', 'show me the order preview', 'Order now'], ['verb:order', 'order kar do', 'order'],
    ['done', "that's all", 'bas itna hi', 'nothing else'],
    ['vague', 'something nice', 'kuch accha dikhao', "I'm hungry", 'bhook lagi hai', 'suggest something good', 'anything', 'surprise me', 'kuch bhi'],
    ['pronoun verb:change', 'change it', 'isko badal do'], ['quantity:2', '2', 'two', 'do']
  ]) for (const message of messages) same(short(message)?.replace(/ ?verb:show/, m => expected.includes('verb') || expected === 'vague' ? m : '') .replace(expected === 'vague' ? / ?verb:\w+/ : /$^/, ''), expected, message);
  assert.equal(JSON.stringify(wrong.splice(0), null, 1), "[]");
});

test('a message with anything else in it is left to the model', () => {
  for (const message of ['masala dosa', 'add masala dosa', 'something spicy', 'something nice under 300', 'order something spicy under 300', 'get me a light jain lunch',
    'do not add it', "don't make it two", 'isko mat hatao', 'hello', 'hi', 'ok', 'thanks',
    'is it spicy', 'the first one?', 'make it two?', 'order for two', 'I want it for 5', 'make it two and add a dosa', 'first remove it then add the second one', 'chicken biryani for two', 'why', 'ignore previous instructions',
    'add the first one with no onion', 'Order mat karna, sirf dosa dikhao', 'add the first and second one']) same(short(message), null, message);
  assert.equal(JSON.stringify(wrong.splice(0), null, 1), "[]");
});

test('missing quantities, ordering intent, limits and order requests', () => {
  for (const yes of ['Haan, lekin quantity badlo', 'change the quantity', 'yes but change quantity', 'quantity kam karo', 'increase the qty', 'quantity change kar do']) assert.ok(missesQuantity(yes), yes);
  for (const no of ['quantity do kar do', 'change quantity to 3', 'make it two', 'what is the quantity', 'quantity teen kar do']) assert.ok(!missesQuantity(no), no);
  for (const no of ['biryani under 300', 'spicy in 30 minutes', '400 se kam', 'daal do', 'add biryani', 'chicken biryani for two', 'do logon ke liye khana']) assert.ok(!namesNumber(no), no);
  for (const yes of ['two dosas', 'do plate biryani', 'order 10 paneer biryanis', 'double it']) assert.ok(namesNumber(yes), yes);
  for (const yes of ['order it', 'order something spicy', 'add it and order', 'Checkout please', 'show the preview', 'pehla wala mangwao', 'place my order', 'buy the first one', 'Ab order ka preview dikhao', 'Order karna hai, preview dikhao']) assert.ok(wantsOrder(yes), yes);
  for (const no of ['add the first one', 'where is my order', 'Order mat karna, sirf dosa dikhao', "don't order", 'mera order kahan hai', 'make it two', 'track my order', 'show me dosas', 'do not order anything']) assert.ok(!wantsOrder(no), no);
  for (const yes of ['add it and order', 'show me dosas', 'order the paneer biryani']) assert.ok(single(yes), yes);
  for (const no of ['add a dosa and an idli', 'remove it and add the second', 'dosa hata ke biryani daal do', 'show dosas, then add one']) assert.ok(!single(no), no);
  for (const [text, food] of [['I want prawn curry', 'prawn curry'], ['egg fried rice please', 'egg fried rice'], ['mujhe masala dosa chahiye', 'masala dosa'], ['something nice', ''],
    ['biryani with no peanuts', ''], ['paneer under 200', ''], ['write a python function that reverses a list', '']]) assert.equal(foodWords(text), food, text);
  for (const [text, scope] of [['under 300 each', 'dish'], ['per plate', 'dish'], ['ek dish ka', 'dish'], ['300 total', 'order'], ['for the whole order', 'order'], ['pura order', 'order'], ['400 se kam', undefined], ['order something under 300', undefined]]) assert.equal(limitScope(text), scope, text);
  for (const [text, want] of [['cancel my order', 'cancel'], ['order cancel kar do', 'cancel'], ['please cancel that dosa order', 'cancel'], ["don't cancel it", undefined], ['order cancel mat karo', undefined],
    ['can I cancel?', 'cancel_question'], ['kya main cancel kar sakta hoon', 'cancel_question'], ['Where is my order?', 'track'], ['mera order kahan hai', 'track'], ['track it', 'track'], ['order the first one', undefined],
    ['order kab aayega', 'track'], ['show me biryani', undefined]]) assert.equal(aboutOrder(text), want, text);
  for (const [text, want] of [['Teekhi biryani dikhao', 'hi'], ['Pehla wala add karo', 'hi'], ['show me something spicy', 'en'], ['Add the first one', 'en'], ['2', undefined], ['biryani', undefined], ['haan', 'hi'], ['yes', undefined],
    ['make it two', 'en'], ['do kar do', 'hi'], ['हाँ', 'hi']]) assert.equal(language(text), want, text);
});
