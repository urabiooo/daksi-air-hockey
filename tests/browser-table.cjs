'use strict';
// Local Chromium multi-touch and deterministic match-end fixtures, no real accounts.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright'),{createApp}=require('../server');
(async()=>{
 const app=createApp({port:0,host:'127.0.0.1',env:{ALLOW_DEV_AUTH:'true'},dbPath:':memory:',logger:false});
 let browser;
 try{
  await app.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-gpu']});
  const base='http://127.0.0.1:'+app.address().port;
  const u=app.store.createUser({id:'local_table',name:'Дакси',dev:true});
  const errors=[],sockets=[];
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)});p.setDefaultTimeout(7500);
  p.on('websocket',s=>sockets.push(s.url()));
  await p.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(u.id));
  await p.goto(base);await p.waitForFunction(()=>window.LeuraOnline?.getProfile()?.name);
  const original=app.store.user(u.id);
  const shot=async n=>{
   await p.waitForTimeout(140);
   if(process.env.TOUR_QA)await p.screenshot({path:path.join(process.env.TOUR_QA,n+'51.jpg'),quality:94});
  };
  await p.evaluate(()=>{
   const create=LeuraPhysics.createMatch;
   LeuraPhysics.createMatch=options=>window.testMatch=create(options);
   const draw=DaksiArenaRenderer.draw;
   DaksiArenaRenderer.draw=(c,s)=>{if(s.tablePlayers&&c.canvas.id==='tableIce')window.testPuck=s.puckId;draw(c,s)};
  });
  const click=s=>p.tap(s);
  await shot('home');await click('#tableOpen');await p.waitForSelector('#tableSetup');await shot('setup');
  for(const [width,height] of [[320,568],[844,390],[390,844]]){
   await p.setViewportSize({width,height});await shot('setup'+width);
   assert(await p.evaluate(()=>{const e=document.getElementById('tableSetup');return e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1}));
  }
  for(const side of ['red','blue']){
   const selector='#tableSetup [data-seat='+side+']';
   const before=await p.innerText(selector+' b');
   await click(selector+' button:last-child');assert.notEqual(before,await p.innerText(selector+' b'));
  }
  await click('[data-limit="3"]');await click('#tableStart');await p.waitForSelector('#tableIce');
  const box=await p.locator('#tableIce').boundingBox();
  const client=await p.context().newCDPSession(p);
  const touch=(type,...points)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([id,x,y])=>({id,x:box.x+x*box.width,y:box.y+y*box.height}))});
  await touch('touchStart',[1,.3,.2],[2,.7,.8]);
  await touch('touchMove',[1,.2,.3],[2,.8,.7]);
  await p.waitForFunction(()=>testMatch.red.targetX<230&&testMatch.blue.targetX>770);
  await touch('touchMove',[1,.22,.78],[2,.78,.22]);
  await p.waitForFunction(()=>testMatch.red.targetY===887&&testMatch.blue.targetY===1053);
  await touch('touchCancel');
  await p.waitForFunction(()=>testMatch.phase==='playing');
  for(const [side,key] of [['blue','star'],['red','wow']]){
   const host='#tableBoard [data-controller='+side+']';
   await click(host+' .emoteOpen');
   await click(host+' [data-emote='+key+']');
   await p.waitForSelector('#tableBoard [data-place='+side+']');
  }
  assert.equal(await p.locator('#tableBoard .emoteOpen:disabled').count(),2);
  const face=await p.evaluate(()=>testPuck);
  await shot('match');
  await p.evaluate(()=>window.dispatchEvent(new Event('blur')));await p.waitForSelector('#tableMenu');
  const tick=await p.evaluate(()=>testMatch.tick);
  await shot('pause');assert.equal(tick,await p.evaluate(()=>testMatch.tick));
  await click('#tableResume');
  for(let i=1;i<=3;i++){
   await p.waitForFunction(()=>testMatch.phase==='playing');
   await p.waitForTimeout(260);
   await p.evaluate(()=>{
    const m=testMatch;
    Object.assign(m.red,{x:220,targetX:220});
    Object.assign(m.puck,{x:500,y:280,vx:0,vy:-1750});
   });
   await p.waitForFunction(n=>testMatch.score.blue===n,i);
   if(i===1){assert.notEqual(face,await p.evaluate(()=>testPuck));await shot('goal');}
  }
  await p.waitForSelector('#tableAgain');await shot('over');
  await click('#tableReplay');await p.waitForSelector('#clipDialog[open]');
  await p.locator('#clipMeter').evaluate(e=>{e.value='.36';e.dispatchEvent(new Event('input'))});
  await shot('film');assert.equal(await p.inputValue('#clipMeter'),'0.36');
  await click('#clipPause');await p.waitForFunction(()=>document.querySelector('#clipMeter').valueAsNumber>.36);
  await click('#clipCue');
  assert.equal(Number(await p.inputValue('#clipMeter')),1);
  for(const [width,height] of [[320,568],[844,390],[390,844]]){
   await p.setViewportSize({width,height});await shot('film'+width);
   assert(await p.locator('#clipDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  await click('#clipDone');await click('#tableAgain');
  await p.waitForFunction(()=>testMatch.phase==='countdown'&&testMatch.score.blue===0);
  await p.setViewportSize({width:844,height:390});await shot('landscape');
  const wide=await p.locator('#tableIce').boundingBox();
  assert(wide.width>wide.height);
  await p.touchscreen.tap(wide.x+wide.width*.2,wide.y+wide.height*.3);
  await p.waitForFunction(()=>testMatch.blue.targetX<350&&testMatch.blue.targetY>1450);
  await click('#tablePause');await click('#tableLeave');await p.waitForSelector('#table51',{state:'hidden'});
  assert.deepEqual(sockets,[]);assert.deepEqual(errors,[]);
  const final=app.store.user(u.id);
  for(const k of ['rating','balance','equipped','inventory'])assert.deepEqual(final[k],original[k]);
  console.log('Table OK: two pointers, crossing, cancel, puck changes, pause, goals, replay, rematch, landscape, no network match or rewards.');
 }finally{await browser?.close();await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
