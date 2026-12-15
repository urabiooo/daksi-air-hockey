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
  const a=await client(1,'Дакси'),b=await client(2,'Алиса',320,640);
  const check=async p=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await shot(a,'home');await check(a);
  await a.click('#friendOpen');await a.click('#createFriend');await a.waitForSelector('#friendRoom');
  const code=await a.innerText('#friendShortCode');assert.match(code,/^\d{5}$/);
  const join=async p=>{await p.click('#friendOpen');await p.fill('#friendCode',code);await p.click('#joinFriend');await p.waitForSelector('#friendRoom');};
  await join(b);await a.waitForSelector('#friendRoster li:nth-child(2) canvas');
  await shot(a,'room-before');console.log('joined');
  await a.click('#friendRoom [data-edit-puck]');
  for(const i of [3,0,9])await a.locator('#stickerTray button').nth(i).click();
  await a.click('.fineArt summary');
  await a.locator('#artAngle').fill('26');
  await a.locator('#artSize').fill('39');
  await a.locator('#puckDesign').press('ArrowLeft');
  await a.click('#undoArt');await a.click('#deleteArt');await a.click('#undoArt');
  await shot(a,'editor');await a.click('#saveArt');await a.waitForSelector('#puckEditor',{state:'hidden'});
  assert.equal(app.store.user('test_1').stats.puckArt['puck-apex'].length,3);
  await a.reload();await a.waitForSelector('#friendRoom');await a.waitForSelector('#friendRoster canvas');
  await a.click('#minParty');await a.click('#friendOpen');await a.waitForSelector('#friendRoom');
  await b.click('#roomAction');await a.waitForSelector('#roomAction:enabled');await b.click('[data-react=fire]');
  await a.waitForSelector('.party-pop');await shot(a,'party');await shot(b,'small');await check(b);
  await a.click('#roomAction');console.log('starting');
  const match=async pages=>{
   await Promise.all(pages.map(p=>p.waitForFunction(()=>window.LeuraGame?.phase==='playing')));
   const ids=await Promise.all(pages.map(p=>p.evaluate(()=>LeuraGame.getDiagnostics().matchID)));
   assert.equal(new Set(ids).size,1);const r=app.rooms.get(ids[0]);assert.equal(r.cards.blue.stickers.length,3);return r;
  };
  const room=await match([a,b]);await shot(a,'match');console.log('duel',room.roster);
  b.once('dialog',dlg=>dlg.accept());
  await b.click('#rinkMenu');await b.click('#leaveBtn');
  await b.waitForSelector('#rematchBtn:visible');await b.click('#rematchBtn');await b.waitForSelector('#friendRoom');
  await a.waitForSelector('#rematchBtn:visible');await a.click('#rematchBtn');await a.waitForSelector('#friendRoom');
  assert.equal(await a.innerText('#friendShortCode'),code);
  await a.click('#partySettings');await a.selectOption('#partyFormat','friend_duo');await a.click('#partyForm button');
  const c=await client(3,'Артём',1440,900),d=await client(4,'Мира',412,915);
  await shot(c,'desktop');assert.ok((await c.locator('#quickMatchBtn').boundingBox()).y<780);
  await join(c);await join(d);
  await a.waitForSelector('#friendRoster li:nth-child(4) canvas');await a.click('#partySettings');await a.selectOption('#partyPartner','3');await a.click('#partyForm button');
  await a.waitForFunction(()=>document.querySelector('#friendRoster li:nth-child(3) b').textContent==='Мира');
  await shot(a,'squads');await check(a);
  assert.ok(await b.isVisible('#friendRoom'));
  for(const p of [b,c,d])await p.click('#roomAction');
  await a.waitForSelector('#roomAction:enabled');await a.click('#roomAction');const duo=await match([a,b,c,d]);
  console.log('duo',duo.roster);assert.equal(duo.roster.blue2,'test_4');
  assert.deepEqual(errors,[]);console.log('OK');
 }finally{await browser?.close();await app.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
