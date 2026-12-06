'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright'),{createApp}=require('../server');
const out=path.resolve(process.env.LEURA_BROWSER_QA_DIR||'docs/screenshots/019');
async function run(){
 const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},botWaitMs:30000,logger:false});
 let browser;const errors=[],receipts=[],evidence={};await app.listen();await fs.mkdir(out,{recursive:true});
 try{
  const base='http://127.0.0.1:'+app.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const shot=(p,n)=>p.screenshot({path:path.join(out,n+'.jpg'),quality:89,animations:'allow'});
  async function client(name,owner=false,width=390,height=844){
   const u=app.store.createUser(owner?{id:'owner_fixture',telegramId:'100019',name}:{id:'test_'+name,name,dev:true});
   if(owner)app.store.db.prepare('INSERT INTO meta VALUES(?,?)').run('season.owner.telegram','100019');
   const p=await browser.newPage({viewport:{width,height},isMobile:width<700,hasTouch:width<700,deviceScaleFactor:1});
   await p.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(u.id));
   p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(11000);
   await p.goto(base);await p.waitForFunction(()=>window.LeuraOnline?.getCatalog()?.club);return p;
  }
  const a=await client('Полина'),b=await client('Алиса');
  assert.equal(await a.locator('html').getAttribute('data-theme'),'black');await shot(a,'lobby-black');
  await a.locator('.topbar-settings').click();await a.locator('#appTheme').selectOption('light');await a.locator('[data-action=close-settings]:visible').first().click();await a.reload();await a.waitForFunction(()=>window.LeuraOnline?.getCatalog()?.club);assert.equal(await a.locator('html').getAttribute('data-theme'),'light');await shot(a,'lobby-light');
  await a.locator('.topbar-settings').click();await a.locator('#appTheme').selectOption('black');await shot(a,'settings');await a.locator('[data-action=close-settings]:visible').first().click();
  await a.locator('[data-open-section=cases]:visible').first().click();await a.locator('[data-pick-case=winter]').click();await shot(a,'winter-case');
  a.on('response',async r=>{if(r.url().endsWith('/api/boxes/open')&&r.ok())receipts.push((await r.json()).id);});
  await a.locator('[data-open-box=winter]').click();await a.locator('#onlinePurchaseConfirm').click();
  for(let n=0;n<3;n++){
   await a.locator('#rewardModal[data-phase=rolling] .opened').waitFor();
   if(n!==1){await a.waitForTimeout(1220);assert(await a.evaluate(()=>{const e=document.querySelector('#caseOpeningStage'),r=e.getBoundingClientRect(),reel=rewardReel.getBoundingClientRect();return getComputedStyle(e).opacity>.95&&r.height>80&&reel.top>=r.bottom-1&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'The case itself must remain visible above the reel.');if(n===0)await shot(a,'case-opening');}
   if(n===1){await a.waitForTimeout(700);await a.locator('#rewardSkip').click();}
   await a.locator('#rewardModal[data-phase=revealed] #rewardAgain:visible').waitFor({timeout:10000});
   if(n===0){await a.waitForTimeout(350);await shot(a,'case-reward');if(await a.locator('#rewardEquip').isVisible()&&await a.locator('#rewardEquip').isEnabled())await a.locator('#rewardEquip').click();}
   if(n<2){await a.locator('#rewardAgain').click();await a.locator('#rewardAgain').evaluate(el=>el.click());}
  }
  await a.locator('#rewardClose').click();await a.locator('#caseBack').click();await a.locator('[data-pick-case=titan]').click();await a.locator('[data-open-box=titan]').click();await a.locator('#onlinePurchaseConfirm').click();await a.locator('#rewardModal[data-phase=rolling] .stage-model').waitFor();
  await a.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});await a.waitForTimeout(400);
  await a.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});await a.locator('#rewardModal[data-phase=revealed] #rewardClose:enabled').waitFor({timeout:10000});await a.locator('#rewardClose').click();assert.equal(new Set(receipts).size,4);assert.equal(receipts.length,4);evidence.uniqueOpenings=receipts.length;
  // Reuse a real confirmed receipt. Replaying it must not call the mutation endpoint.
  await a.locator('#caseBack').click();await a.locator('[data-club-tab=vault][data-tab-key=history]').click();await a.locator('[data-replay-reward]').first().click();await a.locator('#rewardModal[data-phase=rolling]').waitFor();await a.waitForTimeout(620);await a.locator('#rewardSkip').click();await a.locator('#rewardClose').click();assert.equal(receipts.length,4);
  await a.evaluate(()=>window.DaksiArena.navigate('lobby'));await a.locator('#friendOpen').click();await a.locator('#createFriend').click();await a.locator('#friendShortCode').filter({hasText:/^\d{5}$/}).waitFor();const code=await a.locator('#friendShortCode').innerText();
  await b.locator('#friendOpen').click();await b.locator('#friendCode').fill(code);await b.locator('#joinFriend').click();await b.locator('#roomAction').filter({hasText:'Я готов'}).click();await a.locator('#roomAction:enabled').waitFor();assert.match(await a.locator('#friendRoster').innerText(),/Алиса/);await shot(a,'room-two');await a.locator('#roomAction').click();
  for(const p of [a,b])await p.waitForFunction(()=>window.LeuraGame.phase==='playing');
  const da=await a.evaluate(()=>window.LeuraGame.getDiagnostics()),db=await b.evaluate(()=>window.LeuraGame.getDiagnostics());assert.equal(da.matchID,db.matchID);evidence.friendMatch=true;
  const pad=await a.locator('#gameCanvas').boundingBox();
  for(let i=0;i<16;i++){await a.mouse.move(pad.x+pad.width*.5,pad.y+pad.height*.76);await a.mouse.down();await a.mouse.move(pad.x+pad.width*(i%2?.32:.67),pad.y+pad.height*.68,{steps:2});await a.mouse.up();await a.waitForTimeout(80);}
  evidence.networkMetrics=(await a.evaluate(()=>window.LeuraGame.getDiagnostics())).metrics;await shot(a,'match');
  const team=await Promise.all(['Анна','Яна','Игорь','Роман'].map(name=>client(name,false,320,640)));const cap=team[0];
  await cap.locator('#friendOpen').click();await cap.locator('#friendMode').selectOption('friend_duo');await cap.locator('#createFriend').click();await cap.locator('#friendShortCode').filter({hasText:/^[0-9]{5}$/}).waitFor();
  const teamCode=await cap.locator('#friendShortCode').innerText();
  await Promise.all(team.slice(1).map(async player=>{await player.locator('#friendOpen').click();await player.locator('#friendCode').fill(teamCode);await player.locator('#joinFriend').click();await player.locator('#roomAction').filter({hasText:'Я готов'}).click();}));
  await cap.locator('#roomAction:enabled').waitFor();await shot(cap,'room-four');await cap.locator('#roomAction').click();
  await Promise.all(team.map(p=>p.waitForFunction(()=>window.LeuraGame.phase==='playing')));const ids=await Promise.all(team.map(p=>p.evaluate(()=>window.LeuraGame.getDiagnostics().matchID)));assert.equal(new Set(ids).size,1);evidence.friendDuoClients=ids.length;await Promise.all(team.map(p=>p.context().close()));
  const admin=await client('Капитан',true,1280,800);await admin.evaluate(()=>window.DaksiArena.navigate('profile'));await admin.locator('#ownerProfile').click();await admin.locator('#editSeason').click();await admin.locator('#seasonFields').waitFor();
  await admin.getByText('Кейсы, состав и шансы',{exact:true}).click();await admin.getByText('Создать авторский кейс',{exact:true}).click();await admin.getByLabel('Название кейса').fill('Кейс капитана');await admin.getByText('Кейсы, состав и шансы',{exact:true}).click();
  await admin.getByText('Кнопки в лобби',{exact:true}).click();await admin.getByText('Добавить кнопку',{exact:true}).click();
  await admin.locator('.link-row input').fill('Зимняя коллекция');await admin.locator('.link-row select').selectOption('collection');
  await admin.getByText('Сохранить для всех игроков',{exact:true}).click();await admin.locator('#seasonAdminStatus').filter({hasText:'Опубликовано'}).waitFor();await shot(admin,'owner');const custom=await admin.evaluate(async()=>{const c=await window.LeuraOnline.request('/api/shop');return c.boxes.find(b=>b.name==='Кейс капитана');});assert.equal(custom.model,'winter');evidence.customCasePublished=true;
  await admin.evaluate(()=>window.DaksiArena.navigate('lobby'));await admin.getByRole('button',{name:'Зимняя коллекция',exact:true}).click();await admin.locator('#arenaCollection:visible').waitFor();
  // Buy/equip the showcased scenery through the same server endpoints used by the collection.
  app.store.db.prepare('UPDATE users SET balance=? WHERE id=?').run(3000,'owner_fixture');
  await admin.evaluate(()=>window.LeuraOnline.openSection('shop'));await admin.locator('#catalogType').selectOption('surround');await shot(admin,'catalogue');
  await admin.locator('[data-server-item=surround-auroralake]:visible').click();await admin.locator('#onlinePurchaseConfirm').click();await admin.locator('[data-server-item=surround-auroralake]:visible').filter({hasText:'Надеть'}).click();
  await admin.waitForFunction(()=>window.LeuraOnline.getProfile()?.equipped.surround==='surround-auroralake');await admin.reload();await admin.waitForFunction(()=>window.LeuraOnline.getProfile()?.equipped.surround==='surround-auroralake');
  await shot(admin,'lobby-desktop');await admin.locator('#botMatchBtn').click();await admin.waitForFunction(()=>window.LeuraGame.phase==='playing');
  assert.equal(await admin.locator('#game').getAttribute('data-scene'),'surround-auroralake');await shot(admin,'arena-environment');
  evidence.chromium=browser.version();evidence.errors=errors;assert.deepEqual(errors,[]);await fs.writeFile(path.join(out,'browser-019.json'),JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
 }finally{await browser?.close();await app.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1});
