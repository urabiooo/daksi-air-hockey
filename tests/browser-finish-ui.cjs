'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});fs.mkdirSync('artifacts',{recursive:true});try{
for(const width of [390,1360]){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve('LEURA_PLAY.html')).href);
 await page.evaluate(()=>{document.documentElement.dataset.theme='black';const marker='/* FINAL DETAIL PASS 0.29';const style=[...document.querySelectorAll('style')].find(x=>x.textContent.includes(marker));if(!style)throw Error('Missing layer');window.__detail={style,original:style.textContent,baseline:style.textContent.split(marker)[0]};});
 const snap=()=>page.evaluate(()=>[...document.querySelectorAll('#home button')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>{const r=e.getBoundingClientRect();return {id:e.id||e.dataset.view||e.textContent.trim(),x:r.x,y:r.y,w:r.width,h:r.height};}));
 for(const view of ['lobby','shop','rating','profile']){
  await page.locator('.arena-nav [data-view='+view+']').click();
  await page.evaluate(()=>{const s=window.__detail;s.style.textContent=s.baseline;});
  await page.waitForTimeout(100);
  const before=await snap();
  await page.screenshot({path:'artifacts/detail-before-'+view+'-'+width+'.png',animations:'disabled'});
  await page.evaluate(()=>{const s=window.__detail;s.style.textContent=s.original;});
  const after=await snap();
  assert.equal(after.length,before.length);
  for(let i=0;i<before.length;i++){assert.equal(after[i].id,before[i].id);for(const k of ['x','y','w','h'])assert(Math.abs(after[i][k]-before[i][k])<1.1,JSON.stringify({view,width,before:before[i],after:after[i]}));}
  await page.screenshot({path:'artifacts/detail-after-'+view+'-'+width+'.png',animations:'disabled'});
 }
 assert.equal(await page.locator('.arena-nav .nav-link').count(),5);
 assert.equal(await page.locator('symbol#i-photo').count(),1);
 assert.deepEqual(errors,[]);await page.close();
}
console.log('Final detail pass: no control movement in four screens at 390 and 1360px.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
