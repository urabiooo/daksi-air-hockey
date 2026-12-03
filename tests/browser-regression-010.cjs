'use strict';
// LEURA 0.10 regression: own real Chromium process + local server, synthetic Telegram shell.
// Touch events travel through Chromium/CDP, not DOM dispatchEvent. This is not a physical device test.
const {chromium}=require('playwright');
const {createApp}=require('../server');
const {createHmac}=require('node:crypto');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const BOT='123456789:synthetic_010_mobile_fixture_no_external_calls';
const report={testedAt:new Date().toISOString(),version:'0.10.0',scope:'Real headless Chromium, emulated mobile touch, synthetic Telegram.WebApp shell and localhost HTTP backend. No physical input latency, Telegram device GPU or public HTTPS claims.',checks:[],viewports:[],pageErrors:[],consoleErrors:[],externalRequests:[],success:false};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function signed(id){const user={id,first_name:'QA TOUCH '+id};const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify(user)});const text=[...p].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join('\n');p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(BOT).digest()).update(text).digest('hex'));return{initData:p.toString(),user};}
function telegramStub(fixture){
 const events=new Map(),backs=new Set(),state={ready:false,expanded:false,verticalSwipesDisabled:false,closingConfirmation:false};
 const app={initData:fixture.initData,initDataUnsafe:{user:fixture.user},version:'8.0',platform:'android',colorScheme:'dark',themeParams:{bg_color:'#101211'},safeAreaInset:{top:24,bottom:16,left:0,right:0},contentSafeAreaInset:{top:28,bottom:18,left:0,right:0},get viewportHeight(){return innerHeight},get viewportStableHeight(){return innerHeight},ready(){state.ready=true},expand(){state.expanded=true},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},disableVerticalSwipes(){state.verticalSwipesDisabled=true},enableVerticalSwipes(){state.verticalSwipesDisabled=false},enableClosingConfirmation(){state.closingConfirmation=true},disableClosingConfirmation(){state.closingConfirmation=false},onEvent(name,fn){if(!events.has(name))events.set(name,new Set());events.get(name).add(fn)},offEvent(name,fn){events.get(name)?.delete(fn)},BackButton:{show(){},hide(){},onClick(fn){backs.add(fn)},offClick(fn){backs.delete(fn)}},HapticFeedback:{impactOccurred(){},notificationOccurred(){},selectionChanged(){}}};
 window.Telegram={WebApp:app};window.__tg010={state,emit(name){for(const fn of events.get(name)||[])fn()},back(){for(const fn of backs)fn()}};
}
async function eventually(predicate,label,ms=10000){const until=Date.now()+ms;while(Date.now()<until){if(await predicate())return;await pause(30);}throw Error('Timed out: '+label);}
function ok(name,detail={}){report.checks.push({name,passed:true,...detail});console.log('PASS',name);}
async function snapshot(page){return page.evaluate(()=>{const e=window.DaksiBrowser?.engine||window.LeuraPracticeEngine;if(!e?.getSnapshot)throw Error('New practice engine must provide defensive getSnapshot()');const s=e.getSnapshot();return s?.snapshot||s;});}
async function touch(cdp,type,point,id=1){await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:point?[{x:point.x,y:point.y,id,radiusX:5,radiusY:5,force:1}]:[]});}
async function layout(page,label){
 const r=await page.evaluate(()=>{
  const style=getComputedStyle(document.documentElement),rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
  return{viewport:{width:innerWidth,height:innerHeight},safe:{top:parseFloat(style.getPropertyValue('--arena-safe-top'))||0,bottom:parseFloat(style.getPropertyValue('--arena-safe-bottom'))||0,left:parseFloat(style.getPropertyValue('--arena-safe-left'))||0,right:parseFloat(style.getPropertyValue('--arena-safe-right'))||0},canvas:rect(document.querySelector('#gameCanvas')),controls:[...document.querySelectorAll('#leaveBtn,#pauseBtn,#fullscreenBtn,#matchSettingsBtn')].filter(n=>n.getClientRects().length).map(n=>({id:n.id,...rect(n)})),scrollWidth:document.documentElement.scrollWidth};
 });
 assert(r.canvas.width>=80&&r.canvas.height>=128,label+' arena too small '+JSON.stringify(r));
 assert(Math.abs(r.canvas.width/r.canvas.height-.625)<.015,label+' arena aspect distorted '+JSON.stringify(r.canvas));
 assert(r.canvas.x>=r.safe.left-1&&r.canvas.right<=r.viewport.width-r.safe.right+1,label+' arena horizontal safe bounds '+JSON.stringify(r));
 assert(r.canvas.y>=r.safe.top-1&&r.canvas.bottom<=r.viewport.height-r.safe.bottom+1,label+' arena vertical safe bounds '+JSON.stringify(r));
 for(const c of r.controls){assert(c.width>=44&&c.height>=44,label+' small touch target '+JSON.stringify(c));assert(c.x>=r.safe.left-1&&c.right<=r.viewport.width-r.safe.right+1,label+' clipped target '+JSON.stringify(c));assert(c.y>=r.safe.top-1&&c.bottom<=r.viewport.height-r.safe.bottom+1,label+' target outside safe vertical area '+JSON.stringify({c,safe:r.safe,viewport:r.viewport}));}
 assert(r.scrollWidth<=r.viewport.width+1,label+' horizontal page overflow');return r;
}
(async()=>{
 let app,browser,currentPage,stage='startup';
 try{
  app=createApp({port:0,dbPath:':memory:',env:{BOT_TOKEN:BOT,ALLOW_DEV_AUTH:'false'},logger:false});await app.listen();const url='http://127.0.0.1:'+app.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  let identity=5100;
  for(const spec of [{width:390,height:844,reduced:false},{width:320,height:568,reduced:false},{width:568,height:320,reduced:true}]){
   stage='boot_'+spec.width;const context=await browser.newContext({viewport:{width:spec.width,height:spec.height},hasTouch:true,isMobile:true,deviceScaleFactor:2,reducedMotion:spec.reduced?'reduce':'no-preference'});
   await context.addInitScript(telegramStub,signed(++identity));
   await context.route('**/*',route=>{if(new URL(route.request().url()).origin!==url){report.externalRequests.push(route.request().url());return route.abort();}return route.continue();});
   const page=currentPage=await context.newPage();page.on('pageerror',e=>report.pageErrors.push({stage,message:e.message}));page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push({stage,message:m.text()});});
   await page.goto(url);await page.waitForFunction(()=>window.LeuraGame&&window.LeuraOnline?.getProfile()&&!document.querySelector('#botMatchBtn').disabled);
   assert.equal(await page.evaluate(()=>window.__tg010.state.verticalSwipesDisabled),false,'Lobby should allow native swipes');
   if(spec.width===390){
    const corners=await page.evaluate(()=>{
     const P=window.LeuraPhysics;
     return [{name:'bottom-right',side:'blue',px:908,py:1486,mx:870,my:1448},{name:'bottom-left',side:'blue',px:92,py:1486,mx:130,my:1448},{name:'top-right',side:'red',px:908,py:114,mx:870,my:152},{name:'top-left',side:'red',px:92,py:114,mx:130,my:152}].map(f=>{
      const m=P.createMatch({id:'browser-corner-'+f.name,countdown:0});m.serveNeeded=false;const mallet=m[f.side];mallet.x=mallet.targetX=f.mx;mallet.y=mallet.targetY=f.my;m.puck={x:f.px,y:f.py,vx:0,vy:0};P.step(m);
      const cleared=Math.hypot(m.puck.x-mallet.x,m.puck.y-mallet.y);for(let i=0;i<120;i++)P.step(m);
      return{name:f.name,clearedDistance:cleared,displacement:Math.hypot(m.puck.x-f.px,m.puck.y-f.py),recoveries:m.constraintRecoveries,score:m.score,puck:m.puck};
     });
    });
    for(const c of corners){assert(c.clearedDistance>=109.99,'Corner overlap remained '+JSON.stringify(c));assert(c.displacement>36,'Puck remains trapped '+JSON.stringify(c));assert.deepEqual(c.score,{blue:0,red:0});}
    report.cornerFixtures=corners;ok('Shared browser solver frees all four puck/mallet corner traps',{fixture:'Isolated deterministic shared-engine states in Chromium; not a physical device or forged match result.'});
   }
   if(spec.width>spec.height)await page.evaluate(()=>{window.Telegram.WebApp.safeAreaInset={top:0,bottom:0,left:18,right:18};window.Telegram.WebApp.contentSafeAreaInset={top:0,bottom:8,left:12,right:12};window.__tg010.emit('safeAreaChanged')});
   const record={...spec,checks:[],inputAcks:[],layouts:[]};
   await page.evaluate(()=>{window.__render010=[];const draw=window.DaksiArenaRenderer.draw;window.DaksiArenaRenderer.draw=function(c,s){window.__render010.push({reduced:s.reduced,time:performance.now()});if(window.__render010.length>200)window.__render010.shift();return draw.call(this,c,s)}});
   stage='countdown_hold_'+spec.width;
   await page.locator('#botMatchBtn').tap();await page.waitForFunction(()=>['countdown','playing'].includes(window.LeuraGame.phase));
   assert.equal(await page.evaluate(()=>window.__tg010.state.verticalSwipesDisabled),true,'Match should disable native swipes');
   const initialLayout=await layout(page,'initial '+spec.width);record.layouts.push(initialLayout);
   const canvas=initialLayout.canvas,cdp=await context.newCDPSession(page);
   const held={x:canvas.x+canvas.width*.25,y:canvas.y+canvas.height*.82};
   const sentDuringCountdown=await page.evaluate(()=>window.LeuraGame.phase==='countdown');
   await touch(cdp,'touchStart',held);await page.waitForFunction(()=>window.LeuraGame.phase==='playing');await pause(250);
   const heldSnapshot=await snapshot(page);assert(Math.abs(heldSnapshot.blue.x-250)<40,'Stationary held touch target lost across countdown '+JSON.stringify({phase:heldSnapshot.phase,blue:heldSnapshot.blue}));
   assert((heldSnapshot.input_ack||0)>0,'Touch not acknowledged');record.inputAcks.push(heldSnapshot.input_ack);record.checks.push({name:'held_target',sentDuringCountdown});
   stage='touch_corners_'+spec.width;
   for(const [x,y]of[[.93,.95],[.08,.95],[.92,.56],[.08,.56],[.5,.8]]){
    await touch(cdp,'touchMove',{x:canvas.x+canvas.width*x,y:canvas.y+canvas.height*y});await pause(110);const s=await snapshot(page);
    assert(s.blue.x>=130-.01&&s.blue.x<=870+.01&&s.blue.y>=874-.01&&s.blue.y<=1448+.01,'Touch escaped player half');
    assert([s.puck.x,s.puck.y,s.puck.vx||0,s.puck.vy||0].every(Number.isFinite),'Nonfinite puck');record.inputAcks.push(s.input_ack);
   }
   await touch(cdp,'touchCancel');assert(record.inputAcks.at(-1)>record.inputAcks[0],'Dragging did not advance input acknowledgment');
   ok('Touch hold/countdown and player-half corners '+spec.width+'×'+spec.height,{sentDuringCountdown,acceptedInputs:record.inputAcks.at(-1)});

   stage='pause_suspend_'+spec.width;
   await page.locator('#pauseBtn').tap();await page.locator('#browserPause').waitFor({state:'visible'});const paused=await snapshot(page);await pause(450);const still=await snapshot(page);assert.equal(still.tick,paused.tick);assert.deepEqual(still.puck,paused.puck);
   await page.locator('#resumeBtn').tap();await pause(150);assert((await snapshot(page)).tick>still.tick);
   await page.evaluate(()=>window.__tg010.emit('deactivated'));await page.waitForFunction(()=>window.DaksiBrowser.paused);const deactivated=await snapshot(page);await pause(400);assert.equal((await snapshot(page)).tick,deactivated.tick);
   await page.evaluate(()=>window.__tg010.emit('activated'));await pause(50);assert.equal((await snapshot(page)).tick,deactivated.tick,'Activated hidden game jumped before explicit resume');
   await page.locator('#resumeBtn').tap();await pause(150);const resumed=await snapshot(page);assert(resumed.tick>deactivated.tick&&resumed.tick-deactivated.tick<80,'Excessive simulation jump after resume');
   ok('Pause and Telegram fixture suspend retain physics state '+spec.width+'×'+spec.height,{resumeTicks:resumed.tick-deactivated.tick});

   stage='settings_back_'+spec.width;
   await page.locator('#matchSettingsBtn').tap();await page.locator('#settingsModal').waitFor({state:'visible'});assert.equal(await page.evaluate(()=>window.DaksiBrowser.paused),true);
   await page.locator('#touchLift').selectOption('60');assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('leura.settings')).touchLift),60);
   await page.evaluate(()=>window.__tg010.back());await page.locator('#settingsModal').waitFor({state:'hidden'});assert.equal(await page.locator('#game').isVisible(),true);assert.equal(await page.locator('#browserPause').isVisible(),true);
   await page.evaluate(()=>window.__tg010.back());assert.equal(await page.locator('#game').isVisible(),true);assert.equal(await page.evaluate(()=>window.DaksiBrowser.paused),true,'Restored native Back must keep practice paused');
   assert.equal(await page.evaluate(()=>window.DaksiArena.touchLift()),60);await page.locator('#resumeBtn').tap();
   ok('In-match touch offset setting persists and native Back restores paused game '+spec.width+'×'+spec.height);

   stage='live_resize_'+spec.width;
   const rotated=spec.width>spec.height?{width:320,height:568}:{width:568,height:320};await page.setViewportSize(rotated);
   await page.evaluate(({width,height})=>{const horizontal=width>height;window.Telegram.WebApp.safeAreaInset=horizontal?{top:0,bottom:0,left:18,right:18}:{top:24,bottom:16,left:0,right:0};window.Telegram.WebApp.contentSafeAreaInset=horizontal?{top:0,bottom:8,left:12,right:12}:{top:28,bottom:18,left:0,right:0};window.__tg010.emit('viewportChanged');window.__tg010.emit('safeAreaChanged')},rotated);
   await pause(150);record.layouts.push(await layout(page,'rotated from '+spec.width));
   await page.setViewportSize({width:spec.width,height:spec.height});await page.evaluate(({width,height})=>{const horizontal=width>height;window.Telegram.WebApp.safeAreaInset=horizontal?{top:0,bottom:0,left:18,right:18}:{top:24,bottom:16,left:0,right:0};window.Telegram.WebApp.contentSafeAreaInset=horizontal?{top:0,bottom:8,left:12,right:12}:{top:28,bottom:18,left:0,right:0};window.__tg010.emit('viewportChanged');window.__tg010.emit('safeAreaChanged')},spec);await pause(120);
   ok('Live orientation reflow keeps arena and touch controls in safe area '+spec.width+'×'+spec.height);

   stage='motion_performance_'+spec.width;
   await pause(1100);record.performance=await page.locator('#perfReadout').innerText();record.diagnostics=await page.evaluate(()=>window.LeuraGame.getDiagnostics?.()||null);
   const m=record.performance.match(/ввод→кадр (-?[0-9.]+)/);if(m)assert(Number(m[1])>=0,'Negative input-to-frame measurement');assert(!/NaN|Infinity/.test(record.performance),'Invalid performance display');
   const renderFlags=await page.evaluate(()=>window.__render010.map(r=>r.reduced));assert(renderFlags.length>0,'Renderer not called');if(spec.reduced){assert(renderFlags.every(Boolean),'Reduced-motion preference not forwarded to renderer');assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('reduce-motion')),true);}
   record.renderer=await page.evaluate(()=>window.DaksiArenaRenderer.inspect?.(document.querySelector('#gameCanvas').getContext('2d'))||null);
   if(record.renderer){assert(record.renderer.surfaceBuilds<10,'Static surface rebuilt excessively');if(spec.reduced){assert.equal(record.renderer.trailSamples,0);assert.equal(record.renderer.activeImpacts,0);}}
   record.latest=await snapshot(page);assert(Number.isFinite(record.latest.tick));report.viewports.push(record);
   await page.locator('#leaveBtn').tap();await page.locator('#arenaLobby').waitFor({state:'visible'});assert.equal(await page.evaluate(()=>window.__tg010.state.verticalSwipesDisabled),false,'Lobby swipe mode must restore after match');
   await page.reload();await page.waitForFunction(()=>window.DaksiArena&&window.LeuraGame);assert.equal(await page.evaluate(()=>window.DaksiArena.touchLift()),60,'Touch offset lost after reload');
   await context.close();currentPage=null;
  }
  ok('Reduced motion reaches Canvas renderer and performance measurements stay finite',{note:'Event-handler-to-frame and emulated browser timings, not physical touch latency.'});
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);assert.deepEqual(report.externalRequests,[]);ok('No browser exceptions, console errors or external requests');report.success=true;fs.rmSync(path.join(__dirname,'../docs/screenshots/regression010_failure.png'),{force:true});
 }catch(error){report.failure={stage,message:error.message,stack:error.stack};console.error(error);process.exitCode=1;if(currentPage){try{fs.mkdirSync(path.join(__dirname,'../docs/screenshots'),{recursive:true});await currentPage.screenshot({path:path.join(__dirname,'../docs/screenshots/regression010_failure.png')});}catch{}}}
 finally{if(browser)await browser.close();if(app)await app.close();fs.mkdirSync(path.join(__dirname,'../docs'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../docs/browser-regression-010.json'),JSON.stringify(report,null,2));}
})();
