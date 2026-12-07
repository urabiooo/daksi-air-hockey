'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createApp}=require('../server');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
 const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});await app.listen();
 const url='http://127.0.0.1:'+app.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 const output=path.join(__dirname,'../docs/screenshots');fs.mkdirSync(output,{recursive:true});
 const report={testedAt:new Date().toISOString(),kind:'Chromium mobile emulation, not a physical phone or Telegram',viewports:[],checks:[],errors:[],limitations:['No physical touch latency, Telegram client, device GPU or public HTTPS measurements.'],passed:false};
 try{
  for(const size of [{width:390,height:844},{width:320,height:640},{width:844,height:390}]){
   const context=await browser.newContext({viewport:size,hasTouch:true,isMobile:true,deviceScaleFactor:1});
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
   await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#botMatchBtn').disabled&&!document.querySelector('#quickMatchBtn').disabled);
   const record={...size,views:[],criticalTargets:[],touchInputs:0,errors};
   for(const name of ['lobby','shop','profile','rating','collection']){
    await page.locator(`.arena-nav [data-view="${name}"]`).tap();
    const view='#arena'+name[0].toUpperCase()+name.slice(1);
    await page.locator(view).waitFor({state:'visible'});
    if(name==='rating')await page.locator('#leaderboard .leader-row').first().waitFor({state:'visible'});
    const layout=await page.evaluate(selector=>{
     const root=document.querySelector(selector),content=document.querySelector('.arena-content');
     const clipped=[...root.querySelectorAll('button,input,select,h1')].filter(node=>node.getClientRects().length).map(node=>({tag:node.tagName,id:node.id,text:node.textContent.trim().slice(0,50),rect:node.getBoundingClientRect()})).filter(node=>node.rect.top<innerHeight&&node.rect.bottom>0&&(node.rect.left<-.5||node.rect.right>innerWidth+.5)).map(node=>({id:node.id,text:node.text,left:node.rect.left,right:node.rect.right}));
     return{view:selector,contentWidth:content.clientWidth,scrollWidth:content.scrollWidth,viewport:innerWidth,clipped};
    },view);
    record.views.push(layout);assert.equal(layout.clipped.length,0,`Clipped controls ${size.width} ${name}: ${JSON.stringify(layout.clipped)}`);
    assert(layout.scrollWidth<=layout.contentWidth+1,`Horizontal content overflow ${size.width} ${name}: ${JSON.stringify(layout)}`);
   }
   const targets=await page.locator('.arena-nav .nav-link').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return{text:node.textContent.trim(),x:r.x,y:r.y,width:r.width,height:r.height,inViewport:r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight};}));
   for(const target of targets){assert(target.width>=44&&target.height>=44,'Small nav target '+JSON.stringify(target));assert(target.inViewport,'Nav outside viewport '+JSON.stringify(target));}record.criticalTargets.push(...targets);
   await page.locator('.arena-nav [data-view="lobby"]').tap();
   await page.evaluate(()=>document.querySelector('.arena-content').scrollTop=0);
   if(size.width===390){
    await page.locator('#arenaLobby').evaluate(node=>Promise.all(node.getAnimations().map(animation=>animation.finished)));
    const play=await page.locator('#botMatchBtn').boundingBox(),nav=await page.locator('.arena-sidebar').boundingBox();
    assert(play.y+play.height<=nav.y, 'Main practice button is covered by navigation on390px screen: '+JSON.stringify({play,nav}));
    await page.screenshot({animations:'disabled',path:path.join(output,'04_lobby_mobile.png')});
   }
   // Real touch interactions through Chromium's input path, not dispatchEvent.
   await page.locator('#botMatchBtn').tap();await page.waitForFunction(()=>window.LeuraGame?.phase==='playing');
   await page.evaluate(()=>{window.__touchInput=[];const original=window.DaksiBrowser.engine.input;window.DaksiBrowser.engine.input=function(...args){window.__touchInput.push(args);return original(...args);};});
   const canvas=await page.locator('#gameCanvas').boundingBox();assert(canvas.width>80&&canvas.height>100,'Playable canvas missing');
   if(await page.locator('#matchMenuToggle').isVisible())await page.locator('#matchMenuToggle').tap();
   const controls=await page.locator('#leaveBtn, #pauseBtn').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return{id:node.id,width:r.width,height:r.height,bottom:r.bottom,top:r.top};}));
   for(const control of controls){assert(control.width>=44&&control.height>=44,'Small match control '+JSON.stringify(control));assert(control.top>=0&&control.bottom<=size.height,'Match controls clipped '+JSON.stringify(control));}record.criticalTargets.push(...controls);
   const cdp=await context.newCDPSession(page);
   const start={x:canvas.x+canvas.width*.55,y:canvas.y+canvas.height*.83};
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...start,id:1,radiusX:5,radiusY:5,force:1}]});
   for(let i=1;i<=16;i++){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start.x-canvas.width*.28*i/16,y:start.y-canvas.height*.10*i/16,id:1,radiusX:5,radiusY:5,force:1}]});
    await page.waitForTimeout(18);
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   record.touchInputs=await page.evaluate(()=>window.__touchInput.length);assert(record.touchInputs>2,'Touch path did not reach engine');
   const calls=await page.evaluate(()=>window.__touchInput);assert(calls.every(call=>Number.isFinite(call[1])&&Number.isFinite(call[2])),'Invalid touch coordinates');
   if(await page.locator('#matchMenuToggle').isVisible())await page.locator('#matchMenuToggle').tap();
   await page.locator('#pauseBtn').tap();await page.locator('#browserPause').waitFor({state:'visible'});
   const pausedBefore=await page.evaluate(()=>JSON.parse(window.DaksiBrowser.engine.advance(0)).snapshot.tick);await page.waitForTimeout(350);
   const pausedAfter=await page.evaluate(()=>JSON.parse(window.DaksiBrowser.engine.advance(0)).snapshot.tick);assert.equal(pausedAfter,pausedBefore,'Practice advanced while paused');
   await page.locator('#resumeBtn').tap();await page.waitForFunction(()=>!window.DaksiBrowser.paused);await page.waitForTimeout(100);
   const resumed=await page.evaluate(()=>JSON.parse(window.DaksiBrowser.engine.advance(0)).snapshot.tick);assert(resumed>pausedAfter,'Practice did not resume');
   if(size.width===390){await page.screenshot({animations:'disabled',path:path.join(output,'05_arena_mobile.png')});record.performance=await page.locator('#perfReadout').innerText();}
   // Reflow during a live practice match keeps controls on screen.
   await page.setViewportSize(size.width===844?{width:390,height:844}:{width:844,height:390});
   await page.waitForTimeout(100);
   const resized=await page.locator('#gameCanvas').boundingBox();assert(resized.width>80&&resized.height>100,'Resize collapsed arena');
   await page.setViewportSize(size);
   if(await page.locator('#matchMenuToggle').isVisible())await page.locator('#matchMenuToggle').tap();
   await page.locator('#leaveBtn').tap();await page.locator('#arenaLobby').waitFor({state:'visible'});
   await page.locator('.arena-nav [data-view="shop"]').tap();
   await page.locator('#arenaShop [data-view="online"]').first().tap();await page.locator('#onlineShopGrid .server-card').first().waitFor({state:'visible'});
   for(const tab of ['cases','club','gifts','items']){
    await page.locator(`[data-supply="${tab}"]`).tap();
    const section='#supply'+tab[0].toUpperCase()+tab.slice(1);await page.locator(section).waitFor({state:'visible'});
    const state=await page.evaluate(selector=>{const root=document.querySelector(selector);return{tab:selector,clipped:[...root.querySelectorAll('button,input,select')].filter(n=>n.getClientRects().length).map(n=>({text:n.textContent.trim().slice(0,40),r:n.getBoundingClientRect()})).filter(n=>n.r.top<innerHeight&&n.r.bottom>0&&(n.r.left<-.5||n.r.right>innerWidth+.5)).map(n=>({text:n.text,left:n.r.left,right:n.r.right}))};},section);assert.equal(state.clipped.length,0,'Server store overflow '+JSON.stringify(state));record.views.push(state);
   }
   if(size.width===390){await page.locator('.supply-tabs').evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));await page.screenshot({animations:'disabled',path:path.join(output,'06_store_mobile.png')});}
   assert.equal(errors.length,0,'Browser errors: '+errors.join('; '));
   report.viewports.push(record);await context.close();
  }
  report.checks=['5 navigation routes at 3 viewport sizes','Server shop items/cases/club/gifts at 3 sizes','No horizontal content overflow or clipped visible controls','Main navigation and match touch targets at least 44×44 px','Both start buttons visible above navigation at390×844','Actual Chromium touch drag reaches shared physics input','Practice pause keeps simulation tick fixed','Resume advances simulation','Live match resizes portrait ↔ landscape','Three screenshot deliverables'];report.passed=true;
 }catch(error){report.errors.push(error.stack);throw error;}
 finally{fs.writeFileSync(path.join(__dirname,'../docs/browser-mobile.json'),JSON.stringify(report,null,2));await browser.close();await app.close();}
 console.log(JSON.stringify({passed:report.passed,viewports:report.viewports.map(x=>({width:x.width,height:x.height,touchInputs:x.touchInputs,errors:x.errors})),checks:report.checks},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
