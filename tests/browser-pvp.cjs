'use strict';
// Real Chromium E2E: two independent browser contexts, real HTTP/WebSocket server.
const {chromium}=require('playwright');
const {createApp}=require('../server');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const report={testedAt:new Date().toISOString(),browser:'Chromium headless',scope:'Two independent real browser contexts on localhost; no Telegram device or public HTTPS claim',checks:[],pageErrors:[],consoleErrors:[]};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function eventually(fn,label,timeout=10000){const start=Date.now();while(Date.now()-start<timeout){if(await fn())return;await wait(40);}throw new Error('Timed out: '+label);}
function ok(name,details={}){report.checks.push({name,passed:true,...details});console.log('PASS',name);}
(async()=>{
 let app,browser,stage='startup';
 try{
  app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});await app.listen();
  const url='http://127.0.0.1:'+app.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const contexts=await Promise.all([browser.newContext({viewport:{width:1440,height:1000}}),browser.newContext({viewport:{width:1280,height:900}})]);
  const pages=await Promise.all(contexts.map(c=>c.newPage()));
  pages.forEach((p,i)=>{p.on('pageerror',e=>report.pageErrors.push({client:i+1,stage,message:e.message}));p.on('console',m=>{if(m.type()==='error')report.consoleErrors.push({client:i+1,stage,message:m.text()});});});
  const [a,b]=pages;await Promise.all(pages.map(p=>p.goto(url)));await Promise.all(pages.map(p=>p.waitForFunction(()=>window.LeuraGame&&window.LeuraOnline?.getProfile()&&!document.querySelector('#quickMatchBtn').disabled)));
  const accounts=await Promise.all(pages.map(p=>p.evaluate(()=>{const u=window.LeuraOnline.getProfile();return {id:u.id,name:u.name,rating:u.rating,balance:u.balance};})));
  assert.notEqual(accounts[0].id,accounts[1].id);ok('Independent browser accounts',{names:accounts.map(u=>u.name)});
  stage='queue';await a.locator('#quickMatchBtn').click();await a.waitForFunction(()=>window.LeuraGame.phase==='searching');await wait(3300);
  assert.equal(app.rooms.size,0);assert.equal(await a.evaluate(()=>window.LeuraGame.phase),'searching');assert.match(await a.locator('#matchmakingHint').innerText(),/живые игроки/);ok('No AI fallback after 3.3 seconds in queue');
  stage='match';await b.locator('#quickMatchBtn').click();await Promise.all(pages.map(p=>p.waitForFunction(()=>window.LeuraGame.phase==='playing')));
  assert.equal(app.rooms.size,1);const room=[...app.rooms.values()][0],matchId=room.id;
  const resumeIds=await Promise.all(pages.map(p=>p.evaluate(()=>JSON.parse(sessionStorage.getItem('leura.activeMatch')).id)));assert(resumeIds.every(id=>id===matchId));
  assert(await Promise.all(pages.map(p=>p.locator('#hudOpponentKind').innerText())).then(a=>a.every(v=>/Нов 1 · 0 RP/.test(v))));ok('Two humans share the same authoritative match');
  for(const [i,p] of pages.entries()){
   const box=await p.locator('#gameCanvas').boundingBox();await p.mouse.move(box.x+box.width*.5,box.y+box.height*.8);await p.mouse.down();await p.mouse.move(box.x+box.width*(i===0?.25:.75),box.y+box.height*.75,{steps:10});await p.mouse.up();
  }
  await eventually(()=>room.ids.every(id=>{const s=app.slots.get(id);return require('../server/physics').snapshot(room.physics,s.side).input_ack>0;}),'authoritative input acknowledgements');
  ok('Pointer input from both browsers is acknowledged by server',{inputAcks:room.ids.map(id=>require('../server/physics').snapshot(room.physics,app.slots.get(id).side).input_ack)});
  stage='network_offline';await contexts[0].setOffline(true);await a.waitForFunction(()=>['reconnecting','paused'].includes(window.LeuraGame.phase));await eventually(()=>room.paused,'server pause during network loss',12000);const pausedTick=room.physics.tick;await wait(220);assert.equal(room.physics.tick,pausedTick);assert.equal(await b.evaluate(()=>window.LeuraGame.phase),'paused');ok('Network loss pauses authority and opponent UI',{stableTick:true});
  stage='network_reconnect';await contexts[0].setOffline(false);await Promise.all(pages.map(p=>p.waitForFunction(()=>window.LeuraGame.phase==='playing',null,{timeout:15000})));assert.equal(app.rooms.size,1);assert.equal([...app.rooms.values()][0].id,matchId);ok('Network restored into same match');
  stage='reload';const beforeReloadTick=room.physics.tick;await a.reload();await a.waitForFunction(()=>window.LeuraGame?.phase==='playing',null,{timeout:15000});assert.equal(app.rooms.size,1);assert.equal([...app.rooms.values()][0].id,matchId);assert(room.physics.tick>=beforeReloadTick);ok('Reload resumes original match without new queue');
  stage='forfeit';let dialogSeen=false;a.once('dialog',async dialog=>{dialogSeen=true;assert.match(dialog.message(),/техническое поражение/);await dialog.accept();});await a.locator('#leaveBtn').click();await b.locator('#resultModal').waitFor({state:'visible'});assert(dialogSeen);await eventually(()=>app.store.history(accounts[0].id).length===1,'settlement history');
  const histories=accounts.map(u=>app.store.history(u.id));assert.equal(histories[0][0].delta,0);assert.equal(histories[1][0].delta,2);assert.equal(histories[0][0].reason,'forfeit');assert.equal(histories[0][0].won,false);assert.equal(histories[1][0].won,true);assert.equal(app.rooms.size,0);
  await a.locator('#resultModal').waitFor({state:'visible'});const ownModal=await a.locator('#resultModal').isVisible();assert.equal(ownModal,true);
  ok('Confirmed forfeit creates one reciprocal result',{delta:histories.map(h=>h[0].delta),rewards:histories.map(h=>h[0].reward),forfeiterResultVisible:ownModal,opponentResultVisible:true});
  if(ownModal)await a.locator('#homeBtn').click();
  stage='rating';await a.locator('.arena-nav [data-view="rating"]').click();await a.locator('#onlineHistory .rating-history-row').waitFor({state:'visible'});await a.locator('#leaderboard .leader-row.self').waitFor({state:'visible'});
  assert.equal(await a.locator('#leaderboard .leader-row:not(.header)').count(),2);assert.equal(await a.locator('#onlineHistory .rating-history-row').count(),1);const ratingText=await a.locator('#rankNumber').innerText();assert.equal(Number(ratingText.replace(/\D/g,'')),app.store.user(accounts[0].id).rating);ok('Leaderboard and history match persisted server results',{leaderboardRows:2,historyRows:1,rating:app.store.user(accounts[0].id).rating});
  fs.mkdirSync(path.join(__dirname,'../docs/screenshots'),{recursive:true});await a.waitForFunction(()=>!document.querySelector('#toast').classList.contains('show'));await a.screenshot({path:path.join(__dirname,'../docs/screenshots/07_rating_desktop.png'),animations:'disabled'});
  report.userAgent=await a.evaluate(()=>navigator.userAgent);report.metrics=await b.locator('#perfReadout').innerText();const inputMetric=report.metrics.match(/ввод→кадр (-?[0-9.]+)/);if(inputMetric)assert(Number(inputMetric[1])>=0);ok('Reported input-to-frame timing is nonnegative',{note:'Measured event handler to rendering only; not hardware input latency'});
  assert.deepEqual(report.pageErrors,[]);ok('No uncaught browser exceptions');
  const unexpected=report.consoleErrors.filter(e=>!e.stage.startsWith('network_'));assert.deepEqual(unexpected,[]);ok('No unexpected console errors',{expectedOfflineConsoleErrors:report.consoleErrors.length});
  report.success=true;
 }catch(error){report.success=false;report.failure={stage,message:error.message,stack:error.stack};console.error(error);process.exitCode=1;}
 finally{if(browser)await browser.close();if(app)await app.close();fs.mkdirSync(path.join(__dirname,'../docs'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../docs/browser-pvp.json'),JSON.stringify(report,null,2));}
})();
