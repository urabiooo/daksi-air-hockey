'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Mission=require('../server/missions');
const {createStore,CATALOG}=require('../server/store');
const at=Date.parse('2026-12-13T16:30:00Z');
const record=(overrides={})=>({at,void:false,ratingRule:'normal',reason:'goals',elapsed:120,won:true,scoreFor:5,...overrides});
test('daily missions count real eligible match receipts only, and UTC boundaries are stable',()=>{
 const rows=[record(),record({at:at-1000,won:false,scoreFor:3}),record({ratingRule:'friendly'}),record({void:true}),record({elapsed:12}),record({at:at-90000000})];
 const v=Mission.status({cases:{}},rows,at);
 assert.deepEqual(v.counters,{matches:2,wins:1,goals:8});
 assert.equal(v.tasks[0].completed,true);
 assert.equal(v.tasks[1].completed,true);
 assert.equal(v.tasks[2].completed,false);
 assert.equal(v.day,'2026-12-13');
 assert.equal(Mission.status({},{},at).counters.matches,0);
});
test('claim is one time per mission per UTC day and preserves the profile',()=>{
 const stats={matches:5,wins:2,cases:{}};
 const progress=Mission.status(stats,[record(),record({won:true})],at);
 assert.deepEqual(Mission.claimStats(stats,'win_two',progress),{kind:'case',box_id:'club',amount:1});
 assert.equal(stats.cases.club,1);
 assert.equal(Mission.claimStats(stats,'win_two',Mission.status(stats,[record(),record()],at)),null);
 assert.equal(stats.matches,5);
 assert.equal(Mission.status(stats,[record({at:at+86400000}),record({at:at+86400000})],at+86400000).tasks[2].claimed,false);
});
test('duplicates from earned cases give fragments but free trials cannot farm them',()=>{
 assert.equal(Mission.rewardDuplicate({rarity:'Редкая'},'reward'),6);
 assert.equal(Mission.rewardDuplicate({rarity:'Мифическая'},'layr'),50);
 assert.equal(Mission.rewardDuplicate({rarity:'Мифическая'},'promo'),0);
 assert.equal(Mission.craftCost({rarity:'Редкая'}),35);
 assert.equal(Mission.craftCost({rarity:'Базовая'}),null);
});
test('SQLite mission claims, crafting, earned duplicates and idempotent receipts',()=>{
 const store=createStore(':memory:');
 try{
  const id='mission-player',user=store.createUser({id,dev:true});
  assert.equal(user.stats.fragments||0,0);
  const ts=Date.now();
  for(let i=0;i<2;i++){
   store.db.prepare('INSERT INTO history(match_id,user_id,data,created_at) VALUES(?,?,?,?)')
    .run('mission-test-'+i,id,JSON.stringify(record({at:ts-i*1000})),ts-i*1000);
  }
  const status=store.getMissions(id,ts);
  assert.equal(status.tasks[0].completed,true);
  const first=store.claimMission(id,'goals_five','mission-claim-goals-01');
  assert.equal(first.reward.amount,20);
  assert.equal(store.user(id).stats.fragments,20);
  const replay=store.claimMission(id,'goals_five','mission-claim-goals-01');
  assert.equal(replay.duplicate_request,true);
  assert.equal(store.user(id).stats.fragments,20);
  assert.throws(()=>store.claimMission(id,'goals_five','mission-claim-goals-02'),/уже получена/);
  const coin=store.claimMission(id,'play_two','mission-claim-play-01');
  assert.equal(coin.reward.amount,60);
  assert.equal(store.user(id).balance,660);
  const club=store.claimMission(id,'win_two','mission-claim-win-01');
  assert.equal(club.reward.box_id,'club');
  assert.equal(store.user(id).stats.cases.club,1);
  const before=store.user(id);
  store.db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify({...before.stats,fragments:35}),id);
  const crafted=store.craftItem(id,'puck-fox','craft-fox-claim-01');
  assert.equal(crafted.item.id,'puck-fox');
  assert.equal(store.user(id).stats.fragments,0);
  assert(store.user(id).owned.includes('puck-fox'));
  const box={id:'test-rare',price:0,rewards:[{item_id:'puck-fox',probability:1}]};
  const earned=store.tx(()=>store.awardBox(id,box,{currency:'reward',spent:0}));
  assert.equal(earned.duplicate,true);
  assert.equal(earned.fragments,6);
  assert.equal(store.user(id).stats.fragments,6);
  const promo=store.tx(()=>store.awardBox(id,box,{currency:'promo',spent:0}));
  assert.equal(promo.fragments,0);
  assert.equal(store.user(id).stats.fragments,6);
  assert.equal(store.craftItem(id,'puck-fox','craft-fox-claim-01').duplicate_request,true);
  assert.throws(()=>store.craftItem(id,'puck-fox','craft-fox-claim-02'),/уже есть/);
 }finally{store.close();}
});

test('competitive outfit presets save server-owned gear, restore it, and reject empty slots',()=>{
 const store=createStore(':memory:');
 try{
  const id='outfit-test-user';
  store.createUser({id,dev:true});
  const first=store.saveOutfit(id,0,'outfit-save-first-01');
  assert.equal(first.slot,0);
  assert.equal(first.user.stats.loadouts[0].gear.paddle,'paddle-ion');
  assert.equal(store.saveOutfit(id,0,'outfit-save-first-01').duplicate_request,true);
  store.purchase(id,'paddle-nova','outfit-buy-nova-01');
  store.equip(id,'paddle-nova','outfit-equip-nova-01');
  assert.equal(store.user(id).equipped.paddle,'paddle-nova');
  const second=store.saveOutfit(id,1,'outfit-save-second-01');
  assert.equal(second.user.stats.loadouts[1].gear.paddle,'paddle-nova');
  const worn=store.applyOutfit(id,0,'outfit-apply-first-01');
  assert.equal(worn.user.equipped.paddle,'paddle-ion');
  assert.equal(store.applyOutfit(id,1,'outfit-apply-second-01').user.equipped.paddle,'paddle-nova');
  assert.throws(()=>store.applyOutfit(id,2,'outfit-apply-empty-01'),/нет комплекта/);
  assert.equal(store.user(id).stats.loadouts.length,3);
  assert.equal(store.user(id).balance,600);
 }finally{store.close();}
});

test('PostgreSQL path keeps mission claims, shards and account outfits authoritative',async()=>{
 const {PGlite}=require('@electric-sql/pglite');
 const {poolFor}=require('./helpers/pglite');
 const {createPostgresStore}=require('../server/postgres-store');
 const store=await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
 try{
  const id='postgres-mission-user';
  await store.createUser({id,dev:true});
  const ts=Date.now();
  for(let i=0;i<2;i++){
   await store.db.prepare('INSERT INTO history(match_id,user_id,data,created_at) VALUES(?,?,?,?)')
    .run('pg-mission-'+i,id,JSON.stringify(record({at:ts-i*1000})),ts-i*1000);
  }
  assert.equal((await store.getMissions(id,ts)).tasks[2].completed,true);
  const grant=await store.claimMission(id,'goals_five','pg-claim-goals-01');
  assert.equal(grant.reward.amount,20);
  assert.equal((await store.user(id)).stats.fragments,20);
  assert.equal((await store.claimMission(id,'goals_five','pg-claim-goals-01')).duplicate_request,true);
  assert.equal((await store.saveOutfit(id,0,'pg-save-outfit-01')).user.stats.loadouts[0].gear.paddle,'paddle-ion');
  await store.purchase(id,'paddle-nova','pg-purchase-nova-01');
  await store.equip(id,'paddle-nova','pg-equip-nova-01');
  assert.equal((await store.applyOutfit(id,0,'pg-apply-outfit-01')).user.equipped.paddle,'paddle-ion');
  const box={id:'pg-test-rare',price:0,rewards:[{item_id:'puck-apex',probability:1}]};
  const reward=await store.tx(()=>store.awardBox(id,box,{currency:'reward',spent:0}));
  assert.equal(reward.duplicate,true);
  assert.equal(reward.fragments,2);
  assert.equal((await store.user(id)).stats.fragments,22);
 }finally{await store.close();}
});
