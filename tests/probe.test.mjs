import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config,propose} from '../server/genie/provider.mjs';
import {score,attempt} from '../scripts/probe.mjs';
const call=(name,args)=>({function:{name,arguments:args}});
const body=(...tool_calls)=>({choices:[{message:{tool_calls}}]});
const item=['test','synthetic','view_cart',{}];
const cfg={AI_PROVIDER:'gemini',GEMINI_API_KEY:'local-placeholder'};
test('only supported providers with configured credentials',()=>{
  assert.throws(()=>config('unknown',{}));assert.throws(()=>config('cloudflare',{}));assert.throws(()=>config('gemini',{}));
});
test('string or object tool arguments',()=>{
  for(const args of ['{}',{}])assert.equal(score(body(call('view_cart',args)),'view_cart',{}),'pass');
});
test('unrelated calls, extras and missing filters fail',()=>{
  for(const b of [body(),body(call('place_order',{})),body(call('view_cart',{}),call('view_cart',{})),body(call('view_cart','{')),body(call('view_cart',{a:1}))])assert.notEqual(score(b,'view_cart',{}),'pass');
  assert.equal(score(body(call('search_restaurants',{veg:true})),'search_restaurants',{veg:true,exclude_peanut:true}),'wrong_arguments');
});
test('rate limit is surfaced once without sensitive response',async()=>{
  let n=0;
  const r=await attempt(cfg,item,async()=>{n++;return new Response('sensitive',{status:429,headers:{'retry-after':'60'}})});
  assert.equal(n,1);assert.equal(r.status,'http_429');assert.equal(r.retry_after,'60');assert(!JSON.stringify(r).includes('sensitive'));
});
test('timeouts classified',async()=>assert.equal((await attempt(cfg,item,async()=>{throw new DOMException('','TimeoutError')})).status,'timeout'));
test('token counts missing are unknown',async()=>assert.equal((await attempt(cfg,item,async()=>Response.json(body(call('view_cart',{}))))).input,null));
const env={...cfg,AI_PROVIDER:'mistral',AI_FALLBACK:'gemini',MISTRAL_API_KEY:'simulated'};
const input={messages:[{role:'user',content:'show cart'}],tools:[call('view_cart',{})]};
const answer=()=>Response.json(body(call('view_cart','{}')));
test('same code selects four routes using only environment values',async()=>{
  for(const [provider,host] of Object.entries({gemini:'generativelanguage.googleapis.com',mistral:'api.mistral.ai',groq:'api.groq.com',cloudflare:'api.cloudflare.com'})){
    let observed;
    const result=await propose(input,{env:{...env,AI_PROVIDER:provider,CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'cf',GROQ_API_KEY:'groq'},send:async url=>{observed=new URL(url).hostname;return answer()}});
    assert.equal(observed,host);assert.equal(result.status,'ok');
  }
});
test('Mistral 429 switches to Gemini once on opt-in',async()=>{
 const attempts=[];
 const r=await propose(input,{env,allowFallback:true,send:async(url,opts)=>{
  attempts.push(opts.headers.Authorization);return attempts.length===1?new Response(null,{status:429}):answer();
 }});
 assert.deepEqual(attempts,['Bearer simulated','Bearer local-placeholder']);
 assert.equal(r.previous.status,'http_429');assert.equal(r.provider,'gemini');assert.deepEqual(r.proposal,{name:'view_cart',args:{}});
});
test('stops after two transient errors',async()=>{
 let n=0;
 const r=await propose(input,{env,allowFallback:true,send:async()=>{n++;return new Response(null,{status:503})}});
 assert.equal(n,2);assert.equal(r.status,'http_503');
});
test('no fallback on auth error or invalid tool or without opt-in',async()=>{
 for(const [allowFallback,status] of [[true,401],[true,200],[false,429]]){
  let n=0;
  const r=await propose(input,{env,allowFallback,send:async()=>{n++;return status===200?Response.json(body(call('place_order',{}))):new Response(null,{status})}});
  assert.equal(n,1);assert.equal(r.proposal,undefined);
 }
});
