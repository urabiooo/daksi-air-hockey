'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createApp}=require('../server/index');

(async()=>{
 const app=createApp({host:'127.0.0.1',port:0,dbPath:':memory:',env:{},logger:false});
 let browser;
 try{
  await app.listen();
  const base='http://127.0.0.1:'+app.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:320,height:720},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(()=>window.LeuraOnline?.getProfile()?.dev&&window.LeuraOnline?.getCatalog()?.items?.length);
  await page.locator('#accountLoadoutSlots').waitFor({state:'attached'});
  const labels=await page.locator('.arena-nav .nav-link span').allTextContents();
  assert.deepEqual(labels,['Магазин','Коллекция','Арена','Кейсы','Рейтинг']);
  for(const width of [320,360,390,430]){
   await page.setViewportSize({width,height:720});
   const geometry=await page.locator('.arena-nav .nav-link').evaluateAll(nodes=>nodes.map(node=>{
    const r=node.getBoundingClientRect(),nav=node.parentElement.getBoundingClientRect();
    return {left:r.left,right:r.right,navLeft:nav.left,navRight:nav.right,width:r.width,visible:r.width>0&&r.height>0};
   }));
   assert.equal(geometry.length,5);
   for(const item of geometry){assert(item.visible);assert(item.left>=item.navLeft-1);assert(item.right<=item.navRight+1);assert(item.width>40);}
  }
  await page.locator('.arena-nav [data-view=collection]').click();
  await page.waitForFunction(()=>!document.querySelector('#arenaCollection').hidden);
  await page.locator('[data-account-loadout-save="0"]').click();
  await page.waitForFunction(()=>!!window.LeuraOnline.getProfile()?.stats?.loadouts?.[0]?.gear?.puck);
  const savedPaddle=await page.evaluate(()=>window.LeuraOnline.getProfile().stats.loadouts[0].gear.paddle);
  const playerId=await page.evaluate(()=>window.LeuraOnline.getProfile().id);
  const purchased=app.store.purchase(playerId,'paddle-volt','browser_shell_outfit_seed');
  assert.equal(purchased.ok,true);
  app.store.equip(playerId,'paddle-volt','browser_shell_outfit_equip');
  await page.evaluate(()=>window.LeuraOnline.refresh());
  await page.locator('[data-account-loadout-apply="0"]:not([disabled])').click();
  await page.waitForFunction(paddle=>window.LeuraOnline.getProfile()?.equipped?.paddle===paddle,savedPaddle);
  await page.locator('.arena-nav [data-view=lobby]').click();
  await page.waitForFunction(()=>!document.querySelector('#arenaLobby').hidden);
  const before=await page.locator('.festival-showcase [data-slide]:not([hidden])').getAttribute('data-slide');
  await page.waitForFunction(previous=>document.querySelector('.festival-showcase [data-slide]:not([hidden])')?.dataset.slide!==previous,before,{timeout:8500});
  await page.locator('.topbar-right .profile-button').click();
  await page.waitForFunction(()=>!document.querySelector('#arenaProfile').hidden);
  assert.deepEqual(errors,[]);
  console.log('LEURA shell: five-tab mobile navigation, synced outfit presets, carousel rotation and profile shortcut passed.');
 }finally{
  await browser?.close();
  await app.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
