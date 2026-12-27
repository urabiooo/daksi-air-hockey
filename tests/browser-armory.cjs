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
  await a.goto(base);await lobby();await shot('locker');
  await tap('#armory54');await tap('[data-set54=void]');await shot('locked');
  assert(await a.isDisabled('#wear54'));assert.match(await a.innerText('#hint54'),/200 RP/);
  for(const k of ['armor','goal','emote']){await tap('[data-tab54='+k+']');await tap('[data-set54=volt]')}
  await tap('#wear54');await a.waitForSelector('#forge54',{state:'hidden'});
  assert.deepEqual(app.store.user(id).equipped.flair,{armor:'volt',goal:'volt',emote:'volt'});
  app.store.db.prepare('UPDATE users SET rating=210 WHERE id=?').run(id);
  await a.reload();await lobby();await tap('#armory54');
  for(const k of ['volt','fox','sun','void']){await tap('[data-set54='+k+']');await shot('armor-'+k)}
  await tap('[data-tab54=goal]');await tap('[data-set54=sun]');await shot('goal');
  await tap('[data-tab54=emote]');await tap('[data-set54=fox]');await shot('emote');
  await a.setViewportSize({width:320,height:568});await shot('narrow');
  assert(await a.locator('#forge54').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await tap('#wear54');await a.waitForSelector('#forge54',{state:'hidden'});
  const mix={armor:'void',goal:'sun',emote:'fox'};
  assert.deepEqual(app.store.user(id).equipped.flair,mix);
  await a.setViewportSize({width:390,height:844});await a.reload();await lobby();await shot('worn');
  await tap('#openAtelier');await shot('editor');await tap('#atelier [data-act=close]');
  await tap('.arena-nav [data-view=lobby]');await tap('#botMatchBtn');
  await a.waitForFunction(()=>LeuraGame.phase==='playing');
  await tap('#boardWrap .emoteOpen');await shot('inplay');
  await tap('#boardWrap [data-emote=badge-fox]');await a.waitForSelector('#boardWrap [data-place=self] .rare54');
  await shot('use');
  assert.deepEqual(errors,[]);
  console.log('Armory 0.54: locked preview, equip, mixed gear, reload, editor, training, reaction OK');
 }finally{await browser?.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
