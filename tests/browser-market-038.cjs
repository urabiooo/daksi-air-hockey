'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createApp}=require('../server/index');

(async()=>{
 const app=createApp({host:'127.0.0.1',port:0,dbPath:':memory:',env:{},logger:false});
 let browser;
 try{
  const season=require('../server/season-control');
  await season.save(app.store,'browser-market-fixture',{...season.fresh(),freeCosmetics:false},require('../server/store').CATALOG,require('../server/store').BOXES);
  await app.listen();
  const base='http://127.0.0.1:'+app.address().port;
  browser=await chromium.launch({args:['--no-sandbox']});
  const sellerPage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];sellerPage.on('pageerror',e=>errors.push(e.message));
  await sellerPage.goto(base);
  await sellerPage.waitForFunction(()=>window.LeuraOnline?.getProfile()?.dev&&window.LeuraOnline?.getCatalog()?.items?.length);
  const seller=await sellerPage.evaluate(()=>window.LeuraOnline.getProfile());
  const seeded=app.store.purchase(seller.id,'paddle-volt','browser_market_seed_purchase');
  assert.equal(seeded.ok,true);
  await sellerPage.evaluate(()=>window.LeuraOnline.refresh());
  await sellerPage.locator('.arena-nav [data-view=shop]').click();
  await sellerPage.locator('#arenaShop .store-switch [data-view=online]').click();
  await sellerPage.locator('#arenaOnline').waitFor({state:'visible'});
  await sellerPage.locator('[data-supply=market]').click();
  await sellerPage.locator('#marketItem').waitFor({state:'visible'});
  await sellerPage.locator('#marketItem').selectOption('paddle-volt');
  await sellerPage.locator('#marketPrice').fill('275');
  await sellerPage.locator('#marketListingForm button[type=submit]').click();
  await sellerPage.locator('#onlinePurchaseModal').waitFor({state:'visible'});
  await sellerPage.locator('#onlinePurchaseConfirm').click();
  await sellerPage.waitForFunction(()=>document.querySelector('#onlinePurchaseModal').hidden&&document.querySelector('#marketMine')?.textContent.includes('VOLT'));
  const listing=app.store.marketMine(seller.id).find(x=>x.status==='active');
  assert(listing,'seller listing should be saved by the server');

  const buyer=app.store.createUser({id:'browser_market_buyer',name:'Market buyer',dev:true});
  const buyerToken=app.store.session(buyer.id);
  const buyerPage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  buyerPage.on('pageerror',e=>errors.push(e.message));
  await buyerPage.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),buyerToken);
  await buyerPage.goto(base);
  await buyerPage.waitForFunction(()=>window.LeuraOnline?.getProfile()?.id==='browser_market_buyer');
  await buyerPage.locator('.arena-nav [data-view=shop]').click();
  await buyerPage.locator('#arenaShop .store-switch [data-view=online]').click();
  await buyerPage.locator('#arenaOnline').waitFor({state:'visible'});
  await buyerPage.locator('[data-supply=market]').click();
  await buyerPage.locator('#marketSearch').fill('VOLT');
  await buyerPage.locator('#marketListings [data-market-buy]').waitFor({state:'visible'});
  assert.equal(await buyerPage.locator('#marketListings [data-market-buy]').count(),1);
  await buyerPage.locator('#marketSearch').fill('no-such-item');
  assert.match(await buyerPage.locator('#marketListings').textContent(),/ничего не найдено/);
  await buyerPage.locator('#marketSearch').fill('');
  const buy=buyerPage.locator('#marketListings [data-market-buy]');
  await buy.waitFor({state:'visible'});
  await buy.click();
  await buyerPage.locator('#onlinePurchaseModal').waitFor({state:'visible'});
  await buyerPage.locator('#onlinePurchaseConfirm').click();
  await buyerPage.waitForFunction(()=>window.LeuraOnline?.getProfile()?.owned?.includes('paddle-volt'));
  assert.equal(app.store.user(buyer.id).balance,325);
  assert.equal(app.store.user(seller.id).balance,475);
  assert.equal(app.store.marketMine(seller.id).find(x=>x.id===listing.id).status,'sold');
  assert.deepEqual(errors,[]);
  console.log('Player market mobile UI: listing, confirmation, browsing, purchase and wallet transfer passed.');
 }finally{
  await browser?.close();
  await app.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
