'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createApp}=require('../server');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

(async()=>{
  const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});
  await app.listen();
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
    const pages=await Promise.all(['A','B'].map(async name=>{
      const user=app.store.createUser({id:name,name,dev:true});
      const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      await p.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(user.id));
      await p.goto('http://127.0.0.1:'+app.address().port);
      await p.locator('#quickMatchBtn:enabled').click();
      await p.waitForFunction(()=>window.LeuraGame?.phase==='playing');
      return p;
    }));
    const page=pages[0];
    await page.bringToFront();
    const side=await page.evaluate(()=>LeuraGame.getDiagnostics().side);
    const sign=side==='blue'?-1:1;
    const rect=await page.locator('#gameCanvas').boundingBox();
    const cdp=await page.context().newCDPSession(page);
    const m=[...app.rooms.values()][0].physics;
    const powers=[];
    for(const duration of [1000,310,105]){
      const startY=side==='blue'?m.board.height-330:330;
      Object.assign(m[side],{x:500,y:startY,targetX:500,targetY:startY,vx:0,vy:0,strokeX:0,strokeY:0});
      Object.assign(m.puck,{x:500,y:startY+sign*350,vx:0,vy:0});
      m.slowTicks=0;m.horizontalTicks=0;m.serveNeeded=false;
      await wait(120);
      const startSeq=m.impactSeq;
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
      assert(m.impactSeq>startSeq,'Swipe missed the puck');
      powers.push(Math.round(sign*m.puck.vy));
    }
    assert(powers[1]>powers[0]+120 && powers[2]>powers[1]+100,JSON.stringify(powers));
    console.log(JSON.stringify({swipeMilliseconds:[1000,310,105],serverPuckSpeeds:powers,canvasWidth:rect.width,puckDiameter:rect.width*2*require('../public/js/physics').constants.puckRadius/m.board.width}));
  }finally{await browser?.close();await app.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
