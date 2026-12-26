import assert from 'node:assert/strict';
import {sql} from 'drizzle-orm';
// Run serially with cart fixtures because these checks inject database faults.
export async function checkoutTests(t,db,request,base){
  const query=async statement=>(await db.execute(sql.raw(statement))).rows;
  const count=async()=>Number((await query('select count(*) from orders'))[0].count);
  const add={dish_id:'D8000'}, clear={operation:'clear'};
  const profile={city:'Pune',budget:4000,diet:'veg',allergens:[]};
  async function client(browser=false){
    let h;
    if(browser){
      const response=await fetch(base+'/api/auth/signup',{method:'POST',
        headers:{'content-type':'application/json','X-Nivaala':'1'},
        body:JSON.stringify({email:crypto.randomUUID()+'@example.org',password:crypto.randomUUID(),
          profile:{...profile,address:'Private',latitude:18,longitude:73}})});
      assert.equal(response.status,201);
      h={cookie:response.headers.get('set-cookie').split(';')[0],'X-Nivaala':'1'};
    }else{
      const {token}=await request({},profile,'eval/token');
      h={authorization:'Bearer '+token};
    }
    const call=(path,body,status)=>request(h,body,path,status);
    return {call,h,edit:body=>call('cart/items',body),cart:async()=>(await call('cart')).cart,
      preview:(status)=>call('orders/preview',{},status),
      place:({confirmation_id},status)=>call('orders',{confirmation_id},status)};
  }
  const a=await client(),b=await client(),web=await client(true),other=await client(true);
  const id=crypto.randomUUID();
  await t.test('strict inputs, isolation and browser protection',async()=>{
    for(const [path,body] of [['orders/preview',{}],['orders',{}],['orders/'+id],['orders/'+id+'/cancel',{}]]){
      await request({},body,path,401);
      await request({authorization:'Bearer bad'},body,path,401);
      if(body) await request({cookie:web.h.cookie},body,path,403);
    }
    await a.preview(409);
    await a.call('orders',{},400);
    await a.place({confirmation_id:'0'.repeat(64)},409);
    for(const key of ['status','price','approved','force','skip_confirmation','user_id','override_budget']){
      await a.call('orders',{confirmation_id:'0'.repeat(64),[key]:true},400);
      await a.call('orders/preview',{[key]:1},400);
      await a.call('orders/'+id+'/cancel',{[key]:1},400);
    }
  });
  await t.test('browser preview, profile restore, expiry and stale cart',async()=>{
    const n=await count();
    await web.edit(add);
    await web.edit({dish_id:'D8001',quantity:2});
    const before=await web.cart(),p=await web.preview();
    assert.equal(p.preview.total,300);
    assert.equal(p.preview.items[1].quantity,2);
    assert.equal(p.preview.eta.minutes,5+p.preview.eta.travel_minutes);
    assert.equal(p.preview.destination.source,'profile');
    assert.equal(p.preview.profile_revision,1);
    assert.equal(p.preview.version,before.version);
    assert.ok(Math.abs(Date.parse(p.expires_at)-Date.now()-300000)<5000);
    assert.deepEqual(await web.cart(),before);
    await other.place(p,409);
    for(const change of [{diet:'jain'},{budget:10},{address:'New'}]){
      const current=await web.preview();
      await web.call('profile',change);
      if(!change.address) await web.preview(409);
      await web.call('profile',{diet:'veg',budget:4000,address:'Private'});
      assert.equal((await web.place(current,409)).code,'changed_profile');
    }
    await web.edit(clear);
    await a.edit(add);
    const first=await a.preview(),second=await a.preview();
    await a.place(first,409);
    await a.edit(add);
    await a.edit({...add,operation:'set',quantity:1});
    await a.place(second,409);
    const old=await a.preview();
    await a.edit({...add,operation:'swap',replacement_dish_id:'D8001'});
    await a.place(old,409);
    const last=await a.preview();
    await a.edit(clear);
    await a.place(last,409);
    assert.equal(await count(),n);
  });
  const expire=()=>query("update approvals set created=now()-interval '6 minutes',expires=now()-interval '1 minute'");
  await t.test('catalogue drift and rollback at header, line and clear',async()=>{
    const n=await count();
    await a.edit({...add,cap:{mode:'up_to',amount:150}});
    const before=await a.cart();
    const expired=await a.preview();
    await expire();
    assert.equal((await a.place(expired,409)).code,'expired_confirmation');
    for(const [table,change,restore] of [["restaurants","is_open=false","is_open=true"],
      ["dishes","price_paise=9900","price_paise=10000"],["dishes","veg_type='egg'","veg_type='veg'"]]){
      const p=await a.preview();
      const update=value=>query("update "+table+" set "+value+" where id='"+(table==='dishes'?'D8000':'R800')+"'");
      try{await update(change);await a.place(p,409)}finally{await update(restore)}
    }
    const p=await a.preview();
    for(const [table,condition] of [['orders','false'],['order_items','false'],['carts','cap_paise is not null']]){
      await query('alter table '+table+' add constraint fault check ('+condition+') not valid');
      try{await a.place(p,500)}finally{await query('alter table '+table+' drop constraint fault')}
      assert.deepEqual(await a.cart(),before);
      assert.equal(await count(),n);
    }
    const {order}=await a.place(p);
    assert.equal(order.status,'PLACED');
    assert.equal((await a.cart()).budget,4000);
    assert.equal((await a.cart()).version,before.version+1);
    const path='orders/'+order.order_id;
    await b.call(path,undefined,404);
    await b.call(path+'/cancel',{},404);
    await query("update dishes set name='New',price_paise=9000 where id='D8000'");
    try{assert.deepEqual((await a.call(path)).order.items,before.items)}
    finally{await query("update dishes set name='Dish',price_paise=10000 where id='D8000'")}
    const races=await Promise.all([a.call(path),a.call(path+'/cancel',{}),a.call(path+'/cancel',{})]);
    assert.deepEqual(races[1],races[2]);
    assert.equal((await a.call(path)).order.status,'CANCELLED');
    assert.equal((await a.cart()).total,0);
  });
  for(const price of [199900,200000,200001,200100]){
    await t.test('concurrent approvals and recovery '+price,async()=>{
      const n=await count();
      await query("update dishes set price_paise="+price+" where id='D8010'");
      await a.edit({dish_id:'D8010'});
      let p=await a.preview();
      assert.equal(p.preview.destination.source,'city_reference');
      assert.equal(p.preview.additional_approval_required,price>200000);
      if(price>200000){
        const first=await Promise.all([a.place(p,null),a.place(p,null)]);
        const next=first.find(x=>x.stage===2);
        assert.equal(first.filter(x=>x.stage===2).length,1);
        assert.ok(next.confirmation_id!==p.confirmation_id);
        await a.place(p,409);
        await b.place(next,409);
        await expire();
        await a.place(next,409);
        const changed=await a.place(await a.preview());
        await a.edit(clear);
        await a.place(changed,409);
        await a.edit({dish_id:'D8010'});
        p=await a.place(await a.preview());
        assert.equal(await count(),n);
      }
      const results=await Promise.all([a.place(p),a.place(p)]);
      const recovered=await a.place(p);
      assert.ok(recovered.replayed);
      const order=recovered.order;
      assert.ok(results.every(x=>x.order.order_id===order.order_id));
      assert.equal(order.total,price/100);
      assert.equal(await count(),n+1);
      const seconds=({199900:16,200000:35,200001:60,200100:100})[price];
      await query("update orders set placed=now()-interval '"+seconds+" seconds' where id='"+order.order_id+"'");
      const path='orders/'+order.order_id;
      const [x,y]=await Promise.all([a.call(path),a.call(path)]);
      assert.deepEqual(x,y);
      assert.equal(x.order.status,({16:'ACCEPTED',35:'PREPARING',60:'OUT_FOR_DELIVERY',100:'DELIVERED'})[seconds]);
      await a.call(path+'/cancel',{},seconds<35?200:409);
    });
  }
  await t.test('second approval respects allergy, budget and profile revision',async()=>{
    const n=await count();
    await web.edit({dish_id:'D8012'});
    for(const change of [{budget:2000},{allergens:['peanut']}]){
      const next=await web.place(await web.preview());
      await web.call('profile',change);
      if(change.allergens) await query("update dishes set allergens='{peanut}' where id='D8012'");
      try{
        await web.place(next,409);
        await web.preview(409);
      }finally{
        await query("update dishes set allergens='{}' where id='D8012'");
      }
      await web.call('profile',{budget:4000,allergens:[]});
      await web.place(next,409);
    }
    assert.equal(await count(),n);
    const placed=await web.place(await web.place(await web.preview()));
    await web.call('profile',{city:'Delhi'});
    const path='orders/'+placed.order.order_id;
    assert.equal((await web.call(path)).order.destination.city,'Pune');
    await web.call('profile',{city:'Pune'});
    await other.call(path,undefined,404);
    const {createDatabase}=await import('../dist/db/client.js');
    const {orderService}=await import('../dist/orders/service.js');
    const fresh=createDatabase(process.env.TEST_DATABASE_URL);
    try{
      const [saved]=await query("select user_id from orders where id='"+placed.order.order_id+"'");
      assert.deepEqual(JSON.parse(JSON.stringify(await orderService(fresh.db,saved.user_id)
        .track_order(placed.order.order_id))),placed);
    }finally{await fresh.close()}
  });
  await t.test('competing previews and edits serialize against placement',async()=>{
    // A move earlier in this file left no street, and an order from the site needs one.
    await web.call('profile',{city:'Pune',address:'Private'});
    for(const edit of [add,clear,{diet:'jain'}]){
      await web.edit(clear);
      await web.edit(add);
      const n=await count();
      const previews=await Promise.all([web.preview(),web.preview()]);
      const results=await Promise.all([...previews.map(p=>web.place(p,null)),
        edit.diet?web.call('profile',edit):web.edit(edit)]);
      const successes=results.filter(x=>x.order);
      assert.ok(successes.length<=1);
      assert.equal(await count(),n+successes.length);
      if(successes.length) assert.equal(successes[0].order.total,100);
    }
  });
}
