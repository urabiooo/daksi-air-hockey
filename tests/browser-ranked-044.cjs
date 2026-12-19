'use strict';
// Exercise the shipped WebSocket client under delay on BOTH legs. All players
// and matches are temporary and belong to this isolated in-memory test server.
const {chromium}=require('playwright');
const {createApp}=require('../server');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const app=createApp({host:'127.0.0.1',port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false,botWaitMs:2200,afkMs:20000});
 let browser;
 await app.listen();
 const timers=new Set();
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-gpu']});
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  p.setDefaultTimeout(10500);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.text().startsWith('LEURA message:'))errors.push(m.text())});
  const user=app.store.createUser({id:'rank_44',name:'Игрок',dev:true});
  await p.addInitScript(token=>{
   sessionStorage.setItem('leura.dev.session',token);
   localStorage.setItem('leura.comfort',JSON.stringify({control:'direct'}));
  },app.store.session(user.id));
  const shot=async n=>{if(process.env.LEURA_BROWSER_QA_DIR)await p.screenshot({path:path.join(process.env.LEURA_BROWSER_QA_DIR,n+'.jpg'),quality:94})};
  let plans=0;
  await p.routeWebSocket(/\/ws\?/,client=>{
   const server=client.connectToServer();
   const delayed=(dest,ms)=>{
    const fifo=[];
    let i=0;
    const run=()=>{
     if(!fifo.length)return;
     const timer=setTimeout(()=>{
      timers.delete(timer);
      while(fifo.length&&fifo[0].at<=performance.now()){
       const entry=fifo.shift();
       if(entry.close)dest.close(entry.close);
       else dest.send(entry.msg);
      }
      run();
     },Math.max(1,Math.ceil(fifo[0].at-performance.now())));
     timers.add(timer);
    };
    return (msg,close)=>{
     const delay=ms+[0,3,7,28,5,0,10,1,1][++i%9];
     fifo.push({msg,close,at:performance.now()+delay});
     if(fifo.length===1)run();
    };
   };
   client.onMessage(delayed(server,45));
   const send=delayed(client,55);
   // WebSocket preserves order, including delivery of the final result before close.
   server.onClose((code,reason)=>send(null,{code,reason}));
   server.onMessage(msg=>{
    const packet=JSON.parse(msg);
    if(packet.extra?.bot_state?.red)plans++;
    send(msg);
   });
  });
  await p.goto('http://127.0.0.1:'+app.address().port);
  await p.tap('#quickMatchBtn:enabled');
  await p.waitForSelector('#queueHint44:visible');
  await shot('search');
  await p.tap('#stopQueue44');
  await p.waitForSelector('#home.active');
  await p.waitForTimeout(300);
  assert.equal(app.rooms.size,0);
  await p.tap('#quickMatchBtn:enabled');
  await p.waitForFunction(()=>window.LeuraGame.phase==='playing');
  await p.waitForSelector('#net44:visible');
  const diag=await p.evaluate(()=>LeuraGame.getDiagnostics());
  assert.equal(diag.metrics.botPrediction,true);
  assert(diag.metrics.rtt>=95&&diag.metrics.leadMs>=95);
  const room=app.rooms.get(diag.matchID);assert(room.bots.red);
  await shot('ranked');
  // A repeated drag within max mallet speed. Collect the drawn positions
  // with the active pointer target on the same display frame.
  const frames=await p.evaluate(async()=>{
    const canvas=document.getElementById('gameCanvas'),rect=canvas.getBoundingClientRect();
    const points=[],draw=DaksiArenaRenderer.draw;
    DaksiArenaRenderer.draw=function(c,s){
     if(s.phase==='playing'&&s.pointerActive&&s.target)points.push({x:s.local.x,aim:s.target.x,t:s.now});
     return draw.call(this,c,s);
    };
    function event(kind,x){
     canvas.dispatchEvent(new PointerEvent(kind,{bubbles:true,pointerType:'touch',pointerId:15,button:0,clientX:rect.left+x/1000*rect.width,clientY:rect.top+.86*rect.height}));
    }
    const start=performance.now();event('pointerdown',500);
    while(performance.now()-start<2750){
     await new Promise(resolve=>requestAnimationFrame(resolve));
     event('pointermove',500+210*Math.sin((performance.now()-start)/153));
    }
    event('pointerup',500);DaksiArenaRenderer.draw=draw;
    return points;
  });
  const errorsX=frames.slice(3).map(v=>Math.abs(v.x-v.aim)).sort((a,b)=>a-b);
  const error=errorsX[Math.floor(errorsX.length*.95)];
  console.log({plans,frames:frames.length,p95RinkUnits:error,metrics:await p.evaluate(()=>LeuraGame.getDiagnostics().metrics)});
  assert(frames.length>30&&plans>20);assert(error<60);
  assert(room.physics.blue.seq>10);
  await p.tap('#rinkMenu');await p.waitForSelector('#leaveBtn:visible');await shot('tools');
  p.once('dialog',d=>d.accept());await p.tap('#leaveBtn');
  await p.waitForSelector('#resultModal.show');
  await p.tap('#homeBtn');
  await p.tap('#changeFormat');await p.tap('[data-arena-mode=duo]');
  await p.tap('#quickMatchBtn:enabled');
  await p.waitForFunction(()=>window.LeuraGame.phase==='playing');
  const next=await p.evaluate(()=>LeuraGame.getDiagnostics());
  assert.equal(next.mode,'duo');
  assert.equal(next.metrics.botPrediction,true);
  assert.equal(next.snapshot.paddles.length,4);
  await p.reload();
  await p.waitForFunction(()=>window.LeuraGame?.phase==='playing');
  const rejoined=await p.evaluate(()=>LeuraGame.getDiagnostics());
  assert.equal(rejoined.matchID,next.matchID);
  assert.equal(rejoined.metrics.botPrediction,true);
  await p.waitForTimeout(500);await shot('duo');
  assert.equal(await p.locator('.pair44:visible b').count(),4);
  await p.setViewportSize({width:390,height:600});
  await p.waitForSelector('#tagAway:visible');await shot('duoShort');
  assert.equal(await p.locator('#tagHome span').count(),2);
  await p.tap('#rinkMenu');
  p.once('dialog',d=>d.accept());await p.tap('#leaveBtn');
  await p.waitForSelector('#resultModal.show');
  assert.deepEqual(errors,[]);
  console.log('Ranked bot, latency, cancel and authoritative finish passed');
 }finally{
  for(const t of timers)clearTimeout(t);
  await browser?.close();await app.close();
 }
})().catch(err=>{console.error(err);process.exitCode=1});
