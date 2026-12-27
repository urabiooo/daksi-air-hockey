'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright'),{createApp}=require('../server');
const out=path.resolve(process.env.LEURA_BROWSER_QA_DIR||'artifacts');
async function run(){
 const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},botWaitMs:30000,afkMs:45000,logger:false});
 let browser;const errors=[];await app.listen();await fs.mkdir(out,{recursive:true});
 try{
  const base='http://127.0.0.1:'+app.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-gpu']});
  const shot=(p,n)=>p.screenshot({path:path.join(out,'LEURA-'+n+'.jpg'),quality:94});
  async function client(id,name,width=390,height=844){
   const u=app.store.createUser({id:'test_'+id,name,dev:true});
   // Both players are one point below Вэнти in this isolated test.
   app.store.db.prepare('UPDATE users SET rating=71 WHERE id=?').run(u.id);
   if(id===1)app.store.dress(u.id,{...u.equipped,flair:{armor:'fox',emote:'fox',goal:'volt'}},'style-room-test');
   if(id>1){
    const skin=['','','puck-axolotl','puck-panther','puck-koi'][id];
    app.store.db.prepare('UPDATE users SET balance=2000 WHERE id=?').run(u.id);
    app.store.purchase(u.id,skin,'art-purchase-036');app.store.equip(u.id,skin,'art-equip-036');
   }
   const p=await browser.newPage({viewport:{width,height},isMobile:width<700,hasTouch:width<700,deviceScaleFactor:1});
   await p.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(u.id));
   p.on('console',msg=>{if(msg.text().startsWith('LEURA message:'))errors.push(msg.text())});
   await p.addInitScript(()=>localStorage.setItem('leura.comfort',JSON.stringify({showMetrics:true})));
   p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)});p.setDefaultTimeout(10500);
   p.on('response',r=>{if(r.status()>=400&&r.url().includes('/api/'))console.log(r.url(),r.status())});
   await p.goto(base);await p.waitForFunction(()=>window.LeuraOnline?.getCatalog()?.club);return p;
  }
  const a=await client(1,'Дакси'),b=await client(2,'Алиса');
  await a.click('#soloFace');await a.click('#stickerTray button');
  for(const [tab,n] of [[3,4],[4,2],[5,4],[6,3]]){
    await a.click('#styleTabs button:nth-child('+tab+')');
    await a.click('#styleChoices button:nth-child('+n+')');
  }
  await a.waitForTimeout(1530);await shot(a,'atelier');await a.click('#saveArt');await a.waitForSelector('#puckEditor',{state:'hidden'});
  assert.deepEqual(app.store.user('test_1').stats.finishes['puck-apex'],[3,1,3,2]);
  await a.click('.topbar-right .profile-button');await shot(a,'profile');
  await a.click('.arena-nav [data-view=lobby]');await a.click('#rankStrip');await a.waitForTimeout(350);await shot(a,'rating');
  await a.click('.arena-nav [data-view=shop]');await shot(a,'store');
  await a.click('.arena-nav [data-open-section=cases]');await a.waitForTimeout(350);await shot(a,'vault');
  await a.click('.arena-nav [data-view=lobby]');
  await Promise.all([a,b].map(p=>p.click('#quickMatchBtn')));
  await a.waitForSelector('#matchIntro');await a.waitForTimeout(530);await shot(a,'versus');
  await a.waitForFunction(()=>LeuraGame.phase==='playing');
  const diag=await a.evaluate(()=>LeuraGame.getDiagnostics()),room=app.rooms.get(diag.matchID),m=room.physics;
  // The receiving client sees exactly the selected sticker. No focus or play pause.
  const finger=await a.context().newCDPSession(a),ice=await a.locator('#gameCanvas').boundingBox();
  const hold={id:1,x:ice.x+.45*ice.width,y:ice.y+.85*ice.height};
  const touch=(type,...touchPoints)=>finger.send('Input.dispatchTouchEvent',{type,touchPoints});
  const second=async selector=>{
    const box=await a.locator(selector).boundingBox();
    const tap={id:2,x:box.x+box.width/2,y:box.y+box.height/2};
    await touch('touchStart',hold,tap);
    await touch('touchEnd',tap);
  };
  await touch('touchStart',hold);
  await second('#boardWrap .emoteOpen');
  await a.waitForSelector('#boardWrap .emotePicker:visible');
  await a.waitForTimeout(160);await shot(a,'reactions');
  await second('#boardWrap [data-emote=badge-fox]');
  const actor=m[diag.side],seq=actor.seq;
  await touch('touchMove',{...hold,x:hold.x+50});
  for(let i=0;i<30&&actor.seq===seq;i++)await a.waitForTimeout(30);
  assert(actor.seq>seq,'Dragging must survive a second finger reaction');
  await touch('touchEnd');
  await b.waitForSelector('.emoteBubble[data-place=away]');
  assert.equal(await b.locator('.emoteBubble b').innerText(),'Дакси');
  assert.equal(await b.locator('.emoteBubble .rare54').count(),1);
  assert.equal(room.cards[diag.side].flair.armor,'fox');
  assert.equal(await b.locator('#boardWrap .bonus54').count(),0);
  assert(await a.locator('#boardWrap .emoteOpen').isDisabled());
  await b.waitForTimeout(200);await shot(b,'received');
  await a.evaluate(()=>document.getElementById('reactionToggle').click());
  await b.tap('#boardWrap .emoteOpen');await b.tap('#boardWrap [data-emote=heart]');await a.waitForTimeout(140);
  assert(!await a.isVisible('.emoteBubble[data-place=away]'));
  assert.equal(await a.evaluate(()=>LeuraGame.phase),'playing');
  // Set controlled starts, never edit scores, receipts, or results.
  const goal=async side=>{
    await a.waitForFunction(()=>LeuraGame.phase==='playing');
    const before=m.goalSequence;
    for(const k of ['blue','red'])Object.assign(m[k],{x:235,targetX:235,vx:0}); console.log('before',before,m.score,side);
    const dir=side==='blue'?-1:1;
    Object.assign(m[side],{x:500,targetX:500,targetY:m[side].y+dir*350});
    Object.assign(m.puck,{x:500,y:m[side].y+dir*310,vx:0,vy:0});
    await a.waitForFunction(old=>{const s=LeuraGame.getDiagnostics().snapshot;return s.localScore+s.remoteScore>old;},before);
    assert.equal(m.goalSequence,before+1);
  };
  Object.assign(m.puck,{x:500,y:1030,vx:0,vy:1680});await a.waitForTimeout(540);
  await shot(a,'livecourt');
  console.log('measured',m.observer.report());
  // Avoid the stationary defender by moving it out of the lane.
  for(const k of ['blue','red']){m[k].targetX=235;}
  for(let i=0;i<4;i++){await goal('red');await goal('blue');}
  await a.waitForTimeout(140);await shot(a,'tie');assert.equal(m.goalSequence,8);assert.ok(await a.isVisible('#rinkClock'));
  await goal(diag.side);await a.waitForSelector('#resultModal.show');
  await a.waitForSelector('#resultModal[data-promotion=league] .target52');
  assert.match(await a.innerText('#resultRank'),/Вэнти 1/i);
  assert.match(await a.innerText('#newSeries54'),/Зенит/);
  assert.match(await a.innerText('#resultRank .target52'),/25 RP/);
  await a.waitForTimeout(350);await shot(a,'result');console.log('score',m.score,await a.innerText('#matchDetails'));
  assert.equal(m.score[diag.side],5);assert.equal(m.observer.replay().turns.goal,8);assert.equal(m.observer.report().goals[diag.side],5);await a.click('#playClips');
  await a.waitForTimeout(400);await shot(a,'replay');
  assert.match(await a.innerText('#session53'),/FPS/);
  const clip=m.observer.replay();
  await a.selectOption('#clipSelect','power');
  await a.tap('#clipCue');
  const frames=clip.clips.power,at=(clip.marks.power.tick-frames[0][0])/(frames.at(-1)[0]-frames[0][0]);
  assert(Math.abs(Number(await a.inputValue('#clipMeter'))-at)<.002);
  await a.waitForTimeout(160);
  assert.equal(await a.getAttribute('#clipPause','aria-label'),'Продолжить повтор');
  await shot(a,'impact');
  await a.tap('#halfSpeed');await a.tap('#watchAgain');
  await a.waitForFunction(()=>document.querySelector('#clipMeter').valueAsNumber>0);
  await a.tap('#halfSpeed');
  await a.selectOption('#clipSelect','goal');await a.tap('#clipCue');
  assert.equal(Number(await a.inputValue('#clipMeter')),1);
  await shot(a,'goal-frame');
  if(await a.isVisible('#makeClip')){
   await a.click('#makeClip');await a.waitForSelector('#saveVideo:visible');
   const dl=a.waitForEvent('download');await a.click('#saveVideo');const file=await dl;const saved=path.join(out,file.suggestedFilename());await file.saveAs(saved);
   const bytes=(await fs.stat(saved)).size;assert.ok(bytes>1000);console.log('video bytes',bytes);
  }
  await a.click('#clipDone');await a.click('#homeBtn');
  assert.deepEqual(errors,[]);console.log('match OK');
 }finally{await browser?.close();await app.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
