'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID:key}=require('node:crypto');
const {createStore,CATALOG,BOXES}=require('../server/store');
const {createPostgresStore}=require('../server/postgres-store');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
const {marketOffer,DEFAULTS}=require('../server/store');
const season={...require('../server/season-control').fresh(),freeCosmetics:true};
test('Defaults stay bound and every current case reward is tradeable during free cosmetics',()=>{
 const ids=new Set(BOXES.flatMap(b=>b.rewards.map(x=>x.item_id)));
 for(const i of CATALOG){
  const offer=marketOffer(i,season);
  if(Object.values(DEFAULTS).includes(i.id)||i.type==='surround')assert.equal(offer.marketable,false,i.id);
  else if(ids.has(i.id)){
   assert.equal(offer.price,0);assert.equal(offer.marketable,true,i.id);
   assert.equal(marketOffer(i,{...season,hiddenItems:[i.id]}).marketable,false);
  }
 }
});
for(const pg of [false,true])test((pg?'PostgreSQL':'SQLite')+' free event reward, escrow, cancel, settlement and resale',async()=>{
 const s=pg?await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false}):createStore(':memory:');
  await require('./helpers/free-event.cjs')(s);
 try{
  const a='seller42',b='buyer42';
  for(const id of [a,b])await s.createUser({id,dev:true});
  for(const id of Object.values(DEFAULTS))await assert.rejects(async()=>s.marketCreate(a,id,120,key()));
  const drop=(await s.openBox(a,'set-lilac',key())).item;
  assert.equal(drop.price,0);
  await assert.rejects(async()=>s.marketCreate(b,drop.id,55,key()));
  await s.equip(a,drop.id,key());
  let x=await s.marketCreate(a,drop.id,123,key());
  assert(!(await s.user(a)).owned.includes(drop.id));
  assert.notEqual((await s.user(a)).equipped[drop.type],drop.id);
  await s.marketCancel(a,x.listing.id,key());
  assert((await s.user(a)).owned.includes(drop.id));
  x=await s.marketCreate(a,drop.id,123,key());
  assert.equal((await s.marketBrowse(true,{type:drop.type}))[0].item_id,drop.id);
  const k=key();await s.marketBuy(b,x.listing.id,k);await s.marketBuy(b,x.listing.id,k);
  assert.equal((await s.user(b)).balance,477);assert.equal((await s.user(a)).balance,723);
  await s.marketCreate(b,drop.id,210,key());
  await s.purchase(a,'paddle-volt',key());
  await s.marketCreate(a,'paddle-volt',80,key());
  await s.purchase(a,'paddle-volt',key());
  await assert.rejects(async()=>s.marketCreate(a,'paddle-volt',80,key()));
 }finally{await s.close()}
});
