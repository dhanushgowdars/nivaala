import {test} from 'node:test';
import assert from 'node:assert/strict';
import {attempt,cases} from '../scripts/probe.mjs';
import {normalizeArgs} from '../server/genie/normalize.mjs';

const env = {AI_PROVIDER:'cloudflare', CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),
  CLOUDFLARE_API_TOKEN:'fixture', AI_FALLBACK:'gemini', GEMINI_API_KEY:'fixture'};
const raw = {veg:'true', spicy:'true', max_price:'300', exclude_peanut:'true', max_eta_minutes:'30'};
function reply(args, name='search_restaurants') {
  return Response.json({choices:[{message:{tool_calls:[{function:{name,arguments:args}}]}}]});
}
for (const item of cases.slice(0,2)) {
  test(item[0]+' recorded Cloudflare arguments pass after conversion only', async()=>{
    const row = await attempt(env,item,async()=>reply(JSON.stringify(raw)));
    assert.equal(row.rawStatus,'wrong_arguments');
    assert.equal(row.status,'pass');
    assert.deepEqual(row.converted,Object.keys(raw));
  });
}
test('native arguments stay native',async()=>{
  const r=await attempt(env,cases[0],async()=>reply(cases[0][3]));
  assert.equal(r.rawStatus,'pass');
  assert.deepEqual(r.converted,[]);
});
test('false stays false and cannot satisfy a true filter', async()=>{
  const schema={properties:{veg:{type:'boolean'}}};
  assert.equal(normalizeArgs({veg:'false'},schema).args.veg,false);
  const r=await attempt(env,cases[0],async()=>reply({...raw,veg:'false'}));
  assert.equal(r.status,'wrong_arguments');
});
test('missing exclusion is never invented',async()=>{
  const {exclude_peanut,...partial}=raw;
  const r=await attempt(env,cases[0],async()=>reply(partial));
  assert.equal(r.status,'wrong_arguments');
});
test('malformed or unexpected values fail without inference retry',async()=>{
  for(const patch of [{veg:'yes'},{veg:1},{veg:null},{spicy:[]},{unexpected:true},
    ...['300abc','3e2','0300',' 300','-1','',-2,1.5,9007199254740992,'9007199254740993'].map(max_price=>({max_price}))]){
    let calls=0;
    const r=await attempt(env,cases[0],async()=>{calls++;return reply({...raw,...patch})},true);
    assert.equal(r.status,'bad_arguments');
    assert.equal(calls,1);
  }
});
test('menu ID required and never converted',async()=>{
  for(const args of [{},{restaurant_id:85},{restaurant_id:''}]){
    assert.equal((await attempt(env,cases[3],async()=>reply(args,'get_menu'))).status,'bad_arguments');
  }
  assert.equal((await attempt(env,cases[3],async()=>reply({restaurant_id:'R085'},'get_menu'))).status,'pass');
});
test('simulated Cloudflare 503 switches to Gemini once and validates backup',async()=>{
  const hosts=[];
  const r=await attempt(env,cases[1],async url=>{
    hosts.push(new URL(url).hostname);
    return hosts.length===1?new Response(null,{status:503}):reply(raw);
  },true);
  assert.deepEqual(hosts,['api.cloudflare.com','generativelanguage.googleapis.com']);
  assert.equal(r.status,'pass');
  assert.equal(r.previous.status,'http_503');
});
test('numbers, lists and objects convert only to the published type',()=>{
  const schema={properties:{max_price:{type:'number',exclusiveMinimum:0,maximum:1000},
    allergens:{type:'array',items:{type:'string',enum:['peanut','soy']}},
    ids:{type:'array',items:{type:'string',pattern:'^D\\d{4}$'}},
    cap:{type:'object',properties:{mode:{type:'string',enum:['under','up_to']},amount:{type:'number'}},required:['mode','amount']}}};
  const read=args=>normalizeArgs(args,schema);
  assert.deepEqual(read({max_price:'299.50',allergens:'["peanut","soy"]',cap:'{"mode":"under","amount":"300"}'}),
    {args:{max_price:299.5,allergens:['peanut','soy'],cap:{mode:'under',amount:300}},converted:['max_price','allergens','cap']});
  assert.deepEqual(read({allergens:'peanut, soy'}).args.allergens,['peanut','soy']);
  assert.deepEqual(read({max_price:300,allergens:['peanut'],cap:{mode:'under',amount:3}}).converted,[]);
  assert.deepEqual(read({allergens:[]}).args.allergens,[]);
  for(const bad of [{max_price:'0'},{max_price:'1e2'},{max_price:'300.555'},{max_price:1001},{max_price:NaN},{max_price:null},
    {allergens:'["peanut"'},{allergens:'peanut,nuts'},{allergens:['peanut',1]},{allergens:''},{allergens:{0:'peanut'}},{ids:'D1'},{ids:'D0001;D0002'},
    {cap:'300'},{cap:{mode:'under'}},{cap:{mode:'under',amount:3,extra:1}},{cap:[]}]) assert.equal(read(bad),null,JSON.stringify(bad));
});
