'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {createApp}=require('../server'),path=require('node:path');
(async()=>{
 const app=createApp({port:0,host:'127.0.0.1',env:{ALLOW_DEV_AUTH:'true'},dbPath:':memory:',logger:false});
 let browser;
 try{
  await app.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
  const base='http://127.0.0.1:'+app.address().port;
  const u=app.store.createUser({id:'localartist',name:'Дакси',dev:true});
  const id=u.id,errors=[];
  const a=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  a.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  a.on('console',m=>{if(m.text().includes('Content Security Policy'))console.error(m.text())});
  a.setDefaultTimeout(7500);
  await a.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(id));
  const shot=async n=>{if(process.env.TOUR_QA){await a.waitForTimeout(300);await a.screenshot({path:path.join(process.env.TOUR_QA,n+'.png')})}};
  const tap=s=>a.locator(s).first().tap();
  const lobby=async()=>{await a.waitForFunction(()=>window.LeuraOnline?.getCatalog()?.items?.length);await tap('.arena-nav [data-view=collection]')};
  await a.goto(base);await lobby();await shot('collection40');
  if(!await a.locator('.kit-links').isVisible())await tap('#options42');await tap('.kit-links [data-custom-background-open]');
  await a.setInputFiles('#customBackgroundFile',process.env.PHOTO||path.resolve('public/assets/'+require('fs').readdirSync('public/assets').find(f=>f.endsWith('.webp'))));
  await a.waitForFunction(()=>document.querySelector('#customBackgroundStatus').textContent.includes('Фото готово'));
  await shot('photo40');await tap('#customBackgroundApply');
  await a.reload();await lobby();await a.waitForFunction(()=>window.LeuraCustomBackground.hasPhoto());
  if(!await a.locator('.kit-links').isVisible())await tap('#options42');await tap('.kit-links [data-custom-background-open]');await tap('#customBackgroundReset');await tap('#customBackgroundApply');
  console.log('photo saved, reloaded and removed');
  await tap('#openAtelier');await tap('[data-page-to=sets]');await tap('#atelier [data-act=try]');await shot('preview40');
  assert(await a.isDisabled('#atelier [data-act=apply]'));
  await tap('#atelier [data-act=case]');await a.waitForSelector('[data-open-box=set-lilac]');await shot('drop40');
  await tap('[data-open-box=set-lilac]');await shot('confirm40');await tap('#onlinePurchaseConfirm');
  await a.waitForSelector('#rewardModal[data-phase=revealed]',{timeout:14000});await shot('reward40');await tap('#rewardClose');
  assert.equal(app.store.boxHistory(id)[0].box_id,'set-lilac');
  console.log('reel OK');
  const ids=require('../public/js/regalia').items.map(i=>i.id);
  app.store.db.prepare('UPDATE users SET owned=? WHERE id=?').run(JSON.stringify([...new Set([...app.store.user(id).owned,...ids])]),id);
  await a.reload();await lobby();await tap('#openAtelier');await tap('[data-page-to=sets]');
  for(const suite of ['lilac','onyx','boreal']){
   await tap('[data-choose='+suite+']');await tap('#atelier [data-act=try]');await shot(suite);
  }
  await tap('[data-choose=onyx]');await tap('[data-piece=crest-onyx-3]');await tap('[data-edge="4"]');
  await a.setViewportSize({width:320,height:568});await shot('small40');
  assert(await a.evaluate(()=>document.querySelector('#atelier section').scrollWidth<=document.querySelector('#atelier section').clientWidth));
  await tap('#atelier [data-act=apply]');await a.waitForSelector('#atelier',{state:'hidden'});
  const gear=app.store.user(id).equipped;assert.equal(gear.paddle,'paddle-boreal');assert.equal(gear.edge,4);assert.equal(gear.crest,'crest-onyx-3');
  await a.reload();await lobby();assert.equal(await a.evaluate(()=>LeuraOnline.getStyle().crest),'crest-onyx-3');
  await a.setViewportSize({width:390,height:844});
  await tap('.arena-nav [data-view=lobby]');await tap('#quickMatchBtn');
  await a.waitForFunction(()=>LeuraGame.phase==='playing',null,{timeout:24000});
  await shot('match40');assert(Object.values([...app.rooms.values()][0].cards).some(c=>c.crest===gear.crest&&c.edge===4));
  assert.deepEqual(errors,[]);console.log('Mixed set, reload, match OK');
 } finally{await browser?.close();await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
