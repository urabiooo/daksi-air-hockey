'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createApp}=require('../server');
const season=require('../server/season-pass');
(async()=>{
 const app=createApp({host:'127.0.0.1',port:0,dbPath:':memory:',env:{},logger:false});
 await app.listen();
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 const errors=[],p=await browser.newPage({viewport:{width:320,height:700},isMobile:true,hasTouch:true});
 p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(8500);
 await p.goto('http://127.0.0.1:'+app.address().port);
 await p.waitForFunction(()=>window.LeuraOnline?.getProfile()?.dev&&window.LeuraOnline?.getCatalog()?.boxes?.length);
 const id=await p.evaluate(()=>window.LeuraOnline.getProfile().id),at=Date.now();
 for(let n=0;n<3;n++){
  const game={id:'p'+n,at,reward:80,ratingRule:'normal',elapsed:80,won:true,scoreFor:5,reason:'goals',mode:'ranked',opponent:'Bot',scoreAgainst:2};
  app.store.db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(game.id,id,JSON.stringify(game),at);
 }
 await p.evaluate(()=>{
  const arena=window.DaksiArena,set=arena.setBack,restore=arena.restoreBack;
  arena.setBack=fn=>{window.leuraTestBack=fn;set(fn)};
  arena.restoreBack=()=>{window.leuraTestBack=null;restore()};
 });
 await p.tap('#hall55');await p.waitForSelector('#giftsDialog56[open] .giftRow56');
 assert.equal(await p.locator('.giftRow56').count(),28);
 assert.equal(await p.locator('#buyPass56').isDisabled(),true);
 assert.equal(await p.locator('[data-claim56=premium]').count(),0);
 const beforeGift=app.store.user(id).balance;
 if(at>=season.START&&at<season.END){
  await p.tap('[data-claim56=free][data-day56="1"]');
  await p.waitForFunction(()=>document.querySelector('#giftStatus56').textContent.includes('получен'));
  assert.equal(app.store.user(id).balance,beforeGift+20);
  assert.equal(await p.locator('[data-claim56=free][data-day56="1"]').count(),0);
  const pending=await p.locator('[data-claim56=free]').count();
  if(pending){
   const start=app.store.user(id).balance;
   await p.tap('[data-gift-all57]');
   await p.waitForFunction(()=>document.querySelector('#giftStatus56').textContent.includes('Получено:')&&document.querySelector('[data-gift-all57]').disabled);
   assert.equal(await p.locator('[data-claim56=free]').count(),0);
   assert(app.store.user(id).balance>=start);
   assert.equal(await p.locator('[data-claim56=premium]').count(),0);
  }
 }
 await p.tap('[data-gift-route56=xp]');await p.waitForSelector('.step55');
 await p.waitForTimeout(100);
 assert.equal(await p.evaluate(()=>typeof window.leuraTestBack),'function');
 await p.evaluate(()=>window.leuraTestBack());await p.waitForSelector('#prizes55',{state:'hidden'});
 await p.tap('#hall55');await p.waitForSelector('[data-gift-route56=xp]');await p.tap('[data-gift-route56=xp]');await p.waitForSelector('.step55');
 const afterGift=app.store.user(id).balance;
 assert.equal(await p.locator('.step55').count(),40);
 if(at>=season.START&&at<season.END){
  await p.tap('[data-prize=level-1]');await p.waitForSelector('[data-level55="1"].taken');
  assert.equal(app.store.user(id).balance,afterGift+35);
 }
 await p.tap('[data-hall=day]');await p.tap('[data-prize=daily-play_two]');
 await p.waitForFunction(()=>document.querySelector('[data-prize=daily-play_two]').innerText.includes('Получено'));
 if(at>=season.START&&at<season.END){
  await p.tap('[data-prize=xp-three_matches]');
  await p.waitForFunction(()=>document.querySelector('[data-prize=xp-three_matches]').innerText.includes('Получено'));
 }
 await p.tap('[data-hall=rank]');await p.tap('[data-prize=armor]');await p.waitForSelector('#forge54[open]');
 await p.tap('#exit54');await p.tap('.arena-nav [data-view=shop]');if(!await p.isVisible('#arenaOnline'))await p.tap('#arenaShop .store-switch [data-view=online]');if(await p.locator('#arenaOnline').getAttribute('data-supply')!=='items')await p.locator('[data-supply=items]').click();await p.waitForSelector('#catalogSearch',{state:'visible'});await p.waitForTimeout(350);
 await p.waitForSelector('#onlineShopGrid .shop-card');await p.fill('#catalogSearch','zz-no-such-item');await p.waitForFunction(()=>document.querySelector('#catalogCount').textContent==='0');
 await p.fill('#catalogSearch','');await p.waitForFunction(()=>Number(document.querySelector('#catalogCount').textContent)>0);
 await p.tap('[data-supply=cases]');
 const price=app.store.user(id).balance;
 const b=await p.evaluate(max=>window.LeuraOnline.getCatalog().boxes.find(b=>b.offer?.price<=max),price);
 await p.tap('[data-pick-case="'+b.id+'"]');await p.tap('[data-offer55]');await p.tap('#onlinePurchaseConfirm');
 await p.waitForSelector('.offer55:disabled');assert.equal(app.store.user(id).balance,price-b.offer.price);
 assert(app.store.user(id).owned.includes(b.offer.item_id));assert(!app.store.user(id).stats.dailyBox);
 await p.tap('[data-supply=market]');await p.waitForSelector('.empty55');
 await p.tap('#filters55');await p.waitForSelector('#refine55');
 for(const width of [320,390,430,1200]){
  await p.setViewportSize({width,height:780});await p.waitForTimeout(150);
  assert(await p.evaluate(()=>{let c=document.querySelector('.arena-content');return c.scrollWidth<=c.clientWidth+1}),String(width));
 }
 await p.tap('.empty55 button');await p.waitForSelector('#marketListingForm');
 assert.deepEqual(errors,[]);
 console.log('Road, daily, league, armory, featured purchase and mobile empty market passed');
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
