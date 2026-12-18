'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID:key}=require('node:crypto');
const {createStore,CATALOG,BOXES}=require('../server/store');
const {createPostgresStore}=require('../server/postgres-store');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
const R=require('../public/js/regalia');
test('The three sets use unique, case-only rewards and disclose the complete distribution',()=>{
 assert.equal(R.items.length,18);
 for(const box of BOXES.filter(b=>b.suite)){
  assert(box.free);assert.equal(box.price,0);
  assert.deepEqual(box.rewards.map(x=>Math.round(x.probability*100)),[34,26,19,15,5,1]);
  for(const reward of box.rewards){
   const item=CATALOG.filter(i=>i.id===reward.item_id);
   assert.equal(item.length,1);assert.equal(item[0].suite,box.suite);
   assert.equal(item[0].rarity==='Мифическая',reward.probability===.01);
  }
 }
});
for(const pg of [false,true])test((pg?'PostgreSQL':'SQLite')+' validates possession and restores mixed outfit and legacy preset intact',async()=>{
 const s=pg?await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false}):createStore(':memory:');
 try{
  const id='atelier';await s.createUser({id,dev:true});
  const u=await s.user(id);await s.saveOutfit(id,0,key());
  const gear={...u.equipped,...R.kit('lilac'),crest:'crest-onyx-3',edge:4};
  await assert.rejects(async()=>s.dress(id,gear,key()));
  await assert.rejects(async()=>s.purchase(id,gear.crest,key()));
  const r=await s.openBox(id,'set-lilac',key());
  assert.equal(r.spent,0);assert(r.user.owned.includes(r.item.id));
  await s.db.prepare('UPDATE users SET owned=? WHERE id=?').run(JSON.stringify([...u.owned,...R.items.map(i=>i.id)]),id);
  await assert.rejects(async()=>s.dress(id,{...gear,edge:16},key()));
  await assert.rejects(async()=>s.dress(id,{...gear,crest:gear.paddle},key()));
  assert.deepEqual((await s.user(id)).equipped,u.equipped);
  const k=key();await s.dress(id,gear,k);assert((await s.dress(id,gear,k)).duplicate_request);
  await s.saveOutfit(id,1,key());
  assert.deepEqual((await s.applyOutfit(id,0,key())).user.equipped,u.equipped);
  const restored=(await s.applyOutfit(id,1,key())).user;
  assert.deepEqual(restored.equipped,gear);
  assert.equal(restored.rating,u.rating);assert.equal(restored.balance,u.balance);
 }finally{await s.close()}
});
