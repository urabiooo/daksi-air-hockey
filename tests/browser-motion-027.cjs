'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.goto(pathToFileURL(path.resolve(__dirname,'../LEURA_PLAY.html')).href);
  const report=await page.evaluate(()=>{
   const motion=window.LeuraGlassMotion,catalog=window.LeuraGlass.items;
   const mapped=catalog.map(item=>({id:item.id,theme:motion.select(item.id).id}));
   const themes=[...new Set(mapped.map(item=>item.theme))].sort();
   const canvas=document.createElement('canvas');canvas.width=220;canvas.height=440;
   const c=canvas.getContext('2d');c.fillStyle='#15283a';c.fillRect(0,0,220,440);
   const before=canvas.toDataURL();
   for(const now of [0,100,600,1200])motion.animate(c,{field:{left:0,right:220,top:0,bottom:440},matchID:'static-court',now,goals:now>600?1:0});
   const after=canvas.toDataURL();
   const posters=themes.map(theme=>{
    const item=catalog.find(candidate=>motion.select(candidate.id).id===theme);
    return {theme,src:motion.poster(item.id)};
   });
   return {version:window.DaksiArenaRenderer.version,itemCount:catalog.length,themes,mappedCount:mapped.length,staticSurface:before===after,posters};
  });
  assert.equal(report.version,'0.28.0');
  assert.equal(report.themes.length,5,JSON.stringify(report.themes));
  assert.equal(report.mappedCount,42);
  assert(report.staticSurface,'Arena animation hook changed the gameplay canvas.');
  assert(report.posters.every(item=>item.src.startsWith('data:image/png;base64,')), 'A premium arena preview failed to render.');
  console.log('5 premium court families; 42 legacy cosmetics mapped; no animated artwork on the playing surface; all previews rendered.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
