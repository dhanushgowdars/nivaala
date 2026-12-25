import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {config,converse,propose,reachable} from '../server/genie/provider.mjs';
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
test('conversation steps return text, validated calls or errors without executing anything',async()=>{
  const tools=[{type:'function',function:{name:'view_cart',parameters:{type:'object',properties:{limit:{type:'integer'}}}}}];
  const ask=(message,options={})=>converse({messages:[{role:'user',content:'hi'}],tools},{env:cfg,
    send:async(url,o)=>{options.sent=JSON.parse(o.body);return Response.json({choices:[{message}],usage:{prompt_tokens:9,completion_tokens:2}})}});
  assert.deepEqual((({status,text,input,output})=>({status,text,input,output}))(await ask({content:' Hello '})),{status:'text',text:'Hello',input:9,output:2});
  assert.equal((await ask({content:null})).status,'empty');
  const signed={id:'g1',type:'function',function:{name:'view_cart',arguments:'{"limit":"2"}'},extra_content:{google:{thought_signature:'sig'}}};
  const step=await ask({role:'assistant',content:null,tool_calls:[signed,call('place_order',{}),call('view_cart','{'),call('view_cart',{limit:'x'})]});
  assert.equal(step.status,'calls');
  assert.deepEqual(step.calls.map(c=>[c.args,c.error]),[[{limit:2},undefined],[null,'unknown_tool'],[null,'bad_json'],[null,'bad_arguments']]);
  assert.deepEqual(step.calls[0].converted,['limit']);
  // Gemini requires its signature back unchanged in the same tool loop.
  assert.deepEqual(step.message.tool_calls[0],signed);
  assert.ok(step.message.tool_calls.every(c=>c.id&&typeof c.function.arguments==='string'));
  const written=await ask({content:'{"type":"function","name":"view_cart","parameters":{"limit":"2"}}'});
  assert.deepEqual([written.status,written.calls[0].args,written.calls[0].converted],['calls',{limit:2},['written_call','limit']]);
  assert.equal((await ask({content:'{"name":"place_order","parameters":{}}'})).calls[0].error,'unknown_tool');
  for(const text of ['Use {"name":"view_cart","parameters":{}}','{"name":"view_cart"}','{"name":"view_cart","parameters":{},"x":1}'])
    assert.equal((await ask({content:text})).status,'text');
  const down=await converse({messages:[],tools},{env:{...cfg,AI_FALLBACK:'mistral',MISTRAL_API_KEY:'x'},send:async()=>new Response(null,{status:503})});
  assert.equal(down.status,'http_503');assert.equal(down.provider,'gemini');
});

test('a host that cannot be reached is given up early, a slow answer is not',async()=>{
  const cfg={AI_PROVIDER:'groq',GROQ_API_KEY:'x'},input={messages:[],tools:[]};
  const hang=(_url,{signal})=>new Promise((_,fail)=>signal.addEventListener('abort',()=>fail(signal.reason)));
  const lost=await converse(input,{env:cfg,send:hang,dial:async()=>false,patience:20});
  assert.equal(lost.status,'connection_error');
  assert.ok(lost.ms<2000);
  let asked=0;
  const slow=async()=>{await new Promise(r=>setTimeout(r,120));return Response.json({choices:[{message:{content:'Here.'}}]});};
  assert.equal((await converse(input,{env:cfg,send:slow,dial:async()=>{asked++;return true;},patience:20})).text,'Here.');
  assert.equal(asked,1);
  assert.equal((await converse(input,{env:cfg,send:async()=>Response.json({choices:[{message:{content:'Now.'}}]}),dial:async()=>{asked++;return false;},patience:20})).text,'Now.');
  await new Promise(r=>setTimeout(r,60));
  assert.equal(asked,1,'a quick answer is never checked');
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const {port}=server.address();
  assert.equal(await reachable('http://127.0.0.1:'+port),true);
  server.close();
  await once(server,'close');
  assert.equal(await reachable('http://127.0.0.1:'+port),false);
});
