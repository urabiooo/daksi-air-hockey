'use strict';
// Optional Telegram SDK loading/recovery tested in real Chromium.
// The official SDK URL is intercepted with a synthetic shell. No external SDK fetch, bot or charge occurs.
const {chromium}=require('playwright');
const {createApp}=require('../server');
const {createHmac}=require('node:crypto');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const BOT='123456789:synthetic_sdk_recovery_no_external_calls';
const SDK='https://telegram.org/js/telegram-web-app.js';
const report={testedAt:new Date().toISOString(),scope:'Real Chromium and real local HMAC backend; official SDK URL intercepted with synthetic responses. No real Telegram client, external SDK connection, bot, charge or public HTTPS verification.',checks:[],pageErrors:[],consoleErrors:[],sdkRequests:[],unexpectedExternalRequests:[],success:false};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function signed(id){const user={id,first_name:'QA SDK '+id};const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify(user)});const text=[...p].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join('\n');p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(BOT).digest()).update(text).digest('hex'));return{initData:p.toString(),user};}
function installShell(fixture){
 const events=new Map(),backs=new Set();const state={ready:false,expanded:false,fullscreenRequests:0,fullscreenExits:0,swipesDisabled:false};
 const emit=(name,payload={})=>{for(const fn of events.get(name)||[])fn(payload)};
 const app={initData:fixture.initData,initDataUnsafe:{user:fixture.user},version:'8.0',platform:'android',isActive:true,isFullscreen:false,colorScheme:'dark',themeParams:{bg_color:'#101211'},safeAreaInset:{top:0,bottom:0,left:0,right:0},contentSafeAreaInset:{top:0,bottom:0,left:0,right:0},get viewportHeight(){return innerHeight},get viewportStableHeight(){return innerHeight},ready(){state.ready=true},expand(){state.expanded=true},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},enableVerticalSwipes(){state.swipesDisabled=false},disableVerticalSwipes(){state.swipesDisabled=true},enableClosingConfirmation(){},disableClosingConfirmation(){},onEvent(name,fn){if(!events.has(name))events.set(name,new Set());events.get(name).add(fn)},offEvent(name,fn){events.get(name)?.delete(fn)},BackButton:{show(){},hide(){},onClick(fn){backs.add(fn)},offClick(fn){backs.delete(fn)}},HapticFeedback:{impactOccurred(){},notificationOccurred(){},selectionChanged(){}},requestFullscreen(){state.fullscreenRequests++;if(state.fullscreenRequests===1)emit('fullscreenFailed',{error:'UNSUPPORTED'});else{app.isFullscreen=true;emit('fullscreenChanged',{is_fullscreen:true})}},exitFullscreen(){state.fullscreenExits++;app.isFullscreen=false;emit('fullscreenChanged',{is_fullscreen:false})}};
 window.Telegram={WebApp:app};window.__sdkFixture={state,emit,back(){for(const fn of backs)fn()}};
}
const scriptFor=identity=>`(${installShell.toString()})(${JSON.stringify(identity)});`;
function ok(name,detail={}){report.checks.push({name,passed:true,...detail});console.log('PASS',name);}
async function eventually(predicate,label,timeout=10000){const end=Date.now()+timeout;while(Date.now()<end){if(await predicate())return;await pause(25);}throw Error('Timed out: '+label);}
(async()=>{
 let app,browser,stage='startup';
 try{
  app=createApp({port:0,dbPath:':memory:',env:{BOT_TOKEN:BOT,ALLOW_DEV_AUTH:'true'},logger:false});await app.listen();const base='http://127.0.0.1:'+app.address().port,launch=base+'/#tgWebAppVersion=8.0&tgWebAppPlatform=android';
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  function observe(page,label){page.on('pageerror',e=>report.pageErrors.push({label,stage,message:e.message}));page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push({label,stage,message:m.text()})});}
  const retryContext=await browser.newContext({viewport:{width:1280,height:900}}),retryPage=await retryContext.newPage();observe(retryPage,'retry');
  let permitSDK=false,retryDevRequests=0,retrySDKRequests=0;
  await retryContext.route('**/*',async route=>{
   const url=route.request().url();if(url===SDK){retrySDKRequests++;report.sdkRequests.push({scenario:'retry',attempt:retrySDKRequests,intercepted:true});if(!permitSDK)return route.abort('failed');return route.fulfill({status:200,contentType:'application/javascript',body:scriptFor(signed(7001))});}
   if(new URL(url).origin!==base){report.unexpectedExternalRequests.push(url);return route.abort();}if(new URL(url).pathname==='/api/dev/session')retryDevRequests++;return route.continue();
  });
  stage='sdk_initial_failure';await retryPage.goto(launch,{waitUntil:'domcontentloaded'});await retryPage.waitForFunction(()=>window.LeuraGame&&window.LeuraTelegramLoader?.status().state==='error');await retryPage.evaluate(()=>window.LeuraOnline.ready);
  assert.equal(await retryPage.evaluate(()=>window.LeuraOnline.getProfile()),null);assert.equal(retryDevRequests,0);assert.equal(await retryPage.locator('#botMatchBtn').isDisabled(),false);
  await retryPage.locator('#connectionPill').click();await retryPage.locator('#networkModal').waitFor({state:'visible'});const diagnosticText=await retryPage.locator('#networkStatusList').innerText();assert.match(diagnosticText,/Интерфейс Telegram/);assert.match(diagnosticText,/Бот.*приём команд/);assert.match(diagnosticText,/Бот.*API|Бот.*токен/i);
  ok('Failed expected Telegram SDK never creates a local dev identity; practice stays available',{devSessionRequests:retryDevRequests});

  stage='sdk_button_retry';permitSDK=true;await retryPage.locator('#networkModal [data-network="retry"]').click();await retryPage.waitForFunction(()=>window.LeuraOnline.getProfile()?.id==='tg_7001');
  assert.equal(await retryPage.evaluate(()=>window.LeuraTelegramLoader.status().state),'ready');assert.equal(retrySDKRequests,2);assert.equal(retryDevRequests,0);assert.equal(app.store.user('tg_7001').dev,false);
  await retryPage.evaluate(()=>window.__sdkFixture.back());await retryPage.locator('#networkModal').waitFor({state:'hidden'});
  ok('Retry button reloads intercepted SDK and authenticates real server account',{attempts:2,user:'tg_7001',dev:false});

  stage='primary_account_shop';await retryPage.locator('.arena-nav [data-view="shop"]').click();await retryPage.locator('#arenaOnline').waitFor({state:'visible'});await retryPage.locator('#onlineShopGrid .server-card').first().waitFor({state:'visible'});
  await retryPage.locator('.arena-nav [data-view="profile"]').click();await retryPage.locator('#arenaProfile > [data-view="shop"]').click();await retryPage.locator('#arenaShop').waitFor({state:'visible'});await retryPage.locator('#shopGrid [data-item="paddle-volt"]').click();await retryPage.locator('#purchaseConfirm').click();
  assert.equal(await retryPage.evaluate(()=>window.DaksiArenaEconomy.create(localStorage).getState().balance),200);assert.equal(app.store.user('tg_7001').balance,600);
  assert.equal(await retryPage.locator('.wallet-button').getAttribute('data-wallet-kind'),'account');assert.equal((await retryPage.locator('#balanceValue').innerText()).replace(/\s/g,''),'600');
  await retryPage.locator('.wallet-button').click();await retryPage.locator('#arenaOnline').waitFor({state:'visible'});
  ok('Telegram main shop and wallet use server account despite different local practice balance',{serverBalance:600,practiceBalance:200});

  const lateContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true}),latePage=await lateContext.newPage();observe(latePage,'late');let releaseSDK=null,lateDevRequests=0;
  await lateContext.route('**/*',async route=>{
   const url=route.request().url();if(url===SDK){report.sdkRequests.push({scenario:'late',attempt:1,intercepted:true});return new Promise(resolve=>{releaseSDK=async()=>{await route.fulfill({status:200,contentType:'application/javascript',body:scriptFor(signed(7002))});resolve()}});}
   if(new URL(url).origin!==base){report.unexpectedExternalRequests.push(url);return route.abort();}if(new URL(url).pathname==='/api/dev/session')lateDevRequests++;return route.continue();
  });
  stage='sdk_timeout';await latePage.goto(launch,{waitUntil:'domcontentloaded'});await latePage.waitForFunction(()=>window.LeuraTelegramLoader?.status().state==='timeout',null,{timeout:10000});await latePage.evaluate(()=>window.LeuraOnline.ready);assert.equal(await latePage.evaluate(()=>window.LeuraOnline.getProfile()),null);assert.equal(lateDevRequests,0);
  await latePage.locator('#botMatchBtn').tap();await latePage.waitForFunction(()=>window.LeuraGame.phase==='playing');assert(releaseSDK);ok('SDK timeout keeps browser practice usable and never enters dev fallback',{devSessionRequests:0});
  stage='sdk_late_arrival';await releaseSDK();await latePage.waitForFunction(()=>window.LeuraOnline.getProfile()?.id==='tg_7002');assert.equal(await latePage.evaluate(()=>window.LeuraGame.mode),'practice');assert.equal(await latePage.locator('#game').isVisible(),true);assert.equal(await latePage.evaluate(()=>window.__sdkFixture.state.swipesDisabled),true);assert.equal(lateDevRequests,0);
  ok('Late SDK event authenticates and attaches Telegram bridge during active practice',{user:'tg_7002',practiceRetained:true});

  stage='native_fullscreen_recovery';await latePage.locator('#fullscreenBtn').tap();await eventually(async()=>/не поддерживается/.test(await latePage.locator('#toast').innerText()),'native unsupported message');assert.equal(await latePage.evaluate(()=>window.Telegram.WebApp.isFullscreen),false);assert.equal(await latePage.locator('#fullscreenBtn').isVisible(),true);
  await latePage.locator('#fullscreenBtn').tap();await latePage.waitForFunction(()=>window.Telegram.WebApp.isFullscreen);assert.equal(await latePage.evaluate(()=>window.__sdkFixture.state.fullscreenRequests),2);await latePage.locator('#fullscreenBtn').tap();await latePage.waitForFunction(()=>!window.Telegram.WebApp.isFullscreen);assert.equal(await latePage.evaluate(()=>window.__sdkFixture.state.fullscreenExits),1);
  ok('Native fullscreen UNSUPPORTED is visible and does not disable a successful retry',{nativeStubOnly:true});
  stage='telegram_fixture_screenshots';await latePage.locator('#leaveBtn').tap();await latePage.locator('#arenaLobby').waitFor({state:'visible'});await latePage.waitForFunction(()=>!document.querySelector('#toast').classList.contains('show'));
  const screenshotDir=path.join(__dirname,'../docs/screenshots');fs.mkdirSync(screenshotDir,{recursive:true});
  await latePage.screenshot({path:path.join(screenshotDir,'12_telegram_lobby_fixture.png'),animations:'disabled'});
  await latePage.locator('.arena-nav [data-view="shop"]').tap();await latePage.locator('#arenaOnline').waitFor({state:'visible'});await latePage.locator('#onlineShopGrid .server-card').first().waitFor({state:'visible'});
  assert.equal(await latePage.locator('.wallet-button').getAttribute('data-wallet-kind'),'account');
  await latePage.screenshot({path:path.join(screenshotDir,'13_telegram_store_fixture.png'),animations:'disabled'});
  report.screenshots=[{path:'docs/screenshots/12_telegram_lobby_fixture.png',viewport:'390x844',scope:'Synthetic Telegram.WebApp UI fixture in Chromium after real local HMAC authentication; no real Telegram client.'},{path:'docs/screenshots/13_telegram_store_fixture.png',viewport:'390x844',scope:'Synthetic Telegram.WebApp UI fixture; primary server store and account wallet; no real purchases.'}];
  ok('Captured mobile Telegram-fixture lobby and primary server store',{syntheticShell:true,realTelegramDevice:false});
  await lateContext.close();await retryContext.close();

  stage='empty_telegram_identity';const emptyContext=await browser.newContext(),emptyPage=await emptyContext.newPage();observe(emptyPage,'empty-init');let emptyDevRequests=0;
  await emptyContext.route('**/*',async route=>{const url=route.request().url();if(url===SDK)return route.fulfill({status:200,contentType:'application/javascript',body:scriptFor({initData:'',user:{id:7003,first_name:'Invalid empty init fixture'}})});if(new URL(url).origin!==base){report.unexpectedExternalRequests.push(url);return route.abort();}if(new URL(url).pathname==='/api/dev/session')emptyDevRequests++;return route.continue()});
  await emptyPage.goto(launch);await emptyPage.evaluate(()=>window.LeuraOnline.ready);assert.equal(await emptyPage.evaluate(()=>window.LeuraOnline.getProfile()),null);assert.equal(emptyDevRequests,0);await emptyContext.close();
  ok('Expected Telegram launch with SDK but missing initData cannot fall back to a dev identity');
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.unexpectedExternalRequests,[]);
  const unexpectedErrors=report.consoleErrors.filter(e=>!(e.label==='retry'&&/Failed to load resource: net::ERR_FAILED/.test(e.message)));assert.deepEqual(unexpectedErrors,[]);
  ok('No uncaught browser errors; only the deliberately failed SDK request logged',{expectedSDKFailureConsoleErrors:report.consoleErrors.length});report.success=true;
 }catch(error){report.failure={stage,message:error.message,stack:error.stack};console.error(error);process.exitCode=1;}
 finally{if(browser)await browser.close();if(app)await app.close();fs.mkdirSync(path.join(__dirname,'../docs'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../docs/browser-sdk-recovery.json'),JSON.stringify(report,null,2));}
})();
