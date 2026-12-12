'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});fs.mkdirSync('artifacts',{recursive:true});try{
for(const width of [360,390,1360]){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve('LEURA_PLAY.html')).href);
 await page.evaluate(()=>document.documentElement.dataset.theme='black');
 assert.equal(await page.locator('.arena-nav .nav-link').count(),5);
 await page.screenshot({path:'artifacts/signature-lobby-'+width+'.png',animations:'disabled'});
 await page.locator('.arena-nav [data-view=shop]').click();
 await page.locator('#arenaShop [data-shop-filter=puck]').click();
 const hero=page.locator('#practiceShowcase');await hero.waitFor({state:'visible'});
 const info=await hero.locator('.cosmetic-hero-info').boundingBox(),art=await hero.locator('.cosmetic-hero-art').boundingBox(),footer=await hero.locator('.cosmetic-hero-footer').boundingBox();
 assert(info.x<art.x&&footer.y>=info.y+info.height-2&&footer.width>info.width,JSON.stringify({info,art,footer}));
 assert(await hero.locator('.puck-face').isVisible());
 assert(await hero.locator('.cosmetic-action').isVisible());
 const cols=await page.locator('#shopGrid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length);
 if(width<700)assert.equal(cols,3);
 const overflow=await page.locator('.arena-content').evaluate(e=>e.scrollWidth-e.clientWidth);assert(overflow<=2,overflow);
 await page.screenshot({path:'artifacts/signature-shop-'+width+'.png',animations:'disabled',fullPage:false});
 const first=await hero.getAttribute('data-featured-id');await hero.locator('[data-cosmetic-step="1"]').click();assert.notEqual(await hero.getAttribute('data-featured-id'),first);
 for(const view of ['rating','profile']){await page.locator('.arena-nav [data-view='+view+']').click();await page.screenshot({path:'artifacts/signature-'+view+'-'+width+'.png',animations:'disabled'});}
 assert.deepEqual(errors,[]);await page.close();
}
console.log('Signature UI: actual three-column catalog, shared hero footer, five navigation targets and original item art passed.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
