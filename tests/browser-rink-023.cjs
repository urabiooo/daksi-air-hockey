const {chromium}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  await p.addInitScript(()=>localStorage.setItem('leura.comfort',JSON.stringify({rinkStyle:'classic-leura'})));
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto('file://'+path.resolve('LEURA_PLAY.html'));await p.locator('#botMatchBtn').click();
  await p.waitForFunction(()=>LeuraGame.phase==='playing');
  assert.notEqual(await p.locator('#game').getAttribute('data-court'),'neon');
  assert(await p.locator('.game-hud').isVisible());
  assert(!(await p.locator('#rinkScore').isVisible()));
  for(const [w,h] of [[390,844],[320,568],[768,1024],[1024,768]]){
   await p.setViewportSize({width:w,height:h});await p.waitForTimeout(180);
   const frame=await p.locator("#boardWrap").boundingBox();
   assert(frame.x>=0 && frame.y>=0 && frame.x+frame.width<=w+1 && frame.y+frame.height<=h+1);
   const m=await p.evaluate(()=>{const c=document.querySelector('#gameCanvas').getBoundingClientRect(),f=LeuraModes.geometry(),k=c.width/f.width;return{cw:c.width,ch:c.height,railHeight:(f.bottom-f.top)*k,puck:2*LeuraPhysics.constants.puckRadius*k,mallet:2*LeuraPhysics.constants.malletRadius*k,menu:document.querySelector('#matchMenuToggle').getBoundingClientRect().width,top:c.top,bottom:c.bottom};});
   console.log(w,h,m);assert(Math.abs(m.cw/m.ch-1000/1940)<.003);assert(m.top+78*m.cw/1000>=frame.y && m.bottom-78*m.cw/1000<=frame.y+frame.height);
   if(w===390){
    if(process.env.MATCH_IMAGE)await p.screenshot({path:process.env.MATCH_IMAGE});assert(m.railHeight/h>.86);
    await p.locator('#matchMenuToggle').click();await p.locator('#pauseBtn').click();await p.locator('#resumeBtn').click();
    await p.locator('#matchMenuToggle').click();await p.locator('#matchSettingsBtn').click();await p.locator('#boardRotation').selectOption('90');await p.locator('[data-action=close-settings]:visible').first().click();
    assert.equal(await p.locator('#game').getAttribute('data-board-rotation'),'90');
    await p.locator('#matchMenuToggle').click();await p.locator('#matchSettingsBtn').click();await p.locator('#boardRotation').selectOption('0');await p.locator('[data-action=close-settings]:visible').first().click();
   }
  }
  assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
