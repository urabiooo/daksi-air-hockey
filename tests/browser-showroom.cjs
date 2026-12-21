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
  async function launch(id,width){
   const p=await browser.newPage({viewport:{width,height:width===320?635:844},isMobile:true,hasTouch:true});
   p.on('pageerror',err=>{errors.push(err.message);console.log(err.stack)});p.setDefaultTimeout(7500);
   await p.addInitScript(shell,{...signed(id),inset:0,desktop:false});
   await p.goto(base+'/#tgWebAppVersion=8.0&tgWebAppPlatform=android');
   await p.waitForFunction(()=>window.LeuraOnline?.getProfile()?.name&&window.LeuraOnline.getCatalog()?.items?.length);
   return p;
  }
  async function shot(p,n){
   await p.waitForTimeout(260);
   if(process.env.TOUR_QA)await p.screenshot({path:path.join(process.env.TOUR_QA,n+'45.jpg'),quality:94});
   assert(await p.evaluate(()=>{let e=document.querySelector('.arena-content');return e.scrollWidth<=e.clientWidth+1}),n);
  }
  const p=await launch(45001,390),id=await p.evaluate(()=>LeuraOnline.getProfile().id);
  const tap=s=>p.locator(s).first().tap();
  const nav='.arena-nav [data-view=lobby]';
  const player=()=>app.store.user(id);
  const image=s=>p.locator(s+' canvas').first().evaluate(e=>e.toDataURL());
  await tap('.arena-nav [data-view=shop]');
  const item='#onlineShopGrid [data-art=puck-panther]';
  const product=await image(item);
  assert(product.length>5000);
  await tap('#onlineShopGrid [data-inspect-item=puck-panther]');
  assert.equal(await image('#inspectProduct'),product);
  await shot(p,'inspect');
  await tap('#inspectViews45 button:nth-child(2)');
  await p.waitForSelector('#inspectCourt45');
  await shot(p,'onice');
  await tap('#onlinePurchaseConfirm');
  await p.waitForFunction(()=>LeuraOnline.getProfile().owned.includes('puck-panther'));
  assert(player().owned.includes('puck-panther'));
  await tap('#onlineShopGrid [data-puck-id=puck-panther]');
  await tap('#stickerTray button:nth-child(3)');
  await shot(p,'decorate');
  const choose=async face=>{
    await tap('#styleTabs button:nth-child(2)');
    await tap('#styleChoices [data-face45='+face+']');
  };
  await choose('puck-apex');
  assert.match(await p.textContent('#artCount'),/0\/3/);
  await choose('puck-panther');
  assert.match(await p.textContent('#artCount'),/1\/3/);
  await tap('#saveOnly45');
  await p.waitForSelector('#puckEditor',{state:'hidden'});
  assert.equal(player().equipped.puck,'puck-apex');
  assert.equal(player().stats.puckArt['puck-panther'][0].shape,'crown');
  await tap('.arena-nav [data-view=collection]');
  await tap('[data-pick42=puck-panther]');
  await shot(p,'mygear');
  await tap('#actions42 .customize45');
  await p.waitForSelector('#puckEditor');
  assert.match(await p.textContent('#artCount'),/1\/3/);
  await tap('#saveArt');
  await p.waitForSelector('#puckEditor',{state:'hidden'});
  assert.equal(player().equipped.puck,'puck-panther');
  await tap(nav);
  await tap('#field45');
  await tap('#places45 [data-place=sky]');
  await shot(p,'field');
  await tap('#customBackgroundApply');
  await p.waitForFunction(()=>LeuraCustomBackground.hasPhoto());
  await p.reload();
  await p.waitForFunction(()=>window.LeuraOnline?.getProfile()?.equipped?.puck==='puck-panther'&&LeuraCustomBackground.hasPhoto());
  await tap('.arena-nav [data-view=shop]');
  assert.notEqual(await image(item),product);
  await tap('#onlineShopGrid [data-inspect-item=puck-panther]');
  assert.equal(await image('#inspectProduct'),await image(item));
  await tap('#inspectEdit45');
  assert.match(await p.textContent('#artCount'),/1\/3/);
  await choose('puck-apex');
  assert.match(await p.textContent('#artCount'),/0\/3/);
  await tap('#stickerTray button:nth-child(1)');
  await tap('#saveOnly45');
  await p.waitForSelector('#puckEditor',{state:'hidden'});
  assert.equal(player().equipped.puck,'puck-panther');
  assert.equal(player().stats.puckArt['puck-panther'][0].shape,'crown');
  assert.notEqual(player().stats.puckArt['puck-apex'][0].shape,'crown');
  await tap(nav);
  const slide=()=>p.locator('.festival-showcase [data-slide]:visible').getAttribute('data-slide');
  const first=await slide();
  await p.waitForFunction(s=>!document.querySelector('.festival-showcase [data-slide="'+s+'"]:not([hidden])'),first,{timeout:8500});
  await tap('#rotate45');
  const stopped=await slide();
  await shot(p,'news');
  await p.waitForTimeout(6400);
  assert.equal(await slide(),stopped);
  await tap('#rotate45');
  await tap('#allNews45');
  await shot(p,'allnews');
  await tap('#news45 [data-news=leagues]');
  await p.waitForSelector('#route45');
  assert.equal(await p.locator('#route45 [data-rank45]').count(),10);
  assert.equal(await p.locator('#rankRoad .stage-step').count(),138);
  await shot(p,'leagues');
  await tap('#route45 [data-rank45=hyper_champion]');
  await p.waitForSelector('#rankRoad [data-tier=hyper_champion][open]');
  await shot(p,'champion');
  await tap('#findMyStage');
  await tap('[data-tab-key=leaders]');
  await tap('#leaderboard [data-public45]');
  await shot(p,'player');
  assert(await p.locator('#player45 .rank-medal').isVisible());
  assert.equal(await p.textContent('#player45 p'),'На старте');
  await tap('#player45 header button');
  await tap('.topbar-right .profile-button');
  await tap('[data-cover-option=lilac]');
  await shot(p,'profile');
  await tap('#nextTitle45');
  await p.waitForSelector('#achievementGrid [data-equip-title=first_strike]');
  await tap('[data-tab-key=overview]');
  await tap('#toRoad45');
  await p.waitForSelector('#route45');
  await p.reload();
  await p.waitForFunction(()=>window.LeuraOnline?.getProfile()?.name);
  await tap('.topbar-right .profile-button');
  assert.equal(await p.locator('.passport').getAttribute('data-cover45'),'lilac');
  // Check a narrow device at the other end of the ladder.
  await p.close();
  const mini=await launch(45002,320),other=await mini.evaluate(()=>LeuraOnline.getProfile().id);
  const rating=await mini.evaluate(()=>LeuraRanks.TIERS.at(-1).end);
  app.store.db.prepare('UPDATE users SET rating=? WHERE id=?').run(rating,other);
  await mini.evaluate(()=>LeuraOnline.refresh());
  await mini.tap('.topbar-right .profile-button');
  await shot(mini,'profile320-');
  await mini.tap('#toRoad45');
  await mini.waitForSelector('#route45');
  await shot(mini,'road320-');
  assert.equal(await mini.locator('#rankRoad .at-stage').count(),1);
  await mini.tap('#findMyStage');
  await mini.waitForTimeout(900);
  const stage=await mini.locator('#rankRoad .at-stage').boundingBox();
  assert(stage&&stage.y>40&&stage.y+stage.height<635,'Last division must be visible');
  await mini.tap(nav);
  await mini.tap('#field45');
  await shot(mini,'field320-');
  await mini.tap('#customBackgroundClose');
  await mini.tap('.arena-nav [data-view=shop]');
  await mini.tap('#onlineShopGrid [data-inspect-item=puck-panther]');
  await mini.tap('#inspectViews45 button:nth-child(2)');
  await shot(mini,'ice320-');
  const buy=await mini.locator('#onlinePurchaseConfirm').boundingBox();
  assert(buy&&buy.y+buy.height<=635,'The purchase button must fit on a small device');
  await mini.tap('#onlinePurchaseConfirm');
  await mini.tap('#onlineShopGrid [data-puck-id=puck-panther]');
  await shot(mini,'editor320-');
  await mini.tap('#stickerTray button:nth-child(3)');
  await mini.tap('#saveOnly45');
  await mini.waitForSelector('#puckEditor',{state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('Showroom OK: matching pixels, purchase, individual designs, wear, backdrop, stories, leagues and profiles');
 }finally{await browser?.close();await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
