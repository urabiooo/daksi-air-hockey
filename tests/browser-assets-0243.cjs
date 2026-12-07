'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
  try {
    async function measure(file,current){
      const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      try {
        await p.goto(pathToFileURL(path.resolve(file)).href);
        await p.locator('#botMatchBtn').tap();
        await p.waitForFunction(()=>LeuraGame.phase==='playing');
        if(current){
          assert.equal(await p.locator('#game').getAttribute('data-court'),'club');
          await p.waitForFunction(()=>DaksiArenaRenderer.inspect(document.querySelector('#gameCanvas').getContext('2d'))?.puckFace);
        }
        const rows=[];
        for(const [w,h] of [[390,844],[562,1280],[320,568],[1440,900]]){
          await p.setViewportSize({width:w,height:h});
          await p.waitForFunction(h=>Math.abs(document.querySelector('#game').getBoundingClientRect().height-h)<1,h);
          await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
          const row=await p.evaluate(()=>{
            const rect=id=>{const {x,y,width,height}=document.getElementById(id).getBoundingClientRect();return {x,y,width,height};};
            const C=LeuraPhysics.constants;
            return {board:rect('boardWrap'),canvas:rect('gameCanvas'),menu:rect('rinkMenu'),score:rect('rinkScore'),puckRadius:C.puckRadius,malletRadius:C.malletRadius};
          });
          assert(row.menu.width>=44 && row.score.width>0);
          assert(Math.abs(row.menu.y+row.menu.height/2-row.board.y-row.board.height/2)<1);
          rows.push(row);
          if(current && w===390 && process.env.MATCH_IMAGE)await p.screenshot({path:process.env.MATCH_IMAGE});
        }
        return rows;
      }finally{await p.close();}
    }
    const actual=await measure('LEURA_PLAY.html',true);
    if(process.env.BASELINE_HTML)assert.deepEqual(actual,await measure(process.env.BASELINE_HTML,false));
    console.log(JSON.stringify(actual));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
