/* LEURA 0.18 — presentation only. Geometry, hit radii and outcomes are authoritative.
 * Static table and material sprites are rasterized once per size/style. Effects use
 * elapsed time and confirmed impact sequence numbers; they never modify physics.
 */
(function(root){
'use strict';
const TAU=Math.PI*2,HOME='#62e4f0',REMOTE='#ff816f',states=new WeakMap();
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
function pathStroke(c, points, stroke, width) {
 c.beginPath();
 points.forEach(([x,y], i) => i ? c.lineTo(x,y) : c.moveTo(x,y));
 c.strokeStyle=stroke;
 c.lineWidth=width;
 c.stroke();
}
function goal(c,f,y,bottom,tint) {
 const side=bottom?1:-1;
 const {goalLeft:left,goalRight:right}=f;
 const depth=Math.min(48,bottom?f.height-y:y);
 const end=y+side*depth;
 const bed=c.createLinearGradient(0,y,0,end);
 bed.addColorStop(0,mix(tint,'#101b2d',.78));
 bed.addColorStop(1,'#071221');
 c.fillStyle=bed;
 c.fillRect(left,Math.min(y,end),right-left,depth);
 c.save();
 c.beginPath();c.rect(left,Math.min(y,end),right-left,depth);c.clip();
 c.beginPath();
 for(let x=left-depth;x<right+depth;x+=24){
  c.moveTo(x,y);c.lineTo(x+depth,end);
  c.moveTo(x,y);c.lineTo(x-depth,end);
 }
 c.strokeStyle=alpha(tint,.28);c.lineWidth=1.4;c.stroke();
 c.restore();
 pathStroke(c,[[left,y],[left,end],[right,end],[right,y]],alpha(tint,.7),3);
 for(const x of [left,right]){
  disk(c,x,y,f.post,'#0a1526');
  disk(c,x,y,f.post-2,tint);
  disk(c,x,y,f.post-7,'#e4edf2');
 }
}
function centerMark(c,x,y,r){
 disk(c,x,y,r,null,'#7fa7b461',2);
 disk(c,x,y,r-9,null,'#7fa7b42f',1.5);
 // The club monogram is etched into the paint at the face-off spot.
 c.save();c.translate(x,y);
 c.beginPath();c.moveTo(-31,-38);c.lineTo(-9,-38);c.lineTo(-26,19);
 c.lineTo(9,19);c.lineTo(3,38);c.lineTo(-52,38);c.closePath();
 c.moveTo(8,-38);c.lineTo(29,-38);c.lineTo(13,11);c.lineTo(-7,11);c.closePath();
 c.fillStyle='#a5c8dc35';c.fill();c.restore();
}
function paintEnd(c,f,y,bottom,tint) {
 const direction=bottom?-1:1;
 const width=f.right-f.left;
 const middle=(f.right+f.left)/2;
 const goalHalf=(f.goalRight-f.goalLeft)/2;
 const depth=goalHalf*.8;
 const gradient=c.createLinearGradient(0,y,0,y+direction*depth);
 gradient.addColorStop(0,alpha(tint,.14));
 gradient.addColorStop(1,alpha(tint,.015));
 c.beginPath();c.moveTo(middle-goalHalf,y);
 c.bezierCurveTo(middle-goalHalf,y+direction*depth*1.35,
                 middle+goalHalf,y+direction*depth*1.35,middle+goalHalf,y);
 c.fillStyle=gradient;c.fill();c.strokeStyle=alpha(tint,.45);c.lineWidth=2.75;c.stroke();
 // Marks on the goal line face the scoring zone while leaving its mouth open.
 for(const handed of [-1,1]){
  const x=middle+handed*(goalHalf+46);
  for(let i=0;i<3;i++){
   const step=handed*i*13;
   line(c,x+step,y+direction*13,x+step+handed*7,y+direction*5,alpha(tint,.66),4);
  }
 }
 const zone=y+direction*((f.bottom-f.top)*.27);
 line(c,f.left,zone,f.right,zone,alpha(tint,.17),2);
 for(const x of [f.left+width*.27,f.right-width*.27]){
  c.beginPath();c.arc(x,zone,32,0,TAU);c.strokeStyle=alpha(tint,.19);c.lineWidth=2;c.stroke();
  line(c,x-8,zone,x+8,zone,alpha(tint,.47),2);
  line(c,x,zone-8,x,zone+8,alpha(tint,.47),2);
 }
}
function bumper(c,o) {
 disk(c,o.x,o.y,o.r,'#c2b390');
 disk(c,o.x,o.y,o.r-4,'#112230');
 disk(c,o.x,o.y,o.r-10,'#514733');
 c.save();c.translate(o.x,o.y);
 for(let i=0;i<6;i++){
  c.rotate(TAU/6);
  line(c,-9,-o.r+16,6,-o.r+16,'#f4c679',4.5);
 }
 c.restore();
 disk(c,o.x,o.y,11,'#253341','#c3b498',2);
}
function drawSurface(c,s,colors){
 const {W,H,field:f}=s;
 c.fillStyle='#091322';c.fillRect(0,0,W,H);
 const frame=c.createLinearGradient(0,0,W,H);
 frame.addColorStop(0,'#527182');frame.addColorStop(.25,'#273b4c');
 frame.addColorStop(.72,'#172b3e');frame.addColorStop(1,'#527183');
 rounded(c,f.left-24,f.top-22,f.right-f.left+48,f.bottom-f.top+44,22);
 c.fillStyle=frame;c.fill();
 c.save();c.beginPath();c.rect(f.left,f.top,f.right-f.left,f.bottom-f.top);c.clip();
 // The equipped paint remains visible under a fixed matte topcoat.
 const ice=c.createLinearGradient(f.left,f.top,f.right,f.bottom);
 ice.addColorStop(0,mix(colors.arena,'#3a4c6c',.40));
 ice.addColorStop(.49,mix(colors.arena,'#1c344a',.36));
 ice.addColorStop(1,mix(colors.arena,'#0c263b',.44));
 c.fillStyle=ice;c.fillRect(f.left,f.top,f.right-f.left,f.bottom-f.top);
 c.fillStyle='#d7ecff16';
 for(let y=f.top+15;y<f.bottom;y+=25){
  for(let x=f.left+14;x<f.right;x+=25)c.fillRect(x,y,1.9,1.9);
 }
 paintEnd(c,f,f.top,false,REMOTE);
 paintEnd(c,f,f.bottom,true,HOME);
 const cy=H/2,cr=(f.right-f.left)*.145;
 line(c,f.left,cy,W/2-cr,cy,'#96bace63',2.5);
 line(c,W/2+cr,cy,f.right,cy,'#96bace63',2.5);
 centerMark(c,W/2,cy,cr);
 for(const o of f.obstacles||[])bumper(c,o);
 c.restore();
 railPath(c,f);c.lineJoin='round';c.lineWidth=16;c.strokeStyle='#101e2e';c.stroke();
 railPath(c,f);c.lineWidth=5;c.strokeStyle='#6b8595';c.stroke();
 for(const x of [f.left,f.right]){
  line(c,x,f.top,x,f.bottom,'#b4d6e2aa',2.8);
  for(const [start,end,tint] of [[f.top,cy,REMOTE],[cy,f.bottom,HOME]]){
   const light=x===f.left?x-15:x+15;
   line(c,light,start+33,light,end-33,alpha(tint,.75),3);
   for(let i=1;i<6;i++){
    const y=start+(end-start)*i/6;
    line(c,light-3,y,light+3,y,'#7894a3',2.5);
   }
  }
 }
 for(const y of [f.top,f.bottom]){
  line(c,f.left,y,f.goalLeft,y,'#aec8d5a3',2.8);
  line(c,f.goalRight,y,f.right,y,'#aec8d5a3',2.8);
 }
 goal(c,{...f,height:H},f.top,false,REMOTE);
 goal(c,{...f,height:H},f.bottom,true,HOME);
}
// Cosmetic families are identified by their existing catalog paint. Geometry
// and the team-identifying rim are shared by every edition.
const gripInlay = new Map([
 ['#defaff','crystal'],['#7b9fff','crystal'],['#b4f7de','crystal'],
 ['#ff8759','radial'],['#fa8fae','radial'],['#d4ff44','radial']
]);
function paintInlay(c,x,y,tint) {
 const pattern=gripInlay.get(tint.toLowerCase());
 c.save();c.translate(x,y);
 if(pattern==='crystal'){
  for(let i=0;i<6;i++){
   c.rotate(TAU/6);
   pathStroke(c,[[-12,-51],[-4,-58],[9,-51]],'#effbff8c',2.8);
  }
 }else if(pattern==='radial'){
  for(let i=0;i<15;i++){
   c.rotate(TAU/15);
   line(c,-3,-58,3,-50,'#18253577',2.4);
  }
 }else{
  for(let i=0;i<3;i++){
   const angle=i*TAU/3-Math.PI*.87;
   c.beginPath();c.arc(0,0,54,angle,angle+.63);
   c.lineWidth=3.8;c.strokeStyle='#10202b8c';c.stroke();
  }
 }
 c.restore();
}
function daylightSurface(c, s, colors) {
 const {W,H,field:f}=s;
 const cx=W/2, cy=H/2, span=f.right-f.left;
 const deck=c.createLinearGradient(0,0,W,H);
 deck.addColorStop(0,'#e1dfd5'); deck.addColorStop(.48,'#b6baad'); deck.addColorStop(1,'#d8dbcf');
 c.fillStyle=deck;c.fillRect(0,0,W,H);
 rounded(c,f.left-19,f.top-19,span+38,f.bottom-f.top+38,14);
 c.fillStyle='#2b3434';c.fill();
 c.save();c.beginPath();c.rect(f.left,f.top,span,f.bottom-f.top);c.clip();
 const surface=c.createLinearGradient(0,0,W,H);
 surface.addColorStop(0,mix(colors.arena,'#fffaea',.93));
 surface.addColorStop(.55,mix(colors.arena,'#ebece3',.90));
 surface.addColorStop(1,mix(colors.arena,'#d1dacf',.89));
 c.fillStyle=surface;c.fillRect(f.left,f.top,span,f.bottom-f.top);
 c.fillStyle='#344a422e';
 for(let y=f.top+10;y<f.bottom;y+=21) {
   for(let x=f.left+9;x<f.right;x+=21)c.fillRect(x,y,2,2);
 }
 const r=span*.142;
 line(c,f.left,cy,f.right,cy,'#9a8f85',3);
 disk(c,cx,cy,r,'#ecece2','#778579',3);
 disk(c,cx,cy,r-11,null,'#77857979',2);
 c.save();c.translate(cx,cy);c.transform(1,0,-.14,1,0,0);
 c.textAlign='center';c.textBaseline='middle';c.font='900 '+Math.round(r*.52)+'px Rubik, Arial, sans-serif';
 c.fillStyle='#748276';c.fillText('LEURA',0,3,r*1.86);c.restore();
 const zone=(y,sign,paint)=>{
   const half=(f.goalRight-f.goalLeft)/2;
   c.fillStyle=mix(paint,'#fff5e3',.68);
   c.beginPath();c.moveTo(cx-half,y);
   c.bezierCurveTo(cx-half,y+sign*half*1.06,cx+half,y+sign*half*1.06,cx+half,y);
   c.closePath();c.fill();c.strokeStyle=paint;c.lineWidth=4;c.stroke();
   line(c,f.left,y+sign*(f.bottom-f.top)*.264,f.right,y+sign*(f.bottom-f.top)*.264,alpha(paint,.52),4);
   for(const x of [f.left+span*.26,f.right-span*.26]){
     const yy=y+sign*(f.bottom-f.top)*.194;
     disk(c,x,yy,span*.068,null,alpha(paint,.45),3);
     line(c,x-10,yy,x+10,yy,alpha(paint,.65),3);
     line(c,x,yy-10,x,yy+10,alpha(paint,.65),3);
   }
 };
 zone(f.top,1,'#b45a47');zone(f.bottom,-1,'#487390');
 for(const o of f.obstacles||[])bumper(c,o);
 c.restore();
 // Inner lip corresponds to the collision plane. The coloured strips are outside it.
 for(const x of [f.left,f.right]){
   const out=x===f.left?-1:1;
   line(c,x+out*10,f.top+8,x+out*10,cy-4,'#f35c40',9);
   line(c,x+out*10,cy+4,x+out*10,f.bottom-8,'#3889b3',9);
   line(c,x,f.top,x,f.bottom,'#263b38',2);
   for(let i=1;i<14;i++){
     const yy=f.top+(f.bottom-f.top)*i/14;
     line(c,x+out*6,yy,x+out*13,yy-2,'#fff7dc',2);
   }
 }
 for(const y of [f.top,f.bottom]){
   const out=y===f.top?-1:1;
   for(const x of [f.left+4,f.right-4]){
     disk(c,x,y+out*13,5,'#667476','#d8dcd0',1.5);
     line(c,x-2,y+out*13,x+2,y+out*13,'#394341',1.4);
   }
   const tint=y===f.top?'#ec644b':'#4993bc';
   goal(c,{...f,height:H},y,y===f.bottom,tint);
 }
}

function drawMalletMaterial(c,tint,teamColor){
 const x=96,y=90;
 softShadow(c,x+2,y+5,74,71,.31);
 disk(c,x,y,74,'#202b2c');
 disk(c,x,y-1,70,teamColor);
 const base=c.createRadialGradient(x-28,y-36,3,x,y+3,72);
 base.addColorStop(0,mix(tint,'#ffffff',.65));
 base.addColorStop(.56,tint);
 base.addColorStop(.86,mix(tint,'#1b2429',.26));
 base.addColorStop(1,mix(tint,'#17262a',.56));
 disk(c,x,y-1,65,base);
 paintInlay(c,x,y,tint);
 // Three ceramic stripe inlays are outside the grip but inside the collision radius.
 c.save();c.translate(x,y);c.rotate(-.61);
 for(let i=0;i<3;i++)line(c,44+i*4,-15,47+i*4,1,'#ffffeac7',2.5);
 c.restore();
 disk(c,x+1,y+4,43,mix(tint,'#172125',.59));
 const grip=c.createRadialGradient(x-15,y-29,1,x+2,y,42);
 grip.addColorStop(0,mix(tint,'#fffaf0',.80));grip.addColorStop(.42,mix(tint,'#ffffff',.31));
 grip.addColorStop(.76,tint);grip.addColorStop(1,mix(tint,'#1d2933',.49));
 disk(c,x,y-5,39,grip);
 const cap=c.createLinearGradient(x-29,y-34,x+17,y+13);
 cap.addColorStop(0,mix(tint,'#fff8e9',.63));cap.addColorStop(1,mix(tint,'#fff8e9',.18));
 disk(c,x-2,y-9,28,cap,alpha('#ffffff',.52),1.2);
 c.save();c.translate(x-1,y-9);
 pathStroke(c,[[-8,-10],[-12,8],[6,8]],'#253436',3.9);
 pathStroke(c,[[3,-10],[0,1]],'#253436',3.9);c.restore();
}

function drawPuckMaterial(c,night){
 const x=64,y=60;
 softShadow(c,x+1,y+3,36,34,.4);
 disk(c,x,y,36,night?'#fff5dc':'#161c1d');
 disk(c,x,y,32,night?'#263131':'#677571');
 const face=c.createLinearGradient(x-20,y-25,x+20,y+24);
 face.addColorStop(0,'#535c59');face.addColorStop(.55,'#2f3735');face.addColorStop(1,'#161c1d');
 disk(c,x,y-1,29,face);
 c.save();c.translate(x,y-1);
 c.strokeStyle='#fce8c8';c.lineWidth=2;c.beginPath();c.arc(0,0,21,-2.62,.38);c.stroke();
 c.fillStyle='#fce8c8';c.beginPath();c.moveTo(-9,-7);c.lineTo(9,-7);c.lineTo(2,1);c.lineTo(-3,1);c.lineTo(-9,9);c.lineTo(-4,-1);c.closePath();c.fill();c.restore();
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
// The printed face lives on the same collision rectangle as the mallets and puck.
// A separate, stationary stage carries the cabinet, lights and surrounding floor.
function printMotif(c, name, radius, ink) {
 c.save();c.scale(radius/100,radius/100);
 c.strokeStyle=ink;c.fillStyle=ink;c.lineWidth=4.8;c.lineCap='round';c.lineJoin='round';
 if(name==='aurora'){
   pathStroke(c,[[-77,32],[-29,-29],[-3,2],[26,-45],[76,32]],ink,5);
   pathStroke(c,[[-41,-12],[-28,-1],[-20,-11]],ink,3);
   pathStroke(c,[[13,-24],[26,-12],[36,-27]],ink,3);
   c.beginPath();c.moveTo(-67,-18);c.bezierCurveTo(-10,-83,0,-25,64,-72);c.stroke();
 }else if(name==='gala'){
   for(const [x,y] of [[-68,-17],[-52,-47],[-28,-62],[0,-69],[28,-62],[52,-47],[68,-17]]){
     pathStroke(c,[[0,37],[x,y]],ink,3.5);
   }
   pathStroke(c,[[-73,-8],[-66,-34],[-47,-38],[-36,-60],[-15,-59],[0,-76],[15,-59],[36,-60],[47,-38],[66,-34],[73,-8],[0,42],[-73,-8]],ink,4);
 }else if(name==='pines'){
   pathStroke(c,[[0,-73],[-36,-25],[-22,-25],[-55,10],[-33,10],[-67,42],[67,42],[33,10],[55,10],[22,-25],[36,-25],[0,-73]],ink,4.8);
   pathStroke(c,[[0,14],[0,57]],ink,5);
 }else{
   for(let i=0;i<6;i++){
     c.rotate(TAU/6);
     pathStroke(c,[[0,0],[0,-66]],ink,5);
     pathStroke(c,[[-18,-44],[0,-28],[18,-44]],ink,4);
     pathStroke(c,[[-11,-60],[0,-50],[11,-60]],ink,3.5);
   }
 }
 c.restore();
}
function cornerPrint(c,f,skin,name,night) {
 const ink=alpha(skin.trim,night ? .37:.64);
 const soft=alpha(skin.paint,night ? .33:.67);
 const u=Math.min(1.15,(f.right-f.left)/890);
 for(const [x,y,dx,dy] of [[f.left,f.top,1,1],[f.right,f.top,-1,1],[f.left,f.bottom,1,-1],[f.right,f.bottom,-1,-1]]){
   c.save();c.translate(x,y);c.scale(dx*u,dy*u);
   pathStroke(c,[[12,132],[12,34],[33,13],[139,13]],ink,2.7);
   pathStroke(c,[[22,95],[22,42],[42,22],[92,22]],soft,1.8);
   if(name==='gala'){
     for(let a=0;a<5;a++){
       const v=a*Math.PI/8;
       line(c,29,29,29+Math.cos(v)*46,29+Math.sin(v)*46,ink,1.8);
     }
   }else if(name==='aurora'){
     pathStroke(c,[[25,51],[48,25],[73,29],[42,59],[25,51]],soft,2);
     line(c,48,25,42,59,ink,1.7);
   }else{
     line(c,24,25,85,86,soft,2.8);
     for(let i=0;i<7;i++){
       const n=34+i*6;
       line(c,n,n,n+13,n+2,ink,2);
       line(c,n,n,n+2,n+13,ink,2);
     }
   }
   c.restore();
 }
}
function drawSeasonTable(c,s,colors,skin) {
 const {W,H,field:f}=s, cx=W/2,cy=H/2,span=f.right-f.left;
 const night=s.tableLight==='night', quiet=!!s.highContrast;
 const deep=night?mix(skin.ice,colors.arena,colors.arena === '#182b3b' ? .29 : .58):mix(skin.day,colors.arena,.13);
 const ink=night?skin.trim:mix(skin.trim,'#333b38',.70);
 const marking=night?mix(skin.paint,'#eef8ef',.20):mix(skin.paint,'#263932',.53);
 const radius=span*.147;
 c.save();c.beginPath();c.rect(f.left,f.top,span,f.bottom-f.top);c.clip();
 const ice=c.createRadialGradient(cx-span*.17,cy-H*.12,0,cx,cy,H*.64);
 ice.addColorStop(0,night?mix(deep,skin.paint,.17):mix(deep,'#fffef5',.58));
 ice.addColorStop(.70,deep);ice.addColorStop(1,night?mix(deep,'#030e15',.53):mix(deep,skin.paint,.22));
 c.fillStyle=ice;c.fillRect(f.left,f.top,span,f.bottom-f.top);
 if(!quiet){
   c.fillStyle=night?'#b5dee827':'#2c514c25';
   for(let row=0,y=f.top+13;y<f.bottom;y+=21,row++){
     for(let x=f.left+9+(row%2)*10.5;x<f.right;x+=21)c.fillRect(x,y,2.3,2.3);
   }
   if(s.court!=='solstice')cornerPrint(c,f,skin,s.court,night);
   else {
     // Soft reflections are printed into the static table buffer.
     const glaze=c.createLinearGradient(f.left,f.top,f.right,cy);
     glaze.addColorStop(0,'#e2ffff0c');glaze.addColorStop(.45,'#e2ffff00');glaze.addColorStop(1,'#b1fff805');
     c.fillStyle=glaze;c.fillRect(f.left,f.top,span,f.bottom-f.top);
   }
 }
 const away=night?'#ff9b86':'#953f36',home=night?'#7de9d6':'#2a6584';
 paintEnd(c,f,f.top,false,away);paintEnd(c,f,f.bottom,true,home);
 for(const [a,b] of [[f.left,cx-radius],[cx+radius,f.right]]){
   line(c,a,cy,b,cy,alpha(marking,quiet ? .78:.53),3);
 }
 disk(c,cx,cy,radius,null,alpha(ink,quiet ? .75:.57),3.2);
 disk(c,cx,cy,radius-10,null,alpha(ink,.33),1.7);
 for(let i=0;i<12;i++){
   const a=i*TAU/12;line(c,cx+Math.cos(a)*(radius-11),cy+Math.sin(a)*(radius-11),
      cx+Math.cos(a)*(radius-3),cy+Math.sin(a)*(radius-3),alpha(ink,.70),2.6);
 }
 c.save();c.translate(cx,cy-radius*.16);
 if(s.court!=='solstice')printMotif(c,s.court,radius*.74,alpha(ink,quiet ? .17:.28));
 c.fillStyle=alpha(ink,quiet ? .28:.42);c.textAlign='center';c.textBaseline='middle';
 c.font='italic 900 '+Math.round(radius*.30)+'px Arial, sans-serif';c.fillText('LEURA',0,s.court==='solstice'?radius*.16:radius*.61,radius*1.12);
 c.restore();
 for(const o of f.obstacles||[])bumper(c,o);
 c.restore();
 // The printed lip breaks exactly at the real posts. The goal net is painted on the cabinet.
 const lip=night?mix(skin.trim,'#f6f7ee',.36):mix(skin.trim,'#32423e',.68);
 for(const x of [f.left,f.right])line(c,x,f.top,x,f.bottom,lip,3.8);
 for(const [y,isBottom,tint] of [[f.top,false,away],[f.bottom,true,home]]){
   line(c,f.left,y,f.goalLeft,y,lip,3.8);line(c,f.goalRight,y,f.right,y,lip,3.8);
   const dir=isBottom?1:-1,depth=Math.min(31,isBottom?H-y:y);
   const net=c.createLinearGradient(0,y,0,y+dir*depth);
   net.addColorStop(0,'#071418');net.addColorStop(1,alpha('#192122',.80));
   c.fillStyle=net;c.fillRect(f.goalLeft,Math.min(y,y+dir*depth),f.goalRight-f.goalLeft,depth);
   c.save();c.beginPath();c.rect(f.goalLeft,Math.min(y,y+dir*depth),f.goalRight-f.goalLeft,depth);c.clip();
   for(let x=f.goalLeft-depth;x<f.goalRight+depth;x+=16){
     line(c,x,y,x+depth,y+dir*depth,alpha(tint,.40),1.3);
     line(c,x,y,x-depth,y+dir*depth,alpha(tint,.40),1.3);
   }
   c.restore();
   line(c,f.goalLeft+8,y+dir*depth,f.goalRight-8,y+dir*depth,tint,3.2);
   for(const x of [f.goalLeft,f.goalRight]){
     disk(c,x,y,f.post,'#152420');disk(c,x,y,f.post-2,tint);disk(c,x,y,f.post-7,'#f7edda');
   }
 }
}
function neonSurface(c,s){
 const f=s.field,middle=s.H/2,radius=(f.right-f.left)*.185;
 c.fillStyle='#000';c.fillRect(0,0,s.W,s.H);
 c.save();c.beginPath();c.rect(f.left,f.top,f.right-f.left,f.bottom-f.top);c.clip();
 const ink=s.highContrast?'#727272':'#343434';
 line(c,f.left,middle,f.right,middle,ink,8);
 for(const y of [middle,f.top-30,f.bottom+30])disk(c,s.W/2,y,radius,null,ink,7);
 c.restore();
 // The inside of each bright rim coincides with the simulated wall.
 c.save();c.lineCap='round';
 for(const [x,end,y,tint] of [
   [f.left-6,f.goalLeft,f.top-6,'#5aff38'],[f.right+6,f.goalRight,f.top-6,'#ff3538'],
   [f.left-6,f.goalLeft,f.bottom+6,'#438cff'],[f.right+6,f.goalRight,f.bottom+6,'#ffe837']
 ]){
   const sign=y<middle?1:-1,start=x<f.width/2?1:-1;
   for(const [width,tone] of [[34,alpha(tint,.10)],[25,alpha(tint,.30)],[18,tint],[10,'#ffffed']]){
     line(c,x,middle-sign*13,x,y+sign*18,tone,width);
     line(c,x+start*18,y,end-start*4,y,tone,width);
   }
 }
 c.restore();
 for(const o of f.obstacles||[])disk(c,o.x,o.y,o.r,'#131922','#c09aff',6);
}
const neonSprites=new Map();
function neonDisc(c,p,r,tint,puck){
 const limit=96,core=51;
 let cached=neonSprites.get(tint);
 function paint(ctx){
  const halo=ctx.createRadialGradient(limit,limit,core*.65,limit,limit,limit);
  halo.addColorStop(0,tint);halo.addColorStop(.31,alpha(tint,.60));halo.addColorStop(.62,alpha(tint,.16));halo.addColorStop(1,alpha(tint,0));
  disk(ctx,limit,limit,limit,halo);disk(ctx,limit,limit,core,tint);
  disk(ctx,limit,limit,core*.95,'#fffff5');
  if(!puck)disk(ctx,limit,limit,core*.48,tint);
 }
 if(!cached){cached=sprite(2*limit,paint);if(cached)neonSprites.set(tint,cached);}
 const scale=r/core,extent=limit*scale;
 if(cached)c.drawImage(cached,p.x-extent,p.y-extent,extent*2,extent*2);
 else{c.save();c.translate(p.x-extent,p.y-extent);c.scale(scale,scale);paint(c);c.restore();}
}
function drawCourtCornerDetails(c,f,theme,accent,quiet){
 if(quiet)return;
 const u=Math.min(1.08,(f.right-f.left)/900),opacity=.62;
 for(const [x,y,dx,dy] of [[f.left+10,f.top+10,1,1],[f.right-10,f.top+10,-1,1],[f.left+10,f.bottom-10,1,-1],[f.right-10,f.bottom-10,-1,-1]]){
  c.save();c.translate(x,y);c.scale(dx*u,dy*u);
  if(theme.id==='ice-pulse'){
   pathStroke(c,[[8,72],[8,26],[25,8],[72,8]],alpha(accent,opacity),2.2);
   pathStroke(c,[[19,42],[8,31],[-3,42]],alpha(theme.palette.line,.55),1.5);
   line(c,8,31,8,53,alpha(theme.palette.line,.55),1.5);
  }else if(theme.id==='red-strike'){
   pathStroke(c,[[8,70],[8,28],[28,8],[72,8]],alpha(accent,opacity),3);
   line(c,22,54,54,22,alpha(theme.palette.foil,.62),3);
   line(c,34,58,58,34,alpha(accent,.46),2);
  }else if(theme.id==='neon-grid'){
   pathStroke(c,[[8,70],[8,28],[28,8],[70,8]],alpha(accent,opacity),2.5);
   for(let row=0;row<3;row++)for(let col=0;col<3;col++){
    c.fillStyle=alpha(theme.palette.foil,.40);c.fillRect(22+col*10,22+row*10,2.2,2.2);
   }
  }else if(theme.id==='champion'){
   pathStroke(c,[[8,70],[8,28],[28,8],[70,8]],alpha(accent,opacity),2.4);
   pathStroke(c,[[22,48],[39,31],[56,48],[39,65],[22,48]],alpha(theme.palette.foil,.56),1.7);
   disk(c,39,48,3,alpha(accent,.72));
  }else{
   pathStroke(c,[[8,70],[8,28],[28,8],[70,8]],alpha(accent,opacity),2.7);
   pathStroke(c,[[22,57],[38,41],[54,57]],alpha(theme.palette.foil,.60),2);
   line(c,38,41,38,60,alpha(accent,.55),1.7);
  }
  c.restore();
 }
}
function drawPremiumTable(c,s,theme,colors){
 const {W,H,field:f}=s,p=theme.palette,night=s.tableLight!=='day',quiet=!!s.highContrast;
 const accent=mix(p.accent,color(colors.arena,p.accent),.20),foil=p.foil;
 const surfaceTop=night?p.surfaceTop:mix(p.surfaceTop,'#edf3f4',.70);
 const surfaceBottom=night?p.surfaceBottom:mix(p.surfaceBottom,'#d7e3e7',.62);
 const x=f.left,y=f.top,w=f.right-f.left,h=f.bottom-f.top,cx=(f.left+f.right)/2,cy=(f.top+f.bottom)/2;
 const frameX=x-27,frameY=y-29,frameW=w+54,frameH=h+58;
 const outside=c.createLinearGradient(0,0,W,H);
 outside.addColorStop(0,p.floor);outside.addColorStop(1,mix(p.floor,'#000000',.30));
 c.fillStyle=outside;c.fillRect(0,0,W,H);
 const frame=c.createLinearGradient(frameX,frameY,frameX+frameW,frameY+frameH);
 frame.addColorStop(0,mix(p.frame,p.foil,.12));frame.addColorStop(.48,p.frame);frame.addColorStop(1,mix(p.frame,p.rail,.52));
 c.save();c.shadowColor='#00000080';c.shadowBlur=22;c.shadowOffsetY=8;
 rounded(c,frameX,frameY,frameW,frameH,25);c.fillStyle=frame;c.fill();c.restore();
 rounded(c,frameX,frameY,frameW,frameH,25);c.lineWidth=2.4;c.strokeStyle=alpha(p.foil,.38);c.stroke();
 rounded(c,x-15,y-15,w+30,h+30,16);c.fillStyle=p.rail;c.fill();
 rounded(c,x-12,y-12,w+24,h+24,13);c.lineWidth=2;c.strokeStyle=alpha(accent,.48);c.stroke();
 c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
 const surface=c.createLinearGradient(x,y,x+w,y+h);
 surface.addColorStop(0,surfaceTop);surface.addColorStop(.52,mix(surfaceTop,surfaceBottom,.45));surface.addColorStop(1,surfaceBottom);
 c.fillStyle=surface;c.fillRect(x,y,w,h);
 const custom=(s.backdrop ? s.backdrop(c,s) : !!root.LeuraCustomBackground?.paint(c,s))||
   (!s.highContrast&&!!root.LeuraRegalia?.field(c,x,y,w,h,s.style?.arenaId));
 const mark=custom?'#dceeff':p.line;
 const edge=c.createLinearGradient(x,0,x+w,0);
 edge.addColorStop(0,alpha(accent,night?.12:.08));edge.addColorStop(.12,alpha(accent,.018));
 edge.addColorStop(.88,alpha(accent,.018));edge.addColorStop(1,alpha(accent,night?.12:.08));
 c.fillStyle=edge;c.fillRect(x,y,w,h);
 if(!quiet){
  // Material grain stays near the rails; the central play lane remains visually quiet.
  c.strokeStyle=alpha(p.line,night?.065:.11);c.lineWidth=1;
  for(let i=0;i<7;i++){
   const yy=y+h*(.08+i*.025);
   line(c,x+10,yy,x+w*.10,yy,alpha(p.line,.14),1);
   line(c,x+w*.90,yy,x+w-10,yy,alpha(p.line,.14),1);
   line(c,x+10,y+h-yy+y,x+w*.10,y+h-yy+y,alpha(p.line,.14),1);
   line(c,x+w*.90,y+h-yy+y,x+w-10,y+h-yy+y,alpha(p.line,.14),1);
  }
 }
 paintEnd(c,f,f.top,false,REMOTE);paintEnd(c,f,f.bottom,true,HOME);
 line(c,x,cy,cx-(w*.145),cy,alpha(mark,custom?.84:quiet?.78:.48),2.6);
 line(c,cx+(w*.145),cy,f.right,cy,alpha(mark,custom?.84:quiet?.78:.48),2.6);
 disk(c,cx,cy,w*.145,null,alpha(custom?mark:accent,custom?.84:quiet?.78:.60),2.8);
 disk(c,cx,cy,w*.145-9,null,alpha(mark,.30),1.4);
 disk(c,cx,cy,3.5,accent);
 if(!custom)drawCourtCornerDetails(c,f,theme,accent,quiet);
 for(const o of f.obstacles||[])bumper(c,o);
 c.restore();
 // The rail path follows the exact collision boundary and leaves both goal mouths open.
 railPath(c,f);c.lineJoin='round';c.lineWidth=23;c.strokeStyle='#07101b';c.stroke();
 railPath(c,f);c.lineWidth=12;c.strokeStyle=p.rail;c.stroke();
 railPath(c,f);c.lineWidth=4.5;c.strokeStyle=p.frame;c.stroke();
 railPath(c,f);c.lineWidth=1.6;c.strokeStyle=alpha(p.foil,.58);c.stroke();
 for(const xx of [x,f.right]){
  const sign=xx===x?1:-1;
  line(c,xx-sign*4,y+14,xx-sign*4,f.bottom-14,alpha(accent,.48),1.6);
  for(const yy of [y+18,f.bottom-18]){
   disk(c,xx+sign*13,yy,4,p.floor,alpha(p.foil,.65),1.2);
   disk(c,xx+sign*13,yy,1.4,p.foil);
  }
 }
 goal(c,{...f,height:H},f.top,false,REMOTE);
 goal(c,{...f,height:H},f.bottom,true,HOME);
}
function customArena(s){return Boolean(s.style?.arenaId&&s.style.arenaId!=='arena-graphite'||root.LeuraCustomBackground?.key(s));}
function customPuck(s){return Boolean(s.puckId&&s.puckId!==root.LeuraPucks?.starter&&root.LeuraPucks?.find(s.puckId));}
function customPaddle(s,p){const id=s.players?.[p?.slot]?.paddle||(p?.own?s.style?.paddleId:null);return Boolean(s.players?.[p?.slot]?.flair?.armor||p?.own&&s.style?.flair?.armor||id&&id!=='paddle-ion'||s.players?.[p?.slot]?.design||s.players?.[p?.slot]?.crest||s.players?.[p?.slot]?.edge||p?.own&&(s.style?.design||s.style?.crest||s.style?.edge));}
function metalRails(c,s){
 if(!c.fillText||s.highContrast||s.court==='neon'||s.style?.arenaId&&s.style.arenaId!=='arena-graphite')return;
 const f=s.field,w=s.W,h=s.H;
 c.save();
 const ice=c.createLinearGradient(0,f.top,0,f.bottom);
 ice.addColorStop(0,'#ff49751c');ice.addColorStop(.45,'#0e224400');ice.addColorStop(1,'#04daff18');
 c.fillStyle=ice;c.fillRect(f.left,f.top,f.right-f.left,f.bottom-f.top);
 c.textAlign='center';c.font='italic 900 68px sans-serif';c.fillStyle='#bcdeff1d';c.fillText('LEURA',w/2,h/2+23);
 for(const side of [-1,1]){
  const x=side<0?f.left:f.right;
  const g=c.createLinearGradient(x,0,x+side*22,0);
  ['#91b6d2','#395d7e','#06142e','#3d5a77','#0b1831'].forEach((col,i)=>g.addColorStop(i/4,col));
  c.fillStyle=g;c.fillRect(x,f.top,22*side,f.bottom-f.top);
  for(const away of [false,true]){
   const y=away?f.top:f.bottom,tint=away?'#ff6480':'#59eaff',sign=away?1:-1;
   c.shadowColor=tint;c.shadowBlur=10;
   line(c,x+side*5,y+sign*45,x+side*5,y+sign*420,tint,5);
   const post=side<0?f.goalLeft:f.goalRight;
   line(c,x,y,post,y,tint,6);
   line(c,post,y,post+side*57,y,'#ffffff',3);
   c.shadowBlur=0;
   for(let j=0;j<12;j++)line(c,x+5*side,y+sign*(490+j*19),x+13*side,y+sign*(502+j*19),alpha(tint,.65-j*.04),5);
  }
 }
 c.restore();
}
function tableSurface(c,s,colors) {
 if(s.court==='neon'&&!customArena(s)){neonSurface(c,s);return;}
 const theme=root.LeuraGlassMotion?.select(s.style?.arenaId)||root.LeuraGlassMotion?.select('arena-graphite');
 if(theme)drawPremiumTable(c,s,theme,colors);
 else (s.tableLight==='night'?drawSurface:daylightSurface)(c,s,colors);
 metalRails(c,s);
}


let faceAtlas;
function atlasForPucks(){
 if(faceAtlas)return faceAtlas.complete && faceAtlas.naturalWidth ? faceAtlas : null;
 const src=root.document?.getElementById('courtArt')?.content.querySelector('[data-puck-sheet]')?.getAttribute('src');
 if(!src||!root.Image)return null;
 faceAtlas=new root.Image();faceAtlas.decoding='async';faceAtlas.src=src;
 return null;
}
// Mint each trophy on the existing cached puck surface. Its outer radius
// and the layer used by the player's finish and stickers stay unchanged.
const insignia=[
 'M0 -23 L6 -6 22 0 6 6 0 22 -6 6 -22 0 -6 -6Z M0 -10 L-8 0 0 10 8 0Z',
 'M-22 -13L-5 -9 16 -17 10 -7 22 -11 8 3 12 4 -8 19 -3 7 -14 10 -6 1 -15 -3Z',
 'M-21 -7 L-11 -18 11 -18 21 -7 0 19Z M-13 -6L0 11 13 -6 6 -12 -6 -12Z',
 'M-21 -12L-9 -4 0 -19 9 -4 21 -12 15 10 -15 10Z M-14 14H14V18H-14Z M0 -7L-4 0 0 5 4 0Z',
 'M0 22L-7 9 -18 3 -22 -12 -11 -4 0 3 -7 -12 0 -20 11 -12 6 -11 4 1 16 -9 22 -13 17 2 7 9Z',
 'M9 -19A20 20 0 1 0 19 6A17 17 0 0 1 9 -19Z M10 -14L13 -7 20 -4 13 -1 10 6 7 -1 0 -4 7 -7Z',
 'M0 -22L19 -11 19 11 0 22 -19 11 -19 -11Z M0 -14L-12 -7 -12 7 0 14 12 7 12 -7Z M0 -9L8 4 0 9 -8 4Z',
 'M-22 -17L-4 -5 0 -19 4 -5 22 -17 14 0 10 4 13 10 0 21 -13 10 -10 4 -14 0Z M-13 -6L-5 5 -2 1Z M13 -6L2 1 5 5Z',
 'M-20 -17L-8 -13 0 -20 8 -13 20 -17 15 -7 21 -3 17 10 11 7 0 22 -11 7 -17 10 -21 -3 -15 -7Z M-13 -6L-6 4 -2 0Z M13 -6L2 0 6 4Z M-5 6L0 11 5 6Z',
 'M-23 -17L-6 -9 0 -22 6 -9 23 -17 18 -6 8 0 19 -3 15 4 6 8 0 22 -6 8 -15 4 -19 -3 -8 0 -18 -6Z M0 -9L-3 -1 0 10 3 -1Z',
 'M0 0C-31 -43 -31 43 0 0S31 43 0 0'
];
function mint(c,face){
 const hue=face.color,n=face.series,rich=n>6,metal=rich?'#ffd67d':'#fff4ea';
 c.save();c.translate(64,60);
 const frame=c.createLinearGradient(-18,-31,17,31);
 ['#fff',hue,'#17142c',metal,'#fff',hue,metal].forEach((col,i)=>frame.addColorStop(i/6,col));
 const enamel=c.createRadialGradient(-5,-16,0,0,0,31);
 enamel.addColorStop(0,mix(hue,'#ffffff',.25));enamel.addColorStop(.28,mix('#121325',hue,.49));enamel.addColorStop(.71,'#0e0b21');enamel.addColorStop(1,mix('#100e21',hue,.66));
 disk(c,0,0,33,frame);disk(c,0,0,30.5,'#0a0c1a');disk(c,0,0,28.5,enamel,frame,1.3);
 for(let i=0;i<24;i++){
  c.rotate(TAU/24);c.beginPath();c.moveTo(0,-28);c.lineTo(3.6,-27.5);c.lineTo(0,-19-n%3);c.lineTo(-3.6,-27.5);c.closePath();
  c.fillStyle=n===11?'hsla('+i*15+',96%,66%,.77)':alpha(i%2?metal:hue,i%2?.13:.3);c.fill();
  if(i%3===0)disk(c,0,-29,rich?1.4:1,metal);
 }
 disk(c,0,0,24,null,alpha(metal,.47),.55);
 c.shadowBlur=6;c.shadowColor=hue;c.lineJoin=c.lineCap='round';
 const crest=new Path2D(insignia[n-1]);
 const foil=c.createLinearGradient(0,-20,4,19);
 [metal,'#fff',mix(hue,metal,.6),hue,metal].forEach((col,i)=>foil.addColorStop(i/4,col));
 if(n===11){
  c.lineWidth=7;c.strokeStyle='#170624';c.stroke(crest);
  c.lineWidth=5;c.strokeStyle=foil;c.stroke(crest);
 }else{
  c.lineWidth=2.3;c.strokeStyle='#100c24';c.stroke(crest);c.fillStyle=foil;c.fill(crest,'evenodd');
  c.shadowBlur=0;c.lineWidth=.6;c.strokeStyle=metal;c.stroke(crest);
 }
 if(rich){
  for(const [x,y] of [[-18,-16],[18,16],[13,-23]]){
   c.fillStyle='#fff';c.beginPath();c.moveTo(x,y-4);c.lineTo(x+.7,y-.6);c.lineTo(x+4,y);c.lineTo(x+.7,y+.6);c.lineTo(x,y+4);c.lineTo(x-.7,y+.6);c.lineTo(x-4,y);c.lineTo(x-.7,y-.6);c.fill();
  }
 }
 c.restore();
}
function ribbon(c,points,last,trail){
 c.save();c.lineJoin='round';c.lineCap='round';
 const gold=trail.series>6?'#ffe9a8':'#fff';
 for(const side of [-1,0,1]){
  c.beginPath();points.forEach((p,i)=>{
    const pct=(i+1)/points.length;
    const spread=side*(8+9*Math.sin(pct*(2+trail.series%4)))*pct;
    c.lineTo(p.x+spread,p.y+spread);
  });
  c.lineTo(last.x,last.y);c.lineWidth=side?3:6;c.strokeStyle=alpha(side<0?gold:trail.color,.8);c.stroke();
 }
 for(let i=1;i<points.length;i+=3){
   const p=points[i],r=3+i*.55;
   c.save();c.translate(p.x+Math.sin(i*3)*23,p.y+Math.cos(i*3)*23);c.rotate(i);
   c.beginPath();for(let j=0;j<8;j++){const a=j*Math.PI/4,b=j%2?r*.28:r;c.lineTo(Math.cos(a)*b,Math.sin(a)*b)}c.closePath();
   c.fillStyle=gold;c.fill();c.restore();
 }
 c.restore();
}
function paintPuck(c,night,atlas,face,stickers,finish){
 drawPuckMaterial(c,night);
 if(face?.leagueOnly)mint(c,face);
 else if(atlas&&face){
  const cell=atlas.naturalWidth/4;
  c.save();c.beginPath();c.arc(64,60,35.5,0,TAU);c.clip();
  c.drawImage(atlas,(face.face%4)*cell,Math.floor(face.face/4)*cell,cell,cell,26,22,76,76);c.restore();
 }
 if(finish)root.LeuraPuckArt?.coat(c,finish,64,60,67);
 if(stickers?.length)root.LeuraPuckArt?.paint(c,stickers,64,60,67);
 // Keep the outside of the identifying rim exactly on the collision circle.
 disk(c,64,60,34,null,night?'#f4fcff':'#091622',4);
}
function buildCache(c,s,state,colors){
 const night=s.tableLight==='night';
 const rotated=Number(s.rotation||0)%180!==0;
 const displayWidth=(rotated?c.canvas?.height:c.canvas?.width)||s.W;
 const width=Math.max(240,Math.min(s.reduced?650:1000,displayWidth)),height=Math.round(width*s.H/s.W);
 const glass=root.LeuraGlassMotion?.select(s.style?.arenaId);
 const f=s.field,key=[glass?.id,width,height,s.W,s.H,colors.arena,s.style?.arenaId,f.id,f.left,f.right,f.top,f.bottom,f.goalLeft,f.goalRight,f.post,night,s.court,s.highContrast,root.LeuraCustomBackground?.key(s)||''].join('|');
 if(state.surfaceKey!==key){
  state.surfaceKey=key;state.surface=layer(width,height);state.surfaceBuilds++;
  const ctx=state.surface?.getContext('2d');if(ctx){ctx.scale(width/s.W,height/s.H);tableSurface(ctx,s,colors);}else state.surface=null;
 }
 if(!state.localSprite||state.localKey!==colors.paddle){state.localKey=colors.paddle;state.localSprite=sprite(192,ctx=>drawMalletMaterial(ctx,colors.paddle,HOME));state.spriteBuilds++;}
 if(!state.remoteSprite){state.remoteSprite=sprite(192,ctx=>drawMalletMaterial(ctx,REMOTE,REMOTE));state.spriteBuilds++;}
 const face=root.LeuraPucks?.find(s.puckId||root.LeuraPucks.starter), atlas=atlasForPucks();
 if(state.decals!==s.stickers){
  state.decals=s.stickers;state.decalKey=s.stickers?.length?JSON.stringify(s.stickers):'';
 }
 const puckKey=[night,face?.id,!!atlas,state.decalKey,s.finish?.join("")].join('|');
 if(!state.puckSprite||state.puckKey!==puckKey){
  state.puckKey=puckKey;state.puckFace=atlas?face?.id:null;
  state.puckSprite=sprite(128,ctx=>paintPuck(ctx,night,atlas,face,s.stickers,s.finish));state.spriteBuilds++;
 }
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
   if(intensity>.07)state.impacts.push({x:s.impact.x,y:s.impact.y,born:now,intensity,kind:s.contact,wall:Math.abs(s.impact.x-s.field.left)<2||Math.abs(s.impact.x-s.field.right)<2?1:Math.abs(s.impact.y-s.field.top)<2||Math.abs(s.impact.y-s.field.bottom)<2?2:0,angle:Math.atan2(dy,dx),direction:Math.atan2(p.vy??dy,p.vx??dx),seed:seq});
  }
  state.lastImpact=seq;
 }
 while(state.impacts.length && (now-state.impacts[0].born>=220 || state.impacts.length>MAX_IMPACTS)) state.impacts.shift();
 state.last={x:p.x,y:p.y,now};
}
function drawTrail(c,state,s,colors,now){
 if(state.points.length<2)return;
 const points=state.points;
 // Temporarily append the interpolated head so both edges share one point buffer.
 points.push(s.puck);
 c.save();c.beginPath();
 for(let side=0;side<2;side++){
  for(let j=0;j<points.length;j++){
   const i=side?points.length-j-1:j;
   const point=points[i],before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+1)];
   const dx=after.x-before.x,dy=after.y-before.y,length=Math.hypot(dx,dy)||1;
   const age=i===points.length-1?1:clamp(1-(now-point.t)/TRAIL_MS,0,1);
   const width=(2+age*(7+Math.min(16,Math.hypot(s.puck.vx||0,s.puck.vy||0)/130)))*age*(side?-1:1);
   const x=point.x-dy/length*width,y=point.y+dx/length*width;
   if(side===0&&j===0)c.moveTo(x,y);else c.lineTo(x,y);
  }
 }
 c.closePath();
 const first=points[0],last=points.pop();
 const gradient=c.createLinearGradient(first.x,first.y,last.x+.01,last.y+.01);
 gradient.addColorStop(0,alpha(colors.trail,0));gradient.addColorStop(.55,alpha(colors.trail,.20));gradient.addColorStop(1,alpha(colors.trail,.42));
 c.fillStyle=gradient;c.fill();
 const power=clamp((Math.hypot(last.vx,last.vy)-1550)/850,0,1);
 if(power>0&&points.length>=3){
  c.beginPath();c.moveTo(last.x,last.y);
  for(let i=points.length-1;i>=Math.max(0,points.length-7);i--)c.lineTo(points[i].x,points[i].y);
  c.lineCap=c.lineJoin='round';
  c.strokeStyle=alpha(colors.trail,.34*power);c.lineWidth=17;c.stroke();
  c.strokeStyle='rgba(231,255,255,'+(.82*power)+')';c.lineWidth=4;c.stroke();
 }
 c.restore();
 if(s.style?.trailId?.startsWith('trail-league-')){
  const trail=root.LeuraPucks.trails.find(t=>t.id===s.style.trailId);
  if(trail)ribbon(c,points,last,trail);
 }
 if(root.LeuraRegalia?.byId.has(s.style?.trailId)){
  for(let i=0;i<points.length;i+=3){
   const p=points[i];root.LeuraRegalia.trail(c,s.style.trailId,p.x+Math.sin(i*3)*16,p.y+Math.cos(i*3)*16,5+i,now);
  }
 }
}
function drawImpacts(c,state,colors,now){
 if(!state.impacts.length)return;
 c.save();c.lineCap='round';
 for(const event of state.impacts){
  const t=clamp((now-event.born)/220,0,1),fade=(1-t)*(1-t),strength=.5+event.intensity*.5;
  const tint=event.kind==='post'?'#ffcd72':event.kind==='save'?'#48ffbf':event.kind==='bumper'?'#e4a6ff':mix(colors.trail,'#b3f8ff',.53);
  if(event.wall){
   const d=(35+event.intensity*210)*t,x=event.wall===2?d:0,y=event.wall===1?d:0;
   line(c,event.x-x,event.y-y,event.x+x,event.y+y,alpha(tint,fade),10);
  }else if(event.kind==='save'){
   disk(c,event.x,event.y,38+115*t,null,alpha(tint,fade),6);
   disk(c,event.x,event.y,42+72*t,null,alpha('#ffffff',fade*.6),2);
   // A curved parry, normal to the incoming shot, clears in 220 ms.
   for(const sign of [-1,1]){
    c.beginPath();
    c.arc(event.x,event.y,62+134*t,event.angle+sign*.99-.43,event.angle+sign*.99+.43);
    c.strokeStyle=alpha('#99ffe1',fade);c.lineWidth=8*(1-t)+1;c.stroke();
   }
  }else if(event.kind==='post'||event.kind==='bumper'){
   disk(c,event.x,event.y,22+75*t,null,alpha(tint,fade),4);
  }else if(event.kind==='paddle'&&event.intensity>=.55){
   // Pair of short tapered streaks along the outgoing shot. The middle stays clear.
   c.save();c.translate(event.x,event.y);c.rotate(event.direction);
   const length=(70+event.intensity*125)*(1-t),start=40+135*t;
   for(const side of [-1,1]){
    c.beginPath();c.moveTo(start,side*46);
    c.lineTo(start+length,side*(49+15*t));c.lineTo(start+21,side*56);
    c.closePath();c.fillStyle=alpha(tint,.88*fade);c.fill();
    line(c,start+14,side*66,start+length*.73,side*73,alpha('#ffffff',fade*.8),2.6);
   }
   c.restore();
  }
  // Keep the contact point legible without camera shake.
  c.beginPath();c.arc(event.x,event.y,4+27*t,event.angle-Math.PI*.62,event.angle+Math.PI*.62);
  c.strokeStyle=alpha(tint,fade*.28*strength);c.lineWidth=1.8*(1-t)+.4;c.stroke();
  if(event.intensity<.22)continue;
  const flakes=event.intensity>.62||event.kind==="post"?9:3;
  for(let i=0;i<flakes;i++){
   const spread=(i-(flakes-1)/2)*.48+((event.seed*13%7)-3)*.035,angle=event.angle+spread;
   const distance=(7+(21+event.intensity*64+(i%3)*10)*t),length=(3+event.intensity*8)*(1-t);
   const dx=Math.cos(angle),dy=Math.sin(angle),x=event.x+dx*distance,y=event.y+dy*distance;
   line(c,x,y,x+dx*length,y+dy*length,alpha(tint,fade*.93*strength),3.7);
  }
 }
 c.restore();
}
function drawMallet(c,position,spriteImage,tint,teamColor){
 const scale=root.LeuraPhysics.constants.malletRadius/74;
 c.save();c.translate(position.x,position.y);c.scale(scale,scale);
 if(spriteImage)c.drawImage(spriteImage,-96,-90,192,192);
 else{c.translate(-96,-90);drawMalletMaterial(c,tint,teamColor);}
 c.restore();
}
// The same selected face is stamped on each grip and in its replay.
// Leave a wide team-coloured rim so the two sides stay easy to tell apart.
function tableBadge(c,p,badge,top){
 const r=root.LeuraPhysics.constants.malletRadius*.55;
 c.save();c.translate(p.x,p.y-4);
 if(top)c.rotate(Math.PI);
 disk(c,0,0,r+2,'#0c1932','#ffffffaa',2);
 c.drawImage(badge,-r,-r,r*2,r*2);
 c.restore();
}
function ornament(c,s,p,id,tint,team,now){
 const card=s.players?.[p.slot], style=p.own?s.style:null;
 const crest=card?.crest||style?.crest,edge=card?.edge||style?.edge;
 const design=card?.design||style?.design;
 const armor=card?.flair?.armor||style?.flair?.armor;
 if(!armor&&!design&&!crest&&!edge&&!root.LeuraRegalia?.byId.has(id))return;
 root.LeuraRegalia?.draw(c,{paddle:id,crest,edge,design,color:tint},p.x,p.y,root.LeuraPhysics.constants.malletRadius,s.reduced||s.paused?0:now,team);
 if(armor)root.LeuraArmor.draw(c,armor,p.x,p.y,root.LeuraPhysics.constants.malletRadius,
  s.reduced||s.paused||s.stillScene?0:now,team,!!(s.tablePlayers||crest||design));
}
function drawTeamLabel(c,paddle,s){
 c.save();
 c.translate(paddle.x,paddle.y);
 c.rotate(-(s.rotation||0)*Math.PI/180);
 // A short label inside the grip remains visible even at the rail.
 if(paddle.own){
  c.strokeStyle='#ddfbff';c.lineWidth=5;
  for(const angle of [-Math.PI*.5,Math.PI*.5]){c.beginPath();c.arc(0,0,66,angle-.34,angle+.34);c.stroke();}
 }
 if(s.players?.[paddle.slot]?.design||s.players?.[paddle.slot]?.crest||paddle.own&&(s.style?.design||s.style?.crest))c.translate(0,51);
 const radius=paddle.own?29:34;
 rounded(c,-radius,-14,radius*2,28,9);
 c.fillStyle='#0b1e2e';c.fill();
 c.textAlign='center';c.textBaseline='middle';
 c.font=paddle.own?'bold 20px Arial':'bold 18px Arial';
 c.fillStyle=paddle.own?'#f3fbff':HOME;
 c.fillText(paddle.own?'ТЫ':'02',0,1);
 c.restore();
}
// Short practice guide, ending at the first possible paddle contact. Only
// classic solo boards use this overlay. Screen rotation is already applied.
function practiceGuide(c,s){
 const {x,y,vx,vy}=s.puck,speed=Math.hypot(vx,vy);
 if(speed<95)return;
 const {puckRadius:r,malletRadius:m}=root.LeuraPhysics.constants,f=s.field;
 let px=x,py=y,dx=vx/speed,dy=vy/speed;
 const length=Math.min(490,speed*.38),reach=(r+m)**2;
 c.save();c.fillStyle='#beffff';
 for(let i=r+14;i<length;i+=28){
  const step=i===r+14?i:28;
  px+=dx*step;py+=dy*step;
  if(px<f.left+r){px=2*(f.left+r)-px;dx=-dx}
  else if(px>f.right-r){px=2*(f.right-r)-px;dx=-dx}
  if(py<=f.top+r||py>=f.bottom-r||[s.local,s.remote].some(p=>(px-p.x)**2+(py-p.y)**2<=reach))break;
  c.globalAlpha=.88*(1-i/length)+.08;c.beginPath();c.arc(px,py,6,0,TAU);c.fill();
 }
 c.restore();
}
function shotTarget(c,s){
 const {x,y}=s.drill.target;
 c.save();c.translate(x,y);
 c.fillStyle='#f95d5740';c.strokeStyle='#ff9479';c.lineWidth=6;
 c.beginPath();c.arc(0,0,64,0,TAU);c.fill();c.stroke();
 c.fillStyle='#ff704ddd';c.strokeStyle='#fff5cf';c.lineWidth=4;
 c.beginPath();c.arc(0,0,38,0,TAU);c.fill();c.stroke();
 c.fillStyle='white';c.beginPath();c.arc(0,0,14,0,TAU);c.fill();
 for(let i=0;i<4;i++){c.rotate(TAU/4);c.fillRect(-3,50,6,34)}
 c.restore();
}
// Catalogue, dressing room and court use the very same material, face, trail and
// field painters. These static previews never enter a match's frame/state cache.
function previewMallet(c,gear,x,y,r,time=0){
 const tint=color(gear.color,HOME);
 c.save();c.translate(x,y);c.scale(r/74,r/74);c.translate(-96,-90);
 drawMalletMaterial(c,tint,HOME);c.restore();
 root.LeuraRegalia?.draw(c,{...gear,color:tint},x,y,r,time,HOME);
 if(gear.flair?.armor)root.LeuraArmor.draw(c,gear.flair.armor,x,y,r,time,HOME,!!(gear.crest||gear.design));
}
function previewPuck(c,id,x,y,r,gear,night){
 const atlas=atlasForPucks(),face=root.LeuraPucks.find(id)||root.LeuraPucks.find(root.LeuraPucks.starter);
 if(!atlas)return false;
 c.save();c.translate(x,y);c.scale(r/36,r/36);c.translate(-64,-60);
 paintPuck(c,night,atlas,face,gear.stickers,gear.finish);
 c.restore();return true;
}
function previewTrail(c,gear,x,y,width){
 c.save();c.translate(x,y);c.scale(width/235,width/235);
 const points=Array.from({length:11},(_,i)=>({x:(i-11)*21,y:(11-i)*13+26*Math.sin(i*.27),t:i*10}));
 const puck={x:0,y:0,vx:1990,vy:-1250};
 drawTrail(c,{points},{puck,style:{trailId:gear.trail}},{trail:color(gear.trailColor,'#90a1b5')},110);
 c.restore();
}
function preview(canvas,type,gear,fullFace=false){
 const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 const prefs=root.LeuraPreferences?.get?.()||{};
 const night=prefs.tableLight==='night'||prefs.tableLight==='theme'&&root.document.documentElement.dataset.theme==='black';
 c.clearRect(0,0,w,h);c.save();
 let ready=true;
 if(type==='puck'){
   if(fullFace){c.beginPath();c.arc(w/2,h/2,w/2,0,TAU);c.clip()}
   ready=previewPuck(c,gear.puck,w/2,h/2,w*(fullFace ? .5 : .426),gear,night);
 }else if(type==='trail'){
   previewTrail(c,gear,w*.8,w*.29,w*.65);
   const mate=gear.trail?.startsWith('trail-league-')?gear.trail.replace('trail-','puck-'):root.LeuraPucks.starter;
   ready=previewPuck(c,mate,w*.8,w*.29,w*.116,{},night);
 }else if(type==='arena'||type==='court'){
   const f=root.LeuraModes.geometry();
   // An arena's product photo always shows the field without a personal photo.
   const s={W:f.width,H:f.height,field:f,tableLight:night?'night':'day',style:{arenaId:gear.arena},
     highContrast:!!gear.highContrast,backdrop:gear.backdrop||(()=>false)};
   c.scale(w/f.width,h/f.height);
   tableSurface(c,s,{arena:gear.arenaColor});
   if(type==='court'){
     previewMallet(c,gear,418,1390,root.LeuraPhysics.constants.malletRadius);
     if(!gear.hideTrail)previewTrail(c,gear,644,1090,226);
     ready=previewPuck(c,gear.puck,644,1090,root.LeuraPhysics.constants.puckRadius,gear,night);
   }
 }else previewMallet(c,gear,w/2,h/2,w*(gear.crest?.endsWith('-3')?.39:.43));
 c.restore();
 return ready;
}
root.DaksiArenaRenderer={
 preview,previewMallet,
 onFaceReady(fn){if(atlasForPucks())fn();else faceAtlas?.addEventListener('load',fn,{once:true})},
 version:'0.55.0',
 draw(c,s){
  if(!c||!s?.puck||!s.local||!s.remote)return;
  const colors={paddle:color(s.style?.paddle,HOME),arena:color(s.style?.arena,'#182b3b'),trail:color(s.style?.trail,'#bdd8cb')};
  const state=getState(c),now=Number.isFinite(s.now)?s.now:(root.performance?.now?.()||Date.now());
  if(s.finish?.[2])colors.trail=root.LeuraShow?.tails[s.finish[2]]||colors.trail;
  buildCache(c,s,state,colors);updateEffects(state,s,now);state.frames++;
  state.equipment={arena:s.style?.arenaId||null,paddle:s.style?.paddleId||null,trail:s.style?.trailId||null,surround:s.style?.surroundId||null,puck:s.puckId||null,neon:s.court==='neon',customSurface:customArena(s)};
  c.save();c.globalAlpha=1;c.globalCompositeOperation='source-over';
  if(root.LeuraCourts?.finish(s.court))c.clearRect(0,0,s.W,s.H);
  if(state.surface)c.drawImage(state.surface,0,0,s.W,s.H);else {tableSurface(c,s,colors);}
  c.save();c.beginPath();c.rect(s.field.left,s.field.top,s.field.right-s.field.left,s.field.bottom-s.field.top);c.clip();
  if(!s.tablePlayers)root.LeuraShow?.field(c,s,now);
  if(!s.reduced&&(s.court!=='neon'||(s.style?.trailId&&s.style.trailId!=='trail-clean')))drawTrail(c,state,s,colors,now);
  if(!s.reduced&&!s.stillScene)drawImpacts(c,state,colors,now);
  c.restore();
  if(s.practiceGuide&&s.phase==='playing')practiceGuide(c,s);
  if(s.drill?.kind==='sniper')shotTarget(c,s);
  else if(s.drill?.target){disk(c,s.drill.target.x,s.drill.target.y,64,null,HOME,5);disk(c,s.drill.target.x,s.drill.target.y,20,null,'#ffffff',3);}
  if(s.paddles?.length && (s.players||s.paddles.length>2||s.court==='neon')){
   state.mallets ||= new Map();
   const roster=root.LeuraOnline?.getCatalog()?.items;
   for(const paddle of s.paddles){
    const team=paddle.ally?HOME:REMOTE, id=s.players?.[paddle.slot]?.paddle||(paddle.own?s.style?.paddleId:null);
    if(s.court==='neon'&&!customPaddle(s,paddle)){neonDisc(c,paddle,root.LeuraPhysics.constants.malletRadius,paddle.ally?'#ff1523':'#54ff00',false);if(paddle.ally&&s.paddles.length>2)drawTeamLabel(c,paddle,s);continue;}
    const selected=id&&id!=='paddle-ion'?roster?.find(item=>item.id===id):null;
    const tint=selected?color(selected.color,team):paddle.ally?colors.paddle:REMOTE;
    const key=[id,team,tint].join('|');
    if(!state.mallets.has(key)){
      const material=tint===REMOTE&&team===REMOTE?state.remoteSprite:tint===colors.paddle&&team===HOME?state.localSprite:sprite(192,ctx=>drawMalletMaterial(ctx,tint,team));
      state.mallets.set(key,{tint,material});
    }
    const mallet=state.mallets.get(key);drawMallet(c,paddle,mallet.material,mallet.tint,team);ornament(c,s,paddle,id,tint,team,now);
    if(paddle.ally&&s.paddles.length>2)drawTeamLabel(c,paddle,s);
   }
  }
  else if(s.court==='neon'){
    const radius=root.LeuraPhysics.constants.malletRadius;
    neonDisc(c,s.remote,radius,'#54ff00',false);
    if(customPaddle(s,{own:true}))drawMallet(c,s.local,state.localSprite,colors.paddle,HOME);else neonDisc(c,s.local,radius,'#ff1523',false);
  }else {drawMallet(c,s.remote,state.remoteSprite,REMOTE,REMOTE);drawMallet(c,s.local,state.localSprite,colors.paddle,HOME);}
  if(!(s.paddles?.length && (s.players||s.paddles.length>2||s.court==='neon'))&&s.style){
    ornament(c,s,{x:s.local.x,y:s.local.y,own:true},s.style.paddleId,colors.paddle,HOME,now);
  }
  if(s.tablePlayers){
   if(!s.players)for(const [side,p,team] of [['blue',s.local,HOME],['red',s.remote,REMOTE]]){
    const armor=s.tablePlayers[side]?.flair?.armor;
    if(armor)root.LeuraArmor.draw(c,armor,p.x,p.y,root.LeuraPhysics.constants.malletRadius,s.reduced||s.stillScene?0:now,team,true);
   }
   tableBadge(c,s.local,s.tablePlayers.blue.badge,false);
   tableBadge(c,s.remote,s.tablePlayers.red.badge,true);
  }
  if((s.arcade||s.court==='neon') && s.phase==='countdown'){c.restore();return;}
  if(s.court==='neon'&&!customPuck(s)&&!s.stickers?.length&&!s.finish?.some(Boolean)){neonDisc(c,s.puck,root.LeuraPhysics.constants.puckRadius,'#ffda08',true);c.restore();return;}
  const puckScale=root.LeuraPhysics.constants.puckRadius/36;
  if(state.puckSprite)c.drawImage(state.puckSprite,s.puck.x-64*puckScale,s.puck.y-60*puckScale,128*puckScale,128*puckScale);
  else{c.save();c.translate(s.puck.x-64*puckScale,s.puck.y-60*puckScale);c.scale(puckScale,puckScale);drawPuckMaterial(c,s.tableLight==='night');c.restore();}
  c.restore();
 },
 reset(c){states.delete(c);},
 inspect(c){const s=states.get(c);return s?{frames:s.frames,puckFace:s.puckFace,trailSamples:s.points.length,activeImpacts:s.impacts.length,lastImpactSeq:s.lastImpact,surfaceBuilds:s.surfaceBuilds,spriteBuilds:s.spriteBuilds,surfacePixels:s.surface?s.surface.width*s.surface.height:0,equipment:s.equipment}:null;}
};
})(typeof window!=='undefined'?window:globalThis);
