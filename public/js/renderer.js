/* LEURA 0.10 — presentation only. Geometry, hit radii and outcomes are authoritative.
 * Static table and material sprites are rasterized once per size/style. Effects use
 * elapsed time and confirmed impact sequence numbers; they never modify physics.
 */
(function(root){
'use strict';
const TAU=Math.PI*2,REMOTE='#b99bd8',states=new WeakMap();
const TRAIL_MS=110,SAMPLE_MS=1000/90,MAX_TRAIL=14,MAX_IMPACTS=6;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function color(value,fallback){return typeof value==='string'&&/^#[\da-f]{6}$/i.test(value)?value:fallback;}
function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
function alpha(hex,a){const [r,g,b]=rgb(hex);return `rgba(${r},${g},${b},${clamp(a,0,1)})`;}
function mix(a,b,t){const x=rgb(a),y=rgb(b);return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,'0')).join('');}
function disk(c,x,y,r,fill,stroke,width=1){
 c.beginPath();c.arc(x,y,Math.max(0,r),0,TAU);
 if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
}
function line(c,x1,y1,x2,y2,stroke,width=1){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
function rounded(c,x,y,w,h,r){
 c.beginPath();if(c.roundRect)c.roundRect(x,y,w,h,r);
 else {c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);}
 c.closePath();
}
function layer(width,height){
 try{
  const canvas=typeof root.OffscreenCanvas==='function'?new root.OffscreenCanvas(width,height):root.document?.createElement('canvas');
  if(!canvas)return null;canvas.width=width;canvas.height=height;return canvas;
 }catch{return null;}
}
function softShadow(c,x,y,rx,ry,opacity){
 c.save();c.translate(x,y);c.scale(1,ry/rx);
 const shade=c.createRadialGradient(0,0,rx*.24,0,0,rx);shade.addColorStop(0,`rgba(0,0,0,${opacity})`);shade.addColorStop(1,'rgba(0,0,0,0)');
 disk(c,0,0,rx,shade);c.restore();
}
function railPath(c,f){
 c.beginPath();
 c.moveTo(f.goalLeft-3,f.top-8);c.lineTo(f.left-8,f.top-8);c.lineTo(f.left-8,f.bottom+8);c.lineTo(f.goalLeft-3,f.bottom+8);
 c.moveTo(f.goalRight+3,f.top-8);c.lineTo(f.right+8,f.top-8);c.lineTo(f.right+8,f.bottom+8);c.lineTo(f.goalRight+3,f.bottom+8);
}
function goal(c,f,y,bottom,tint){
 const top=bottom?y:y-65,height=65,width=f.goalRight-f.goalLeft;
 const depth=c.createLinearGradient(0,top,0,top+height);
 depth.addColorStop(0,bottom?'#182227':'#080d11');depth.addColorStop(1,bottom?'#080d11':'#182227');
 c.fillStyle=depth;c.fillRect(f.goalLeft,top,width,height);
 c.save();c.beginPath();c.rect(f.goalLeft+4,top+3,width-8,height-6);c.clip();
 c.strokeStyle=alpha(tint,.12);c.lineWidth=1;
 for(let x=f.goalLeft+9;x<f.goalRight;x+=20){c.beginPath();c.moveTo(x,top);c.lineTo(x+12,top+height);c.stroke();}
 for(let row=top+10;row<top+height;row+=15)line(c,f.goalLeft,row,f.goalRight,row,'#c8e0d514',1);
 c.restore();
 // A fine light marks the goal opening; there is no painted solid crossbar.
 line(c,f.goalLeft+21,y,f.goalRight-21,y,alpha(tint,.48),2.5);
 const halo=c.createLinearGradient(0,bottom?y-30:y,0,bottom?y:y+30);
 halo.addColorStop(0,alpha(tint,bottom?0:.08));halo.addColorStop(1,alpha(tint,bottom?.08:0));
 c.fillStyle=halo;c.fillRect(f.goalLeft+20,bottom?y-30:y,width-40,30);
 for(const x of [f.goalLeft,f.goalRight]){
  softShadow(c,x+2,y+5,f.post+7,f.post+5,.35);
  disk(c,x,y,f.post,'#111a1f',alpha(tint,.7),2.5);
  const cap=c.createLinearGradient(x-10,y-16,x+10,y+16);cap.addColorStop(0,mix(tint,'#f1f7ef',.65));cap.addColorStop(1,mix(tint,'#20303a',.6));
  disk(c,x,y-1,f.post-4,cap,'#e3f0e938',1);
 }
}
function drawSurface(c,s,colors){
 const {W,H,field:f}=s;
 c.fillStyle='#0a1014';c.fillRect(0,0,W,H);
 // Gunmetal frame; the inner edge remains exactly at the physical boundaries.
 const frame=c.createLinearGradient(20,40,W-20,H-40);frame.addColorStop(0,'#38464b');frame.addColorStop(.35,'#18252b');frame.addColorStop(.7,'#1d2c32');frame.addColorStop(1,'#3e4b4c');
 rounded(c,25,44,W-50,H-88,30);c.fillStyle=frame;c.fill();c.strokeStyle='#b3c4c629';c.lineWidth=1.5;c.stroke();
 rounded(c,36,56,W-72,H-112,19);c.fillStyle='#0c161d';c.fill();
 const surface=c.createLinearGradient(f.left,f.top,f.right,f.bottom);
 surface.addColorStop(0,mix(colors.arena,'#42545b',.4));surface.addColorStop(.38,mix(colors.arena,'#1b2c33',.4));surface.addColorStop(1,mix(colors.arena,'#142529',.5));
 c.fillStyle=surface;c.fillRect(f.left,f.top,f.right-f.left,f.bottom-f.top);
 c.save();c.beginPath();c.rect(f.left,f.top,f.right-f.left,f.bottom-f.top);c.clip();
 // One broad reflection and a shallow end tint provide depth without pulsing light.
 const reflection=c.createLinearGradient(f.left,0,f.right,0);reflection.addColorStop(0,'#e5f5ed02');reflection.addColorStop(.22,'#e5f5ed08');reflection.addColorStop(.6,'#e5f5ed00');reflection.addColorStop(1,'#03090e18');
 c.fillStyle=reflection;c.fillRect(f.left,f.top,f.right-f.left,f.bottom-f.top);
 const endTint=c.createLinearGradient(0,f.top,0,f.bottom);endTint.addColorStop(0,alpha(REMOTE,.05));endTint.addColorStop(.35,'#ffffff00');endTint.addColorStop(.65,'#ffffff00');endTint.addColorStop(1,alpha(colors.paddle,.06));
 c.fillStyle=endTint;c.fillRect(f.left,f.top,f.right-f.left,f.bottom-f.top);
 // Air holes are intentionally sparse and below the contrast of every game object.
 c.fillStyle='#d8ece215';
 for(let y=f.top+23;y<f.bottom;y+=30)for(let x=f.left+23;x<f.right;x+=30){c.beginPath();c.arc(x,y,1.15,0,TAU);c.fill();}
 const marking='#c4ded14d',secondary='#c4ded125';
 line(c,f.left,H/2,f.right,H/2,marking,2.2);
 disk(c,W/2,H/2,142,null,marking,2.2);disk(c,W/2,H/2,7,'#bfd8cf99');
 for(const yy of [330,H-330]){
  disk(c,W/2,yy,174,null,secondary,1.5);
  line(c,W/2-12,yy,W/2+12,yy,secondary,1.5);line(c,W/2,yy-12,W/2,yy+12,secondary,1.5);
 }
 c.font='600 18px Arial,sans-serif';c.textAlign='center';c.fillStyle='#c4ded12a';
 c.fillText('L E U R A',W/2,H/2-184);
 for(const o of f.obstacles||[]){disk(c,o.x,o.y,o.r,'#322b45','#bda3e2',3);disk(c,o.x,o.y,o.r-12,null,'#d0b8ff50',2);disk(c,o.x,o.y,6,'#d5bcff');}
 // Small mechanical index marks, outside the main flight path.
 for(const x of [f.left+13,f.right-13])for(const yy of [H/2-14,H/2,H/2+14])line(c,x-3,yy,x+3,yy,'#c4ded158',1.5);
 c.restore();
 railPath(c,f);c.lineJoin='round';c.lineWidth=18;c.strokeStyle='#111e25';c.stroke();
 railPath(c,f);c.lineWidth=9;c.strokeStyle='#34444b';c.stroke();
 // Inner rail face is the collision boundary; goal mouths stay open.
 line(c,f.left,f.top,f.left,f.bottom,'#a4bcc65c',2.2);line(c,f.right,f.top,f.right,f.bottom,'#78929b55',2.2);
 for(const y of [f.top,f.bottom]){line(c,f.left,y,f.goalLeft,y,'#a4bcc660',2.2);line(c,f.goalRight,y,f.right,y,'#a4bcc660',2.2);}
 goal(c,f,f.top,false,REMOTE);goal(c,f,f.bottom,true,colors.paddle);
 // Recessed fasteners belong to the frame, never to the playable surface.
 for(const x of [42,W-42])for(const y of [61,H-61]){disk(c,x,y,3.6,'#0d171b','#a6bec23d',.8);line(c,x-1.5,y,x+1.5,y,'#90a6ad55',.6);}
 c.fillStyle='#9db0b675';c.font='600 11px Arial,sans-serif';c.textAlign='center';
 c.fillText('L E U R A   /   P R E C I S I O N   S E R I E S',W/2,28);
 c.fillText('B Y   D A K S I',W/2,H-18);
}
function drawMalletMaterial(c,tint){
 const x=96,y=90;
 softShadow(c,x+4,y+15,88,78,.7);
 disk(c,x,y,74,'#13252a',alpha(tint,.9),2);
 const bevel=c.createLinearGradient(x-55,y-70,x+48,y+65);
 bevel.addColorStop(0,mix(tint,'#eff8ee',.72));bevel.addColorStop(.2,tint);bevel.addColorStop(.62,mix(tint,'#23333c',.25));bevel.addColorStop(1,mix(tint,'#071317',.62));
 disk(c,x,y-3,69,bevel,'#e0f1e835',1.4);
 disk(c,x,y-5,61,null,alpha(mix(tint,'#071317',.65),.7),1.4);
 const face=c.createRadialGradient(x-18,y-32,2,x,y-7,61);
 face.addColorStop(0,mix(tint,'#eaf5e9',.2));face.addColorStop(.55,mix(tint,'#283b3d',.2));face.addColorStop(1,mix(tint,'#11212a',.58));
 disk(c,x,y-6,57,face);
 // Low raised handle, with a chamfered metal foot and a matte grip.
 disk(c,x+1,y-7,43,'#111d24',alpha(tint,.65),1.2);
 const grip=c.createLinearGradient(x-25,y-49,x+20,y+19);
 grip.addColorStop(0,mix(tint,'#ecf7ec',.55));grip.addColorStop(.45,mix(tint,'#364b4d',.15));grip.addColorStop(1,mix(tint,'#10252b',.63));
 disk(c,x,y-14,36,grip,'#e1f2e842',1.2);
 disk(c,x,y-16,28,null,'#10252b2c',1);
 c.beginPath();c.arc(x,y-14,31,Math.PI*1.1,Math.PI*1.73);c.strokeStyle='#f0fbf25b';c.lineWidth=1.8;c.stroke();
 // A restrained embossed LEURA mark replaces glowing bullseyes.
 c.beginPath();c.moveTo(x-5,y-26);c.lineTo(x-5,y-11);c.lineTo(x+6,y-11);c.strokeStyle='#132a2c73';c.lineWidth=3;c.lineCap='square';c.stroke();
 c.beginPath();c.arc(x,y-3,67,Math.PI*1.07,Math.PI*1.65);c.strokeStyle='#f0fff179';c.lineWidth=1.4;c.stroke();
}
function drawPuckMaterial(c){
 const x=64,y=60;
 softShadow(c,x+3,y+10,45,35,.8);
 disk(c,x,y,36,'#101b22','#a7bcc27a',1.8);
 const bevel=c.createLinearGradient(x-22,y-32,x+20,y+32);
 bevel.addColorStop(0,'#f8fff4');bevel.addColorStop(.43,'#c4d6ce');bevel.addColorStop(1,'#738d96');
 disk(c,x,y-2,32,bevel,'#ecf9ee82',1.1);
 const face=c.createRadialGradient(x-11,y-15,1,x,y-4,29);
 face.addColorStop(0,'#f5faed');face.addColorStop(.65,'#dbe5d8');face.addColorStop(1,'#b8cdc5');
 disk(c,x,y-4,27.5,face);
 disk(c,x,y-4,23.5,null,'#ffffff68',.8);
 c.beginPath();c.moveTo(x-5,y-13);c.lineTo(x-5,y+5);c.lineTo(x+7,y+5);c.strokeStyle='#354e57';c.lineWidth=4;c.lineCap='square';c.stroke();
 c.beginPath();c.arc(x,y-2,31,Math.PI*1.05,Math.PI*1.72);c.strokeStyle='#ffffffbd';c.lineWidth=1.1;c.stroke();
}
function sprite(size,paint){
 const canvas=layer(Math.round(size*1.5),Math.round(size*1.5));if(!canvas)return null;
 const c=canvas.getContext('2d');if(!c)return null;c.scale(1.5,1.5);paint(c);return canvas;
}
function getState(c){
 let state=states.get(c);
 if(!state){state={surface:null,surfaceKey:'',surfaceBuilds:0,localSprite:null,localKey:'',remoteSprite:null,puckSprite:null,spriteBuilds:0,points:[],impacts:[],last:null,nextSample:0,matchID:null,lastImpact:null,frames:0};states.set(c,state);}
 return state;
}
function buildCache(c,s,state,colors){
 const width=Math.max(240,Math.min(1000,c.canvas?.width||s.W)),height=Math.round(width*s.H/s.W);
 const f=s.field,key=[width,height,s.W,s.H,colors.arena,colors.paddle,f.left,f.right,f.top,f.bottom,f.goalLeft,f.goalRight,f.post].join('|');
 if(state.surfaceKey!==key){
  state.surfaceKey=key;state.surface=layer(width,height);state.surfaceBuilds++;
  const ctx=state.surface?.getContext('2d');if(ctx){ctx.scale(width/s.W,height/s.H);drawSurface(ctx,s,colors);}else state.surface=null;
 }
 if(!state.localSprite||state.localKey!==colors.paddle){state.localKey=colors.paddle;state.localSprite=sprite(192,ctx=>drawMalletMaterial(ctx,colors.paddle));state.spriteBuilds++;}
 if(!state.remoteSprite){state.remoteSprite=sprite(192,ctx=>drawMalletMaterial(ctx,REMOTE));state.spriteBuilds++;}
 if(!state.puckSprite){state.puckSprite=sprite(128,drawPuckMaterial);state.spriteBuilds++;}
}
function updateEffects(state,s,now){
 const p=s.puck,playing=(s.phase||'playing')==='playing'&&!s.paused&&!s.reduced;
 const seq=Number.isSafeInteger(s.impactSeq)?s.impactSeq:0;
 const newMatch=state.matchID!==s.matchID;
 const interrupted=state.last&&(now-state.last.now>250||now<state.last.now);
 const jumped=state.last&&Math.hypot(p.x-state.last.x,p.y-state.last.y)>Math.max(210,Math.hypot(p.vx||0,p.vy||0)*Math.min(.25,(now-state.last.now)/1000)*2+80);
 if(newMatch||interrupted||jumped||!playing){state.points.length=0;state.impacts.length=0;state.nextSample=now;state.lastImpact=seq;state.last=null;}
 state.matchID=s.matchID;
 if(playing){
  const speed=Math.hypot(p.vx||0,p.vy||0);
  if(state.last&&speed>360){
   const span=now-state.last.now;
   while(state.nextSample<=now&&state.points.length<MAX_TRAIL+24){
    const fraction=span>0?clamp((state.nextSample-state.last.now)/span,0,1):1;
    state.points.push({x:state.last.x+(p.x-state.last.x)*fraction,y:state.last.y+(p.y-state.last.y)*fraction,t:state.nextSample});
    state.nextSample+=SAMPLE_MS;
   }
  }else state.nextSample=now+SAMPLE_MS;
  while(state.points.length&&(now-state.points[0].t>TRAIL_MS||state.points.length>MAX_TRAIL))state.points.shift();
  if(state.lastImpact===null)state.lastImpact=seq;
  if(seq>state.lastImpact&&s.impact&&Number.isFinite(s.impact.x)&&Number.isFinite(s.impact.y)){
   const intensity=clamp(Number(s.impactIntensity)||0,0,1),dx=p.x-s.impact.x,dy=p.y-s.impact.y;
   if(intensity>.07)state.impacts.push({x:s.impact.x,y:s.impact.y,born:now,intensity,angle:Math.atan2(dy,dx),seed:seq});
  }
  state.lastImpact=seq;
 }
 state.impacts=state.impacts.filter(event=>now-event.born<220).slice(-MAX_IMPACTS);
 state.last={x:p.x,y:p.y,now};
}
function drawTrail(c,state,s,colors,now){
 if(state.points.length<2)return;
 const points=state.points.concat({x:s.puck.x,y:s.puck.y,t:now});
 // A single tapered ribbon, sampled in milliseconds, is stable at 30/60/120 Hz.
 c.save();c.beginPath();
 for(let side=0;side<2;side++){
  const order=side?points.map((_,i)=>points.length-i-1):points.map((_,i)=>i);
  for(let j=0;j<order.length;j++){
   const i=order[j],point=points[i],before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+1)];
   const dx=after.x-before.x,dy=after.y-before.y,length=Math.hypot(dx,dy)||1;
   const age=clamp(1-(now-point.t)/TRAIL_MS,0,1),width=(2+10*age)*age*(side?-1:1);
   const x=point.x-dy/length*width,y=point.y+dx/length*width;
   if(side===0&&j===0)c.moveTo(x,y);else c.lineTo(x,y);
  }
 }
 c.closePath();
 const first=points[0],last=points.at(-1);
 const gradient=c.createLinearGradient(first.x,first.y,last.x+.01,last.y+.01);
 gradient.addColorStop(0,alpha(colors.trail,0));gradient.addColorStop(.55,alpha(colors.trail,.09));gradient.addColorStop(1,alpha(colors.trail,.25));
 c.fillStyle=gradient;c.fill();c.restore();
}
function drawImpacts(c,state,colors,now){
 c.save();c.lineCap='round';
 for(const event of state.impacts){
  const t=clamp((now-event.born)/220,0,1),fade=(1-t)*(1-t),strength=.5+event.intensity*.5;
  const tint=mix(colors.trail,'#edf8ee',.66);
  // One small contact arc and three short flecks. No camera shake or flashing.
  c.beginPath();c.arc(event.x,event.y,4+27*t,event.angle-Math.PI*.62,event.angle+Math.PI*.62);
  c.strokeStyle=alpha(tint,fade*.28*strength);c.lineWidth=1.8*(1-t)+.4;c.stroke();
  if(event.intensity<.22)continue;
  for(let i=0;i<3;i++){
   const spread=(i-1)*.56+((event.seed*13%7)-3)*.035,angle=event.angle+spread;
   const distance=(7+(19+event.intensity*17)*t),length=(3+event.intensity*8)*(1-t);
   const dx=Math.cos(angle),dy=Math.sin(angle),x=event.x+dx*distance,y=event.y+dy*distance;
   line(c,x,y,x+dx*length,y+dy*length,alpha(tint,fade*.48*strength),1.4);
  }
 }
 c.restore();
}
function drawMallet(c,position,spriteImage,tint){
 if(spriteImage)c.drawImage(spriteImage,position.x-96,position.y-90,192,192);
 else{c.save();c.translate(position.x-96,position.y-90);drawMalletMaterial(c,tint);c.restore();}
}
root.DaksiArenaRenderer={
 version:'0.14.0',
 draw(c,s){
  if(!c||!s?.puck||!s.local||!s.remote)return;
  const colors={paddle:color(s.style?.paddle,'#c8ff43'),arena:color(s.style?.arena,'#182b3b'),trail:color(s.style?.trail,'#bdd8cb')};
  const state=getState(c),now=Number.isFinite(s.now)?s.now:(root.performance?.now?.()||Date.now());
  buildCache(c,s,state,colors);updateEffects(state,s,now);state.frames++;
  c.save();c.globalAlpha=1;c.globalCompositeOperation='source-over';
  if(state.surface)c.drawImage(state.surface,0,0,s.W,s.H);else drawSurface(c,s,colors);
  c.save();c.beginPath();c.rect(s.field.left,s.field.top,s.field.right-s.field.left,s.field.bottom-s.field.top);c.clip();
  if(!s.reduced){drawTrail(c,state,s,colors,now);drawImpacts(c,state,colors,now);}
  c.restore();
  if(s.drill?.target){disk(c,s.drill.target.x,s.drill.target.y,64,null,'#c8ff43',5);disk(c,s.drill.target.x,s.drill.target.y,20,null,'#ffffff',3);}
  if(s.paddles?.length>2){for(const p of s.paddles){drawMallet(c,p,p.ally?state.localSprite:state.remoteSprite,p.ally?colors.paddle:REMOTE);if(p.own){disk(c,p.x,p.y,76,null,'#f1fff0',2);c.fillStyle='#f1fff0';c.font='bold 18px Arial';c.textAlign='center';c.fillText('ТЫ',p.x,p.y+106);}else if(p.ally){c.fillStyle='#c8ff43';c.font='bold 16px Arial';c.textAlign='center';c.fillText('СОЮЗНИК',p.x,p.y+106);}}}
  else {drawMallet(c,s.remote,state.remoteSprite,REMOTE);drawMallet(c,s.local,state.localSprite,colors.paddle);}
  if(state.puckSprite)c.drawImage(state.puckSprite,s.puck.x-64*44/36,s.puck.y-60*44/36,128*44/36,128*44/36);
  else{c.save();c.translate(s.puck.x-64*44/36,s.puck.y-60*44/36);c.scale(44/36,44/36);drawPuckMaterial(c);c.restore();}
  c.restore();
 },
 reset(c){states.delete(c);},
 inspect(c){const s=states.get(c);return s?{frames:s.frames,trailSamples:s.points.length,activeImpacts:s.impacts.length,lastImpactSeq:s.lastImpact,surfaceBuilds:s.surfaceBuilds,spriteBuilds:s.spriteBuilds,surfacePixels:s.surface?s.surface.width*s.surface.height:0}:null;}
};
})(typeof window!=='undefined'?window:globalThis);
