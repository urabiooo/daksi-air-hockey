'use strict';
const {chromium}=require('playwright');
const {createApp}=require('../server');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const app=createApp({host:'127.0.0.1',port:0,dbPath:':memory:',env:{},afkMs:45000,logger:false});
 let browser;
 try{
  await app.listen();
  const base='http://127.0.0.1:'+app.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-gpu']});
  const pages=[],errors=[];
  const snap=(p,name)=>process.env.LEURA_NETWORK_QA_DIR?p.screenshot({path:path.join(process.env.LEURA_NETWORK_QA_DIR,name+'.jpg'),quality:96}):Promise.resolve();
  for(let i=0;i<2;i++){
   const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:360,height:700}});
   pages.push(p);p.on('pageerror',err=>errors.push(String(err)));
   await p.goto(base);await p.locator('#quickMatchBtn:enabled').waitFor();
  }
  const p=pages[0];
  for(const [width,height] of [[320,568],[360,640],[390,844],[430,932],[1280,780]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(180);
   for(const id of ['quickMatchBtn','botMatchBtn','friendOpen','changeFormat']){
    const geom=await p.locator('#'+id).evaluate(el=>{
     const r=el.getBoundingClientRect();
     return [r.height, [r.top+5,r.bottom-5].every(y=>el.contains(document.elementFromPoint(r.left+r.width/2,y)))];
    });
    assert(geom[0]>=40&&geom[1],width+' '+id+' '+geom);
   }
   if(width===390)await snap(p,'arena');
  }
  await p.setViewportSize({width:360,height:700});
  await p.locator('#changeFormat').tap();
  await p.locator('#chooseArena[open]').waitFor();await snap(p,'modes');
  await p.locator('[data-arena-mode=ricochet_duo]').tap();
  await p.reload();await p.locator('#quickMatchBtn:enabled').waitFor();
  assert.equal(await p.locator('#clubModeTitle').innerText(),'Орбита команд');
  await p.locator('#changeFormat').tap();await p.locator('#chooseArena [data-arena-mode=ranked]').tap();
  await p.locator('.arena-nav [data-view=shop]').tap();
  assert.equal(await p.locator('#shopGrid .shop-card:visible').count(),12);
  await p.locator('#arenaShop .gear-pages button:last-child').tap();
  assert.match(await p.locator('#arenaShop .gear-pages span').textContent(),/^13–/);
  await p.locator('#practiceFind').fill('апекс');
  const matches=await p.locator('#shopGrid .shop-card:visible .item-name').allTextContents();assert(matches.length>0&&matches.every(x=>x.toLowerCase().includes('апекс')));
  await p.locator('#practiceFind').fill('');await p.locator('#practiceGrade').selectOption({label:'Редкая'});
  assert(await p.locator('#shopGrid .shop-card:visible').count()>0);
  assert.equal(await p.locator('#shopGrid .shop-card:visible:not([data-rarity="Редкая"])').count(),0);
  await p.locator('.arena-nav [data-view=lobby]').tap();
  await Promise.all(pages.map(q=>q.locator('#quickMatchBtn').tap()));
  await Promise.all(pages.map(q=>q.waitForFunction(()=>window.LeuraGame.phase==='playing')));
  const red=await p.evaluate(()=>window.LeuraGame.getDiagnostics().side==='red')?p:pages[1];
  const blue=red===p?pages[1]:p;
  const room=[...app.rooms.values()][0],m=room.physics;
  // Controlled fixture, from 4:0 up. The real server kernel must resolve contact and score the fifth goal.
  m.score.red=4;m.blue.x=m.blue.targetX=150;m.red.x=m.red.targetX=500;m.red.y=m.red.targetY=330;
  Object.assign(m.puck,{x:500,y:462,vx:0,vy:-2200});
  await red.locator('#resultModal.show #challengeGoal:visible').waitFor({timeout:12000});
  assert.equal(await blue.locator('#challengeGoal').isVisible(),false);
  await red.waitForTimeout(350);await snap(red,'result');
  await red.locator('#challengeGoal').tap();
  const entry=red.locator('#shotRoom input');await entry.waitFor({timeout:4500});const link=await entry.inputValue();
  assert(link.startsWith(base+'/?challenge='));
  await blue.goto(link);
  await blue.locator('#shotRoom .shotTools button:first-child').tap();
  const canvas=blue.locator('#shotRoom canvas');await canvas.waitFor();
  for(let i=1;i<=3;i++){
   await blue.waitForFunction(n=>document.querySelector('.shotNote').textContent.startsWith('Попытка '+n),i,{timeout:6000});
   const r=await canvas.boundingBox();await blue.touchscreen.tap(r.x+r.width/2,r.y+r.height*.89);
   if(i===1)await snap(blue,'defend');
  }
  await blue.waitForFunction(()=>document.querySelector('.shotNote').textContent.includes('Твой рекорд'),null,{timeout:7000});
  assert.match(await blue.locator('.shotNote').innerText(),/3 из 3/);
  await snap(blue,'saves');assert.deepEqual(errors,[]);
  console.log('Passed: reachable actions, persisted mode, catalogue, two clients, fifth goal, shared attempt, verified 3/3.');
 }finally{await browser?.close();await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
