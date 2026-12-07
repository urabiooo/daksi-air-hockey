'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.goto(pathToFileURL(path.resolve(__dirname,'../LEURA_PLAY.html')).href);
  const results=await page.evaluate(()=>{
   const canvas=document.createElement('canvas');canvas.width=220;canvas.height=440;
   const c=canvas.getContext('2d'),motion=LeuraGlassMotion,field={left:0,right:220,top:0,bottom:440};
   const catalog=DaksiArenaEconomy.getCatalog().filter(i=>i.type==='arena');
   return catalog.map(item=>{
    motion.select(item.id);const draw=(now,flags={})=>{
     c.clearRect(0,0,220,440);motion.animate(c,{field,matchID:item.id,now,goals:0,...flags});return canvas.toDataURL();
    };
    const start=draw(0);let end;for(let i=1;i<=12;i++)end=draw(i*100);
    const paused=draw(1300,{paused:true})===end;
    const reduced=draw(1400,{stillScene:true})===draw(1500,{stillScene:true});
    return {id:item.id,moved:start!==end,paused,reduced};
   });
  });
  assert.equal(results.length,55);assert(results.every(r=>r.moved&&r.paused&&r.reduced),JSON.stringify(results.filter(r=>!r.moved||!r.paused||!r.reduced)));
  console.log('55/55 courts changed pixels; all froze on pause and with reduced motion.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
