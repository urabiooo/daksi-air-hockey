'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Pass=require('../server/season-pass');
const {createStore,CATALOG}=require('../server/store');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
const {createPostgresStore}=require('../server/postgres-store');
const t=Pass.START+12*3600000;
const match=(id,override={})=>({id,at:t,mode:'ranked',reward:80,ratingRule:'normal',reason:'goals',elapsed:140,won:true,scoreFor:5,void:false,...override});
test('LEURA PASS preserves 40 earned levels, one path and four collectible cosmetics',()=>{
 const view=Pass.status({},[],t);
 assert.equal(view.active,true);assert.equal(view.xp,0);assert.equal(view.level,0);
 assert.equal(view.maxLevel,40);assert.equal(view.xpPerLevel,100);assert.equal(view.rewards.length,40);
 assert.equal(view.tracks.length,1);
 assert.equal(view.title,'LEURA PASS');
 assert(view.rewards.every(r=>r.track==='main'));
 assert.equal(Pass.END-Pass.START,28*86400000);
 assert.deepEqual(view.rewards.filter(r=>r.kind==='item').map(r=>r.level),[10,20,30,40]);
 for(const prize of view.rewards.filter(r=>r.kind==='item')){
  const item=CATALOG.find(x=>x.id===prize.item_id);
  assert(item&&item.seasonExclusive===Pass.ID);
  assert(['paddle','trail'].includes(item.type));
 }
});
test('only verified eligible match receipts generate XP; friendly, short, void and unrewarded matches do not',()=>{
 const history=[
  match('a'),match('b',{scoreFor:2,won:false}),match('c',{reward:0}),
  match('d',{ratingRule:'friendly'}),match('e',{void:true}),
  match('f',{elapsed:14}),match('g',{at:Pass.START-1000}),
  match('h',{at:Pass.END+1000}),match('i',{ratingRule:'repeated_pair'})
 ];
 const view=Pass.status({},history,t);
 assert.equal(view.baseXP,100+60);assert.equal(view.level,1);
 assert.equal(view.tasks[0].progress,2);
 assert.equal(view.tasks[1].progress,1);
 assert.equal(view.tasks[2].progress,7);
 assert.equal(Pass.status({},history,Pass.END+1000).baseXP,160);
 assert.equal(Pass.status({},[],Pass.END+1000).active,false);
});
test('task claim and level claim cannot be repeated and are disabled after the season',()=>{
 const stats={},receipts=[match('a'),match('b'),match('c')];
 const v=Pass.status(stats,receipts,t);
 assert.equal(v.level,3);assert.equal(v.tasks.every(x=>x.ready),true);
 assert.deepEqual(Pass.claimTask(stats,'three_matches',v),{id:'three_matches',xp:60});
 assert.equal(Pass.claimTask(stats,'three_matches',Pass.status(stats,receipts,t)),null);
 assert.equal(Pass.status(stats,receipts,t).xp,360);
 const owned=[];
 const reward=Pass.claimLevel(stats,1,Pass.status(stats,receipts,t),owned,CATALOG);
 assert.equal(reward.kind,'layrs');
 assert.equal(Pass.claimLevel(stats,1,Pass.status(stats,receipts,t),owned,CATALOG),null);
 assert.equal(Pass.claimTask(stats,'two_wins',Pass.status(stats,receipts,Pass.END+10)),null);
 assert.equal(Pass.claimLevel(stats,2,Pass.status(stats,receipts,Pass.CLAIM_END+1),owned,CATALOG),null);
});
test('SQLite claims pass XP, money, cases and exclusive cosmetics atomically',()=>{
 const store=createStore(':memory:');
 try{
  const id='polar-sql-user';store.createUser({id,dev:true});
  for(let i=0;i<3;i++)store.db.prepare('INSERT INTO history VALUES(?,?,?,?)')
    .run('polar-sql-'+i,id,JSON.stringify(match('p'+i)),t+i);
  const result=store.getSeasonPass(id,t+4000);
  assert.equal(result.level,3);
  const task=store.claimSeasonTask(id,'three_matches','polar-sql-task-01',t+4000);
  assert.equal(task.reward.xp,60);
  assert.equal(store.claimSeasonTask(id,'three_matches','polar-sql-task-01',t+4000).duplicate_request,true);
  assert.equal(store.user(id).stats.seasonPass.bonusXP,60);
  assert.throws(()=>store.claimSeasonTask(id,'three_matches','polar-sql-task-02',t+4000),/ещё не выполнено|уже получена/);
  const prize=store.claimSeasonLevel(id,1,'polar-sql-level-01',t+4000);
  assert.equal(prize.reward.kind,'layrs');
  assert.equal(store.user(id).balance,600+prize.reward.amount);
  assert.equal(store.claimSeasonLevel(id,1,'polar-sql-level-01',t+4000).duplicate_request,true);
  assert.throws(()=>store.claimSeasonLevel(id,1,'polar-sql-level-02',t+4000),/уже получен/);
  const me=store.user(id);
  store.db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify({
    ...me.stats,seasonPass:{id:Pass.ID,bonusXP:1000,claimed:[1],taskClaims:[]}
  }),id);
  const exclusive=store.claimSeasonLevel(id,10,'polar-sql-level-10',t+4000);
  assert.equal(exclusive.reward.item_id,'paddle-season-glacier');
  assert(store.user(id).owned.includes('paddle-season-glacier'));
  assert.throws(()=>store.purchase(id,'trail-season-comet','polar-sql-shop-01'),/закрыта/);
  assert.equal(store.user(id).rating,0);
 }finally{store.close();}
});
test('PostgreSQL retains grants, idempotency and three-path progress across requests',async()=>{
 const store=await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
 try{
  const id='polar-pg-user';await store.createUser({id,dev:true});
  for(let i=0;i<3;i++)await store.db.prepare('INSERT INTO history VALUES(?,?,?,?)')
    .run('polar-pg-'+i,id,JSON.stringify(match('q'+i)),t+i);
  assert.equal((await store.getSeasonPass(id,t+4000)).level,3);
  const bonus=await store.claimSeasonTask(id,'three_matches','polar-pg-task-01',t+4000);
  assert.equal(bonus.reward.xp,60);
  assert.equal((await store.claimSeasonTask(id,'three_matches','polar-pg-task-01',t+4000)).duplicate_request,true);
  const reward=await store.claimSeasonLevel(id,1,'polar-pg-level-01',t+4000);
  assert.equal(reward.reward.kind,'layrs');
  assert.equal((await store.user(id)).balance,600+reward.reward.amount);
  assert.equal((await store.claimSeasonLevel(id,1,'polar-pg-level-01',t+4000)).duplicate_request,true);
  assert.equal((await store.getSeasonPass(id,t+4000)).claimedCount,1);
  assert.equal((await store.user(id)).rating,0);
 }finally{await store.close();}
});
