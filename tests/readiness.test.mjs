import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { readiness } from '../server/routes/ready.ts';
import { createDatabase } from '../server/db/client.ts';

test('absent URL leaves liveness independent and invalid URLs are redacted',()=>{
  assert.equal(createDatabase(undefined),undefined);
  assert.throws(()=>createDatabase('https://private.invalid'),{message:'Invalid DATABASE_URL'});
});
for(const [name,check,status] of [
  ['missing',undefined,503],
  ['query failed',async()=>{throw Error('secret fixture')},503],
  ['unexpected result',async()=>false,503],
  ['connected',async()=>true,200]
]){
  test('readiness when '+name, async t=>{
    const server=express().get('/ready',readiness(check)).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>new Promise(resolve=>server.close(resolve)));
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/ready');
    assert.equal(res.status,status);
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.deepEqual(await res.json(),{status:status===200?'ready':'unavailable'});
  });
}
