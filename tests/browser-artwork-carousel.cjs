'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});fs.mkdirSync('artifacts',{recursive:true});try{
for(const reducedMotion of ['no-preference','reduce']){
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve('LEURA_PLAY.html')).href);
 await page.evaluate(()=>document.documentElement.dataset.theme='black');
 assert.equal(await page.locator('.showcase-toggle').count(),0);
 const visible=()=>page.locator('.festival-showcase [data-slide]:not([hidden])').getAttribute('data-slide');
 const first=await visible();
 await page.waitForFunction(old=>document.querySelector('.festival-showcase [data-slide]:not([hidden])')?.dataset.slide!==old,first,{timeout:4900});
 const second=await visible();assert.notEqual(first,second);
 await page.waitForFunction(old=>document.querySelector('.festival-showcase [data-slide]:not([hidden])')?.dataset.slide!==old,second,{timeout:4900});
 const third=await visible();assert.notEqual(second,third);
 assert(await page.locator('.premium-rink-art').isVisible());
 await page.screenshot({path:'artifacts/artwork-lobby-'+reducedMotion+'.png',animations:'disabled'});
 await page.locator('.arena-nav [data-view=shop]').click();
 await page.locator('#arenaShop [data-shop-filter=puck]').click();
 assert(await page.locator('#practiceShowcase .puck-face').isVisible());
 await page.screenshot({path:'artifacts/artwork-shop-'+reducedMotion+'.png',animations:'disabled'});
 const overflow=await page.locator('.arena-content').evaluate(e=>e.scrollWidth-e.clientWidth);assert(overflow<=2,overflow);
 assert.deepEqual(errors,[]);await page.close();
}
console.log('Carousel rotates automatically every 3500 ms, no pause button, reduced-motion also rotates; artwork and catalog visible.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
