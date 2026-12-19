'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID:key}=require('node:crypto');
const {createStore,CATALOG,BOXES}=require('../server/store');
const {createPostgresStore}=require('../server/postgres-store');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
const R=require('../public/js/regalia');
const design={body:'#Ff33bc',accent:'#00a19e',material:'chrome',mark:'wing',turn:359,size:112};
test('Custom mallet checks values and only returns known fields',()=>{
 assert.deepEqual(R.validate({...design,extra:true}),design);
 for(const d of [{body:'blue'},{accent:null},{turn:360},{turn:1.5},{mark:'admin'},{material:'other'},{size:49},{size:113}])assert.equal(R.validate({...design,...d}),null);
});
for(const pg of [false,true])test((pg?'PostgreSQL':'SQLite')+' restores paint and legacy kits and rejects invalid changes atomically',async()=>{
 const s=pg?await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false}):createStore(':memory:');
 try{
  const id='paint';await s.createUser({id,dev:true});
  const u=await s.user(id);await s.saveOutfit(id,0,key());
  const gear={...u.equipped,design};
  await s.dress(id,gear,key());await s.saveOutfit(id,1,key());
  await assert.rejects(async()=>s.dress(id,{...gear,design:{...design,size:999}},key()));
  await assert.rejects(async()=>s.dress(id,{...gear,crest:'crest-onyx-3'},key()));
  assert.deepEqual((await s.user(id)).equipped,gear);
  assert.deepEqual((await s.applyOutfit(id,0,key())).user.equipped,u.equipped);
  const restored=(await s.applyOutfit(id,1,key())).user;
  assert.deepEqual(restored.equipped,gear);
  assert.equal(restored.rating,u.rating);assert.equal(restored.balance,u.balance);
 }finally{await s.close()}
});
