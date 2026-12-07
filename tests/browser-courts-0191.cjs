'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const {createApp} = require('../server');
const out = path.resolve(process.env.LEURA_BROWSER_QA_DIR || 'docs/screenshots/0191');

async function run() {
  const app = createApp({port:0, dbPath:':memory:', env:{ALLOW_DEV_AUTH:'true'}, logger:false});
  const errors = [], report = {courts:[], rotations:[], checks:[]};
  let browser, sequence=0;
  await app.listen();
  const base = 'http://127.0.0.1:'+app.address().port;
  await fs.mkdir(out,{recursive:true});
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,args:['--no-sandbox','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
    report.browser = browser.version();
    async function client(name,width=390,height=844) {
      const u=app.store.createUser({id:'court_fixture_'+(++sequence),name,dev:true});
      app.store.db.prepare('UPDATE users SET balance=? WHERE id=?').run(7000,u.id);
      const page=await browser.newPage({viewport:{width,height},isMobile:width<700,hasTouch:width<700,deviceScaleFactor:1});
      page.on('pageerror',err=>errors.push(err.message));
      await page.addInitScript(token=>{
        localStorage.setItem('leura.comfort',JSON.stringify({...JSON.parse(localStorage.getItem('leura.comfort')||'{}'),rinkStyle:'classic-leura'}));
        sessionStorage.setItem('leura.dev.session',token);
        const draw=CanvasRenderingContext2D.prototype.drawImage;
        window.stageImagesDrawn=0;
        CanvasRenderingContext2D.prototype.drawImage=function(...args){
          if(this.canvas.id==='courtBackdrop')window.stageImagesDrawn++;
          return draw.apply(this,args);
        };
      },app.store.session(u.id));
      await page.goto(base);
      await page.waitForFunction(()=>window.LeuraOnline?.getCatalog()?.club);
      return page;
    }
    const shot=(p,name)=>p.screenshot({path:path.join(out,name+'.jpg'),type:'jpeg',quality:93,animations:'allow'});
    async function practice(p,art='ready') {
      await p.locator('#botMatchBtn').click();
      await p.waitForFunction(()=>window.LeuraGame.phase==='playing');
      await p.locator('#courtBackdrop[data-art-state="'+art+'"]').waitFor({state:'attached'});
      await p.waitForTimeout(180);
    }
    async function wear(p,id) {
      await p.evaluate(async id=>{
        const api=window.LeuraOnline;
        for(const operation of ['purchase','equip']){
          await api.request('/api/shop/'+operation,{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()},body:{item_id:id}});
        }
        await api.refresh();
      },id);
      await p.reload();
      await p.waitForFunction(id=>window.LeuraOnline?.getProfile()?.equipped.surround===id,id);
    }
    // Probe pixels, including transparent fascia, at the authoritative game coordinates.
    async function checks(p,geom='classic') {
      const actual=await p.evaluate(geom=>{
        const game=document.querySelector('#game'),board=document.querySelector('#gameCanvas');
        const stage=document.querySelector('#courtBackdrop'),f=window.LeuraModes.geometry(geom),a=Number(game.dataset.boardRotation);
        const translate=window.DaksiCameraTransform;
        const rect=board.getBoundingClientRect(),back=stage.getBoundingClientRect(),world=translate.rotatedSize(f.width,f.height,a);
        function at(x,y){
          const pos=translate.rotate({x,y},f.width,f.height,a);
          const kx=pos.x/world.width,ky=pos.y/world.height;
          return {board:Array.from(board.getContext('2d').getImageData(Math.floor(kx*board.width),Math.floor(ky*board.height),1,1).data),
            stage:Array.from(stage.getContext('2d').getImageData(Math.floor((rect.x+kx*rect.width-back.x)/back.width*stage.width),Math.floor((rect.y+ky*rect.height-back.y)/back.height*stage.height),1,1).data)};
        }
        return {court:game.dataset.court,angle:a,art:stage.dataset.artState,
          left:at(f.left-26,f.height*.44),inside:at(f.left+14,f.height*.44),post:at(f.goalLeft,f.top),
          board:[+rect.width.toFixed(2),+rect.height.toFixed(2)],
          puckHitsCanvas:document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height*.64)===board};
      },geom);
      assert.equal(actual.left.board[3],0);
      if(actual.art==='ready') assert(actual.left.stage[3]>140);
      assert.equal(actual.inside.board[3],255);
      assert(actual.post.board[0]>200 && actual.post.board[1]>200 && actual.post.board[3]===255);
      assert(actual.puckHitsCanvas);
      return actual;
    }
    async function matchTools(p){
      const toggle=p.locator('#matchMenuToggle');
      if(await toggle.isVisible() && await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
    }
    async function configure(p,changes){
      await matchTools(p);
      await p.locator('#matchSettingsBtn').click();
      for(const [field,value] of Object.entries(changes)){
        const el=p.locator('#'+field);
        const panel=p.locator('details:not([open])').filter({has:el});
        if(await panel.count())await panel.locator('summary').first().click();
        if(typeof value==='boolean')await el.setChecked(value);
        else await el.selectOption(value);
      }
      await p.locator('[data-action=close-settings]:visible').first().click();
      if(await p.locator('#browserPause:visible').count())await p.locator('#resumeBtn').click();
    }
    const solo=await client('Север');
    await practice(solo);
    const baseShot=await checks(solo);
    assert.equal(baseShot.court,'solstice');
    assert(baseShot.board[0]>=383 && baseShot.board[1]>=613);
    await shot(solo,'club-mobile');report.courts.push(baseShot.court);report.baseBoard=baseShot.board;
    const stable=await solo.evaluate(async()=>{
      const c=document.querySelector('#gameCanvas').getContext('2d'),start=window.LeuraGame.getDiagnostics().snapshot;
      const before=window.DaksiArenaRenderer.inspect(c).surfaceBuilds,stageBefore=window.stageImagesDrawn;
      for(let i=0;i<65;i++)await new Promise(requestAnimationFrame);
      const end=window.LeuraGame.getDiagnostics();
      return {surfaceDraws:window.DaksiArenaRenderer.inspect(c).surfaceBuilds-before,
        stageImages:window.stageImagesDrawn-stageBefore,puckTravel:Math.hypot(end.snapshot.puck.x-start.puck.x,end.snapshot.puck.y-start.puck.y),
        fps:end.metrics.fps,frameP95:end.metrics.frameP95,renderP95:end.metrics.renderP95,samples:end.metrics.samples};
    });
    assert.equal(stable.surfaceDraws,0);assert.equal(stable.stageImages,0);assert(stable.puckTravel>4);
    report.performance=stable;
    await solo.setViewportSize({width:320,height:568});await solo.waitForTimeout(200);await checks(solo);await shot(solo,'club-small');
    await solo.setViewportSize({width:390,height:844});
    for(const angle of ['90','180','270','0']){
      await configure(solo,{boardRotation:angle});
      await solo.waitForTimeout(120);
      assert.equal((await checks(solo)).angle,Number(angle));report.rotations.push(Number(angle));
    }
    await configure(solo,{tableLight:'day'});await shot(solo,'club-day');await checks(solo);
    await configure(solo,{contrastToggle:true});await checks(solo);
    await configure(solo,{tableLight:'night',contrastToggle:false});
    await solo.setViewportSize({width:1440,height:900});await solo.waitForTimeout(180);await checks(solo);await shot(solo,'club-desktop');
    await solo.locator('#leaveBtn').click();
    for(const [item,finish] of [['surround-pines','pines'],['surround-auroralake','aurora'],['surround-gala','gala']]){
      await wear(solo,item);
      await solo.setViewportSize({width:390,height:844});await practice(solo);
      assert.equal((await checks(solo)).court,finish);
      report.courts.push(finish);await shot(solo,finish+'-mobile');
      await solo.setViewportSize({width:1440,height:900});await solo.waitForTimeout(140);await checks(solo);await shot(solo,finish+'-desktop');
      await solo.locator('#leaveBtn').click();
    }
    await solo.close();
    const block=await client('Иней');
    await block.route('**/championship/midnight*.webp',route=>route.abort());
    await practice(block,'fallback');
    assert.equal(await block.evaluate(()=>window.LeuraGame.phase),'playing');await checks(block);
    await matchTools(block);await block.locator('#leaveBtn').click();
    await block.unroute('**/championship/midnight*.webp');await practice(block);await checks(block);await block.close();
    report.checks.push('Image failure, playable fallback and retry verified');
    const offline=await browser.newContext({viewport:{width:390,height:844},offline:true});
    const filePage=await offline.newPage();
    await filePage.addInitScript(()=>localStorage.setItem('leura.comfort',JSON.stringify({rinkStyle:'classic-leura'})));
    const remote=[];
    filePage.on('request',req=>{if(/^https?:/.test(req.url()))remote.push(req.url());});
    await filePage.goto(pathToFileURL(path.join(__dirname,'../LEURA_PLAY.html')).href);
    await practice(filePage);assert.equal((await checks(filePage)).court,'solstice');
    assert.equal(await filePage.evaluate(()=>window.LeuraCourts.source('solstice').startsWith('data:image/webp;base64,')),true);
    assert.deepEqual(remote,[]);await offline.close();
    report.checks.push('Offline HTML renders the self-contained cabinet without HTTP');
    const team=await Promise.all(['Звезда','Комета','Луна','Орбита'].map(n=>client(n)));
    const captain=team[0];await wear(captain,'surround-auroralake');
    await captain.locator('#friendOpen').click();await captain.locator('#friendMode').selectOption('friend_duo');await captain.locator('#createFriend').click();
    const code=captain.locator('#friendShortCode').filter({hasText:/^[0-9]{5}$/});await code.waitFor();const pin=await code.innerText();
    await Promise.all(team.slice(1).map(async p=>{
      await p.locator('#friendOpen').click();await p.locator('#friendCode').fill(pin);await p.locator('#joinFriend').click();
      await p.locator('#roomAction').filter({hasText:'Я готов'}).click();
    }));
    await captain.locator('#roomAction:enabled').click();
    try{
      await Promise.all(team.map(p=>p.waitForFunction(()=>window.LeuraGame.phase==='playing')));
    }catch(error){
      console.error(await Promise.all(team.map(p=>p.evaluate(()=>({
        phase:window.LeuraGame.phase,room:document.querySelector('#friendStatus').textContent,
        match:document.querySelector('#matchConnection').textContent
      })))),errors);
      throw error;
    }
    const ids=await Promise.all(team.map(p=>p.evaluate(()=>window.LeuraGame.getDiagnostics().matchID)));
    assert.equal(new Set(ids).size,1);
    for(const p of team)await checks(p,'stadium');
    assert.equal((await checks(captain,'stadium')).court,'aurora');assert.equal((await checks(team[1],'stadium')).court,'solstice');
    assert.equal(await captain.evaluate(()=>window.LeuraGame.getDiagnostics().snapshot.paddles.length),4);
    await shot(captain,'duo-aurora');report.checks.push('Four clients share the team match with independent cabinets');
    report.errors=errors;assert.deepEqual(errors,[]);
    await fs.writeFile(path.join(out,'courts.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
  } finally {await browser?.close();await app.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
