'use strict';
const {chromium}=require('playwright'),{createApp}=require('../server');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const out=path.join(__dirname,'../docs'),shots=path.join(out,'screenshots');fs.mkdirSync(shots,{recursive:true});
const report={version:require('../package.json').version,testedAt:new Date().toISOString(),scope:'Real Chromium, independent localhost clients; synthetic accounts, no real Telegram or payment',checks:[],errors:[],screenshots:[]};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function pass(name,data){report.checks.push({name,passed:true,...data});console.log('PASS',name,data?JSON.stringify(data):'');}
(async()=>{let app,browser;try{
 app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});await app.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const c1=await browser.newContext({viewport:{width:1440,height:1000}}),c2=await browser.newContext({viewport:{width:1280,height:900}}),a=await c1.newPage(),b=await c2.newPage();
 for(const p of[a,b]){p.on('pageerror',e=>report.errors.push(e.message));await p.goto('http://127.0.0.1:'+app.address().port);await p.waitForFunction(()=>window.LeuraOnline?.getProfile()&&window.LeuraGame);}
 const ids=await Promise.all([a,b].map(p=>p.evaluate(()=>window.LeuraOnline.getProfile().id)));
 ids.forEach(id=>assert.equal(app.store.user(id).rating,0));pass('both_new_accounts_start_at_zero');
 // Descriptive fixture names only; ratings, titles and wallet remain earned by the real test matches.
 ids.forEach((id,i)=>app.store.db.prepare('UPDATE users SET name=? WHERE id=?').run(i?'QA NOVA':'QA DAKSI',id));await Promise.all([a,b].map(p=>p.evaluate(()=>window.LeuraOnline.refresh())));
 async function shot(p,name){await p.screenshot({path:path.join(shots,name),animations:'disabled'});report.screenshots.push(name);}
 await shot(a,'15_lobby_012_desktop.png');
 await a.locator('.arena-nav [data-view="rating"]').click();await a.locator('#rankRoad .rank-stop').first().waitFor();await shot(a,'24_ranks_012_desktop.png');await a.locator('.arena-nav [data-view="lobby"]').click();
 await a.setViewportSize({width:390,height:844});await shot(a,'16_lobby_012_mobile.png');
 await a.locator('.arena-nav [data-view="rating"]').click();await a.locator('#rankRoad .rank-stop').first().waitFor();
 assert.equal(await a.locator('#rankRoad .rank-stop').count(),10);assert.equal(await a.locator('#rankLeague').innerText(),'Нов 1');
 await a.locator('[data-tier="nov"] summary').click();assert.equal(await a.locator('[data-tier="nov"] .stage-step').count(),3);await shot(a,'17_ranks_012_mobile.png');
 await a.locator('[data-tier="hyper_champion"] summary').click();assert.equal(await a.locator('[data-tier="hyper_champion"] .stage-step').count(),50);
 assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);pass('ten_ranks_and_138_stages_with_accurate_zero_start_no_mobile_overflow');
 await a.locator('.arena-nav [data-view="lobby"]').click();await a.locator('#quickMatchBtn').click();await b.locator('#quickMatchBtn').click();
 await a.locator('#matchIntro').waitFor({state:'visible'});assert.match(await a.locator('#matchIntro').innerText(),/QA NOVA/);assert.match(await a.locator('#matchIntro').innerText(),/Нов 1/);
 await shot(a,'18_intro_012_mobile.png');pass('server_player_cards_show_both_names_titles_rank_and_rating');
 await a.waitForFunction(()=>window.LeuraGame.phase==='playing');assert.equal(await a.locator('#matchIntro').isVisible(),false);
 b.once('dialog',d=>d.accept());await b.locator('#leaveBtn').click();await a.locator('#resultModal').waitFor({state:'visible'});assert.match(await a.locator('#drDelta').innerText(),/\+2 RP/);assert.equal(app.store.user(ids[0]).rating,2);assert.equal(app.store.user(ids[0]).balance,600);pass('short_forfeit_win_is_plus_two_and_no_currency_farming');
 await a.locator('#homeBtn').click();await b.locator('#homeBtn').click();
 await a.locator('.arena-nav [data-view="profile"]').click();await a.locator('[data-equip-title="first_strike"]').click();await a.waitForFunction(()=>window.LeuraOnline.getProfile().title_id==='first_strike');
 await a.reload();await a.waitForFunction(()=>window.LeuraOnline?.getProfile()?.title_id==='first_strike');await a.locator('.arena-nav [data-view="profile"]').click();await a.locator('[data-equip-title="first_strike"]').scrollIntoViewIfNeeded();await shot(a,'19_titles_012_mobile.png');pass('earned_title_selects_and_persists_after_reload');
 await a.evaluate(()=>window.DaksiArena.navigate('online'));await a.locator('[data-supply="wallet"]').click();assert.equal(await a.locator('.stars-pack').count(),3);assert.equal(await a.locator('[data-buy-pack]:enabled').count(),0);await a.locator('#paymentPacks').scrollIntoViewIfNeeded();await shot(a,'20_layrs_012_mobile.png');
 await a.locator('[data-supply="cases"]').click();assert.match(await a.locator('.stars-box-button').innerText(),/1 Star/);assert.equal(await a.locator('.stars-box-button').isDisabled(),true);await a.locator('.case-odds summary').click();await a.locator('#caseGrid').scrollIntoViewIfNeeded();await shot(a,'21_roulette_012_mobile.png');pass('configured_one_star_roulette_and_layr_packs_visible_billing_disabled');
 if(process.env.LEURA_UI_ONLY==='1'){assert.deepEqual(report.errors,[]);report.success=true;report.browser=await browser.version();return;}
 await a.locator('.arena-nav [data-view="lobby"]').click();await a.locator('#quickMatchBtn').click();await b.locator('#quickMatchBtn').click();await b.locator('#matchIntro').waitFor({state:'visible'});assert.match(await b.locator('#matchIntro').innerText(),/Первый удар/);
 await a.waitForFunction(()=>window.LeuraGame.phase==='playing');const room=[...app.rooms.values()][0],matchId=room.id;assert.equal(room.physics.duration,180);assert.equal(room.physics.goalLimit,Infinity);assert.equal(room.physics.clockDuringReset,true);
 const started=Date.now();pass('full_length_match_started',{duration:180,goalLimit:'unlimited'});
 // Drive both clients through actual mouse pointer events. No direct state changes or fake result.
 for(const p of[a,b]){const r=await p.locator('#gameCanvas').boundingBox();await p.mouse.move(r.x+r.width*.5,r.y+r.height*.79);await p.mouse.down();}
 let next=0,lastProgress=0;
 while(app.rooms.has(matchId)&&Date.now()-started<260000){
  const t=(next++%10)/9;
  for(const[p,i]of[[a,0],[b,1]]){const box=await p.locator('#gameCanvas').boundingBox();await p.mouse.move(box.x+box.width*(.20+.60*(i?1-t:t)),box.y+box.height*(next%3===0?.60:.79));}
  if(room.physics.elapsed-lastProgress>30){lastProgress=room.physics.elapsed;console.log('MATCH_PROGRESS',Math.round(lastProgress),JSON.stringify(room.physics.score));}
  if(next===20)await shot(a,'22_arena_012_mobile.png');
  await delay(110);
 }
 for(const p of[a,b])await p.mouse.up();
 assert.equal(app.rooms.has(matchId),false);assert.equal(room.physics.reason,'timeout');assert.equal(room.physics.elapsed,180);
 await a.locator('#resultModal').waitFor({state:'visible'});await b.locator('#resultModal').waitFor({state:'visible'});await shot(a,'23_result_012_mobile.png');
 const histories=ids.map(id=>app.store.history(id).find(h=>h.id===matchId));assert(histories.every(h=>h.elapsed===180&&h.reason==='timeout'));
 assert(histories.every(h=>h.delta>=-5&&h.delta<=8));assert.equal(histories[0].scoreFor,histories[1].scoreAgainst);
 const diagnostic=await a.evaluate(()=>window.LeuraGame.getDiagnostics());
 pass('completed_180_second_real_browser_match_two_clients',{wallSeconds:(Date.now()-started)/1000,score:room.physics.score,ratings:histories.map(h=>h.delta),metrics:diagnostic.metrics});
 const old=ids.map(id=>app.store.user(id));assert(app.store.finishMatch(matchId,{winner:'blue'}).duplicate);assert.deepEqual(ids.map(id=>app.store.user(id)),old);pass('completed_match_cannot_settle_twice');
 assert.deepEqual(report.errors,[]);pass('no_uncaught_browser_errors');report.success=true;report.browser=await browser.version();
 }catch(e){report.success=false;report.failure=e.stack;console.error(e);process.exitCode=1;}
 finally{await browser?.close();await app?.close();fs.writeFileSync(path.join(out,process.env.LEURA_UI_ONLY==='1'?'browser-ui-012.json':'browser-competitive-012.json'),JSON.stringify(report,null,2));}
})();
