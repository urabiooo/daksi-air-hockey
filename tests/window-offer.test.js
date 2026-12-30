'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID:key}=require('node:crypto');
const {createStore,CATALOG,BOXES}=require('../server/store');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
const {createPostgresStore}=require('../server/postgres-store');
const Club=require('../server/club-economy'),Season=require('../server/season-control');
const {offer}=require('../server/window-offer');
test('a featured item is visible, affordable relative to its shop value and never a league trophy',()=>{
 const live=Season.fresh();
 for(const b of BOXES){
  const box=Season.boxOffer(b,live);
  for(let n=0;n<20;n++){
   const o=offer(box,live,CATALOG,n*86400000);
   if(box.earnedOnly){assert.equal(o,null);continue}
   assert(!!o,b.id);
   const i=CATALOG.find(i=>i.id===o.item_id);
   assert(!i.leagueOnly&&i.rarity!=='Мифическая'&&box.rewards.some(r=>r.item_id===i.id));
   assert.equal(o.price,Math.round(Club.value(i)*.8));
   assert.equal(offer(box,{...live,freeCosmetics:true},CATALOG),null);
  }
 }
});
for(const engine of ['sqlite','postgres'])test(engine+' featured sale charges exactly once, keeps daily choice and rejects stale price',async()=>{
 const s=engine==='sqlite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
 try{
 const id='featured_user',live=Season.fresh();
 await s.createUser({id});
 const deal=BOXES.map(b=>({id:b.id,o:offer(Season.boxOffer(b,live),live,CATALOG)})).find(d=>d.o?.price<=600);
 const {id:box,o}=deal;
 for(const changed of [{day:'1999-01-01'},{item_id:'trail-clean'},{price:1}]){
  await assert.rejects(async()=>s.buyShowcase(id,box,key(),{...o,...changed}),e=>e.code==='price_changed');
 }
 await assert.rejects(async()=>s.buyShowcase(id,'elite',key(),o),e=>e.code==='price_changed');
 assert.equal((await s.user(id)).balance,600);
 const keys=[key(),key()];
 const results=await Promise.allSettled(keys.map(async k=>s.buyShowcase(id,box,k,o)));
 const won=results.findIndex(x=>x.status==='fulfilled');
 assert(won>=0);assert.equal(results[1-won].reason.code,'offer_used');
 const receipt=results[won].value;
 assert.equal(receipt.probability,1);assert.equal(receipt.spent,o.price);assert.equal(receipt.item.id,o.item_id);
 assert.equal((await s.buyShowcase(id,box,keys[won],o)).id,receipt.id);
 assert.equal((await s.user(id)).balance,600-o.price);
 assert.equal((await s.openBox(id,box,key())).currency,'daily');
 assert.equal((await s.boxHistory(id)).length,2);
 }finally{await s.close()}
});
