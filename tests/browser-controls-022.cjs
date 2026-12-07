'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
    const errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    page.setDefaultTimeout(9000);
    await page.goto(pathToFileURL(path.resolve(__dirname,'../LEURA_PLAY.html')).href);
    for(const skip of [false,true]){
      await page.locator('#arenaLobby .club-supply').click();
      await page.locator('#rewardModal[data-phase=rolling] .opened').waitFor();
      if(skip)await page.locator('#rewardSkip').click();
      await page.locator('#rewardModal[data-phase=revealed]').waitFor();
      await page.locator('#rewardClose').click();
    }
    await page.locator('.arena-nav [data-view=profile]').click();
    await page.locator('#passportGear button').first().waitFor();
    await page.locator('#arenaProfile .wardrobe-switch [data-view=collection]').click();
    await page.locator('[data-gear-filter=puck]').click();
    assert.equal(await page.locator('#arenaCollection [data-gear-type]:not([data-gear-type=puck]):visible').count(),0);
    await page.locator('.topbar-settings').click();
    await page.locator('#controlMode').selectOption('stick');
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-control'),'stick');
    await page.locator('#botMatchBtn').click();
    await page.waitForFunction(()=>window.LeuraGame.phase==='playing');
    const position=()=>page.evaluate(()=>window.LeuraGame.getDiagnostics().snapshot.local.x);
    const start=await position(),pad=await page.locator('#stickPad').boundingBox();
    assert(pad);
    await page.mouse.move(pad.x+pad.width*.85,pad.y+pad.height*.5);
    await page.mouse.down();
    await page.waitForTimeout(200);
    await page.mouse.up();
    assert(await position()>start+40);
    await page.screenshot({path:path.join(process.env.LEURA_BROWSER_QA_DIR||os.tmpdir(),'joystick-mobile.jpg')});
    assert.deepEqual(errors,[]);
    console.log('PASS: offline case replay and skip, passport, wardrobe filtering, persisted joystick and movement');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
