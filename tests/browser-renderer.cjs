const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createApp}=require('../server');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
 const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});await app.listen();
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto('http://127.0.0.1:'+app.address().port);await page.waitForFunction(()=>!document.querySelector('#botMatchBtn').disabled);
  await page.locator('#botMatchBtn').tap();await page.waitForFunction(()=>window.LeuraGame?.phase==='playing');
  await page.waitForTimeout(500);await page.screenshot({animations:'disabled',path:path.join(__dirname,'../docs/screenshots/11_arena_materials_mobile.png')});
  const report=await page.evaluate(()=>{
   const R=window.DaksiArenaRenderer;
   const canvas=document.createElement('canvas');canvas.width=390;canvas.height=624;const c=canvas.getContext('2d');c.setTransform(.39,0,0,.39,0,0);
   const base={W:1000,H:1600,field:{left:56,right:944,top:78,bottom:1522,goalLeft:350,goalRight:650,post:18},local:{x:500,y:1270},remote:{x:500,y:330},style:{paddle:'#58c9ff',arena:'#182b3b',trail:'#63d9ff'},phase:'playing',paused:false,matchID:'render-regression',impactSeq:0,puck:{x:450,y:800,vx:900,vy:0}};
   const sampleCounts=[];
   for(const hz of [30,60,120]){
    R.reset(c);
    for(let frame=0;frame<=hz;frame++){const now=frame/hz*1000;R.draw(c,{...base,now,puck:{x:200+now*.6,y:800,vx:600,vy:0}});}
    sampleCounts.push({hz,...R.inspect(c)});
   }
   R.reset(c);R.draw(c,{...base,now:0});R.draw(c,{...base,now:16,puck:{x:460,y:800,vx:900,vy:0},impactSeq:1,impact:{x:430,y:800},impactIntensity:.8});
   const first=R.inspect(c);
   for(let now=32;now<=160;now+=16)R.draw(c,{...base,now,puck:{x:460+now*.3,y:800,vx:900,vy:0},impactSeq:1,impact:{x:430,y:800},impactIntensity:.8});
   const repeated=R.inspect(c);
   R.draw(c,{...base,now:176,reduced:true,impactSeq:2,impact:{x:430,y:800},impactIntensity:1});const reduced=R.inspect(c);
   R.draw(c,{...base,now:192,impactSeq:2,matchID:'new-match'});const restarted=R.inspect(c);
   R.reset(c);const times=[];
   for(let frame=0;frame<600;frame++){
    const now=frame*1000/60,angle=now/600;
    const sample={...base,now,puck:{x:500+250*Math.sin(angle),y:800+240*Math.cos(angle),vx:700*Math.cos(angle),vy:-700*Math.sin(angle)},impactSeq:Math.floor(frame/60),impact:{x:56,y:800},impactIntensity:.7};
    const start=performance.now();R.draw(c,sample);times.push(performance.now()-start);
   }
   times.sort((a,b)=>a-b);
   return {version:R.version,sampleCounts,firstImpact:first,repeatedImpact:repeated,reduced,restarted,benchmark:{frames:600,meanCpuSubmitMs:times.reduce((a,b)=>a+b,0)/times.length,p95CpuSubmitMs:times[Math.floor(times.length*.95)],...R.inspect(c)},realCanvas:R.inspect(document.querySelector('#gameCanvas').getContext('2d'))};
  });
  for(const item of report.sampleCounts){assert(item.trailSamples>=8&&item.trailSamples<=12);assert.equal(item.surfaceBuilds,1);assert.equal(item.spriteBuilds,3);}
  assert.equal(report.firstImpact.activeImpacts,1);assert.equal(report.repeatedImpact.activeImpacts,1);assert.equal(report.reduced.activeImpacts,0);assert.equal(report.reduced.trailSamples,0);assert.equal(report.restarted.activeImpacts,0);assert.equal(report.benchmark.surfaceBuilds,1);assert.equal(report.benchmark.spriteBuilds,3);assert.equal(errors.length,0);
  report.errors=errors;report.passed=true;report.note='Actual headless Chromium; benchmark measures Canvas command submission CPU time, not GPU completion or device frame latency.';
  fs.writeFileSync(path.join(__dirname,'../docs/browser-renderer.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();await app.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
