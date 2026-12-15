// The old workflow entry point now checks retirement of the PASS screen.
// Grants, task history and server compatibility remain covered by season-pass-032.test.js.
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-gpu']});
 try{
  for(const width of [320,390,1360]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700});
   const errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(7500);
   await page.goto(pathToFileURL(path.resolve(__dirname,'../LEURA_PLAY.html')).href);
   await page.waitForSelector('.club-telegram-play');
   assert.ok((await page.locator('.club-telegram-play').boundingBox()).y<780);
   assert.equal(await page.locator('.arena-nav .nav-link').count(),5);
   assert.equal(await page.locator('#leuraPassShortcut').count(),0);
   assert.equal(await page.evaluate(()=>!!window.LeuraSeasonPass),false);
   await page.click('#leuraToday summary');assert.ok(await page.isVisible('#leuraMissions'));
   await page.click('.arena-nav [data-view=profile]');
   await page.click('#arenaProfile [data-edit-puck]');
   await page.click('#stickerTray button');await page.click('#saveArt');await page.waitForSelector('#puckEditor',{state:'hidden'});
   await page.reload();await page.waitForFunction(()=>window.DaksiArena?.getPracticeStyle()?.stickers?.length===1);
   await page.click('#botMatchBtn');await page.waitForFunction(()=>LeuraGame.phase==='playing');
   assert.deepEqual(errors,[]);await page.close();
  }
  console.log('Offline homepage, missions, local editor and training OK');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
