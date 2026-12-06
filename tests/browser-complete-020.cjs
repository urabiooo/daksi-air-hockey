'use strict';
const {chromium}=require('playwright');
const {createApp}=require('../server');
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
(async()=>{
  const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});
  let browser;
  await app.listen();
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-renderer-backgrounding','--disable-background-timer-throttling']});
    const clients=[];
    for(const [index,nick] of ['Север','Комета'].entries()){
      const user=app.store.createUser({id:'full'+index,name:nick,dev:true});
      const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      await page.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(user.id));
      await page.goto('http://127.0.0.1:'+app.address().port);
      await page.waitForFunction(()=>window.LeuraOnline?.getProfile());
      await page.locator('#quickMatchBtn:enabled').click();clients.push(page);
    }
    await Promise.all(clients.map(p=>p.waitForFunction(()=>window.LeuraGame.phase==='playing')));
    const match=await clients[0].evaluate(()=>LeuraGame.getDiagnostics().matchID),start=Date.now();
    const bounds=await Promise.all(clients.map(p=>p.locator('#gameCanvas').boundingBox()));
    let step=0,moved=0,imageTaken=false;
    while(!(await clients[0].locator('#resultModal').isVisible())&&Date.now()-start<202000){
      await Promise.all(clients.map(async(p,i)=>{
        const {state,phase}=await p.evaluate(()=>({state:LeuraGame.getDiagnostics().snapshot,phase:LeuraGame.phase}));
        if(phase!=='playing')return;
        const box=bounds[i],x=Math.max(.12,Math.min(.88,state.puck.x/1000+.20*Math.sin(step*.9+i)));
        const y=Math.max(.55,Math.min(.91,state.puck.y/1600+.10*Math.cos(step+i)));
        if(step===0){await p.mouse.move(box.x+box.width*.5,box.y+box.height*.80);await p.mouse.down();}
        await p.mouse.move(box.x+box.width*x,box.y+box.height*y,{steps:3});moved++;
      }));
      if(process.env.LEURA_MATCH_SCREENSHOT&&!imageTaken&&step>12){
        const playing=await clients[0].evaluate(()=>{const s=LeuraGame.getDiagnostics().snapshot;return s.phase==='playing'&&(s.localScore+s.remoteScore>0);});
        if(playing||step===44){await clients[0].screenshot({path:process.env.LEURA_MATCH_SCREENSHOT,type:'jpeg',quality:92});imageTaken=true;}
      }
      step++;await new Promise(resolve=>setTimeout(resolve,410));
    }
    for(const p of clients){await p.mouse.up();await p.locator('#resultModal').waitFor({timeout:7000});}
    const history=clients.map((_,i)=>app.store.history('full'+i));
    assert(history.every(h=>h.length===1));const a=history[0][0],b=history[1][0];
    assert.equal(a.scoreFor,b.scoreAgainst);assert.equal(a.scoreAgainst,b.scoreFor);
    assert(['goals','time','timeout','clock'].includes(a.reason),'Unexpected result '+a.reason);
    for(const p of clients)await p.reload();
    assert.equal(app.store.history('full0').length,1);
    const report={match,elapsedWallSeconds:Math.round((Date.now()-start)/1000),mouseMoves:moved,score:[a.scoreFor,a.scoreAgainst],reason:a.reason,resultsPerAccount:[1,1]};
    console.log(JSON.stringify(report));if(process.env.LEURA_FULL_REPORT)await fs.writeFile(process.env.LEURA_FULL_REPORT,JSON.stringify(report,null,2));
  }finally{await browser?.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
