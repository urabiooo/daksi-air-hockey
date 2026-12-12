'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});fs.mkdirSync('artifacts',{recursive:true});try{
for(const width of [360,390,1360]){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve('LEURA_PLAY.html')).href);
 await page.evaluate(()=>document.documentElement.dataset.theme='black');
 assert.equal(await page.locator('.arena-nav .nav-link').count(),5);
 assert(await page.locator('.premium-rink-art').isVisible());
 const rect=await page.locator('.premium-rink-art').boundingBox();assert(rect.width>150&&rect.height>80);
 await page.screenshot({path:'artifacts/approved-lobby-'+width+'.png',animations:'disabled'});
 await page.locator('#changeFormat').click();
 assert.equal(await page.locator('#clubModePicker [data-arena-mode]:visible').count(),6);
 await page.locator('#clubModePicker [data-arena-mode=ranked]').click();
 await page.locator('.arena-nav [data-view=shop]').click();
 await page.locator('#arenaShop [data-shop-filter=puck]').click();
 await page.locator('#practiceShowcase').waitFor({state:'visible'});
 assert(await page.locator('#shopGrid .shop-card').count()>=16);
 assert(await page.locator('#practiceShowcase .puck-face').isVisible(),'showcase puck must remain visible');
 const puck=await page.locator('#practiceShowcase .puck-face').boundingBox();assert(puck.width>90&&puck.height>90,JSON.stringify(puck));
 const report=await page.evaluate(()=>{const a=document.querySelector('.arena-content'),h=document.querySelector('#practiceShowcase'),i=h.querySelector('.cosmetic-hero-info'),art=h.querySelector('.cosmetic-hero-art');return{overflow:a.scrollWidth-a.clientWidth,info:i.getBoundingClientRect().width,art:art.getBoundingClientRect().width,style:getComputedStyle(h).backgroundImage};});
 assert(report.overflow<=2&&report.info>95&&report.art>95&&report.style.includes('gradient'),JSON.stringify(report));
 await page.screenshot({path:'artifacts/approved-shop-'+width+'.png',animations:'disabled'});
 const first=await page.locator('#practiceShowcase').getAttribute('data-featured-id');await page.locator('#practiceShowcase [data-cosmetic-step="1"]').click();assert.notEqual(await page.locator('#practiceShowcase').getAttribute('data-featured-id'),first);
 for(const view of ['rating','profile','lobby']){await page.locator('.arena-nav [data-view='+view+']').click();await page.screenshot({path:'artifacts/approved-'+view+'-'+width+'.png',animations:'disabled'});}
 assert.deepEqual(errors,[]);await page.close();
}
console.log('Approved visual style: actual navigation, six modes, catalog and gallery passed.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
