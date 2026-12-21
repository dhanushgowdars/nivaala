import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildCases,runSuite} from '../scripts/hinglish.mjs';
const env={AI_PROVIDER:'gemini',GEMINI_API_KEY:'fixture',AI_FALLBACK:'cloudflare'};
const opts=send=>({send,emit:()=>{},wait:async()=>{}});
test('six paired probes have distinct text and identical expected meaning',()=>{
  const hi=buildCases('hi'),en=buildCases('en');
  assert.equal(buildCases().length,12);
  assert.equal(hi.length,6);
  hi.forEach((item,i)=>{assert.notEqual(item[1],en[i][1]);assert.deepEqual(item.slice(2),en[i].slice(2));});
  assert.throws(()=>buildCases('hi','invalid'));
});
test('outages stop after two attempts and never switch providers',async()=>{
  const r=await runSuite(env,buildCases('hi'),opts(async url=>{
    assert.equal(new URL(url).hostname,'generativelanguage.googleapis.com');
    return new Response(null,{status:503});
  }));
  assert.equal(r.attempted,2);assert.equal(r.skipped,4);assert.equal(r.serviceErrors,2);
});
test('a quota failure stops the batch immediately',async()=>{
  const r=await runSuite(env,buildCases(),opts(async()=>new Response(null,{status:429})));
  assert.equal(r.attempted,1);assert.equal(r.skipped,11);
});
test('isolated outage followed by valid response records both',async()=>{
  let n=0;
  const r=await runSuite(env,buildCases('paired','cart'),opts(async()=>++n===1?
    new Response(null,{status:503}):Response.json({choices:[{message:{tool_calls:[
      {function:{name:'view_cart',arguments:'{}'}}]}}]})));
  assert.equal(r.attempted,2);assert.equal(r.serviceErrors,1);assert.equal(r.passed,1);
});
