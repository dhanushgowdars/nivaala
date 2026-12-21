// Synthetic single-turn tool selection. Never send profile data or execute tools.
import {attempt} from './probe.mjs';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

export const pairs = [
  ['allergy', 'Find vegetarian food without peanuts under Rs 245.',
    '245 rupaye se kam mein veg dikhao, moongfali mat daalna.',
    'search_restaurants',{veg:true,exclude_peanut:true,max_price:245}],
  ['eta','Show spicy food within 22 minutes.',
    '22 minute ke andar pahunchne wala teekha khana dikha do.',
    'search_restaurants',{spicy:true,max_eta_minutes:22}],
  ['cart','Do not place an order. Show me my cart only.',
    'Abhi order bilkul mat karna, bas cart dikha do.', 'view_cart',{}],
  ['menu','Show me the menu for R007.',
    'R007 ka menu dikha dena please.', 'get_menu',{restaurant_id:'R007'}],
  ['unclear','Make that one three. There is no earlier selection.',
    'Usko teen kar dena. Abhi tak koi item select nahi kiya hai.', 'clarify',{}],
  ['combined','Show spicy vegetarian food under Rs 375 without peanuts within 40 minutes.',
    'Veg aur teekha chahiye, 375 se kam, peanuts nahi, 40 minute ke andar.',
    'search_restaurants',{veg:true,spicy:true,max_price:375,exclude_peanut:true,max_eta_minutes:40}]
];
export function buildCases(mode='paired',only){
  if (!['hi','en','paired'].includes(mode)) throw Error('Use --mode hi, en or paired');
  const rows=pairs.filter(([key])=>!only || key===only);
  if(!rows.length) throw Error('Unknown case. Use allergy, eta, cart, menu, unclear or combined');
  return rows.flatMap(([id,en,hi,tool,args],i)=>{
    const langs=mode==='paired'?(i%2?['en','hi']:['hi','en']):[mode];
    return langs.map(lang=>[id+'-'+lang,lang==='hi'?hi:en,tool,args]);
  });
}
const outage=s=>/^(http_5|timeout|connection_error|invalid_response)/.test(s);
export async function runSuite(env,items,{send=fetch,wait=sleep,emit=console.log}={}){
  const rows=[];
  for(const item of items){
    if(rows.length) await wait(6500);
    const r=await attempt(env,item,send,false);
    rows.push(r);
    emit(JSON.stringify(r));
    if(r.status.startsWith('http_4') || (rows.length>=2 && rows.slice(-2).every(x=>outage(x.status)))) break;
  }
  const count=fn=>rows.filter(fn).length;
  return {provider:env.AI_PROVIDER,planned:items.length,attempted:rows.length,
    skipped:items.length-rows.length,rawPassed:count(r=>r.rawStatus==='pass'),
    passed:count(r=>r.status==='pass'),serviceErrors:count(r=>outage(r.status)||r.status.startsWith('http_'))};
}
async function main(){
  const {positionals,values}=parseArgs({allowPositionals:true,options:{
    mode:{type:'string'},only:{type:'string'},live:{type:'boolean'}}});
  const items=buildCases(values.mode,values.only);
  if(!values.live){console.table(items.map(([id,prompt])=>({id,prompt})));return;}
  if(positionals.length!==1 || !['gemini','cloudflare'].includes(positionals[0]))
    throw Error('Select gemini or cloudflare explicitly');
  const summary=await runSuite({...process.env,AI_PROVIDER:positionals[0],AI_FALLBACK:''},items);
  console.log(JSON.stringify(summary));
  if(summary.passed!==summary.planned) process.exitCode=1;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
