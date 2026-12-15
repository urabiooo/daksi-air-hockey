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
   if(id>1){
    const skin=['','','puck-axolotl','puck-panther','puck-koi'][id];
    app.store.db.prepare('UPDATE users SET balance=2000 WHERE id=?').run(u.id);
    app.store.purchase(u.id,skin,'art-purchase-036');app.store.equip(u.id,skin,'art-equip-036');
   }
   const p=await browser.newPage({viewport:{width,height},isMobile:width<700,hasTouch:width<700,deviceScaleFactor:1});
   await p.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(u.id));
   p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)});p.setDefaultTimeout(10500);
   p.on('response',r=>{if(r.status()>=400&&r.url().includes('/api/'))console.log(r.url(),r.status())});
   await p.goto(base);await p.waitForFunction(()=>window.LeuraOnline?.getCatalog()?.club);return p;
  }
  const a=await client(1,'Дакси');
  const balance=app.store.user('test_1').balance,receipts=[];
  a.on('response',async r=>{if(r.url().endsWith('/api/boxes/open')&&r.ok())receipts.push(await r.json());});
  await a.click('.arena-nav [data-open-section=cases]');await a.click('[data-pick-case="faces"]');
  await a.click('[data-burst="3"]');await a.waitForTimeout(300);await shot(a,'series');await a.click('[data-open-box="faces"]');
  await a.click('#onlinePurchaseConfirm');
  for(let i=1;i<=3;i++){
    await a.waitForSelector('#rewardReel.rolling:visible');
    if(i===2){await a.waitForTimeout(1100);await shot(a,'rolling');}
    await a.waitForSelector('#rewardAgain:visible',{timeout:16000});
    console.log(await a.innerText('#rewardReceipt'));
    assert.match(await a.innerText('#rewardReceipt'),new RegExp(i+' / 3'));
    const reel=await a.locator('#rewardReel').boundingBox(),tile=await a.locator('#rewardReel .chosen').boundingBox();
    assert.ok(reel&&tile&&Math.abs(tile.x+tile.width/2-reel.x-reel.width/2)<2,'visible and centered prize');
    if(i===2){await a.waitForTimeout(400);await shot(a,'prize');}
    if(i<3)await a.click('#rewardAgain');
  }
  assert.equal(new Set(receipts.map(r=>r.id)).size,3);
  assert.equal(app.store.user('test_1').balance,balance);
  await a.click('#rewardClose');await a.click('.arena-nav [data-view=profile]');
  await a.selectOption('#favoriteDisks select:first-of-type >> nth=0',{index:1});
  await a.locator('#favoriteDisks').scrollIntoViewIfNeeded();await shot(a,'display');
  const dl=a.waitForEvent('download');await a.click('#makePassport');const file=await dl;await file.saveAs(path.join(out,'Club.png'));
  await a.reload();await a.waitForFunction(()=>window.LeuraOnline?.getProfile()?.id);
  await a.click('.arena-nav [data-view=profile]');await a.click('#favoriteDisks button:has(canvas)');await a.waitForSelector('#faceInspect[open]');await a.click('#closeFace');
  assert.deepEqual(errors,[]);console.log('series + display OK');
 }finally{await browser?.close();await app.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
