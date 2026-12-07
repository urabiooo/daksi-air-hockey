'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createApp}=require('../server');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

(async()=>{
  const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});
  await app.listen();
  let browser;const errors=[];
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
    const pages=await Promise.all(['A','B'].map(async name=>{
      const user=app.store.createUser({id:name,name,dev:true});
      if(process.env.GLASS_LOADOUTS){
      app.store.db.prepare('UPDATE users SET balance=1000 WHERE id=?').run(user.id);
      const item=name==='A'?'arena-glass-42':'arena-glass-38';
      app.store.purchase(user.id,item,'purchase-skin-025');app.store.equip(user.id,item,'equip-skin-025');
      }
      const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      p.on('pageerror',err=>errors.push(err.message));
      await p.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(user.id));
      await p.goto('http://127.0.0.1:'+app.address().port);
      await p.locator('#quickMatchBtn:enabled').waitFor();
      return p;
    }));
    await Promise.all(pages.map(p=>p.locator('#quickMatchBtn').click()));
    await Promise.all(pages.map(p=>p.waitForFunction(()=>window.LeuraGame?.phase==='playing')));
    if(process.env.GLASS_LOADOUTS)for(const p of pages)await p.waitForFunction(()=>{
      const selected=LeuraGlassMotion.select(LeuraOnline.getStyle().arenaId);
      return selected.art.naturalWidth>0 && selected.time>0;
    });
    if(process.env.COBALT_SCREEN)await pages[0].screenshot({path:process.env.COBALT_SCREEN});
    const ids=await Promise.all(pages.map(p=>p.evaluate(()=>LeuraGame.getDiagnostics().matchID)));
    assert.equal(ids[0],ids[1],'Both clients must play in the same match');
    const page=pages[0];
    await page.bringToFront();
    const side=await page.evaluate(()=>LeuraGame.getDiagnostics().side);
    const sign=side==='blue'?-1:1;
    const rect=await page.locator('#gameCanvas').boundingBox();
    const cdp=await page.context().newCDPSession(page);
    const room=app.rooms.get(ids[0]);
    const m=room.physics;
    let sample=null;
    const originalThink=room.think;
    room.think=state=>{
      originalThink?.(state);
      if(sample && sample.speed===null && state.impactSeq>sample.seq){
        sample.speed=Math.round(sign*state.puck.vy);
      }
    };
    const powers=[];
    for(const duration of [1000,310,105]){
      const startY=side==='blue'?m.board.height-330:330;
      Object.assign(m[side],{x:500,y:startY,targetX:500,targetY:startY,vx:0,vy:0,strokeX:0,strokeY:0});
      Object.assign(m.puck,{x:500,y:startY+sign*350,vx:0,vy:0});
      m.slowTicks=0;m.horizontalTicks=0;m.serveNeeded=false;
      await wait(120);
      sample={seq:m.impactSeq,speed:null};
      const send=(type,progress)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{
        x:rect.x+rect.width/2,y:rect.y+rect.height*(m.board.height-330-300*progress)/m.board.height,id:1
      }]});
      await send('touchStart',0);
      const t=performance.now();
      let progress=0;
      while(progress<1){
        await wait(8);progress=Math.min(1,(performance.now()-t)/duration);
        await send('touchMove',progress);
      }
      await send('touchEnd',1);
      await wait(75);
      assert(sample.speed>0,'Expected a forward strike at first contact: '+sample.speed);
      powers.push(sample.speed);
    }
    assert(powers[1]>powers[0]+120 && powers[2]>powers[1]+100,JSON.stringify(powers));
    await page.locator('#rinkMenu').tap();
    await page.locator('#matchTools').waitFor();
    assert.equal(await page.evaluate(()=>LeuraGame.phase),'playing');
    await page.locator('#rinkMenu').tap();
    // Stage a shot just across the line on the isolated server, then let the real
    // physics, score snapshots, restart countdown and result messages run.
    for(let goal=1;goal<=5;goal++){
      await page.waitForFunction(()=>LeuraGame.phase==='playing');
      const actual=m.score[side];if(actual>=goal)continue;
      const y=side==='blue'?m.board.top-42:m.board.bottom+42;
      Object.assign(m.puck,{x:m.board.width/2,y,vx:0,vy:sign*1500});m.serveNeeded=false;
      if(goal<5){
        await page.waitForFunction(g=>Number(document.querySelector('#rinkHome').textContent)===g,goal);
        await pages[1].waitForFunction(g=>Number(document.querySelector('#rinkAway').textContent)===g,goal);
        await page.locator('#goalCallout.show').waitFor();
        if(process.env.GLASS_LOADOUTS && goal===1){await page.waitForFunction(()=>LeuraGlassMotion.select(LeuraOnline.getStyle().arenaId).goalTime>=0);}
        assert.equal(await page.locator('#goalCallout').innerText(),'GOAL!');
      }
    }
    await page.locator('#resultModal.show').waitFor();
    assert.equal(await page.locator('#finalBlue').innerText(),'5');
    await pages[1].locator('#resultModal.show').waitFor();
    assert.equal(await pages[1].locator('#finalRed').innerText(),'5');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({verifiedFinalScore:5,swipeMilliseconds:[1000,310,105],serverPuckSpeeds:powers,canvasWidth:rect.width,puckDiameter:rect.width*2*require('../public/js/physics').constants.puckRadius/m.board.width}));
  }finally{await browser?.close();await app.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
