'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});fs.mkdirSync('artifacts',{recursive:true});try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve('LEURA_PLAY.html')).href);
 await page.waitForFunction(()=>window.DaksiArena&&window.LeuraGame&&window.LeuraPucks);
 const report=await page.evaluate(async()=>{
  const R=window.DaksiArenaRenderer,P=window.LeuraPucks;
  const canvas=document.createElement('canvas');canvas.width=390;canvas.height=624;const c=canvas.getContext('2d');c.scale(.39,.39);
  const base={W:1000,H:1600,field:window.LeuraModes.geometry(),local:{x:500,y:1270},remote:{x:500,y:330},puck:{x:500,y:800,vx:0,vy:0},phase:'playing',reduced:false,tableLight:'night',court:'neon',arcade:true,matchID:'equipment',now:1};
  const puck=P.items.find(x=>x.id!==P.starter);
  const style={paddle:'#fa8fae',paddleId:'paddle-nova',trail:'#63d9ff',trailId:'trail-photon',arena:'#38253b',arenaId:'arena-nova',surroundId:'surround-club'};
  const s={...base,puckId:puck.id,style};
  R.draw(c,s);
  for(let n=0;n<40&&!R.inspect(c).puckFace;n++){await new Promise(r=>setTimeout(r,25));R.draw(c,{...s,now:n*25+50});}
  const first=R.inspect(c),image=canvas.toDataURL();
  for(let n=0;n<60;n++)R.draw(c,{...s,now:2000+n*16.7});
  const after=R.inspect(c);
  R.reset(c);R.draw(c,{...base,puckId:P.starter,style:{paddleId:'paddle-ion',arenaId:'arena-graphite',trailId:'trail-clean'}});
  return {first,after,puck:puck.id,style,distinct:image!==canvas.toDataURL()};
 });
 assert.equal(report.first.puckFace,report.puck);
 assert.equal(report.first.equipment.paddle,report.style.paddleId);
 assert.equal(report.first.equipment.trail,report.style.trailId);
 assert(report.first.equipment.customSurface&&report.distinct);
 assert.equal(report.first.surfaceBuilds,report.after.surfaceBuilds);
 assert.equal(report.first.spriteBuilds,report.after.spriteBuilds);
 await page.locator('.arena-nav [data-view=shop]').click();
 await page.locator('#arenaShop [data-shop-filter=puck]').click();
 const button=page.locator('#shopGrid [data-gear-type=puck] button[data-item]:not(:disabled)').first();
 const id=await button.getAttribute('data-item');await button.click();
 if(await page.locator('#purchaseConfirm').isVisible()){await page.locator('#purchaseConfirm').click();await page.locator('#shopGrid button[data-item="'+id+'"]').click();}
 assert.equal(await page.evaluate(()=>window.DaksiArena.getPracticeStyle().puckId),id);
 await page.locator('.arena-nav [data-view=lobby]').click();
 await page.evaluate(()=>window.LeuraGame.start('practice'));
 await page.waitForFunction(()=>window.LeuraGame.phase==='playing',{},{timeout:20000});
 await page.waitForFunction(id=>window.DaksiArenaRenderer.inspect(document.querySelector('#gameCanvas').getContext('2d'))?.puckFace===id,id);
 await page.screenshot({path:'artifacts/equipment-match-390.png',animations:'disabled'});
 assert.deepEqual(errors,[]);
 console.log('Selected puck appears in real practice, neon respects equipment, renderer caches are reused.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
