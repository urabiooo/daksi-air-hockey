'use strict';
const {chromium}=require('playwright');
const {createApp}=require('../server');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const out=path.resolve(process.env.LEURA_BROWSER_QA_DIR||'/tmp/leura-festival-qa');
(async()=>{
  const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});
  let browser;
  await app.listen();await fs.mkdir(out,{recursive:true});
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-background-timer-throttling']});
    const errors=[],report={chromium:browser.version(),checks:[]};
    const base='http://127.0.0.1:'+app.address().port;
    async function client(name,width,height){
      const u=app.store.createUser({id:name,name,dev:true});
      const page=await browser.newPage({viewport:{width,height},isMobile:width<700,hasTouch:width<700,deviceScaleFactor:1});
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(u.id));
      await page.goto(base);await page.waitForFunction(()=>window.LeuraOnline?.getProfile()&&window.LeuraOnline.getCatalog()?.club);
      return page;
    }
    const shot=(p,name)=>p.screenshot({path:path.join(out,name+'.jpg'),type:'jpeg',quality:91});
    const a=await client('Алиса',390,844), b=await client('Мороз',1280,800);
    await shot(a,'lobby-mobile');await shot(b,'lobby-desktop');
    const tabs=a.locator('.story-tabs button'),mode=a.locator('#chosenModeName');
    await a.waitForFunction(()=>!document.querySelector('[data-slide=faces]').hidden,undefined,{timeout:11000});
    assert.match(await mode.innerText(),/1 × 1/);
    assert(await a.locator('.face-lineup i').first().evaluate(e=>e.clientWidth>50&&e.clientHeight>50));
    await shot(a,'showcase-faces');
    await a.locator('.showcase-toggle').click();
    await a.locator('[data-story=shop]').click();
    await a.locator('#arenaOnline:not([hidden])').waitFor();
    await a.waitForFunction(()=>document.querySelectorAll('#onlineShopGrid .puck-preview').length===16);
    await a.waitForFunction(()=>[...document.querySelectorAll('#onlineShopGrid .puck-face')].every(e=>e.clientHeight>45&&e.clientWidth>45));
    await a.locator('#onlineShopGrid article').first().evaluate(e=>e.scrollIntoView({block:'start'}));
    await shot(a,'pucks-mobile');
    await a.locator('#onlineShopGrid [data-server-item=puck-fox]').click();
    await a.locator('#onlinePurchaseConfirm').click();
    await a.locator('#onlineShopGrid [data-server-item=puck-fox]').filter({hasText:'Надеть'}).click();
    await a.waitForFunction(()=>LeuraOnline.getProfile().equipped.puck==='puck-fox');
    await a.reload();await a.waitForFunction(()=>window.LeuraOnline?.getProfile()?.equipped.puck==='puck-fox');
    assert.equal(await a.evaluate(()=>LeuraOnline.getProfile().balance),340);
    await a.locator('.arena-nav [data-view=profile]').tap();
    await a.locator('#passportGear button').first().waitFor();
    await shot(a,'passport-mobile');
    await a.locator('#arenaProfile .wardrobe-switch [data-view=collection]').tap();
    await a.locator('[data-gear-filter=puck]').tap();
    await a.locator('#onlineCollectionGrid [data-gear-type=puck]').first().waitFor();
    assert.equal(await a.locator('#arenaCollection [data-gear-type]:not([data-gear-type=puck]):visible').count(),0);
    await shot(a,'wardrobe-mobile');
    await a.evaluate(()=>DaksiArena.navigate('lobby'));
    await b.evaluate(()=>LeuraOnline.openSection('shop'));await b.locator('#shopFaces').click();
    await b.waitForFunction(()=>document.querySelectorAll('#onlineShopGrid .puck-preview').length===16);
    await b.locator('#onlineShopGrid article').first().evaluate(e=>e.scrollIntoView({block:'start'}));await shot(b,'pucks-desktop');
    await b.evaluate(()=>DaksiArena.navigate('lobby'));
    await tabs.nth(2).tap();await a.locator('[data-story=cases]').tap();
    await a.locator('[data-open-box=faces]').waitFor();
    assert.equal(await a.locator('[data-case=faces] .case-faces i').count(),3);
    await a.locator('[data-open-box=faces]').click();await a.locator('#onlinePurchaseConfirm').click();
    await a.locator('#rewardModal[data-phase=rolling] .opened').waitFor();await a.waitForTimeout(940);await shot(a,'case-opening');
    await a.locator('#rewardModal[data-phase=revealed]').waitFor({timeout:10000});
    await a.waitForFunction(()=>document.querySelector('#rewardProduct .puck-face')?.clientWidth>60);
    await a.waitForTimeout(450);await shot(a,'case-prize');
    await a.locator('#rewardAgain').click();await a.locator('#rewardModal[data-phase=rolling] .opened').waitFor();
    await a.waitForTimeout(700);await a.locator('#rewardSkip').click();await a.locator('#rewardClose').click();
    await a.evaluate(()=>DaksiArena.navigate('lobby'));await a.setViewportSize({width:320,height:568});
    await tabs.first().tap();
    await a.locator('#arenaLobby').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
    const hit=await a.evaluate(()=>{
      const selectors=['#quickMatchBtn','#botMatchBtn','#friendOpen','.club-supply'];
      return selectors.map(selector=>{
        const el=document.querySelector(selector),r=el.getBoundingClientRect();
        return {selector,size:[r.width,r.height].map(Math.round),centerVisible:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
      });
    });for(const item of hit){assert(item.centerVisible,JSON.stringify(hit));assert(item.size.every(n=>n>=44));}
    await a.locator('#changeFormat').click();await a.locator('[data-arena-mode=duo]').click();assert.match(await mode.innerText(),/2 × 2/);
    await tabs.nth(1).tap();assert.match(await mode.innerText(),/2 × 2/);
    await a.locator('#changeFormat').click();await a.locator('[data-arena-mode=ranked]').click();
    await a.setViewportSize({width:390,height:844});
    await Promise.all([a,b].map(p=>p.locator('#quickMatchBtn:enabled').click()));
    for(const p of [a,b]){
      await p.waitForFunction(()=>window.LeuraGame?.phase==='playing'&&DaksiArenaRenderer.inspect(gameCanvas.getContext('2d'))?.puckFace==='puck-fox');
      await p.locator('#courtBackdrop[data-art-state=ready]').waitFor({state:'attached'});
    }
    const ids=await Promise.all([a,b].map(p=>p.evaluate(()=>LeuraGame.getDiagnostics().matchID)));assert.equal(ids[0],ids[1]);
    await shot(a,'rink-mobile');await shot(b,'rink-desktop');
    report.layout=hit;report.sharedPuck='puck-fox';report.checks=['automatic and manual carousel','mode independent of slide','sixteen pictured pucks','buy/equip/reload','two real free case opens with repeated animation','four primary targets 320x568','two clients display the same equipped puck'];
    report.errors=errors;assert.deepEqual(errors,[]);await fs.writeFile(path.join(out,'festival.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  }finally{await browser?.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
