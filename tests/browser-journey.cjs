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
  async function launch(id,width){
   const p=await browser.newPage({viewport:{width,height:width===320?635:844},isMobile:true,hasTouch:true});
   p.on('pageerror',err=>{errors.push(err.message);console.log(err.stack)});p.setDefaultTimeout(14000);
   await p.addInitScript(shell,{...signed(id),inset:0,desktop:false});
   await p.goto(base+'/#tgWebAppVersion=8.0&tgWebAppPlatform=android');
   await p.waitForFunction(()=>window.LeuraOnline?.getProfile()?.name&&window.LeuraOnline.getCatalog()?.items?.length);
   return p;
  }
  async function shot(p,n){
   await p.waitForTimeout(260);
   if(process.env.TOUR_QA)await p.screenshot({path:path.join(process.env.TOUR_QA,n+'46.jpg'),quality:94});
   assert(await p.evaluate(()=>{let e=document.querySelector('.arena-content');return e.scrollWidth<=e.clientWidth+1}),n);
  }
  const p=await launch(46001,390),id=await p.evaluate(()=>LeuraOnline.getProfile().id);
  const tap=sel=>p.locator(sel).first().tap();
  const read=()=>app.store.user(id);
  const nav='.arena-nav [data-view=lobby]',shop='.arena-nav [data-view=shop]';
  const cancel='#onlinePurchaseModal [data-network=cancel-purchase]';
  const open=async sel=>{await tap(sel);await p.waitForSelector('#onlinePurchaseTitle')};
  const inspect=id=>'#onlineShopGrid [data-inspect-item='+id+']';
  const close=async()=>{await tap(cancel);await p.waitForSelector('#onlinePurchaseModal',{state:'hidden'})};
  const ready=async()=>p.waitForFunction(()=>window.LeuraOnline?.getCatalog()?.items?.length&&LeuraOnline.getProfile());
  const goRoad=async()=>{await tap('#homePrize46');await p.waitForSelector('#nextPrize46')};
  await p.waitForSelector('#homePrize46');
  await shot(p,'home');
  // Hear real generated PCM through Web Audio and record the Telegram bridge calls.
  await p.evaluate(()=>{
   window.hits50=[];window.haptics50=[];
   Telegram.WebApp.HapticFeedback={impactOccurred:x=>haptics50.push(x)};
   const start=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(...args){
    const data=this.buffer.getChannelData(0);
    let peak=0;for(const sample of data)peak=Math.max(peak,Math.abs(sample));
    hits50.push({length:data.length,peak});return start.apply(this,args);
   };
  });
  const image=()=>p.evaluate(()=>document.getElementById('iceFace').toDataURL());
  const before=await image();
  await tap('#icePuck');await p.waitForSelector('#puckEditor[open]');
  await tap('#stickerTray button:first-child');await tap('#saveArt');
  await p.waitForSelector('#puckEditor',{state:'hidden'});
  assert.notEqual(await image(),before);
  await shot(p,'custom');
  const feedback=await p.evaluate(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    hits50.length=0;haptics50.length=0;
    for(const kind of ['post','wall','bumper','save','paddle']){
     DaksiArena.onImpact(.89,kind,false);await wait(80);
    }
    const foreign=haptics50.length;
    DaksiArena.onImpact(.92,'paddle',true);await wait(85);
    DaksiArena.onImpact(.9,'save',true);
    const volume=document.getElementById('volumeLevel');
    const set=v=>{volume.value=v;volume.dispatchEvent(new Event('input'))};
    set(0);await wait(85);DaksiArena.onImpact(.9,'post',false);DaksiArena.onGoal(true);set(.7);
    const toggle=id=>document.getElementById(id).click();
    toggle('soundToggle');toggle('hapticToggle');
    await wait(450);DaksiArena.onImpact(.9,'save',true);
    toggle('soundToggle');toggle('hapticToggle');
    return {hits50,haptics50,foreign};
  });
  assert.equal(feedback.foreign,0);
  assert.deepEqual(feedback.haptics50,['light']);
  assert.equal(feedback.hits50.length,7);
  assert.equal(new Set(feedback.hits50.map(x=>x.length)).size,5);
  assert(feedback.hits50.every(x=>x.peak>0&&x.peak<=1));
  const stands=await p.evaluate(()=>{
   hits50.length=0;DaksiArena.crowd('goal');
   document.getElementById('crowdToggle').click();
   DaksiArena.crowd('win');
   document.getElementById('crowdToggle').click();
   return hits50;
  });
  assert.equal(stands.length,1);assert.equal(stands[0].length,48000);
  assert(stands[0].peak>0&&stands[0].peak<=1);

  assert.match(await p.innerText('#homePrize46'),/24 RP/);
  await goRoad();await shot(p,'road');
  await open('#nextPrize46');assert.equal(await p.isVisible('#onlinePurchaseConfirm'),false);await shot(p,'star');await close();
  await tap('#album46 summary');
  assert.equal(await p.locator('#cabinet46 .prize46').count(),21);
  await p.evaluate(()=>document.querySelector('#album46').scrollIntoView());
  await shot(p,'album');
  await open('#cabinet46 [data-prize46="138"]');
  assert.match(await p.innerText('#onlinePurchaseTitle'),/Абсолют/);
  await shot(p,'final');await close();
  await tap(shop);await p.waitForSelector(inspect('puck-panther'));
  await shot(p,'shop');
  await tap('#guide46');await shot(p,'guide');await tap('#info46 header button');
  await open(inspect('puck-panther'));assert(!await p.isVisible('#onlinePurchaseConfirm'));
  await tap('#saveGoal46');await close();await shot(p,'pin');
  await tap('#afford46');
  await p.waitForSelector(inspect('puck-fox'));
  assert.equal(await p.locator(inspect('puck-panther')).count(),0);
  await open(inspect('puck-fox'));await shot(p,'pay');
  await tap('#onlinePurchaseConfirm');await p.waitForFunction(()=>LeuraOnline.getProfile().balance===300);
  assert(read().owned.includes('puck-fox'));assert.equal(read().balance,300);
  await tap(nav);await tap('#homeDaily46');await p.waitForSelector('#calendar46');
  await shot(p,'daily');
  await tap('[data-pick-case=elite]');assert(await p.isDisabled('#caseGrid [data-open-box]'));
  await tap('#caseBack');await tap('[data-pick-case=set-onyx]');
  await shot(p,'choice');await tap('[data-open-box=set-onyx]');await tap('#onlinePurchaseConfirm');
  await p.waitForSelector('#rewardSkip');await tap('#rewardSkip');await p.waitForSelector('#rewardClose:enabled');
  assert(!await p.isVisible('#rewardAgain'));await tap('#rewardClose');
  await p.waitForSelector('[data-open-box=set-onyx]:disabled');await tap('#caseBack');
  assert.match(await p.innerText('#calendar46'),/открыт/);
  await shot(p,'spent');
  assert.equal(read().balance,300);assert.equal(app.store.boxHistory(id).length,1);
  // A local, authoritative win crosses a threshold. The next login also
  // catches up rewards from an account whose peak is above its current RP.
  app.store.createUser({id:'player_b'});
  app.store.db.prepare('UPDATE users SET rating=? WHERE id=?').run(16,id);
  app.store.beginMatch('club_game',id,'player_b');
  const settled=app.store.finishMatch('club_game',{winner:'blue',score:{blue:5,red:3},elapsed:110,reason:'goals'});
  const grant=settled.players.blue.league;
  assert.deepEqual(grant.items,['puck-league-1']);
  await p.reload();await ready();await shot(p,'earned');
  assert.match(await p.innerText('#myPick46'),/Полярная звезда/);
  await open('#myPick46');await close();
  assert.match(await p.innerText('#myPick46'),/Пантера/i);
  await goRoad();await open('#rankRoad [data-prize46="2"]');
  assert(await p.isVisible('#inspectEdit45'));await tap('#inspectEdit45');
  await p.waitForSelector('#puckEditor');await shot(p,'editstar');
  await tap('#saveArt');await p.waitForSelector('#puckEditor',{state:'hidden'});
  assert.equal(read().equipped.puck,'puck-league-1');
  assert.match(await p.innerText('#iceName'),/Полярная звезда/);
  const stats={...read().stats,peakRating:200};
  app.store.db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(stats),id);
  await p.reload();await ready();await shot(p,'retro');
  assert.match(await p.innerText('#myPick46'),/Синий лёд/);
  assert.equal(read().stats.leagueStage,8);assert.equal(read().rating,24);
  await tap(shop);await p.waitForSelector('#saving46');
  await tap(nav);await tap('#homeDaily46');
  const caseId=Object.keys(read().stats.cases).find(k=>read().stats.cases[k]);
  await tap('[data-pick-case='+caseId+']');await p.waitForSelector('[data-use-ticket=true]:enabled');
  await tap('[data-use-ticket=true]');await tap('#onlinePurchaseConfirm');
  await p.waitForSelector('#rewardSkip');await tap('#rewardSkip');await tap('#rewardClose');
  assert.equal(app.store.boxHistory(id).length,2);
  assert.equal(app.store.boxHistory(id)[0].currency,'reward');
  await tap(nav);await tap('#botMatchBtn');
  await p.waitForSelector('#game.active');
  await p.waitForFunction(()=>LeuraGame.phase==='playing');await shot(p,'play');
  await tap('#boardWrap .emoteOpen');await tap('#boardWrap [data-emote=gg]');
  await p.waitForSelector('#boardWrap [data-place=away]');
  assert.equal(await p.innerText('#boardWrap [data-place=away] b'),'ИИ');
  await shot(p,'reply');
  await p.close();
  for(const width of [320,430,1280]){
    const q=await launch(46000+width,width);
    await shot(q,'arena'+width+'-');await q.tap('#homePrize46');
    await q.waitForSelector('#nextPrize46');await shot(q,'league'+width+'-');
    await q.tap('#album46 summary');await q.evaluate(()=>document.querySelector('#album46').scrollIntoView());
    await shot(q,'album'+width+'-');
    await q.tap(shop);await q.waitForSelector(inspect('puck-fox'));await q.tap(inspect('puck-fox'));
    await shot(q,'buy'+width+'-');await q.tap('#onlinePurchaseConfirm');
    await q.waitForFunction(()=>LeuraOnline.getProfile().balance===300);
    await q.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Journey OK: road, visuals, daily, earned, pricing, budget filter, goal, retroactive unlock, wear and practice');
 }finally{await browser?.close();await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
