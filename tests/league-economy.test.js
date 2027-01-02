'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID:key}=require('node:crypto');
const {createStore,CATALOG,BOXES,marketOffer,fail}=require('../server/store');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
const {createPostgresStore}=require('../server/postgres-store');
const Club=require('../server/club-economy'),Season=require('../server/season-control');
const R=require('../public/js/ranks');
const item=id=>CATALOG.find(i=>i.id===id);
const box=id=>Season.findBox(id,BOXES,Season.fresh());
test('road is contiguous, has a reward per promotion and only grants exclusive, bound gear',()=>{
 const ids=R.ROAD.filter(g=>g.kind==='item').map(g=>g.item_id);
 assert.equal(ids.length,21);assert.equal(new Set(ids).size,21);
 assert.deepEqual(new Set(ids),new Set(CATALOG.filter(i=>i.leagueOnly).map(i=>i.id)));
 for(const g of R.ROAD){
  assert.equal(R.rank(g.threshold).stageOrdinal,g.stage);
  if(g.stage>1)assert.equal(R.rank(g.threshold-1).stageOrdinal,g.stage-1);
  if(g.kind==='case')assert(box(g.box_id));
  if(g.kind==='item'){
   const i=marketOffer(item(g.item_id),Season.fresh());
   assert.equal(i.for_sale,false);assert.equal(i.marketable,false);
   assert(!BOXES.some(b=>b.rewards.some(r=>r.item_id===i.id)));
   assert.throws(()=>Season.clean({...Season.fresh(),weights:{club:[{item_id:i.id,weight:1}]}},CATALOG,BOXES));
  }
 }
 assert.equal(R.ROAD[1].threshold,24);assert.equal(R.ROAD.at(-1).threshold,8856);
});
test('standard rarity bands do not overlap and daily rewards exclude earned trophies',()=>{
 const c=Season.fresh();assert.equal(c.freeCosmetics,false);
 let last=0;
 for(const grade of Club.rarities){
   const prices=CATALOG.map(i=>marketOffer(i,c)).filter(i=>i.rarity===grade&&i.for_sale).map(i=>i.price);
   assert(prices.length>0&&Math.min(...prices)>last);
   last=Math.max(...prices);
 }
 const boxes=BOXES.map(b=>box(b.id));
 assert.equal(boxes.filter(b=>b.daily).length,13);
 assert.deepEqual(boxes.filter(b=>b.earnedOnly).map(b=>b.id),['elite','aurora']);
 for(const b of boxes){
  assert(b.free&&b.price===0);
  assert(Math.abs(1-b.rewards.reduce((a,r)=>a+r.probability,0))<1e-8);
  assert(!b.rewards.some(r=>item(r.item_id).leagueOnly));
 }
});
test('daily choice resets at UTC midnight, even with no browser session',()=>{
 const before=Date.UTC(2026,11,21,23,59,59,999);
 const stats={};assert.equal(Club.openSource(stats,box('faces'),false,false,fail,before),'daily');
 assert.equal(Club.calendar(stats,before).resetAt,before+1);
 assert.throws(()=>Club.openSource(stats,box('winter'),false,false,fail,before),e=>e.code==='daily_case_used');
 assert.equal(Club.openSource(stats,box('club'),false,false,fail,before+1),'daily');
});
for(const engine of ['sqlite','postgres'])test(engine+' authoritative road, price and daily settlement survive simultaneous retries',async()=>{
 const store=engine==='sqlite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
 try{
  const a='league_user',b='other_person',id='puck-league-1';
  await store.createUser({id:a});await store.createUser({id:b});
  await assert.rejects(async()=>store.purchase(a,'puck-fox',key(),0),e=>e.code==='price_changed');
  assert.equal((await store.user(a)).balance,600);
  const panel='arena-glass-01';
  await store.purchase(b,panel,key(),marketOffer(item(panel),Season.fresh()).price);
  await store.gift(b,a,panel,key());
  assert((await store.user(a)).owned.includes(panel));
  await assert.rejects(async()=>store.gift(b,a,'paddle-ion',key()));
  const k=key(),paid=await store.purchase(a,'puck-fox',k,300);
  assert.equal(paid.spent,300);assert.equal((await store.purchase(a,'puck-fox',k,300)).user.balance,300);
  await assert.rejects(async()=>store.purchase(a,id,key()));
  await assert.rejects(async()=>store.equip(a,id,key()));
  await assert.rejects(async()=>store.craftItem(a,id,key()));
  await assert.rejects(async()=>store.openBox(a,'elite',key()),e=>e.code==='case_not_owned');
  const keys=[key(),key()];
  const trial=await Promise.allSettled(['faces','club'].map(async(x,n)=>store.openBox(a,x,keys[n])));
  const won=trial.findIndex(t=>t.status==='fulfilled');
  assert(won>=0);assert.equal(trial[1-won].reason.code,'daily_case_used');
  const daily=trial[won].value;
  assert.equal(daily.currency,'daily');assert.equal(daily.spent,0);
  assert.equal((await store.openBox(a,daily.box_id,keys[won])).id,daily.id);
  assert.equal((await store.boxHistory(a)).length,1);
  const u=await store.user(a);u.stats.cases={elite:1};
  await store.db.prepare('UPDATE users SET rating=?,stats=? WHERE id=?').run(16,JSON.stringify(u.stats),a);
  const earned=await store.openBox(a,'elite',key(),true);
  assert.equal(earned.currency,'reward');assert.equal(earned.user.stats.cases.elite,0);
  assert.equal(earned.user.stats.dailyBox.id,daily.box_id);
  await assert.rejects(async()=>store.openBox(a,'elite',key(),true));
  const result={winner:'blue',score:{blue:5,red:2},reason:'goals',elapsed:90};
  await store.beginMatch('promote',a,b);
  const rounds=await Promise.all([store.finishMatch('promote',result),store.finishMatch('promote',result)]);
  assert.equal(rounds.filter(x=>!x.duplicate).length,1);
  assert.deepEqual(rounds[0].players.blue.league.items,[id]);
  const after=await store.user(a);assert.equal(after.rating,24);assert.equal(after.stats.leagueStage,2);
  assert.equal(after.owned.filter(v=>v===id).length,1);assert.equal(after.balance,380);
  await store.equip(a,id,key());
  await assert.rejects(async()=>store.marketCreate(a,id,120,key()));
  await assert.rejects(async()=>store.gift(a,b,id,key()));
  await store.db.prepare('UPDATE users SET rating=? WHERE id=?').run(16,a);
  await store.beginMatch('again',a,b);const again=await store.finishMatch('again',result);
  assert.equal(again.players.blue.league,undefined);
  const old=await store.user(a);
  old.stats.peakRating=99999;
  await store.db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(old.stats),a);
  const [v,w]=await Promise.all([store.grantLeague(a),store.grantLeague(a)]);
  assert.equal(v.stats.leagueStage,138);assert.equal(v.rating,24);assert.equal(w.equipped.puck,id);
  assert.equal(v.balance,old.balance+R.ROAD.reduce((total,x)=>total+(x.kind==='layrs'?x.amount:0),0));
  assert.equal(v.owned.filter(x=>item(x)?.leagueOnly).length,21);
  assert.deepEqual(v,w);assert.deepEqual(await store.grantLeague(a),w);
 }finally{await store.close()}
});

for(const engine of ['sqlite','postgres'])test(engine+' Venti II and later currency prizes wait for collection and cannot be paid twice',async()=>{
 const store=engine==='sqlite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
 try{
  const id='road_54',other='road_opponent';
  await store.createUser({id});await store.createUser({id:other});
  const u=await store.user(id);
  await store.db.prepare('UPDATE users SET rating=?,stats=? WHERE id=?').run(96,JSON.stringify({...u.stats,peakRating:96,leagueStage:4}),id);
  await store.db.prepare('UPDATE users SET rating=? WHERE id=?').run(96,other);
  await store.beginMatch('venti2',id,other);
  const match={winner:'blue',score:{blue:5,red:3},reason:'goals',elapsed:100};
  await store.finishMatch('venti2',match);
  const after=await store.user(id);
  assert.equal(after.rating,104);
  assert.deepEqual(after.stats.leaguePending,[5]);
  assert.equal(after.stats.fragments||0,u.stats.fragments||0);
  await assert.rejects(async()=>store.claimLeague(id,6,key()),e=>e.code==='league_unavailable');
  const token=key();
  await store.claimLeague(id,5,token);
  assert.equal((await store.claimLeague(id,5,token)).duplicate_request,true);
  await assert.rejects(async()=>store.claimLeague(id,5,key()),e=>e.code==='league_unavailable');
  const got=await store.user(id);
  assert.equal(got.stats.fragments,(u.stats.fragments||0)+10);
  assert.deepEqual(got.stats.leaguePending,[]);
  const coin=R.ROAD.find(g=>g.kind==='layrs');
  const prize=Club.advance({stats:{leagueStage:coin.stage-1},rating:coin.threshold,owned:[]},true);
  assert.equal(prize.coins,0);
  await store.db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify({...got.stats,leagueStage:coin.stage,leaguePending:[coin.stage]}),id);
  const results=await Promise.allSettled([key(),key()].map(async k=>store.claimLeague(id,coin.stage,k)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal((await store.user(id)).balance,got.balance+coin.amount);
 }finally{await store.close()}
});
