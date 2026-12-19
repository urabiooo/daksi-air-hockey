'use strict';
// Exercise the production WebApp path on a local server with a synthetic HMAC.
// Does not connect to Telegram, players or real payment services.
const {chromium}=require('playwright');
const {randomBytes,createHmac}=require('node:crypto');
const {createApp}=require('../server');
const {strict:assert}=require('node:assert');
const path=require('node:path');
const token='8700321:'+randomBytes(32).toString('hex');
function signed(id) {
 const user={id,first_name:'Лиса',last_name:'Вега'};
 const q=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify(user)});
 const key=createHmac('sha256','WebAppData').update(token).digest();
 q.set('hash',createHmac('sha256',key).update([...q].map(([k,v])=>k+'='+v).join('\n')).digest('hex'));
 return {user,initData:q.toString()};
}
function shell(data) {
 const backs=new Set(),handlers=new Map();
 window.Telegram={WebApp:{initData:data.initData,initDataUnsafe:{user:data.user},
  platform:data.desktop?'tdesktop':'android',version:'8.0',isActive:true,colorScheme:'dark',
  get viewportHeight(){return innerHeight},get viewportStableHeight(){return innerHeight},
  safeAreaInset:{top:0,bottom:0,left:0,right:0},contentSafeAreaInset:{top:data.inset,bottom:data.inset,left:0,right:0},
  ready(){},expand(){},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},
  enableClosingConfirmation(){},disableClosingConfirmation(){},disableVerticalSwipes(){},enableVerticalSwipes(){},
  onEvent(k,fn){if(!handlers.has(k))handlers.set(k,new Set());handlers.get(k).add(fn)},
  offEvent(k,fn){handlers.get(k)?.delete(fn)},
  BackButton:{show(){},hide(){},onClick(fn){backs.add(fn)},offClick(fn){backs.delete(fn)}}}};
 window.testBack=()=>[...backs].forEach(fn=>fn());
}
(async()=>{
 const app=createApp({port:0,host:'127.0.0.1',env:{BOT_TOKEN:token,ALLOW_DEV_AUTH:'false'},dbPath:':memory:',logger:false});
 let browser;
 try {
  await app.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-gpu']});
  const base='http://127.0.0.1:'+app.address().port,errors=[];
  const {randomUUID:key}=require('node:crypto');
  async function launch(id,width){
   const p=await browser.newPage({viewport:{width,height:width===320?635:844},isMobile:true,hasTouch:true});
   p.on('pageerror',err=>errors.push(err.message));p.setDefaultTimeout(7500);
   await p.addInitScript(shell,{...signed(id),inset:0,desktop:false});
   await p.goto(base+'/#tgWebAppVersion=8.0&tgWebAppPlatform=android');
   await p.waitForFunction(()=>window.LeuraOnline?.getProfile()?.name&&window.LeuraOnline.getCatalog()?.items?.length);
   return p;
  }
  async function shot(p,n){
   await p.waitForTimeout(260);
   if(process.env.TOUR_QA)await p.screenshot({path:path.join(process.env.TOUR_QA,n+'42.jpg'),quality:94});
   assert(await p.evaluate(()=>{let e=document.querySelector('.arena-content');return e.scrollWidth<=e.clientWidth+1}),n);
  }
  const p=await launch(43219,390);
  const tap=sel=>p.locator(sel).first().tap();
  const nav='.arena-nav [data-view=lobby]';
  p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
  await shot(p,'lobby');
  await p.selectOption('#quickAI','easy');
  assert.equal(await p.evaluate(()=>LeuraPreferences.get().aiLevel),'easy');
  await tap('#changeFormat');await tap('[data-arena-mode=ricochet]');await shot(p,'rich');
  await tap('#sniperStart');await p.waitForFunction(()=>LeuraGame.phase==='playing');
  await shot(p,'sniper');
  await tap('#rinkMenu');await p.waitForSelector('#browserPause');
  await tap('#guide43');await p.locator('#pauseRange').fill('1.5');await shot(p,'pause');
  assert.equal(await p.evaluate(()=>LeuraPreferences.get().sensitivity),1.5);
  await tap('#resumeBtn');
  // Accelerate the practice clock only. The game still resolves every shot.
  await p.evaluate(()=>{
   const B=DaksiBrowser,advance=B.advanceFrame.bind(B);let clock=performance.now(),seq=0;
   B.advanceFrame=()=>{
    for(let i=0;i<4&&B.active;i++){
     const d=B.engine.getSnapshot().drill;
     if(d.attempts===seq)B.engine.input(++seq,500,1030);
     advance(clock+=50);
    }
   };
  });
  await p.waitForSelector('#targetSummary[open]',{timeout:17000});await shot(p,'record');
  assert.equal(await p.locator('#targetRounds i').count(),10);
  await tap('#targetHome');await p.reload();
  await p.waitForSelector('#rankStrip');
  await tap('.arena-nav [data-view=shop]');await p.waitForSelector('.star43');
  await tap('.star43');await tap('[data-scope43=favorite]');
  assert.equal(await p.locator('.star43').count(),1);
  await p.reload();await p.waitForSelector('#rankStrip');await tap('.arena-nav [data-view=shop]');await tap('[data-scope43=favorite]');
  await p.waitForSelector('.star43[aria-pressed=true]');
  await tap('.star43');await tap('.clear43');await p.waitForSelector('.star43');
  await tap('.arena-nav [data-open-section=market]');await tap('#tradeCase');
  await p.waitForSelector('[data-clear43=market]');await tap('[data-clear43=market]');
  assert.equal(await p.getAttribute('#tradeCase','aria-pressed'),'false');
  await tap('.arena-nav [data-open-section=cases]');await p.waitForSelector('.caseProgress43');await shot(p,'case');
  await tap(nav);await p.setViewportSize({width:320,height:568});await shot(p,'small');
  await p.selectOption('#quickAI','pro');
  await p.reload();await p.waitForSelector('#rankStrip');
  assert.equal(await p.inputValue('#quickAI'),'pro');
  assert.equal(await p.inputValue('#aiLevel'),'pro');
  await tap('#botMatchBtn');await p.waitForFunction(()=>LeuraGame.phase==='playing');
  assert.equal(await p.isVisible('#targetSummary'),false);
  assert.equal(await p.evaluate(()=>DaksiBrowser.engine.getSnapshot().opponent),'DAKSI PRO');
  await p.evaluate(()=>LeuraGame.requestLeave());await p.waitForSelector('#home.active');
  assert.deepEqual(errors,[]);console.log('Pulse controls and mode passed');
 }finally{await browser?.close();await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
