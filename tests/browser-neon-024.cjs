'use strict';
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await p.addInitScript(()=>localStorage.setItem('leura.comfort',JSON.stringify({rinkStyle:'arcade-neon'})));
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto('file://'+path.resolve('LEURA_PLAY.html'));await p.locator('#botMatchBtn').tap();
  await p.waitForFunction(()=>LeuraGame.phase==='playing');
  for(const [w,h] of [[390,844],[562,1280],[320,568],[1440,900]]){
   await p.setViewportSize({width:w,height:h});
   const board=p.locator('#game[data-court=neon] #boardWrap');
   await board.waitFor();
   // The Telegram bridge publishes its viewport height on the next render.
   // Sample both rectangles together after the new size has reached the page.
   await p.waitForFunction(height=>Math.abs(document.querySelector('#game').getBoundingClientRect().height-height)<1,h);
   await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   const {box,menu}=await board.evaluate(el=>({
     box:el.getBoundingClientRect().toJSON(),
     menu:document.querySelector('#rinkMenu').getBoundingClientRect().toJSON()
   }));
   assert(menu.width>=44 && Math.abs(menu.y+menu.height/2-box.y-box.height/2)<1);
   assert(box.y>=-.5 && box.x>=-.5 && box.x+box.width<=w+1 && box.y+box.height<=h+1);
   const colors=await p.evaluate(()=>{
    const c=document.querySelector('#gameCanvas'),ctx=c.getContext('2d'),f=LeuraModes.geometry();
    const sample=(x,y)=>Array.from(ctx.getImageData(Math.floor(c.width*x/f.width),Math.floor(c.height*y/f.height),1,1).data).slice(0,3);
    return [sample(250,180),sample(f.left-6+7,420),sample(f.right+6-7,420),sample(f.left-6+7,1450),sample(f.right+6-7,1450)];
   });
   assert.deepEqual(colors[0],[0,0,0]);
   assert(colors[1][1]>colors[1][0] && colors[2][0]>colors[2][1] && colors[3][2]>colors[3][0] && colors[4][0]>colors[4][2],JSON.stringify(colors));
   if(w===390&&process.env.MATCH_IMAGE)await p.screenshot({path:process.env.MATCH_IMAGE});
   console.log(w,h,box);
  }
  await p.locator('#rinkMenu').click();await p.locator('#resumeBtn').click();
  await p.locator('#rinkMenu').click();await p.locator('.rink-pause-actions [data-action=settings]').click();
  await p.getByText('Графика и эффекты',{exact:true}).click();
  await p.locator('#rinkStyle').selectOption('classic-leura');
  assert.notEqual(await p.locator('#game').getAttribute('data-court'),'neon');
  await p.locator('#rinkStyle').selectOption('arcade-neon');
  await p.locator('[data-action=close-settings]:visible').first().click();
  if(await p.locator('#resumeBtn').isVisible())await p.locator('#resumeBtn').click();
  await p.locator('#rinkMenu').click();await p.locator('#rinkExit').click();await p.locator('#botMatchBtn').waitFor();
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
