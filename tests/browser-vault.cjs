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
  const a=await launch(42601,390),b=await launch(42602,320),id=await a.evaluate(()=>LeuraOnline.getProfile().id);
  const items=['paddle-lilac','crest-onyx-3','puck-panther','trail-plasma','paddle-cryo','paddle-eclipse','puck-dragon','crest-boreal-2'];
  app.store.db.prepare('UPDATE users SET owned=? WHERE id=?').run(JSON.stringify([...app.store.user(id).owned,...items]),id);
  const nav='.arena-nav [data-open-section=market]';
  await a.tap('.arena-nav [data-view=shop]');await a.waitForSelector('#onlineShopGrid .shop-card');
  await shot(a,'shop');await a.tap('#try42');await a.waitForSelector('#atelier[open] [data-piece=paddle-lilac][aria-pressed=true]');await a.tap('#atelier [data-act=close]');
  await a.tap('.arena-nav [data-view=collection]');await a.waitForSelector('[data-pick42=paddle-lilac]');await shot(a,'locker');
  await a.tap('[data-pick42=crest-onyx-3]');await a.tap('#actions42 .cta42');await a.waitForSelector('#marketPrice');
  await shot(a,'sale');assert.equal(await a.inputValue('#marketItem'),'crest-onyx-3');
  await a.fill('#marketPrice','219');await a.tap('.market-submit');await a.tap('#onlinePurchaseConfirm');
  await a.waitForSelector('#marketMine [data-market-cancel]');await shot(a,'mine');
  for(const [i,name] of ['paddle-lilac','puck-dragon','paddle-eclipse'].entries())app.store.marketCreate(id,name,300+i*100,key());
  await b.tap(nav);await b.waitForSelector('#marketListings [data-market-buy]');await shot(b,'mini');
  await b.setViewportSize({width:390,height:844});await shot(b,'market');
  await b.selectOption('#marketType','crest');await b.waitForFunction(()=>document.querySelectorAll('#marketListings .market-card').length===1);
  await b.tap('#marketListings [data-market-buy]');await b.tap('#onlinePurchaseConfirm');
  await b.waitForFunction(()=>LeuraOnline.getProfile().owned.includes('crest-onyx-3'));
  assert.equal(app.store.user(id).balance,819);
  await b.tap('.arena-nav [data-view=collection]');await b.waitForSelector('[data-pick42=crest-onyx-3]');
  await b.tap('[data-pick42=crest-onyx-3]');await b.tap('#actions42 .equip42');
  await b.waitForFunction(()=>LeuraOnline.getProfile().equipped.crest==='crest-onyx-3');
  assert.deepEqual(errors,[]);console.log('Case-only crest listed from locker, sold and equipped in Telegram shell');
 }finally{await browser?.close();await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
