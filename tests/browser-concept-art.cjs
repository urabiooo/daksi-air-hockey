'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});fs.mkdirSync('artifacts',{recursive:true});try{
for(const width of [360,390,1360]){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve('LEURA_PLAY.html')).href);
 await page.evaluate(()=>document.documentElement.dataset.theme='black');
 const photo=page.locator('.concept-rink-photo');
 await page.waitForFunction(()=>document.querySelector('.concept-rink-photo')?.naturalWidth===240);
 assert(await photo.isVisible());
 assert.equal(await page.locator('.arena-nav .nav-link').count(),5);
 await page.screenshot({path:'artifacts/concept-lobby-'+width+'.png',animations:'disabled'});
 await page.locator('.arena-nav [data-view=shop]').click();
 await page.locator('#arenaShop [data-shop-filter=puck]').click();
 assert(await page.locator('#practiceShowcase .puck-face').isVisible());
 const texture=await page.locator('#practiceShowcase .puck-preview').evaluate(e=>getComputedStyle(e,'::before').backgroundImage);
 assert(texture.includes('data:image/webp;base64,'),'actual plinth texture is missing');
 assert.equal(await page.locator('.showcase-toggle').count(),0);
 assert(await page.locator('#shopGrid .shop-card').count()>=16);
 assert(await page.locator('#practiceShowcase .cosmetic-action').isVisible());
 assert((await page.locator('.arena-content').evaluate(e=>e.scrollWidth-e.clientWidth))<=2);
 await page.screenshot({path:'artifacts/concept-shop-'+width+'.png',animations:'disabled'});
 const first=await page.locator('#practiceShowcase').getAttribute('data-featured-id');await page.locator('#practiceShowcase [data-cosmetic-step="1"]').click();assert.notEqual(first,await page.locator('#practiceShowcase').getAttribute('data-featured-id'));
 assert.deepEqual(errors,[]);await page.close();
}
console.log('Real concept artwork loaded, original catalog and controls passed.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
