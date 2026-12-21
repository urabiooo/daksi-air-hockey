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
  await require('./helpers/free-event.cjs')(app.store);
  await app.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-gpu']});
  const base='http://127.0.0.1:'+app.address().port,errors=[];
  for(const [width,height,inset] of [[768,960,0],[1280,800,0],[390,844,0],[320,568,0],[360,720,22],[430,930,28]]) {
   const desktop=width>=700;
   const page=await browser.newPage({viewport:{width,height},isMobile:!desktop,hasTouch:!desktop});
   page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(7500);
   await page.addInitScript(shell,{...signed(21000+width),inset,desktop});
   await page.goto(base+'/#tgWebAppVersion=8.0&tgWebAppPlatform='+(desktop?'tdesktop':'android'));
   const select=s=>page.locator(s).first();
   const tap=s=>desktop?select(s).click():select(s).tap();
   const back=async()=>{await page.evaluate(()=>window.testBack());await page.waitForTimeout(100)};
   const snap=async n=>{
    if(!process.env.TOUR_QA)return;
    await page.waitForTimeout(220);
    await page.screenshot({path:path.join(process.env.TOUR_QA,n+width+'.jpg'),quality:95});
   };
   await page.waitForFunction(()=>window.LeuraOnline?.getProfile()?.name&&window.LeuraOnline.getCatalog()?.items?.length);
   assert.equal(await page.evaluate(()=>!!LeuraOnline.getProfile().dev),false);
   const fit=async label=>{
    await page.waitForTimeout(100);
    const bad=await page.evaluate(()=>{
     const view=document.querySelector('.arena-view:not([hidden])');
     const scroll=document.querySelector('.arena-content');
     const outside=[...document.querySelectorAll('.topbar-right button,.arena-nav button,.arena-view:not([hidden]) .page-heading button')].filter(el=>{
      const r=el.getBoundingClientRect();return r.width&&(r.right>innerWidth+1||r.left< -1||r.height<39);
     }).map(b=>b.className);
     if(scroll.scrollWidth>scroll.clientWidth+2)outside.push(view.id+' '+scroll.scrollWidth+' / '+scroll.clientWidth);
     return outside;
    });
    assert.deepEqual(bad,[],label+' @ '+width+' '+bad.join(','));
   };
   await snap('arena');await fit('arena');
   for(const selector of ['#quickMatchBtn','#friendOpen','#botMatchBtn','#changeFormat']){
    assert(await select(selector).evaluate(el=>{const r=el.getBoundingClientRect();return r.height>=44&&el.contains(document.elementFromPoint(r.x+r.width*.5,r.bottom-3))}),width+' '+selector);
   }
   await tap('#changeFormat');await select('#chooseArena[open]').waitFor();await snap('modes');
   await tap('[data-arena-mode=casual_duo]');await fit('2x2');await snap('team');
   assert.match(await select('#clubModeTitle').innerText(),/Командная/);
   await tap('#changeFormat');await tap('[data-arena-mode=ranked]');
   await tap('#friendOpen');await snap('friends');await tap('#closeFriend');
   await tap('.arena-nav [data-view=shop]');await select('#onlineShopGrid .shop-card').waitFor();
   await snap('shop');await fit('shop');
   await tap('#filter42');
   for(const section of ['market','wallet','gifts','items']){
    await tap('[data-supply='+section+']');await snap(section);await fit(section);
    if(section==='market'){
     await tap('.sell-link');
     assert(await select('#marketListingForm').evaluate(el=>el.getBoundingClientRect().top<innerHeight));
     await tap('.arena-nav [data-view=shop]');
    }
   }
   await tap('.arena-nav [data-view=collection]');await snap('gear');await fit('collection');
   await tap('#options42');await tap('[data-tour-jump=tourPresets]');await snap('presets');
   assert(await select('#tourPresets').evaluate(el=>el.getBoundingClientRect().top<innerHeight/2));
   await tap('.arena-nav [data-view=collection]');await tap('[data-tour-jump=leuraCrafting]');
   assert(await select('#leuraCrafting').evaluate(el=>el.getBoundingClientRect().top<innerHeight));
   if(!desktop){await tap('.tour-home');await select('#arenaLobby').waitFor()}
   await tap('.topbar-right .profile-button');await fit('profile');await snap('profile');
   await tap('[data-tab-key=titles]');await snap('titles');
   await tap('.arena-nav [data-view=lobby]');await tap('.club-rank-shortcut');await fit('rating');await snap('rank');
   for(const selector of ['[data-tab-key=road]','[data-tab-key=leaders]'])await tap(selector);
   await tap('.arena-nav [data-open-section=cases]');await select('[data-pick-case]').waitFor();await fit('cases');await snap('cases');
   await tap('[data-pick-case]');await snap('detail');
   if(width===390){
    for(let i=0;i<2;i++){
     await tap(i?'#rewardAgain':'[data-open-box]');
     if(i===0)await tap('#onlinePurchaseConfirm');
     await select('#rewardModal[data-phase=rolling] .reward-track').waitFor();
     await page.waitForTimeout(700);if(!i)await snap('opening');
     await select('#rewardModal[data-phase=revealed]').waitFor({timeout:11000});
    }
    await snap('reward');await tap('#rewardClose');
   }
   await back();await select('#caseSelector').waitFor();
   await back();await select('#arenaLobby').waitFor();
   await tap('.arena-nav [data-view=lobby]');await tap('#soloFace');await snap('editor');await tap('#closeEditor');
   await tap(width<=900?'.topbar-settings':'.sidebar-settings');await snap('settings');
   await select('#appTheme').selectOption('light');await tap('[data-action=close-settings]');await snap('light');
   await tap('#drillToggle');await select('#drillList').waitFor();
   await page.close();
   console.log('Navigation, controls, case and theme OK',width,height);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
