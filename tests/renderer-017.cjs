'use strict';
const { chromium } = require('playwright');
const { createApp } = require('../server');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const app = createApp({ port:0, dbPath:':memory:', env:{}, logger:false });
  await app.listen();
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args:['--no-sandbox']
    });
    const page = await browser.newPage({
      viewport:{width:390,height:844}, deviceScaleFactor:2, hasTouch:true, isMobile:true
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + app.address().port);
    await page.locator('#botMatchBtn').tap();
    await page.waitForFunction(() => window.LeuraGame?.phase==='playing');
    const report = await page.evaluate(async () => {
      const r=window.DaksiArenaRenderer, cam=window.DaksiCameraTransform, modes=window.LeuraModes;
      const gaps=[];
      let previous;
      await new Promise(resolve=>{
        function tick(time){
          if(previous!==undefined)gaps.push(time-previous);
          previous=time;
          if(gaps.length>=180)resolve();else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      const sorted=gaps.slice().sort((a,b)=>a-b);
      const matchMetrics=window.LeuraGame.getDiagnostics().metrics;
      const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
      const origin={x:500,y:800}, local={x:610,y:1200}, remote={x:300,y:500};
      const index=window.DaksiArenaEconomy.getCatalog();
      const arenas=index.filter(p=>p.type==='arena');
      const paddles=index.filter(p=>p.type==='paddle');
      const trails=index.filter(p=>p.type==='trail');
      const contrast=[];
      const luminance=(pixel)=>{
        const channels=[...pixel].slice(0,3).map(v=>v/255)
          .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
        return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
      };
      for(const lighting of ['day','night'])for(const angle of [0,90,180,270]){
        const field=modes.geometry('stadium'), W=field.width, H=field.height;
        const size=cam.rotatedSize(W,H,angle);
        ctx.canvas.width=size.width;ctx.canvas.height=size.height;
        ctx.setTransform(...cam.matrix(size.width,size.height,W,H,angle));
        const light=(x,y)=>{
          const at=cam.rotate({x,y},W,H,angle);
          return luminance(ctx.getImageData(Math.round(at.x),Math.round(at.y),1,1).data);
        };
        for(let i=0;i<arenas.length;i++){
          r.draw(ctx,{W,H,field,local,remote,rotation:angle,tableLight:lighting,matchID:'skin-test',now:0,
            phase:'playing',puck:origin,paddles:[{...local,own:true,ally:true},
              {...remote,own:false,ally:false},{x:970,y:1250,ally:true},{x:970,y:500,ally:false}],
            style:{arena:arenas[i].color,paddle:paddles[i%paddles.length].color,trail:trails[i%trails.length].color}});
          // Read the actual rendered puck rim two units inside, and the ice four
          // units outside the physical contact radius, using all four camera views.
          const radius=window.LeuraPhysics.constants.puckRadius;
          const rim=light(origin.x+radius-2,origin.y), ice=light(origin.x+radius+4,origin.y);
          const ratio=(Math.max(rim,ice)+.05)/(Math.min(rim,ice)+.05);
          contrast.push(ratio);
        }
      }
      const field=modes.geometry('classic');
      const sample={W:field.width,H:field.height,field,local,remote,puck:{...origin,vx:600,vy:0},
        phase:'playing',matchID:'cache-test',style:{paddle:paddles[0].color,arena:arenas[0].color,trail:trails[0].color}};
      r.reset(ctx);
      for(let i=0;i<120;i++)r.draw(ctx,{...sample,now:i*1000/120,puck:{...sample.puck,x:300+5*i}});
      const cached=r.inspect(ctx);
      r.draw(ctx,{...sample,now:1100,field:modes.geometry('orbit')});
      const mapChange=r.inspect(ctx);
      r.draw(ctx,{...sample,now:1116,field:modes.geometry('orbit'),style:{...sample.style,paddle:paddles[1].color}});
      const paintChange=r.inspect(ctx);
      return {version:r.version,angles:[0,90,180,270],skinAngleCombinations:contrast.length,
        minPuckRimContrast:Math.min(...contrast),cached,mapChange,paintChange,
        realMatch:{...matchMetrics,observedIntervals:sorted.length,
          p95FrameMs:sorted[Math.floor(sorted.length*.95)],medianFrameMs:sorted[Math.floor(sorted.length*.5)]}};
    });
    assert.equal(errors.length,0,errors.join('\n'));
    assert(report.minPuckRimContrast>3);
    assert.equal(report.cached.surfaceBuilds,1);
    assert.equal(report.cached.spriteBuilds,3);
    assert(report.cached.trailSamples>=8 && report.cached.trailSamples<=14);
    assert.equal(report.mapChange.surfaceBuilds,2);
    assert.equal(report.paintChange.surfaceBuilds,2);
    assert.equal(report.paintChange.spriteBuilds,4);
    report.note='Local headless Chromium, 390 × 844, DPR 2. Frame sample is a real practice match; device/GPU/network latency remains unmeasured.';
    report.errors=errors;
    fs.writeFileSync(path.join(__dirname,'../docs/renderer-018.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
  } finally {
    await browser?.close();
    await app.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
