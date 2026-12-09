'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),path=require('node:path');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try{const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
await page.goto(pathToFileURL(path.resolve(__dirname,'../LEURA_PLAY.html')).href);
const report=await page.evaluate(async()=>{
const L=window.LeuraLivingArenas,G=window.LeuraGlass.items,R=window.DaksiArenaRenderer;
const canvas=document.createElement('canvas');canvas.width=400;canvas.height=640;const c=canvas.getContext('2d');
const base={W:1000,H:1600,field:{left:56,right:944,top:78,bottom:1522,goalLeft:350,goalRight:650,post:18},local:{x:500,y:1270},remote:{x:500,y:330},puck:{x:500,y:800,vx:0,vy:0},phase:'playing',paused:false,reduced:true,stillScene:true,tableLight:'night',court:'club',matchID:'living-test',impactSeq:0,goals:0,style:{paddle:'#58c9ff',arena:'#182b3b',trail:'#63d9ff'}};
const renders=[];
for(const scene of L.scenes){const item=G.find(x=>L.select(x.id).id===scene.id),s={...base,style:{...base.style,arenaId:item.id}};
c.setTransform(.4,0,0,.4,0,0);R.reset(c);
for(let n=0;n<100;n++){if(L.paint(c,s,0))break;if(n===99)throw Error('Asset not loaded: '+scene.id);await new Promise(r=>setTimeout(r,30));}
R.draw(c,{...s,now:0});const first=canvas.toDataURL();R.draw(c,{...s,now:800});const second=canvas.toDataURL();
R.draw(c,{...s,now:1000,reduced:false,stillScene:false});const moving1=canvas.toDataURL();
R.draw(c,{...s,now:1400,reduced:false,stillScene:false});const moving2=canvas.toDataURL();
renders.push({scene:scene.id,first,stable:first===second,moving:moving1!==moving2,preview:L.poster(item.id).startsWith('data:image/webp;base64,')});}
return {count:G.length,renders};});
assert.equal(report.count,42);assert.equal(new Set(report.renders.map(x=>x.first)).size,10);assert(report.renders.every(x=>x.stable&&x.moving&&x.preview),JSON.stringify(report.renders.map(({first,...x})=>x)));console.log('10 scenes loaded, distinct and animated; quiet mode static; 42 IDs retained.');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
