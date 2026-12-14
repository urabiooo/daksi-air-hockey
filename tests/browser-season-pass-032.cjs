'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const Pass=require('../server/season-pass');
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{
  fs.mkdirSync('artifacts',{recursive:true});
  for(const width of [360,390,1360]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700});
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../LEURA_PLAY.html')).href);
   const mock=Pass.status({},[{id:'test',at:Pass.START+180000,reason:'goals',ratingRule:'normal',scoreFor:5,won:true,elapsed:110,reward:80}],Pass.START+200000);
   const user={id:'season-visual-fixture',name:'Тестер',stats:{},owned:[],rating:0,balance:600};
   await page.evaluate(({mock,user})=>{
    const client=window.LeuraOnline;
    if(!client||!window.LeuraSeasonPass)throw Error('Season pass module missing');
    client.ready=Promise.resolve();
    client.getProfile=()=>user;
    client.getCatalog=()=>({items:[]});
    client.refresh=async()=>user;
    let state=mock;
    client.request=async(url,options={})=>{
      if(url==='/api/season-pass')return state;
      if(url==='/api/season-pass/claim'){
        const level=options.body.level;
        if(state.rewards[level-1].claimed)throw Error('Duplicate');
        state=JSON.parse(JSON.stringify(state));
        state.rewards[level-1].claimed=true;
        state.claimedCount++;
        return {ok:true,reward:state.rewards[level-1],pass:state,user};
      }
      if(url==='/api/season-pass/task')return {ok:false};
      throw Error('Unexpected route '+url);
    };
   },{mock,user});
   await page.evaluate(()=>window.LeuraSeasonPass.refresh());
   await page.locator('#leuraPassShortcut').waitFor({state:'visible'});
   await page.locator('[data-pass-open]').click();
   await page.locator('#leuraPassModal').waitFor({state:'visible'});
   assert.equal(await page.locator('#leuraPassRewards .pass-reward').count(),40);
   assert(await page.locator('#leuraPassFeatured .pass-featured-copy').isVisible());
   assert.match(await page.locator('#leuraPassFeatured h3').innerText(),/Эксклюзив|GLACIER|Полюс/i);
   assert.equal(await page.locator('#leuraPassRewards .pass-reward-preview').count(),40);
   assert.equal(await page.locator('#leuraPassScrubber input').count(),1);
   assert.equal(await page.locator('#leuraPassRewards .pass-stop').count(),40);
   assert.equal(await page.locator('#leuraPassRewards .pass-stop.reached').count(),1);
   assert.equal(await page.locator('#leuraPassRewards .pass-stop.next').count(),1);
   const rail=await page.locator('#leuraPassRewards .pass-stop').first().evaluate(node=>getComputedStyle(node,'::before').content);
   assert.equal(rail,'""','Connected road has a connector before the next milestone');
   assert(await page.locator('#leuraPassRewards button[data-pass-claim="1"]').isEnabled());
   await page.locator('#leuraPassRewards button[data-pass-claim="1"]').click();
   await page.locator('#leuraPassRewards button[data-pass-claim="1"]').waitFor({state:'visible'});
   assert.match(await page.locator('#leuraPassRewards button[data-pass-claim="1"]').innerText(),/Получено/);
   await page.locator('#leuraPassPrize').waitFor({state:'visible'});
   assert.match(await page.locator('#leuraPassPrizeTitle').innerText(),/лэйров/);
   assert.equal(await page.locator('#leuraPassPrize .pass-prize-sparks i').count(),12);
   await page.locator('[data-pass-prize-close]').click();
   assert(await page.locator('#leuraPassPrize').isHidden());
   assert.equal(await page.locator('#leuraPassRewards .pass-stop.tier-legendary').count(),5);
   assert.equal(await page.locator('#leuraPassRewards .pass-stop.tier-epic').count(),1);
   assert(await page.locator('#leuraPassModal .pass-jump').isVisible());
   assert.equal(await page.locator('#leuraPassRewards .pass-stop.redeemed').count(),1);
   const countBeforePreview=await page.locator('#leuraPassRewards .pass-stop.redeemed').count();
   await page.locator('#leuraPassFeatured [data-pass-preview]').click();
   await page.locator('#leuraPassPrize').waitFor({state:'visible'});
   assert.match(await page.locator('#leuraPassPrize .pass-prize-kicker').innerText(),/ПРЕДПРОСМОТР/);
   assert.match(await page.locator('#leuraPassPrizeDetail').innerText(),/УРОВЕНЬ 10/);
   assert(await page.locator('#leuraPassPrize').evaluate(node=>node.classList.contains('is-preview')));
   assert.equal(await page.locator('#leuraPassPrize .pass-prize-sparks').evaluate(node=>getComputedStyle(node).display),'none');
   await page.locator('[data-pass-prize-close]').click();
   assert(await page.locator('#leuraPassPrize').isHidden());
   assert.equal(await page.locator('#leuraPassRewards .pass-stop.redeemed').count(),countBeforePreview);
   assert.equal(await page.locator('#leuraPassRewards .pass-road-pin').count(),40);
   assert.equal(await page.locator('#leuraPassTabs').count(),0);
   assert.equal(await page.locator('#leuraPassTasks').count(),0);
   assert.equal(await page.locator('#leuraPassRewards .pass-reward').count(),40);
   const beforeScroll=await page.locator('#leuraPassRewards').evaluate(e=>e.scrollLeft);
   await page.locator('#leuraPassScrubber input').evaluate(e=>{e.value='24';e.dispatchEvent(new Event('input',{bubbles:true}));});
   await page.waitForTimeout(450);
   const scrubbed=await page.locator('#leuraPassRewards').evaluate(e=>e.scrollLeft);
   assert(scrubbed>beforeScroll,'Level slider navigates to future rewards');
   await page.locator('[data-pass-step="1"]').click();
   await page.waitForTimeout(400);
   const afterScroll=await page.locator('#leuraPassRewards').evaluate(e=>e.scrollLeft);
   assert(afterScroll>scrubbed,'Arrow must advance the single reward line');
   await page.locator('[data-pass-jump]').click();
   await page.waitForTimeout(400);
   const afterJump=await page.locator('#leuraPassRewards').evaluate(e=>e.scrollLeft);
   assert(afterJump<=afterScroll,'Quick jump should return to the current milestone');
   const report=await page.evaluate(()=>{
    const overlay=document.querySelector('#leuraPassModal'),windowCard=overlay.querySelector('.pass-window');
    const grid=overlay.querySelector('#leuraPassRewards');
    const card=grid.querySelector('.pass-reward');
    return {overlayWidth:overlay.getBoundingClientRect().width,windowWidth:windowCard.getBoundingClientRect().width,
      gridOverflow:Math.max(0,grid.getBoundingClientRect().right-window.innerWidth),cardWidth:card.getBoundingClientRect().width};
   });
   assert(report.windowWidth<=width+1&&report.gridOverflow<=3&&report.cardWidth>=128,JSON.stringify(report));
   await page.screenshot({path:'artifacts/season-pass-'+width+'.png',fullPage:false});
   await page.locator('[data-pass-close]').click();
   assert(await page.locator('#leuraPassModal').isHidden());
   assert.equal(await page.locator('.arena-nav .nav-link').count(),5);
   assert.deepEqual(errors,[],JSON.stringify(errors));
   await page.close();
  }
  console.log('LEURA PASS works with 40 rewards on one swipeable line, claims, mobile layouts and original navigation.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
