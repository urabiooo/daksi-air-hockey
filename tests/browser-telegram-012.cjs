'use strict';
// Real Chromium + actual application/backend. Telegram API and accounts below
// are synthetic fixtures; no connection to Telegram or real money is permitted.
const {chromium}=require('playwright'),{createApp}=require('../server');
const {createHmac}=require('node:crypto'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const BOT='123456:synthetic_telegram_012_fixture',out=path.resolve(process.env.LEURA_TG_QA_DIR||path.join(__dirname,'../docs'));fs.mkdirSync(path.join(out,'screenshots'),{recursive:true});
const report={version:require('../package.json').version,testedAt:new Date().toISOString(),scope:'Actual Chromium and localhost server, emulated touch and Telegram SDK. No physical device or public HTTPS test.',checks:[],errors:[],externalRequests:[],screenshots:[]};
const runTag=process.env.LEURA_QA_TAG||'012';
function pass(name,data={}){report.checks.push({name,passed:true,...data});console.log('PASS',name);}
function fixture(id=12012){const user={id,first_name:'Дакси',last_name:'QA',username:'leura_qa_daksi'},p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify(user)});p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(BOT).digest()).update([...p].sort().map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return{initData:p.toString(),user};}
function stub(f){const listeners=new Map(),backs=new Set();window.__tg012={backs,emit(name){for(const callback of listeners.get(name)||[])callback();}};window.Telegram={WebApp:{initData:f.initData,initDataUnsafe:{user:{...f.user,username:'UNTRUSTED_NAME'}},version:'8.0',platform:'android',isActive:true,safeAreaInset:{top:24,bottom:16,left:0,right:0},contentSafeAreaInset:{top:28,bottom:18,left:0,right:0},get viewportHeight(){return innerHeight},get viewportStableHeight(){return innerHeight},ready(){},expand(){},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},disableVerticalSwipes(){},enableVerticalSwipes(){},enableClosingConfirmation(){},disableClosingConfirmation(){},onEvent(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn)},offEvent(name,fn){listeners.get(name)?.delete(fn)},BackButton:{show(){},hide(){},onClick(fn){backs.add(fn)},offClick(fn){backs.delete(fn)}},HapticFeedback:{impactOccurred(){},notificationOccurred(){},selectionChanged(){}}}};}
(async()=>{let app,browser;try{
 app=createApp({port:0,dbPath:':memory:',env:{BOT_TOKEN:BOT},logger:false});await app.listen();const base='http://127.0.0.1:'+app.address().port;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});page.on('pageerror',e=>report.errors.push(e.message));
 let purchases=0;page.on('request',r=>{if(r.url().endsWith('/api/boxes/open')&&r.method()==='POST')purchases++;});
 await page.route('**/*',route=>{if(!route.request().url().startsWith(base)){report.externalRequests.push(route.request().url());return route.abort();}return route.continue();});
 await page.addInitScript(stub,fixture());
 async function ready(){await page.waitForFunction(()=>window.DaksiArena&&window.LeuraOnline?.getCatalog()&&window.LeuraOnline?.getProfile());}
 async function shot(name){name=name.replace('_012_', '_'+runTag+'_');await page.screenshot({path:path.join(out,'screenshots',name),animations:'disabled'});report.screenshots.push(name);}
 await page.goto(base);await ready();
 assert.equal(await page.locator('#playerName').innerText(),'Дакси QA');assert.equal(app.store.user('tg_12012').name,'Дакси QA');
 assert.equal(await page.locator('#quickMatchBtn').isEnabled(),true);pass('verified_telegram_name_overrides_unsafe_sdk_hint');
 const primary=await page.locator('#quickMatchBtn').boundingBox(),nav=await page.locator('.arena-sidebar').boundingBox();assert(primary.y+primary.height<nav.y,'Play button must be above mobile navigation');
 await shot('26_lobby_012_telegram_mobile.png');pass('telegram_safe_area_lobby_play_button_above_fold_390x844');
 for(const viewport of [{width:320,height:568},{width:844,height:390},{width:1280,height:900}]){
  await page.setViewportSize(viewport);await page.evaluate(()=>window.__tg012.emit('viewportChanged'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,JSON.stringify(viewport));
  if(viewport.width>=701){const top=await page.locator('.wallet-button').boundingBox();assert(top.y>=52,'Desktop account controls must respect Telegram top inset');}
  await page.locator('#quickMatchBtn').scrollIntoViewIfNeeded();assert(await page.locator('#quickMatchBtn').isVisible());
 }
 await page.evaluate(()=>document.querySelector('.arena-content').scrollTo(0,0));await shot('27_lobby_012_telegram_desktop.png');pass('lobby_no_horizontal_overflow_at_320_844_landscape_1280_desktop');
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>window.__tg012.emit('viewportChanged'));
 for(const[section,id]of Object.entries({profile:'arenaProfile',rating:'arenaRating',shop:'arenaOnline',cases:'supplyCases'})){
  await page.goto(base+'/?leura='+section);await ready();await page.locator('#'+id).waitFor({state:'visible'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,section);
  if(section==='profile'){assert.match(await page.locator('#telegramIdentityNote').innerText(),/(?:настройках|профиле) Telegram/);await shot('28_profile_012_telegram_mobile.png');}
 }
 pass('all_bot_buttons_open_the_correct_authenticated_screen');
 await page.locator('[data-pick-case=club]').click();assert.equal(await page.locator('.case-card').count(),1);assert.equal(await page.locator('[data-pick-case]').count(),require('../server/store').BOXES.length);assert.deepEqual(await page.locator('.case-card').first().locator('.case-preview small').allTextContents(),['60%','25%','10%','5%']);
 assert.equal(await page.locator('[data-buy-box="club"]:enabled').count(),0);await shot('29_roulette_012_telegram_mobile.png');pass('four_real_rewards_odds_and_disabled_live_star_payment');
 await page.locator('[data-open-box="club"]').click();await page.evaluate(()=>{const b=document.querySelector('#onlinePurchaseConfirm');b.click();b.click();});await page.locator('#rewardModal').waitFor({state:'visible'});
 await page.locator('#rewardModal[data-phase=rolling]').waitFor();await page.waitForTimeout(560);const start=Date.now();await page.locator('#rewardSkip').click();await page.waitForFunction(()=>!document.querySelector('#rewardClose').disabled);assert(Date.now()-start<1000);
 const receipt=app.store.boxHistory('tg_12012')[0];assert.equal(await page.locator('#rewardTitle').innerText(),receipt.item.name);assert.equal(purchases,1);assert.equal(app.store.boxHistory('tg_12012').length,1);
 const art=await page.locator('#rewardProduct').boundingBox();assert(art.width>100&&art.height>100);pass('double_tap_one_purchase_skip_animation_preserves_server_reward',{artWidth:art.width});
 let aborted=false;
 await page.route(base+'/api/shop/equip',async route=>{if(!aborted){aborted=true;await route.fetch();await route.abort('failed');}else await route.continue();});
 await page.locator('#rewardEquip').click();await page.waitForFunction(()=>document.querySelector('#rewardEquip').textContent==='ПОВТОРИТЬ');await page.locator('#rewardEquip').click();await page.waitForFunction(()=>document.querySelector('#rewardEquip').textContent==='НАДЕТО ✓');
 assert.equal(app.store.user('tg_12012').equipped[receipt.item.type],receipt.item.id);assert.equal(app.store.db.prepare("SELECT COUNT(*) AS n FROM audit WHERE actor=? AND action='equip'").get('tg_12012').n,1);
 assert.match(await page.locator('#rewardCopy').innerText(),/надето и сохранено/);
 await shot('30_reward_012_telegram_mobile.png');pass('equip_from_reward_survives_lost_response_and_retries_exactly_once');
 await page.locator('#rewardClose').click();await page.locator('[data-replay-reward]').first().click();await page.waitForFunction(()=>!document.querySelector('#rewardClose').disabled);assert.match(await page.locator('#rewardReceipt').innerText(),/ИЗ ИСТОРИИ/);assert.equal(purchases,1);
 await page.locator('#rewardClose').click();pass('history_replay_does_not_purchase_or_grant_again');
 await page.locator('[data-open-box="club"]').click();await page.locator('#onlinePurchaseConfirm').click();await page.locator('#rewardModal').waitFor({state:'visible'});await page.locator('#rewardModal[data-phase=rolling]').waitFor();const after=app.store.user('tg_12012');assert.equal(purchases,2);
 await page.reload();await ready();await page.locator('#rewardModal').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#rewardClose').disabled);assert.match(await page.locator('#rewardCopy').innerText(),/восстановлена из истории/);assert.equal(app.store.boxHistory('tg_12012').length,2);assert.equal(app.store.user('tg_12012').balance,after.balance);assert.equal(purchases,2);
 await page.evaluate(()=>{for(const back of window.__tg012.backs)back();});await page.locator('#rewardModal').waitFor({state:'hidden'});pass('reload_during_spin_recovers_confirmed_reward_and_telegram_back_closes_it');
 await page.context().setOffline(true);await page.locator('[data-network="refresh-cases"]').click();await page.waitForFunction(()=>document.querySelector('#caseHistory').textContent.includes('Соединение'));await page.context().setOffline(false);await page.locator('#caseHistory [data-network="refresh-cases"]').click();await page.waitForFunction(()=>document.querySelectorAll('.case-history-row').length===2);pass('history_offline_error_and_retry_restore_real_receipts');
 await page.goto(base+'/?leura=invalid');await ready();await page.locator('#arenaLobby').waitFor({state:'visible'});pass('unknown_launch_route_cannot_redirect_or_open_unlisted_screen');
 // A fresh account checks reduced motion with an actual new server reward.
 const reduced=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce'});await reduced.addInitScript(stub,fixture(12013));reduced.on('pageerror',e=>report.errors.push(e.message));
 await reduced.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());await reduced.goto(base+'/?leura=cases');await reduced.locator('[data-pick-case=club]').click();await reduced.locator('[data-open-box="club"]').click();const reducedStart=Date.now();await reduced.locator('#onlinePurchaseConfirm').click();await reduced.waitForFunction(()=>!document.querySelector('#rewardModal').hidden&&!document.querySelector('#rewardClose').disabled);assert(Date.now()-reducedStart<1500);assert.equal(await reduced.locator('#rewardSkip').isVisible(),false);assert.equal(await reduced.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await reduced.locator('#rewardClose').click();await reduced.close();pass('reduced_motion_returns_real_reward_without_spin_at_320x568');
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.externalRequests,[]);pass('no_uncaught_browser_errors_or_external_requests');report.success=true;report.browser=await browser.version();
 }catch(e){report.success=false;report.failure=e.stack;console.error(e);process.exitCode=1;}
 finally{await browser?.close();await app?.close();fs.writeFileSync(path.join(out,'browser-telegram-'+runTag+'.json'),JSON.stringify(report,null,2));}
})();
