'use strict';

const {chromium} = require('playwright');
const {createApp} = require('../server');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);

(async () => {
  const app = createApp({port:0, dbPath:':memory:', env:{}, logger:false});
  await app.listen();
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
    const pages = await Promise.all([0,1].map(() => browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})));
    const [a,b] = pages;
    const {snapshotEncoder,snapshotDecoder}=require('../public/js/client_helpers');
    const old=snapshotEncoder(2),decode=snapshotDecoder();
    let motionBytes=0,oldBytes=0,motionCount=0;
    let hold = false, backlog = [], replay;
    await a.routeWebSocket(/\/ws(?:\?|$)/, socket => {
      const server = socket.connectToServer();
      socket.onMessage(msg => server.send(msg));
      replay = msg => socket.send(msg);
      server.onMessage(msg => {
        const packet=JSON.parse(msg),snapshot=decode(packet);
        if(snapshot.type==='snapshot'){
          const legacy=old(snapshot);
          if(packet.type==='motion'){
            motionBytes+=Buffer.byteLength(msg);oldBytes+=Buffer.byteLength(JSON.stringify(legacy));motionCount++;
          }
        }
        if (hold) backlog.push(msg); else replay(msg);
      });
    });
    await Promise.all(pages.map(p=>p.goto('http://127.0.0.1:'+app.address().port)));
    await Promise.all(pages.map(p=>p.locator('#quickMatchBtn:enabled').click()));
    await Promise.all(pages.map(p=>p.waitForFunction(()=>window.LeuraGame.phase==='playing')));
    assert.equal(await a.evaluate(()=>LeuraGame.getDiagnostics().matchID),await b.evaluate(()=>LeuraGame.getDiagnostics().matchID));
    await a.bringToFront();
    await a.evaluate(()=>{
      window.points = [];
      const draw = DaksiArenaRenderer.draw;
      DaksiArenaRenderer.draw = function(c,s) {
        if (s.phase==='playing') window.points.push({t:performance.now(), x:s.puck.x, y:s.puck.y});
        return draw.call(this,c,s);
      };
    });
    await wait(160);
    const start = await a.evaluate(()=>performance.now());
    hold = true; await wait(270);
    const end = await a.evaluate(()=>performance.now());
    hold = false;
    const packetCount = backlog.length;
    for (const packet of backlog) replay(packet);
    await wait(220);
    const points = await a.evaluate(()=>window.points);
    const width = (await a.locator('#gameCanvas').boundingBox()).width;
    let first = null, frozen = 0;
    for (let i = 1; i < points.length; i++) {
      const before=points[i-1], now=points[i];
      if (now.t<start || before.t>end || distance(before,now)>.001) {first=null;continue;}
      first ??= before.t;
      frozen=Math.max(frozen,now.t-first);
    }
    const last=points.filter(p=>p.t<=end).at(-1);
    const next=points.find(p=>p.t>end && last && distance(p,last)>.001);
    assert(last && next && packetCount >= 4 && points.length >= 15);
    const report={version:require('../package.json').version,browser:browser.version(),viewport:[390,844],scope:'Two isolated browser clients, 270 ms inbound packet stall during a moving opening serve',gapMs:Math.round(end-start),packets:packetCount,renderedFrames:points.length,freezeMs:Math.round(frozen),catchupCssPx:+(distance(last,next)*width/1000).toFixed(1)};
    const radius=require('../public/js/physics').constants.puckRadius;
    assert(motionCount>5 && motionBytes<oldBytes*.8);
    report.canvasWidth=width;report.puckDiameterCssPx=+(2*radius*width/1000).toFixed(1);
    report.motionFrames=motionCount;report.oldPayloadBytes=Math.round(oldBytes/motionCount);report.newPayloadBytes=Math.round(motionBytes/motionCount);
    if(process.env.LEURA_RINK_SCREENSHOT)await a.screenshot({path:process.env.LEURA_RINK_SCREENSHOT});
    console.log(JSON.stringify(report));
    if(process.env.LEURA_JITTER_REPORT)fs.writeFileSync(process.env.LEURA_JITTER_REPORT,JSON.stringify(report,null,2)+'\n');
    if(!process.env.LEURA_JITTER_BASELINE){assert(report.freezeMs<70,'puck froze during normal 270 ms gap');assert(report.catchupCssPx<28,'large catch-up on straight serve');}
  } finally {await browser?.close();await app.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
