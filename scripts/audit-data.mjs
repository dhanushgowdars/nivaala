import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
const dir=process.argv[2]??'data/twiggy_genie_v1';
const [restaurants,dishes,intents]=['restaurants','dishes','intents'].map(name=>JSON.parse(readFileSync(join(dir,name+'.json'),'utf8')));
const ids=rows=>new Set(rows.map(r=>r.id));
const rids=ids(restaurants),dids=ids(dishes);
assert.equal(restaurants.length,120);assert.equal(dishes.length,3000);assert.equal(intents.length,40);
assert.equal(ids(intents).size,40);
assert.equal(new Set(restaurants.map(r=>r.city)).size,6);
for(let n=1;n<=120;n++){
 const id='R'+String(n).padStart(3,'0');
 assert(rids.has(id));assert.equal(dishes.filter(d=>d.restaurant_id===id).length,25);
}
for(let n=1;n<=3000;n++)assert(dids.has('D'+String(n).padStart(4,'0')));
for(const d of dishes)assert(Array.isArray(d.allergens)&&Number.isInteger(d.price)&&d.price>0);
console.log({restaurants:rids.size,open:restaurants.filter(r=>r.is_open).length,dishes:dids.size,intents:intents.length,uniqueTexts:new Set(intents.map(i=>i.text)).size});
