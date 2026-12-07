'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  await page.goto(pathToFileURL(path.resolve(__dirname,'../LEURA_PLAY.html')).href);
  await page.locator('[data-drill=power]').tap();
  await page.locator('#drillReadout').getByText('Ударь по шайбе с размаха').waitFor();
  const cdp=await page.context().newCDPSession(page),rect=await page.locator('#gameCanvas').boundingBox();
  const powers=[];
  for(const duration of [1000,310,105]){
    const before=await page.evaluate(()=>DaksiBrowser.engine.getSnapshot().drill.attempts);
    const touch=(type,progress)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{
      x:rect.x+rect.width/2,y:rect.y+rect.height*(1610-300*progress)/1940,id:1
    }]});
    await touch('touchStart',0);
    const start=performance.now();let fraction=0;
    while(fraction<1){
      await page.waitForTimeout(8);fraction=Math.min(1,(performance.now()-start)/duration);
      await touch('touchMove',fraction);
    }
    await touch('touchEnd',1);
    await page.waitForFunction(n=>DaksiBrowser.engine.getSnapshot().drill.attempts===n+1,before);
    powers.push(await page.evaluate(()=>DaksiBrowser.engine.getSnapshot().drill.lastPower));
    await page.waitForFunction(()=>DaksiBrowser.engine.getSnapshot().puck.vy===0);
  }
  const text=await page.locator('#drillReadout').innerText();
  assert(powers[0]<powers[1]&&powers[1]<powers[2]&&powers[2]>75,JSON.stringify(powers));
  assert(text.includes('Лучший '+Math.max(...powers)+'%'),text);
  if(process.env.MATCH_IMAGE)await page.screenshot({path:process.env.MATCH_IMAGE});
  console.log(JSON.stringify({practicePowerPercent:powers,readout:text}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
