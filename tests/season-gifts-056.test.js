'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Gifts=require('../server/season-gifts'),Pass=require('../server/season-pass');
const {createStore}=require('../server/store'),{createPostgresStore}=require('../server/postgres-store');
const {PGlite}=require('@electric-sql/pglite'),{poolFor}=require('./helpers/pglite');
const at=Pass.START+6*86400000;
test('calendar gifts: UTC day, no claiming future, no premium without payment, no XP regressions',()=>{
 const stats={seasonPass:{id:Pass.ID,claimed:[1],bonusXP:20,taskClaims:[]}};
 assert.equal(Gifts.status(stats,at).day,7);
 assert.equal(Gifts.status(stats,at).days.length,28);
 assert.equal(Gifts.claim(stats,8,'free',at),null);
 assert.equal(Gifts.claim(stats,1,'premium',at),null);
 assert(Gifts.claim(stats,1,'free',at));
 assert.equal(Gifts.claim(stats,1,'free',at),null);
 assert.equal(Gifts.claim(stats,1,'free',Pass.CLAIM_END+1),null);
 Gifts.activate(stats,Pass.ID);
 assert(Gifts.claim(stats,7,'premium',at));
 assert.equal(stats.fragments,18);
 assert.deepEqual(stats.seasonPass.claimed,[1]);
});
for(const [name,create] of [['SQLite',()=>createStore(':memory:')],['Postgres',()=>createPostgresStore({pool:poolFor(new PGlite()),exclusive:false})]])test(name+' daily rewards and server payment settlement persist safely',async()=>{
 const s=await create();try{
  const id='gift56-user';await s.createUser({id,telegramId:'5550156',dev:false,name:'QA'});
  const initial=(await s.user(id)).balance;
  const r=await s.claimSeasonGift(id,1,'free','gift56-free-once-1',at);
  assert.equal((await s.user(id)).balance,initial+r.reward.amount);
  assert.equal((await s.claimSeasonGift(id,1,'free','gift56-free-once-1',at)).duplicate_request,true);
  await assert.rejects(async()=>s.claimSeasonGift(id,1,'free','gift56-free-again-1',at),/уже получен/);
  await assert.rejects(async()=>s.claimSeasonGift(id,1,'premium','gift56-premium-locked',at),/закрыт/);
  const u=await s.user(id),o=await s.createInvoice(u,'gift56-invoice-1',{action:'season-pass',season:Pass.ID},{kind:'season-pass',season:Pass.ID,pack:{stars:1,chips:0}});
  const order=await s.db.prepare('SELECT * FROM invoices WHERE id=?').get(o.id);
  assert.equal(order.stars,1);
  await s.settlePayment(order,{chargeId:'qa-gift56-charge'});
  await s.settlePayment(order,{chargeId:'qa-gift56-charge'});
  assert.equal(Gifts.status((await s.user(id)).stats,at).pass,true);
  const premium=await s.claimSeasonGift(id,1,'premium','gift56-premium-claim',at);
  assert.equal((await s.user(id)).balance,initial+r.reward.amount+premium.reward.amount);
 }finally{await s.close()}
});
