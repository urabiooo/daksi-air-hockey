'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID:key}=require('node:crypto');
const {createStore,CATALOG,BOXES}=require('../server/store');
const {createPostgresStore}=require('../server/postgres-store');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
const F=require('../public/js/flair');
test('Four collections award all three independent slots at the best-ever rating',()=>{
 for(const [i,set] of F.sets.entries()){
  assert.equal(set.rp,[0,24,72,200][i]);
  for(const key of F.slots){
   assert(F.validate({rating:set.rp},{[key]:set.id}));
   assert(F.validate({rating:0,stats:{peakRating:set.rp}},{[key]:set.id}));
   if(i)assert.equal(F.validate({rating:set.rp-1},{[key]:set.id}),null);
  }
 }
 const mix={armor:'void',goal:'fox',emote:'sun'};
 assert.deepEqual(F.validate({rating:200},mix),mix);
 for(const bad of [[],null,'sun',{admin:'sun'},{armor:'toString'},{goal:['volt']},{emote:'badge-volt'}])
  assert.equal(F.validate({rating:900},bad),null);
});
for(const pg of [false,true])test((pg?'PostgreSQL':'SQLite')+' armory locks, legacy outfits, and independent styles',async()=>{
 const s=pg?await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false}):createStore(':memory:');
 try{
  const id='armory',u=await s.createUser({id,dev:true}),flair={armor:'volt',goal:'volt',emote:'volt'};
  const gear={...u.equipped,flair};
  await s.saveOutfit(id,0,key());await s.dress(id,gear,key());await s.saveOutfit(id,1,key());
  await assert.rejects(async()=>s.dress(id,{...gear,flair:{...flair,armor:'void'},rating:200},key()));
  assert.deepEqual((await s.user(id)).equipped,gear);
  assert.deepEqual((await s.applyOutfit(id,0,key())).user.equipped,u.equipped);
  assert.deepEqual((await s.applyOutfit(id,1,key())).user.equipped,gear);
  assert.deepEqual((await s.dress(id,u.equipped,key())).user.equipped,gear);
  const final=(await s.dress(id,{...gear,flair:{}},key())).user;
  assert.deepEqual(final.equipped,u.equipped);assert.equal(final.balance,u.balance);assert.equal(final.rating,u.rating);
 }finally{await s.close()}
});
