'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {chromium} = require('playwright');
const {createApp} = require('../server');
const out = path.resolve(process.env.LEURA_BROWSER_QA_DIR || 'docs/screenshots/018');

async function recordOpening(page, click) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(),'leura-case-'));
  try {
    const cdp = await page.context().newCDPSession(page);
    const frames=[];
    cdp.on('Page.screencastFrame', e=>{
      frames.push({jpeg:Buffer.from(e.data,'base64'),ts:e.metadata.timestamp});
      void cdp.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});
    });
    await cdp.send('Page.startScreencast',{format:'jpeg',quality:86,maxWidth:390,maxHeight:844,everyNthFrame:2});
    const receipt = page.waitForResponse(r=>r.url().endsWith('/api/boxes/open')&&r.request().method()==='POST');
    await click();
    const item=(await (await receipt).json()).item;
    await page.locator('#rewardModal[data-phase=revealed] #rewardClose:enabled').waitFor({timeout:15000});
    assert.equal(await page.locator('#rewardTitle').innerText(),item.name);
    await page.waitForTimeout(850);
    await cdp.send('Page.stopScreencast');await cdp.detach();
    assert(frames.length>=10,'Too few real frames for a case opening');
    const lines=[];
    for (let i=0;i<frames.length;i++) {
      const name=String(i).padStart(4,'0')+'.jpg';
      await fs.writeFile(path.join(directory,name),frames[i].jpeg);
      lines.push("file '"+name+"'",'duration '+(frames[i+1]?Math.max(.01,frames[i+1].ts-frames[i].ts):.75).toFixed(4));
    }
    lines.push("file '"+String(frames.length-1).padStart(4,'0')+".jpg'");
    await fs.writeFile(path.join(directory,'frames.txt'),lines.join('\n')+'\n');
    const movie=spawnSync('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',path.join(directory,'frames.txt'),'-vf','fps=30,scale=390:844','-c:v','libx264','-crf','22','-pix_fmt','yuv420p','-movflags','+faststart',path.join(out,'case-opening.mp4')],{encoding:'utf8'});
    assert.equal(movie.status,0,movie.stderr);
    return {frames:frames.length,duration:frames.at(-1).ts-frames[0].ts,item:item.name};
  } finally {await fs.rm(directory,{recursive:true,force:true});}
}
async function main(){
 const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});
 let browser;
 try{
  await app.listen();await fs.mkdir(out,{recursive:true});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+app.address().port);await page.locator('#quickMatchBtn:enabled').waitFor();
  await page.locator('[data-action=settings]:visible').first().click();
  await page.screenshot({path:path.join(out,'settings-mobile.jpg'),quality:88});
  const lighting=page.locator('#tableLight');
  await lighting.locator('xpath=ancestor::details').locator('summary').click();
  await lighting.selectOption('night');
  await page.locator('[data-action=close-settings]:visible').first().click();
  await page.reload();await page.locator('#botMatchBtn').click();await page.waitForFunction(()=>window.LeuraGame?.phase==='playing');
  assert.equal(await page.evaluate(()=>window.LeuraPreferences.get().tableLight),'night');
  await page.screenshot({path:path.join(out,'arena-night-mobile.jpg'),quality:88});
  await page.once('dialog',d=>d.accept());
  await page.locator('#leaveBtn').click();if(await page.locator('#resultModal.show').isVisible())await page.locator('#homeBtn').click();
  await page.locator('.arena-nav [data-view=shop]').click();
  const material=await page.locator('.shop-card:visible .model-paddle').first().boundingBox();
  assert(material.width>80&&material.height>45,'Equipment model collapsed on phone');
  await page.locator('.arena-nav [data-view=lobby]').click();await page.locator('[data-open-section=cases]:visible').first().click();
  await page.locator('[data-pick-case=aurora]').click();await page.locator('[data-open-box=aurora]').click();
  const movie=await recordOpening(page,()=>page.locator('#onlinePurchaseConfirm').click());
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(out,'studio-check.json'),JSON.stringify({success:true,chromium:browser.version(),nightAfterReload:true,artWidth:material.width,artHeight:material.height,movie,errors},null,2)+'\n');
 }finally{await browser?.close();await app.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
