'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createStore}=require('../server/store');
const {createPostgresStore}=require('../server/postgres-store');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
const ranks=require('../public/js/ranks');
for(const engine of ['sqlite','postgres'])test(engine+' public player cards respect privacy, ranks and account type',async()=>{
 const store=engine==='sqlite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
 try{
   const photo='https://t.me/i/userpic/320/sample.jpg';
   await store.createUser({id:'alpha',name:'Альфа',telegramId:'810451',photo});
   await store.createUser({id:'beta',name:'Бета',telegramId:'810452',photo});
   await store.createUser({id:'practice',dev:true});
   await store.setPrivacy('beta',true);
   await store.db.prepare('UPDATE users SET rating=? WHERE id=?').run(ranks.TIERS[3].base,'beta');
   const [b,a,...extra]=await store.leaderboard(false);
   assert.equal(extra.length,0);assert.equal(b.rank,1);
   assert.equal(b.rankLabel,'Венус 1');assert.equal(b.name,'Бета');
   assert.equal(a.avatar_url,photo);assert.equal(b.avatar_url,'');
   assert.equal(a.stats.matches,0);assert.equal(b.stats.peakRating,b.rating);
   assert.equal('owned' in b,false);assert.equal('balance' in b,false);
   assert.deepEqual(Object.keys(a.stats).sort(),['goalsAgainst','goalsFor','losses','matches','peakRating','wins']);
 }finally{await store.close()}
});
