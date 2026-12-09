'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.goto(pathToFileURL(path.resolve(__dirname,'../LEURA_PLAY.html')).href);
  const report=await page.evaluate(()=>{
   const motion=window.LeuraGlassMotion,catalog=window.LeuraGlass.items,R=window.DaksiArenaRenderer;
   const mapped=catalog.map(item=>({id:item.id,theme:motion.select(item.id).id}));
   const themes=[...new Set(mapped.map(item=>item.theme))].sort();
   const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=1600;
   const c=canvas.getContext('2d');
   const base={W:1000,H:1600,field:{left:56,right:944,top:78,bottom:1522,goalLeft:350,goalRight:650,post:18},
    local:{x:500,y:1270},remote:{x:500,y:330},puck:{x:500,y:800,vx:0,vy:0},
    phase:'playing',paused:false,reduced:true,stillScene:true,tableLight:'night',court:'club',
    matchID:'arena-rebuild',impactSeq:0,goals:0,style:{paddle:'#58c9ff',arena:'#182b3b',trail:'#63d9ff'}};
   const renders=themes.map(theme=>{
    const item=catalog.find(candidate=>motion.select(candidate.id).id===theme);
    R.reset(c);
    R.draw(c,{...base,style:{...base.style,arenaId:item.id}});
    const first=canvas.toDataURL();
    R.draw(c,{...base,now:1800,style:{...base.style,arenaId:item.id}});
    return {theme,first,second:canvas.toDataURL(),preview:motion.poster(item.id)};
   });
   return {version:R.version,itemCount:catalog.length,themes,mappedCount:mapped.length,renders};
  });
  assert.equal(report.version,'0.29.0');
  assert.equal(report.themes.length,5,JSON.stringify(report.themes));
  assert.equal(report.mappedCount,42);
  assert.equal(new Set(report.renders.map(item=>item.first)).size,5,'The five arena systems must have visibly distinct court renders.');
  assert(report.renders.every(item=>item.first===item.second),'A court changed while time advanced; the gameplay surface must remain static.');
  assert(report.renders.every(item=>item.preview.startsWith('data:image/png;base64,')),'A premium arena preview failed to render.');
  console.log('5 visually distinct premium courts rendered; 42 legacy cosmetics mapped; court surfaces remain static; all previews rendered.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
