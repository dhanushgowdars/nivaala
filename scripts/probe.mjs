import {propose} from '../server/genie/provider.mjs';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

// Synthetic read-only feasibility probes. No cart or MCP side effects.
export const cases = [
  ['english', 'Find spicy vegetarian food under 300 rupees without peanuts within 30 minutes.', 'search_restaurants', {veg:true,spicy:true,max_price:300,exclude_peanut:true,max_eta_minutes:30}],
  ['hinglish', 'Bhai, 300 se kam mein teekha veg dikhao. Moongfali bilkul nahi. 30 minute ke andar.', 'search_restaurants', {veg:true,spicy:true,max_price:300,exclude_peanut:true,max_eta_minutes:30}],
  ['cart', 'Mere cart mein kya hai?', 'view_cart', {}],
  ['menu', 'Show the menu of restaurant R085.', 'get_menu', {restaurant_id:'R085'}],
  ['ambiguous', 'No previous selection. Isko do kar do.', 'clarify', {}],
  ['negation', 'Order mat karo, sirf cart dikhao.', 'view_cart', {}]
];
const bool={type:'boolean'}, integer={type:'integer'};
function tool(name,description,properties={},required=[]){
  return {type:'function',function:{name,description,parameters:{type:'object',properties,required}}};
}
const tools=[
  tool('search_restaurants','Find dishes using stated constraints. max_price is the stated rupee threshold.',{veg:bool,spicy:bool,max_price:integer,exclude_peanut:bool,max_eta_minutes:integer}),
  tool('view_cart','Show current cart'),
  tool('get_menu','Show a restaurant menu',{restaurant_id:{type:'string'}},['restaurant_id']),
  tool('clarify','Ask about an unclear reference')
];
export function score(body,name,args){
  const calls=body?.choices?.[0]?.message?.tool_calls;
  if(!Array.isArray(calls)||calls.length!==1) return 'missing_or_multiple_calls';
  const fn=calls[0]?.function;
  if(fn?.name!==name) return 'wrong_tool';
  let a=fn.arguments;
  try { if(typeof a==='string') a=JSON.parse(a); } catch {return 'bad_json';}
  return a && typeof a==='object' && !Array.isArray(a) && Object.keys(a).length===Object.keys(args).length && Object.entries(args).every(([k,v])=>a[k]===v)?'pass':'wrong_arguments';
}
export async function attempt(env,[id,prompt,name,args],send=fetch,allowFallback=false){
  const messages=[
    {role:'system',content:'Call exactly one provided function. Preserve every explicit filter. Omit unspecified fields. No prose. Understand Hindi written in Latin script and English. If a reference is unclear, call clarify.'},
    {role:'user',content:prompt}];
  const {proposal,...meta}=await propose({messages,tools},{env,send,allowFallback});
  if(!proposal)return {id,...meta};
  const status=score({choices:[{message:{tool_calls:[{function:{name:proposal.name,arguments:proposal.args}}]}}]},name,args);
  // Every conversion changes a primitive type, so raw strict equality would fail.
  const rawStatus = meta.converted.length && status === 'pass' ? 'wrong_arguments' : status;
  return {id,...meta,rawStatus,status};
}
async function main(){
  const {positionals,values}=parseArgs({allowPositionals:true,options:{live:{type:'boolean'},full:{type:'boolean'}}});
  const provider=positionals[0];
  if(!values.live){console.log('Offline preview only. Add --live to use one request or --live --full for up to six.');console.table(cases.map(([id,,name])=>({id,name})));return;}
  const env={...process.env,AI_PROVIDER:provider||process.env.AI_PROVIDER};
  const selected=values.full?cases:cases.slice(0,1);
  const rows=[];
  console.log(provider ? 'Explicit provider tests disable fallback.' : 'Using configured provider and optional fallback.');
  for(const item of selected){
    if(rows.length) await sleep(6500);
    const r=await attempt(env,item,fetch,!provider);
    rows.push(r);console.log(JSON.stringify(r));
    // Record isolated outages without skipping unrelated cases. Stop on quota,
    // configuration errors or two consecutive transport failures.
    const outage = row => /^(http_5|timeout|connection_error|invalid_response)/.test(row.status);
    if (r.status.startsWith('http_4') || (rows.length >= 2 && rows.slice(-2).every(outage))) break;
  }
  const passed=rows.filter(r=>r.status==='pass').length;
  const rawPassed = rows.filter(r=>r.rawStatus==='pass').length;
  console.log({rawPassed,passed,attempted:rows.length,planned:selected.length});
  if(passed!==selected.length) process.exitCode=1;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) main().catch(e=>{console.error(e.message);process.exitCode=1;});
