'use strict';
// Real Chromium + real local HTTP backend with a synthetic Telegram.WebApp shell.
// This does NOT prove Telegram device, bot, payment, or public HTTPS readiness.
const {chromium}=require('playwright');
const {createApp}=require('../server');
const {createHmac}=require('node:crypto');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const BOT='123456789:synthetic_browser_fixture_no_external_calls';
const report={testedAt:new Date().toISOString(),browser:'Chromium headless',scope:'Synthetic Telegram.WebApp fixture in real Chromium with real HMAC HTTP authorization on localhost. Payment UI uses intercepted synthetic invoice responses only. No real Telegram device, public HTTPS, bot, or charges were used.',checks:[],pageErrors:[],consoleErrors:[],externalRequests:[]};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function signed(id,name){
 const user={id,first_name:name};
 const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify(user)});
 const text=[...params].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join('\n');
 const secret=createHmac('sha256','WebAppData').update(BOT).digest();
 params.set('hash',createHmac('sha256',secret).update(text).digest('hex'));
 return {initData:params.toString(),user};
}
async function eventually(predicate,label){const until=Date.now()+8000;while(Date.now()<until){if(await predicate())return;await pause(25);}throw Error('Timed out: '+label);}
function ok(name,detail={}){report.checks.push({name,passed:true,...detail});console.log('PASS',name);}
function telegramStub(fixture){
 const events=new Map(),backCallbacks=new Set(),invoiceCallbacks=[];
 const state={ready:false,expanded:false,backVisible:false,backClicks:0,verticalSwipesDisabled:false,invoiceUrls:[]};
 const webapp={initData:fixture.initData,initDataUnsafe:{user:fixture.user},version:'8.0',platform:'tdesktop',colorScheme:'dark',themeParams:{bg_color:'#101211'},viewportHeight:1000,viewportStableHeight:1000,safeAreaInset:{top:24,bottom:20,left:0,right:0},contentSafeAreaInset:{top:52,bottom:34,left:0,right:0},
  ready(){state.ready=true},expand(){state.expanded=true},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},disableVerticalSwipes(){state.verticalSwipesDisabled=true},enableVerticalSwipes(){state.verticalSwipesDisabled=false},enableClosingConfirmation(){state.closingConfirmation=true},disableClosingConfirmation(){state.closingConfirmation=false},
  onEvent(name,fn){if(!events.has(name))events.set(name,new Set());events.get(name).add(fn)},offEvent(name,fn){events.get(name)?.delete(fn)},
  BackButton:{show(){state.backVisible=true},hide(){state.backVisible=false},onClick(fn){backCallbacks.add(fn)},offClick(fn){backCallbacks.delete(fn)}},
  HapticFeedback:{impactOccurred(){},notificationOccurred(){},selectionChanged(){}},
  openInvoice(url,callback){state.invoiceUrls.push(url);invoiceCallbacks.push(callback)}
 };
 window.Telegram={WebApp:webapp};
 window.__telegramFixture={state,pressBack(){state.backClicks++;for(const fn of backCallbacks)fn()},emit(name){for(const fn of events.get(name)||[])fn()},invoiceStatus(status){const cb=invoiceCallbacks.at(-1);if(cb)void cb(status)}};
}
(async()=>{
 let app,browser,stage='startup';
 try{
  app=createApp({port:0,dbPath:':memory:',env:{BOT_TOKEN:BOT,ADMIN_TELEGRAM_IDS:'1001',ALLOW_DEV_AUTH:'false'},logger:false});await app.listen();
  const base='http://127.0.0.1:'+app.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const adminContext=await browser.newContext({viewport:{width:1440,height:1000}}),playerContext=await browser.newContext({viewport:{width:1440,height:1000}});
  for(const [context,identity]of[[adminContext,signed(1001,'QA ADMIN')],[playerContext,signed(1002,'QA PLAYER')]]){
   await context.addInitScript(telegramStub,identity);
   await context.route('**/*',route=>{if(new URL(route.request().url()).origin!==base){report.externalRequests.push(route.request().url());return route.abort();}return route.continue();});
  }
  const admin=await adminContext.newPage(),player=await playerContext.newPage();
  for(const [i,page]of[admin,player].entries()){
   page.on('pageerror',e=>report.pageErrors.push({client:i===0?'admin':'player',stage,message:e.message}));
   page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push({client:i===0?'admin':'player',stage,message:m.text()});});
  }
  await Promise.all([admin.goto(base),player.goto(base)]);
  await Promise.all([admin,player].map(p=>p.waitForFunction(()=>window.LeuraGame&&window.LeuraOnline?.getProfile())));
  const profiles=await Promise.all([admin,player].map(p=>p.evaluate(()=>window.LeuraOnline.getProfile())));
  assert.equal(profiles[0].id,'tg_1001');assert.equal(profiles[0].is_admin,true);assert.equal(profiles[1].id,'tg_1002');assert.equal(profiles[1].is_admin,false);assert(profiles.every(p=>!p.dev));
  assert.equal(await admin.locator('#connectionPill').innerText(),'АККАУНТ ПОДКЛЮЧЁН');
  ok('Signed synthetic Telegram initData accepted by real backend; both accounts are non-dev',{identities:['tg_1001','tg_1002'],adminOnly:'tg_1001'});

  stage='telegram_shell';
  const shell=await admin.evaluate(()=>({state:window.__telegramFixture.state,top:document.documentElement.style.getPropertyValue('--arena-safe-top'),bottom:document.documentElement.style.getPropertyValue('--arena-safe-bottom')}));
  assert.equal(shell.state.ready,true);assert.equal(shell.state.expanded,true);assert.equal(shell.state.verticalSwipesDisabled,false);assert.equal(shell.top,'76px');assert.equal(shell.bottom,'54px');
  await admin.evaluate(()=>{window.Telegram.WebApp.contentSafeAreaInset.top=64;window.__telegramFixture.emit('contentSafeAreaChanged')});
  assert.equal(await admin.evaluate(()=>document.documentElement.style.getPropertyValue('--arena-safe-top')),'88px');
  ok('Telegram shell fixture ready/expand/lobby swipe and additive safe-area hooks work',{initialSafeTop:'76px',initialSafeBottom:'54px',updatedSafeTop:'88px'});

  stage='native_back_diagnostics';
  await admin.locator('#connectionPill').click();await admin.locator('#networkModal').waitFor({state:'visible'});
  assert.equal(await admin.locator('#adminOpenBtn').isVisible(),true);
  await admin.evaluate(()=>window.__telegramFixture.pressBack());await admin.locator('#networkModal').waitFor({state:'hidden'});assert.equal(await admin.locator('#arenaLobby').isVisible(),true);
  ok('Synthetic native Back closes diagnostics and keeps lobby');

  stage='native_back_purchase';
  await admin.locator('.arena-nav [data-view="shop"]').click();
  await admin.locator('#arenaOnline').waitFor({state:'visible'});
  await admin.locator('[data-server-item="paddle-volt"]').click();await admin.locator('#onlinePurchaseModal').waitFor({state:'visible'});
  await admin.evaluate(()=>window.__telegramFixture.pressBack());await admin.locator('#onlinePurchaseModal').waitFor({state:'hidden'});
  assert.equal(await admin.locator('#arenaOnline').isVisible(),true);assert.equal(app.store.user('tg_1001').balance,600);
  ok('Synthetic native Back closes purchase without stale navigation or debit');

  stage='nonadmin_access';
  await player.locator('#connectionPill').click();await player.locator('#networkModal').waitFor({state:'visible'});assert.equal(await player.locator('#adminOpenBtn').isVisible(),false);
  const playerToken=await player.evaluate(()=>window.LeuraOnline.token);
  const denied=await playerContext.request.get(base+'/api/admin/users',{headers:{Authorization:'Bearer '+playerToken}});assert.equal(denied.status(),403);
  await player.evaluate(()=>window.__telegramFixture.pressBack());ok('Non-admin account has no admin button and server rejects API access',{status:403});

  stage='admin_navigation';
  await admin.locator('#connectionPill').click();await admin.locator('#adminOpenBtn').click();await admin.locator('#arenaAdmin').waitFor({state:'visible'});await admin.locator('#adminUsers tbody tr').first().waitFor({state:'visible'});
  assert.equal(await admin.locator('#networkModal').isVisible(),false);assert.equal(await admin.locator('#adminUsers tbody tr').count(),2);
  await admin.locator('#adminSearch').fill('QA PLAYER');await eventually(async()=>await admin.locator('#adminUsers tbody tr').count()===1,'admin search one result');
  assert.match(await admin.locator('#adminUsers tbody tr').innerText(),/QA PLAYER/);ok('Admin navigation and live search show real account rows',{rows:2,filteredRows:1});

  stage='admin_ban';
  await admin.locator('[data-admin-user="tg_1002"]').click();await admin.locator('#onlinePurchaseModal').waitFor({state:'visible'});
  await admin.locator('#onlinePurchaseConfirm').click();assert.match(await admin.locator('#onlinePurchaseError').innerText(),/причину/);assert.equal(app.store.user('tg_1002').banned,false);
  await admin.locator('#onlineReason').fill('QA browser regression: temporary ban');await admin.locator('#onlinePurchaseConfirm').click();await admin.locator('#onlinePurchaseModal').waitFor({state:'hidden'});await eventually(()=>app.store.user('tg_1002').banned,'persisted ban');
  await admin.locator('#adminFilter').selectOption('banned');await admin.locator('[data-admin-user="tg_1002"][data-banned="1"]').waitFor({state:'visible'});
  const banEvent=app.store.audits().find(e=>e.action==='ban'&&e.target==='tg_1002');assert.equal(banEvent.data.reason,'QA browser regression: temporary ban');
  const bannedAccess=await playerContext.request.get(base+'/api/me',{headers:{Authorization:'Bearer '+playerToken}});assert.equal(bannedAccess.status(),403);
  ok('Admin ban dialog requires reason; filter, persistent reason and access block agree',{bannedFilterRows:1,blockedStatus:403});

  stage='admin_unban';
  await admin.locator('[data-admin-user="tg_1002"]').click();await admin.locator('#onlineReason').fill('QA browser regression: restore access');await admin.locator('#onlinePurchaseConfirm').click();await admin.locator('#onlinePurchaseModal').waitFor({state:'hidden'});await eventually(()=>!app.store.user('tg_1002').banned,'persisted unban');
  await eventually(async()=>await admin.locator('#adminUsers tbody tr').count()===0,'banned filter empty after unban');
  const restoredAccess=await playerContext.request.get(base+'/api/me',{headers:{Authorization:'Bearer '+playerToken}});assert.equal(restoredAccess.status(),200);
  assert.equal(app.store.audits().find(e=>e.action==='unban'&&e.target==='tg_1002').data.reason,'QA browser regression: restore access');
  await admin.locator('#adminFilter').selectOption('active');await eventually(async()=>await admin.locator('#adminUsers tbody tr').count()===1,'active search restored');
  await admin.locator('#adminSearch').fill('not-an-existing-user');await eventually(async()=>await admin.locator('#adminUsers tbody tr').count()===0,'empty search');assert.match(await admin.locator('#adminUsers').innerText(),/не найдены/);
  ok('Admin unban restores access and filters/search empty state remain consistent',{restoredStatus:200});

  stage='screenshot';
  await admin.locator('#adminSearch').fill('');await admin.locator('#adminFilter').selectOption('all');await eventually(async()=>await admin.locator('#adminUsers tbody tr').count()===2,'all admin rows');
  await admin.evaluate(()=>{window.Telegram.WebApp.safeAreaInset={top:0,bottom:0,left:0,right:0};window.Telegram.WebApp.contentSafeAreaInset={top:0,bottom:0,left:0,right:0};window.__telegramFixture.emit('safeAreaChanged')});
  await admin.waitForFunction(()=>!document.querySelector('#toast').classList.contains('show'));
  fs.mkdirSync(path.join(__dirname,'../docs/screenshots'),{recursive:true});
  await admin.screenshot({path:path.join(__dirname,'../docs/screenshots/10_admin_desktop.png'),animations:'disabled'});

  stage='payment_default_off';
  await admin.locator('.arena-nav [data-view="shop"]').click();await admin.locator('#arenaOnline').waitFor({state:'visible'});await admin.locator('button[data-supply="wallet"]').click();
  assert.equal(await admin.locator('#paymentPacks').isVisible(),true);assert.equal(await admin.locator('[data-buy-pack]:enabled').count(),0);assert.equal(app.health().payments.enabled,false);
  ok('Real-payment UI and backend remain off by default even with Telegram shell fixture');

  stage='payment_mock_invoice';
  const originalShop=await fetch(base+'/api/shop').then(r=>r.json());
  const syntheticShop={...originalShop,payments_enabled:true,packs:[{id:'synthetic_pack',chips:300,stars:10}]};
  const invoiceRequests=[];let verifiedInvoice=false;
  await admin.route(base+'/api/shop',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(syntheticShop)}));
  await admin.route(base+'/api/shop/invoice',async route=>{
   const req=route.request();invoiceRequests.push({key:req.headers()['idempotency-key'],body:req.postDataJSON()});
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(verifiedInvoice?{ok:true,paid:true,order_id:'synthetic_order'}:{ok:true,url:'https://t.me/$syntheticInvoice',order_id:'synthetic_order'})});
  });
  await admin.locator('.arena-nav [data-view="lobby"]').click();await admin.locator('.arena-nav [data-view="shop"]').click();await admin.locator('button[data-supply="wallet"]').click();await admin.locator('[data-buy-pack="synthetic_pack"]').waitFor({state:'visible'});
  await admin.evaluate(()=>{document.querySelector('[data-buy-pack="synthetic_pack"]').click();document.querySelector('[data-buy-pack="synthetic_pack"]').click()});
  await eventually(async()=>await admin.evaluate(()=>window.__telegramFixture.state.invoiceUrls.length)===1,'synthetic openInvoice');
  assert.equal(invoiceRequests.length,1);assert.equal(invoiceRequests[0].body.pack_id,'synthetic_pack');assert.match(invoiceRequests[0].key,/^[a-zA-Z0-9_.:-]{8,128}$/);
  assert.equal(await admin.locator('[data-buy-pack="synthetic_pack"]').isDisabled(),true);assert.equal(app.store.user('tg_1001').balance,600);
  ok('Mock invoice double tap creates one request and opens Telegram confirmation once',{externalContact:false,realCharges:false});

  stage='payment_mock_cancel_retry';
  await admin.evaluate(()=>window.__telegramFixture.invoiceStatus('cancelled'));await eventually(async()=>!(await admin.locator('[data-buy-pack="synthetic_pack"]').isDisabled()),'cancel releases invoice button');
  await admin.locator('[data-buy-pack="synthetic_pack"]').click();await eventually(async()=>await admin.evaluate(()=>window.__telegramFixture.state.invoiceUrls.length)===2,'retry opens same synthetic invoice');
  assert.equal(invoiceRequests.length,2);assert.equal(invoiceRequests[0].key,invoiceRequests[1].key);assert.equal(app.store.user('tg_1001').balance,600);
  ok('Mock cancelled invoice retries the same idempotency key without balance change');

  stage='payment_mock_paid_confirmation';
  await admin.evaluate(()=>window.__telegramFixture.invoiceStatus('paid'));await eventually(()=>invoiceRequests.length>=3,'pending invoice polled');await pause(80);
  assert.equal(await admin.evaluate(()=>window.LeuraOnline.getProfile().balance),600);assert.equal(app.store.user('tg_1001').balance,600);
  ok('Mock Telegram paid callback alone never grants client or server currency');
  // Explicit test fixture settlement: emulate a verified server ledger update, never a live charge.
  app.store.db.prepare('UPDATE users SET balance=balance+300 WHERE id=?').run('tg_1001');verifiedInvoice=true;
  await eventually(async()=>await admin.evaluate(()=>window.LeuraOnline.getProfile().balance)===900,'verified ledger balance refreshed');
  await eventually(async()=>!(await admin.locator('[data-buy-pack="synthetic_pack"]').isDisabled()),'verified invoice released');
  assert(invoiceRequests.every(r=>r.key===invoiceRequests[0].key));
  const pending=await admin.evaluate(()=>JSON.parse(sessionStorage.getItem('leura.pending.operations')||'{}'));assert.equal(pending['invoice:synthetic_pack'],undefined);
  assert.equal(app.health().payments.enabled,false);
  ok('Mock confirmed order polls with original key and refreshes authoritative balance',{pollRequests:invoiceRequests.length-2,balanceBefore:600,balanceAfterSyntheticServerSettlement:900,productionPaymentsStillDisabled:true});

  report.userAgent=await admin.evaluate(()=>navigator.userAgent);
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);assert.deepEqual(report.externalRequests,[]);
  ok('No uncaught browser errors and no external requests',{screenshot:'docs/screenshots/10_admin_desktop.png'});
  report.success=true;
 }catch(error){report.success=false;report.failure={stage,message:error.message,stack:error.stack};console.error(error);process.exitCode=1;}
 finally{if(browser)await browser.close();if(app)await app.close();fs.writeFileSync(path.join(__dirname,'../docs/browser-telegram.json'),JSON.stringify(report,null,2));}
})();
