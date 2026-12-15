'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-gpu']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);
  await p.goto(pathToFileURL(path.resolve('LEURA_PLAY.html')).href);
  await p.click('#botMatchBtn');
  await p.waitForFunction(()=>window.LeuraGame?.phase==='playing');
  const diag=()=>p.evaluate(()=>LeuraGame.getDiagnostics());
  const cdp=await p.context().newCDPSession(p);
  const target=await p.locator('#gameCanvas').boundingBox();
  const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:target.x+x*target.width,y:target.y+y*target.height}]});
  await touch('touchStart',.5,.8);
  for(let i=0;i<165;i++)await touch('touchMove',.5+.25*Math.sin(i/15),.8+.06*Math.sin(i/18));
  await touch('touchEnd');
  const m=(await diag()).metrics;console.log('practice',m);assert(m.samples>20&&m.inputToRenderP95!==null);
  await p.click('#rinkMenu');await p.waitForSelector('#browserPause:visible');
  const t=(await diag()).snapshot.tick;await p.waitForTimeout(600);
  await p.setViewportSize({width:320,height:680});await p.waitForTimeout(200);
  assert.equal((await diag()).snapshot.tick,t);assert((await diag()).paused);
  await p.click('#resumeBtn');await p.waitForFunction(t=>LeuraGame.getDiagnostics().snapshot.tick>t,t);
  assert(await p.isVisible('#rinkClock'));assert.deepEqual(errors,[]);console.log('pause, resize, resume OK',t);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
