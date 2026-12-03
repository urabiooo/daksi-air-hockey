'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createApp}=require('../server');
const path=require('node:path'),fs=require('node:fs');
(async()=>{
 const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});await app.listen();
 const url='http://127.0.0.1:'+app.address().port;
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 try{
 await page.goto(url);await page.locator('#botMatchBtn').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#botMatchBtn').disabled&&!document.querySelector('#quickMatchBtn').disabled);
 console.log('LOBBY',await page.locator('#connectionPill').innerText(),'errors',errors);
 await page.screenshot({animations:'disabled',path:path.join(__dirname,'../docs/screenshots/01_lobby_desktop.png')});
 await page.locator('.arena-nav [data-view="shop"]').click();await page.locator('[data-item="paddle-volt"]:visible').click();await page.locator('#purchaseConfirm').click();await page.locator('[data-item="paddle-volt"]:visible').click();
 assert.equal(await page.locator('#balanceValue').innerText(),'200');assert.equal(await page.locator('[data-item="paddle-volt"]:visible').innerText(),'Надето ✓');
 console.log('PURCHASE',await page.locator('#balanceValue').innerText(),await page.locator('[data-item="paddle-volt"]:visible').innerText());
 await page.reload();await page.waitForFunction(()=>!document.querySelector('#botMatchBtn').disabled);await page.locator('.arena-nav [data-view="collection"]').click();assert.equal(await page.locator('[data-item="paddle-volt"]:visible').innerText(),'Надето ✓');console.log('PERSIST',await page.locator('[data-item="paddle-volt"]:visible').innerText());
 await page.locator('.arena-nav [data-view="shop"]').click();await page.screenshot({animations:'disabled',path:path.join(__dirname,'../docs/screenshots/02_shop_desktop.png')});
 await page.locator('.arena-nav [data-view="lobby"]').click();await page.locator('#botMatchBtn').click();await page.waitForFunction(()=>window.LeuraGame?.phase==='playing');
 await page.locator('#pauseBtn').click();assert.equal(await page.locator('#browserPause').isVisible(),true);console.log('PAUSE',true);await page.locator('#resumeBtn').click();
 const box=await page.locator('#gameCanvas').boundingBox();await page.mouse.move(box.x+box.width*.5,box.y+box.height*.8);await page.mouse.down();await page.mouse.move(box.x+box.width*.17,box.y+box.height*.9,{steps:12});await page.mouse.up();
 await page.screenshot({animations:'disabled',path:path.join(__dirname,'../docs/screenshots/03_arena_desktop.png')});
 console.log('MATCH',await page.locator('#matchTimer').innerText(),await page.locator('#perfReadout').innerText());
 await page.locator('#resultModal').waitFor({state:'visible',timeout:180000});console.log('RESULT',await page.locator('#resultModal').innerText());
 const scores=await page.locator('#finalBlue,#finalRed').allTextContents();assert.equal(Math.max(...scores.map(Number)),5);const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('daksi.leura.practice.v1')));assert.equal(saved.stats.matches,1);assert.equal(saved.history.length,1);assert.equal(saved.balance,200+saved.history[0].reward);assert.deepEqual(errors,[]);
 console.log('ERRORS',errors);fs.writeFileSync(path.join(__dirname,'../docs/browser-smoke.json'),JSON.stringify({success:true,version:'0.10.0',testedAt:new Date().toISOString(),checks:['Purchase/equip/reload','Pause/resume and mouse input','Full real-time match reaches five goals','One persistent reward and history record','No browser errors'],errors,url,ua:await page.evaluate(()=>navigator.userAgent),result:await page.locator('#resultModal').innerText()},null,2));
 }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
