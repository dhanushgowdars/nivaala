import {test} from 'node:test';
import assert from 'node:assert/strict';

import {timeline} from '../server/orders/service.ts';

test('accelerated milestones include exact boundaries and terminal cancellation',()=>{
  for(const [ms,status] of [[0,'PLACED'],[14999,'PLACED'],[15000,'ACCEPTED'],[34999,'ACCEPTED'],
    [35000,'PREPARING'],[60000,'OUT_FOR_DELIVERY'],[90000,'DELIVERED'],[900000,'DELIVERED']]){
    const state=timeline(new Date(0),new Date(ms),null);
    assert.equal(state.status,status);
    assert.equal(state.can_cancel,ms<35000);
    assert.deepEqual(state.history.map(x=>+x.at),[0,15000,35000,60000,90000].filter(x=>x<=ms));
  }
  assert.equal(timeline(new Date(0),new Date(90000),new Date(34999)).status,'CANCELLED');
  // The application's clock may be a little behind the database's. The order is placed all the same.
  assert.deepEqual([timeline(new Date(500),new Date(0),null).status,timeline(new Date(500),new Date(0),null).history.length],['PLACED',1]);
});
