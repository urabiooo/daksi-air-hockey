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
  for(const [width,height] of [[390,844],[320,568],[1280,800]]){
   const desktop=width>=700,page=await browser.newPage({viewport:{width,height},isMobile:!desktop,hasTouch:!desktop});
   page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
   page.setDefaultTimeout(7500);
   await page.addInitScript(shell,{...signed(21000+width),inset:0,desktop});
   const tap=s=>desktop?page.locator(s).first().click():page.locator(s).first().tap();
   const snap=async label=>{
    await page.waitForTimeout(140);
    if(process.env.TOUR_QA)await page.screenshot({path:path.join(process.env.TOUR_QA,'new'+label+width+'.jpg'),quality:92});
    const diff=await page.evaluate(()=>{const n=document.querySelector('#atelier[open] section')||document.querySelector('.arena-content');return n.scrollWidth-n.clientWidth});
    assert(diff<=2,label+' '+width+' overflow '+diff);
   };
   await page.goto(base+'/#tgWebAppVersion=8.0&tgWebAppPlatform='+(desktop?'tdesktop':'android'));
   await page.waitForFunction(()=>window.LeuraOnline?.getProfile()?.name&&window.LeuraOnline.getCatalog()?.items?.length);
   await snap('menu');
   await tap('#paintLobby');await snap('paint');await tap('[data-material=carbon]');await tap('[data-mark=bolt]');
   await tap('[data-channel=accent]');await tap('[data-act=pipette]');await tap('#pipette');await snap('pipette');
   await tap('[data-act=pipette]');await tap('[data-paint="#d8fa44"]');await tap('[data-channel=body]');await tap('[data-paint="#131521"]');
   await page.fill('#paintAngle','26');await page.fill('#paintScale','100');await snap('edited');
   await tap('[data-act=apply]');await page.waitForSelector('#atelier',{state:'hidden'});
   const expected={body:'#131521',accent:'#d8fa44',turn:26,size:100,material:'carbon',mark:'bolt'};
   assert.deepEqual(await page.evaluate(()=>LeuraOnline.getStyle().design),expected);
   await page.reload();await page.waitForFunction(()=>window.LeuraOnline?.getProfile()?.equipped?.design&&window.LeuraOnline.getCatalog()?.items?.length);
   assert.deepEqual(await page.evaluate(()=>LeuraOnline.getStyle().design),expected);
   await tap('.arena-nav [data-view=shop]');await page.waitForSelector('#onlineShopGrid .shop-card');await snap('shop');
   await tap('#filter42');await tap('#matchColor41');await tap('#switchColor41');assert.equal(await page.evaluate(()=>LeuraPersonal.colorKey()),'#d8fa44');
   await page.selectOption('#catalogType','puck');await snap('sorted');
   await tap('.arena-nav [data-view=collection]');await page.waitForSelector('#onlineCollectionGrid .shop-card');await snap('locker');
   await tap('[data-gear-filter=crest]');await snap('empty');
   await tap('#options42');await tap('[data-scope41=practice]');await tap('[data-gear-filter=all]');await snap('practice');
   await tap('#openAtelier');await tap('[data-page-to=owned]');await snap('details');
   await tap('[data-act=close]');await tap('.arena-nav [data-view=lobby]');await snap('final');await tap('#soloFace');await page.waitForSelector('#puckEditor[open]');await tap('#closeEditor');
   await page.close();console.log(width,'OK');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
