'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});fs.mkdirSync('artifacts',{recursive:true});try{
for(const width of [390,1360]){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
 await page.goto(pathToFileURL(path.resolve('LEURA_PLAY.html')).href);
 await page.evaluate(()=>{document.documentElement.dataset.theme='black';const marker='/* UI polish: paint only';const style=[...document.querySelectorAll('style')].find(x=>x.textContent.includes(marker));if(!style)throw Error('Missing visual layer');const i=style.textContent.indexOf(marker);window.__polish={style,original:style.textContent,baseline:style.textContent.slice(0,i)};});
 const snap=()=>page.evaluate(()=>[...document.querySelectorAll('#home button,#home .nav-link,#home .arena-view:not([hidden])')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>{const r=e.getBoundingClientRect();return {text:e.id||e.dataset.view||e.textContent.trim(),x:r.x,y:r.y,w:r.width,h:r.height};}));
 for(const view of ['lobby','shop','rating','profile']){
  await page.locator('.arena-nav [data-view='+view+']').click();
  await page.evaluate(()=>{const s=window.__polish;s.style.textContent=s.baseline;});
  const before=await snap();
  await page.screenshot({path:'artifacts/visual-before-'+view+'-'+width+'.png',animations:'disabled'});
  await page.evaluate(()=>{const s=window.__polish;s.style.textContent=s.original;});
  const after=await snap();
  assert.equal(after.length,before.length);
  for(let i=0;i<before.length;i++){assert.equal(after[i].text,before[i].text);for(const k of ['x','y','w','h'])assert(Math.abs(after[i][k]-before[i][k])<1.1,JSON.stringify({view,width,before:before[i],after:after[i]}));}
  await page.screenshot({path:'artifacts/visual-after-'+view+'-'+width+'.png',animations:'disabled'});
 }
 assert.equal(await page.locator('.arena-nav .nav-link').count(),5);
 await page.close();
}
console.log('Paint-only layout comparison passed on mobile and desktop.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
