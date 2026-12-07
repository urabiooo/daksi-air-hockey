'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {createApp}=require('../server');
(async()=>{
  const errors=[];
  const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});
  await app.listen();
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
  const create=async()=>{
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    p.on('pageerror',e=>errors.push(e.message));
    return p;
  };
  try{
    const p=await create();
    await p.goto(pathToFileURL(path.resolve('LEURA_PLAY.html')).href);
    await p.locator('.story-tabs button[aria-label="Герои под стеклом"]').click();
    await p.locator('[data-story="glass"]').click();
    assert.equal(await p.locator('#shopGrid [data-item]').count(),42);
    for(const skin of ['37','39']){
      const card=p.locator('#shopGrid [data-item="arena-glass-'+skin+'"]');
      await card.click();await p.locator('#purchaseConfirm').click();await card.click();
      assert.equal(await p.evaluate(()=>DaksiArena.getStyle().arenaId),'arena-glass-'+skin);
    }
    await p.reload();await p.locator('#botMatchBtn').click();
    await p.waitForFunction(()=>LeuraGame.phase==='playing' && LeuraGlassMotion.select(DaksiArena.getStyle().arenaId).art.naturalWidth>0);
    if(process.env.GLASS_SCREEN)await p.screenshot({path:process.env.GLASS_SCREEN});
    await p.locator('#rinkMenu').click();await p.locator('#resumeBtn').click();
    await p.close();
    const q=await create();await q.goto('http://127.0.0.1:'+app.address().port);
    await q.waitForFunction(()=>window.LeuraOnline?.getProfile());
    await q.locator('.story-tabs button[aria-label="Герои под стеклом"]').click();
    await q.locator('[data-story=glass]').click();
    await q.waitForFunction(()=>document.getElementById('catalogCount').textContent==='42');
    await q.locator('#onlineShopGrid [data-server-item="arena-glass-37"]').click();
    await q.locator('#onlinePurchaseConfirm').click();
    await q.waitForFunction(()=>LeuraOnline.getProfile().owned.includes('arena-glass-37'));
    await q.locator('#onlineShopGrid [data-server-item="arena-glass-37"]').click();
    await q.waitForFunction(()=>LeuraOnline.getProfile().equipped.arena==='arena-glass-37');
    await q.reload();await q.waitForFunction(()=>window.LeuraOnline?.getProfile()?.equipped.arena==='arena-glass-37');
    await q.locator('.arena-nav [data-open-section=cases]').click();
    await q.locator('[data-pick-case="glass-heroes"]').click();
    await q.locator('[data-open-box="glass-heroes"]').click();
    await q.locator('#onlinePurchaseConfirm').click();
    await q.waitForFunction(()=>!document.getElementById('rewardClose').disabled);
    await q.locator('#rewardAgain').click();
    if(await q.locator('#onlinePurchaseConfirm').isVisible())await q.locator('#onlinePurchaseConfirm').click();
    await q.waitForFunction(()=>!document.getElementById('rewardClose').disabled);
    await q.locator('#rewardClose').click();
    const history=await q.evaluate(()=>LeuraOnline.request('/api/boxes/history'));
    assert.equal(new Set(history.history.map(x=>x.id)).size,2);assert.deepEqual(errors,[]);
    console.log('42 offline/online cards, purchase and equip, reload, offline match, pause/resume, two account case openings');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
