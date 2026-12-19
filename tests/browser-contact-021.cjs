'use strict';
// Two real Chromium clients. Only the isolated test server places a repeatable shot.
// Player B uses the normal pointer control. Player A's incoming frames are held mid-hit.
const {chromium}=require('playwright'),{createApp}=require('../server');
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
 const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});await app.listen();
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows']});
  const [a,b]=await Promise.all([0,1].map(async i=>{
   const user=app.store.createUser({id:'contact'+i,name:i?'Игрок Б':'Игрок А',dev:true});
   const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
   await p.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(user.id));return p;
  }));
  // Compare the correction to the physics target on the SAME rendered frame.
  // The last received network packet may legitimately be several ticks older.
  const bundle=[...require('../server/ui-assets').uiAssets()].find(([path,file])=>
    path.endsWith('.js')&&file.raw.includes('function createMatchPresentation('));
  assert(bundle,'Production bundle with renderer projection');
  await a.route('**'+bundle[0],async route=>{
   const response=await route.fetch();
   await route.fulfill({response,body:await response.text()+`
    const createPresentation=LeuraPresentation.createMatchPresentation;
    LeuraPresentation.createMatchPresentation=()=>{
      const presentation=createPresentation(),sample=presentation.sample;
      presentation.sample=(live,now,intent)=>{
        const drawn=sample(live,now,intent);
        window.presentationResidual=Math.hypot(drawn.puck.x-live.puck.x,drawn.puck.y-live.puck.y);
        return drawn;
      };
      return presentation;
    };`});
  });
  let hold=false,backlog=[],deliver;
  await a.routeWebSocket(/\/ws(?:\?|$)/,client=>{
   const server=client.connectToServer();deliver=m=>client.send(m);client.onMessage(m=>server.send(m));server.onMessage(m=>hold?backlog.push(m):deliver(m));
  });
  await Promise.all([a,b].map(p=>p.goto('http://127.0.0.1:'+app.address().port)));
  await b.locator('.topbar-settings').click();await b.locator('#controlMode').selectOption('direct');await b.locator('[data-action=close-settings]:visible').first().click();
  await Promise.all([a,b].map(p=>p.locator('#quickMatchBtn:enabled').click()));await Promise.all([a,b].map(p=>p.waitForFunction(()=>LeuraGame.phase==='playing')));
  const room=[...app.rooms.values()][0],side=await a.evaluate(()=>LeuraGame.getDiagnostics().side),other=side==='blue'?'red':'blue';
  const toWorld=(x,y)=>side==='blue'?{x,y}:{x:1000-x,y:room.physics.board.height-y};
  const board=await b.locator('#gameCanvas').boundingBox(),width=(await a.locator('#gameCanvas').boundingBox()).width;
  await a.evaluate(()=>{window.contactFrames=[];const draw=DaksiArenaRenderer.draw;DaksiArenaRenderer.draw=function(c,s){if(s.phase==='playing')contactFrames.push({t:s.now,x:s.puck.x,y:s.puck.y,vx:s.puck.vx,vy:s.puck.vy,nearest:Math.min(...s.paddles.map(p=>Math.hypot(p.x-s.puck.x,p.y-s.puck.y)))});return draw.call(this,c,s);};});
  const {malletRadius,puckRadius,puckMaxSpeed}=require('../public/js/physics').constants;
 const samples=[];
  for(const direction of [1,-1,1]){
   const m=room.physics,px=direction>0?425:575,start=direction>0?188:812,target=direction>0?805:195;
   Object.assign(m[other],toWorld(start,400),{targetX:toWorld(start,400).x,targetY:toWorld(start,400).y,vx:0,vy:0});
   Object.assign(m[side],toWorld(500,1290),{targetX:toWorld(500,1290).x,targetY:toWorld(500,1290).y,vx:0,vy:0});
   m.serveNeeded=false;m.phase='playing';Object.assign(m.puck,toWorld(px,400),{vx:direction*(side==='blue'?1:-1)*115,vy:0});m.horizontalTicks=0;
   await wait(320);const impactBefore=m.impactSeq;hold=true;
   // The rival sees the opposite view of the same rink.
   await b.mouse.move(board.x+(1-target/1000)*board.width,board.y+(1-400/room.physics.board.height)*board.height);await b.mouse.down();await wait(182);await b.mouse.up();
   const packets=backlog.length;const release=await a.evaluate(()=>performance.now());hold=false;backlog.splice(0).forEach(deliver);
   await wait(205);assert(m.impactSeq>impactBefore,'The rival must actually hit the puck');
   const frames=await a.evaluate(t=>contactFrames.filter(p=>p.t>t-95&&p.t<t+190),release);
   const jumps=[];let maxExcess=0;
   for(let i=1;i<frames.length;i++){const p=frames[i],q=frames[i-1];if(p.t<release-3)continue;const d=Math.hypot(p.x-q.x,p.y-q.y)*width/1000;jumps.push(d);
    maxExcess=Math.max(maxExcess,d-puckMaxSpeed*(p.t-q.t)/1000*width/1000);}
   assert(jumps.length>=3&&packets>=3);
   const end=await a.evaluate(()=>({v:contactFrames.at(-1),raw:LeuraGame.getDiagnostics().snapshot.puck}));
   const residual=Math.hypot(end.v.x-end.raw.x,end.v.y-end.raw.y)*width/1000;
   const correction=await a.evaluate(()=>window.presentationResidual)*width/1000;
   samples.push({packets,correctionCssPx:+correction.toFixed(1),visibleOverlapPx:+(Math.max(0,malletRadius+puckRadius-Math.min(...frames.map(p=>p.nearest)))*width/1000).toFixed(1),peakStepPx:+Math.max(...jumps).toFixed(1),peakExcessPx:+maxExcess.toFixed(1),distanceToLastPacketPx:+residual.toFixed(1)});
  }
  const report={version:require('../package.json').version,chromium:browser.version(),scenario:'Real opposing pointer strike during inbound packet stall, alternating direction; CSS pixels at 390×844',samples};
  console.log(JSON.stringify(report));if(process.env.LEURA_CONTACT_REPORT)await fs.writeFile(process.env.LEURA_CONTACT_REPORT,JSON.stringify(report,null,2));
  if(!process.env.LEURA_CONTACT_BASELINE){assert(samples.every(s=>s.visibleOverlapPx<=.4),'Visible discs intersected during recovery');assert(samples.every(s=>s.peakExcessPx<11),'An isolated remote collision snapped across the board');assert(samples.every(s=>s.correctionCssPx<32),'Unresolved puck correction');}
 }finally{await browser?.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
