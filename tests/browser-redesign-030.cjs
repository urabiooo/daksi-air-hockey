'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 const artifacts=path.resolve(__dirname,'../artifacts');
 fs.mkdirSync(artifacts,{recursive:true});
 try{
  for(const viewport of [{width:390,height:844,mobile:true},{width:1360,height:900,mobile:false}]){
   const page=await browser.newPage({viewport:{width:viewport.width,height:viewport.height},isMobile:viewport.mobile,hasTouch:viewport.mobile});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../LEURA_PLAY.html')).href);
   await page.locator('#arenaLobby').waitFor({state:'visible'});
   const nav=page.locator('.arena-nav .nav-link');
   assert.equal(await nav.count(),4,'Primary navigation must have exactly four destinations.');
   assert.deepEqual(await nav.evaluateAll(nodes=>nodes.map(n=>n.dataset.view)),['lobby','shop','rating','profile']);
   assert.equal(await page.locator('.arena-nav [data-open-section]').count(),0,'Cases must live inside the shop, not the primary navigation.');
   await page.screenshot({path:path.join(artifacts,viewport.mobile?'01-arena-mobile.png':'01-arena-desktop.png'),fullPage:false});

   await page.locator('#changeFormat').click();
   await page.locator('#arenaModes').waitFor({state:'visible'});
   assert.equal(await page.locator('#arenaModes [data-arena-mode]').count(),6,'Dedicated mode screen must show all six existing modes.');
   await page.screenshot({path:path.join(artifacts,viewport.mobile?'02-modes-mobile.png':'02-modes-desktop.png'),fullPage:false});
   await page.locator('#arenaModes [data-arena-mode=duo]').click();
   await page.locator('#arenaLobby').waitFor({state:'visible'});
   assert.match(await page.locator('#chosenModeName').innerText(),/2\s*×\s*2/,'Mode choice must update the shared arena selection.');
   assert.equal(await page.locator('#clubModePicker [data-arena-mode=duo]').getAttribute('aria-pressed'),'true');

   await page.locator('.arena-nav [data-view=shop]').click();
   await page.locator('#arenaShop').waitFor({state:'visible'});
   await page.locator('#arenaShop .store-switch [data-view=online]').click();
   await page.locator('#arenaOnline').waitFor({state:'visible'});
   assert.equal(await page.locator('#arenaOnline .supply-tabs [data-supply]').count(),4,'Shop must expose items, cases, currency and gifts.');
   for(const name of ['items','cases','wallet','gifts']){
    const tab=page.locator('#arenaOnline .supply-tabs [data-supply='+name+']');
    assert(await tab.isVisible(),'Shop tab '+name+' must be visible.');
    await tab.click();
    await page.locator('#supply'+name[0].toUpperCase()+name.slice(1)).waitFor({state:'visible'});
    await page.screenshot({path:path.join(artifacts,viewport.mobile?'03-shop-'+name+'-mobile.png':'03-shop-'+name+'-desktop.png'),fullPage:false});
   }

   await page.locator('.arena-nav [data-view=rating]').click();
   await page.locator('#arenaRating').waitFor({state:'visible'});
   assert.equal(await page.locator('#arenaRating [data-club-tab=rating]').count(),4);
   for(const key of ['leaders','history','road','cup']){
    await page.locator('#arenaRating [data-tab-key='+key+']').click();
    await page.locator('#arenaRating [data-club-panel="rating/'+key+'"]').waitFor({state:'visible'});
   }
   await page.screenshot({path:path.join(artifacts,viewport.mobile?'04-rating-mobile.png':'04-rating-desktop.png'),fullPage:false});

   await page.locator('.arena-nav [data-view=profile]').click();
   await page.locator('#arenaProfile').waitFor({state:'visible'});
   assert.equal(await page.locator('#arenaProfile [data-club-tab=profile]').count(),3);
   for(const key of ['overview','titles','practice']){
    await page.locator('#arenaProfile [data-tab-key='+key+']').click();
    await page.locator('#arenaProfile [data-club-panel="profile/'+key+'"]').waitFor({state:'visible'});
   }
   await page.locator('#arenaProfile [data-tab-key=overview]').click();
   await page.screenshot({path:path.join(artifacts,viewport.mobile?'05-profile-mobile.png':'05-profile-desktop.png'),fullPage:false});
   await page.locator('#arenaProfile [data-custom-background-open]').click();
   await page.locator('#customBackgroundDialog').waitFor({state:'visible'});
   const editor=await page.locator('#customBackgroundDialog .custom-bg-dialog').boundingBox();
   assert(editor&&(viewport.mobile?editor.width>=viewport.width-24:editor.width>500&&editor.width<viewport.width),'Background editor must fill mobile width and remain a useful desktop panel.');
   await page.screenshot({path:path.join(artifacts,viewport.mobile?'06-background-mobile.png':'06-background-desktop.png'),fullPage:false});
   await page.locator('#customBackgroundClose').click();
   await page.locator('#customBackgroundDialog').waitFor({state:'hidden'});
   await page.locator('.arena-nav [data-view=lobby]').click();
   const overflow=await page.evaluate(()=>({client:document.querySelector('.arena-content').clientWidth,scroll:document.querySelector('.arena-content').scrollWidth}));
   assert(overflow.scroll<=overflow.client+2,'No horizontal overflow: '+JSON.stringify(overflow));
   assert.deepEqual(errors,[],'No uncaught browser errors: '+errors.join('; '));
   await page.close();
  }
  console.log('LEURA 0.30 six-screen navigation, mode selection, store, rating, profile and background editor passed at 390px and 1360px.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
