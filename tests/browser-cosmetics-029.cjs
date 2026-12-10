'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox']});
 fs.mkdirSync('artifacts',{recursive:true});
 try{
 for(const width of [360,390,1360]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve('LEURA_PLAY.html')).href);
  await page.locator('.arena-nav [data-view=shop]').click();
  await page.locator('#practiceShowcase').waitFor({state:'visible'});
  await page.locator('#arenaShop [data-shop-filter=puck]').click();
  assert(await page.locator('#shopGrid .shop-card').count()>=16);
  assert(await page.locator('#practiceShowcase .puck-face').isVisible());
  const first=await page.locator('#practiceShowcase').getAttribute('data-featured-id');
  await page.locator('#practiceShowcase [data-cosmetic-step="1"]').click();
  assert.notEqual(await page.locator('#practiceShowcase').getAttribute('data-featured-id'),first);
  for(const [filter,preview] of [['paddle','.model-paddle'],['trail','.model-trail'],['arena','.glass-card']]){
   await page.locator('#arenaShop [data-shop-filter='+filter+']').click();
   assert(await page.locator('#practiceShowcase '+preview).isVisible(),'missing '+filter+' preview');
   assert(await page.locator('#shopGrid .shop-card').count()>0);
  }
  await page.locator('#arenaShop [data-shop-filter=puck]').click();
  await page.locator('#practiceShowcase').scrollIntoViewIfNeeded();
  const report=await page.evaluate(()=>{const a=document.querySelector('.arena-content'),hero=document.querySelector('#practiceShowcase'),card=document.querySelector('#shopGrid .shop-card'),art=card.querySelector('.puck-face');return {overflow:a.scrollWidth-a.clientWidth,heroWidth:hero.getBoundingClientRect().width,cardBackground:getComputedStyle(card).backgroundImage,artHeight:art.getBoundingClientRect().height,rarity:getComputedStyle(card).getPropertyValue('--tier').trim()};});
  assert(report.overflow<=2,JSON.stringify(report));assert(report.heroWidth>0&&report.artHeight>30&&report.cardBackground.includes('gradient'),JSON.stringify(report));assert(report.rarity);
  await page.screenshot({path:'artifacts/cosmetics-'+width+'.png',fullPage:false});
  await page.locator('#arenaShop [data-shop-filter=paddle]').click();
  const action=page.locator('#practiceShowcase .cosmetic-action');assert(await action.isEnabled()||/Надето/.test(await action.innerText()));
  await page.locator('.arena-nav [data-view=lobby]').click();
  await page.locator('#arenaLobby').waitFor({state:'visible'});
  assert.equal(await page.locator('.arena-nav .nav-link').count(),5);
  assert.deepEqual(errors,[]);await page.close();
 }
 // Real account catalog flow against local, read-only mock responses; no production purchases.
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const fixture=fs.readFileSync('LEURA_PLAY.html','utf8');
 const items=[{id:'puck-panther',name:'Ониксовая пантера',description:'Золотая маска',type:'puck',rarity:'Легендарная',price:1150,color:'#e7b45b'},{id:'paddle-ion',name:'ION / Original',description:'Электрический синий',type:'paddle',rarity:'Базовая',price:0,color:'#58c9ff'},{id:'trail-photon',name:'PHOTON / Blue',description:'Световой шлейф',type:'trail',rarity:'Редкая',price:200,color:'#63d9ff'}];
 const user={id:'fixture',name:'Тест',rating:0,balance:100,owned:[],equipped:{},stats:{},dev:true};
 await page.route('http://127.0.0.1:18789/**',async route=>{const url=new URL(route.request().url());const headers={'Access-Control-Allow-Origin':'*'};if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:fixture});if(url.pathname==='/api/health')return route.fulfill({json:{ok:true},headers});if(url.pathname==='/api/dev/session')return route.fulfill({json:{token:'test-session',user},headers});if(url.pathname==='/api/me')return route.fulfill({json:user,headers});if(url.pathname==='/api/shop')return route.fulfill({json:{items,boxes:[],packs:[],payments_enabled:false},headers});return route.fulfill({status:404,json:{error:'Fixture route not found'},headers});});
 await page.goto('http://127.0.0.1:18789/');
 await page.locator('.arena-nav [data-view=shop]').click();
 await page.locator('#arenaShop .store-switch [data-view=online]').click();
 await page.locator('#accountShowcase').waitFor({state:'visible'});
 assert.equal(await page.locator('#onlineShopGrid .shop-card').count(),3);
 await page.locator('[data-cosmetic-filter=trail]').click();
 assert.equal(await page.locator('#catalogType').inputValue(),'trail');assert.equal(await page.locator('#onlineShopGrid .shop-card').count(),1);
 assert.equal(await page.locator('#accountShowcase').getAttribute('data-featured-id'),'trail-photon');
 assert.equal(await page.locator('[data-cosmetic-filter=trail]').getAttribute('aria-pressed'),'true');
 await page.locator('#accountShowcase .cosmetic-action').click();
 await page.locator('#onlinePurchaseModal').waitFor({state:'visible'});
 assert.match(await page.locator('#onlinePurchaseTitle').innerText(),/PHOTON/);
 assert(await page.locator('#onlinePurchaseConfirm').isHidden());
 await page.locator('#onlinePurchaseModal [data-network=cancel-purchase]').click();
 await page.locator('[data-cosmetic-filter=all]').click();
 await page.screenshot({path:'artifacts/cosmetics-account.png',fullPage:false});
 console.log('Cosmetic gallery, original item art, categories, carousel, account preview and navigation passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
