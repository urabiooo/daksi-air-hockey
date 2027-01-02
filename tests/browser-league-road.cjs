'use strict';
const {chromium}=require('playwright');
const {createApp}=require('../server');
const assert=require('node:assert/strict');
(async()=>{
 const app=createApp({port:0,host:'127.0.0.1',env:{ALLOW_DEV_AUTH:'true'},dbPath:':memory:',logger:false});
 await app.listen();
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);
  await p.goto('http://127.0.0.1:'+app.address().port);
  await p.waitForFunction(()=>window.LeuraOnline?.getProfile()&&LeuraOnline.getCatalog()?.items?.length);
  const id=await p.evaluate(()=>LeuraOnline.getProfile().id);
  const u=app.store.user(id);
  app.store.db.prepare('UPDATE users SET rating=?,stats=? WHERE id=?').run(120,JSON.stringify({...u.stats,peakRating:120,leagueStage:5,leaguePending:[5]}),id);
  await p.evaluate(()=>LeuraOnline.refresh());
  await p.tap('.arena-nav [data-view=rating]');
  await p.waitForSelector('#rankRoad [data-tier=venti][open] .collectible');
  assert.equal(await p.locator('#skyGap').textContent(),'До III ступени 16 RP');
  assert.equal(await p.locator('#rankRoad .skyScene button').count(),138);
  assert.deepEqual(await p.locator('#rankRoad [open] .skyPlaque small').allTextContents(),['72 RP','104 RP','136 RP','168 RP']);
  await p.tap('.collectible button');
  await p.waitForSelector('#rankRoad [data-prize46="5"].paid46');
  assert.equal(app.store.user(id).stats.fragments,10);
  await p.tap('#skyPrev');await p.waitForSelector('#rankRoad [data-tier=nov][open]');
  for(let i=0;i<10;i++){
   if(i)await p.tap('#skyNext');
   await p.waitForFunction(i=>document.querySelector('#rankRoad [open]').dataset.tier===LeuraRanks.TIERS[i].id,i);
   assert(await p.evaluate(()=>{const s=document.querySelector('.arena-content');return s.scrollWidth<=s.clientWidth+1}));
  }
  await p.tap('#skyLeague');await p.tap('#findMyStage');
  await p.waitForSelector('#rankRoad [data-tier=venti][open]');
  await p.tap('#skyBack');await p.waitForSelector('#leaderboard');await p.tap('[data-tab-key=road]');
  await p.waitForSelector('#rankRoad [data-tier=venti][open]');
  await p.reload();await p.waitForFunction(()=>window.LeuraOnline?.getProfile());
  await p.tap('.arena-nav [data-view=rating]');await p.waitForSelector('#rankRoad [data-prize46="5"].paid46');
  assert.deepEqual(errors,[]);
  console.log('10 league scenes, 138 prizes, exact Venti state, collection, reload and return OK');
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
