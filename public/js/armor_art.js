/* Static facets are shared by all players. Only the small highlights move. */
(()=>{
 'use strict';
 const F=window.LeuraFlair,tau=2*Math.PI,cache=new Map(),localKey='leura.armory.1';
 let guest={};
 try{guest=F.validate(null,JSON.parse(localStorage.getItem(localKey)))||{}}catch{}
 function equipped(){
  const u=window.LeuraOnline?.getProfile();
  return u?u.equipped.flair||{}:guest;
 }
 function local(gear){
  const checked=F.validate(null,gear);
  if(!checked)throw Error('Открой игру через Telegram для доступа к лигам.');
  localStorage.setItem(localKey,JSON.stringify(checked));guest=checked;
 }
 const glyphs={
  volt:'<path fill="#00b7ff" d="M36 3L9 34L25 36L18 61L55 24L37 24L48 4Z"/><path fill="#edff66" d="M34 7L14 31L30 32L24 53L49 27L33 28L43 7Z"/><path fill="none" stroke="#f8ffff" stroke-width="3" d="M12 11L17 16M49 45L52 51M55 13L60 9"/>',
  fox:'<path fill="#ff5932" d="M5 6L23 14Q32 11 41 14L59 6L55 29L61 38L45 52L32 58L19 52L3 38L9 29Z"/><path stroke="none" fill="#ffbb6e" d="M10 11L21 17L12 23ZM54 11L43 17L52 23Z"/><path stroke="none" fill="#fff2cc" d="M7 38Q18 38 24 44L32 31L40 44Q46 38 57 38Q47 51 32 56Q17 52 7 38"/><path fill="none" stroke-width="4" d="M14 34Q20 25 25 33M39 33L49 30M27 48Q32 52 37 48"/><path fill="#221321" d="M29 42L35 42L32 45Z"/>',
  sun:'<path fill="#ff9d17" d="M4 14L20 25L32 5L44 25L60 14L51 49Q31 58 13 49Z"/><path fill="#ffea55" d="M5 14L19 32L32 9L45 32L59 14L53 41Q32 48 11 41Z"/><path fill="#fffbea" d="M32 21L39 32L32 40L25 32Z"/><g fill="#fdf3ad"><circle cx="32" cy="6" r="4"/><circle cx="5" cy="13" r="4"/><circle cx="59" cy="13" r="4"/></g><path stroke="#fff" d="M13 27L16 36M42 49L46 48"/>',
  void:'<path fill="#8935f5" d="M6 4Q14 15 24 14Q32 12 40 14Q50 15 58 4Q61 19 55 26C69 64 -5 72 9 26Q3 19 6 4Z"/><path stroke="none" fill="#ee90ff" d="M9 11L21 17L13 22ZM55 11L43 17L51 22Z"/><path fill="#fff" d="M13 26L26 32Q17 41 13 26M51 26L38 32Q47 41 51 26"/><path fill="#fff" d="M17 41Q32 46 47 40Q32 60 17 41Z"/><path stroke="none" fill="#ffbbff" d="M32 15L36 20L32 25L28 20Z"/>'
 };
 function icon(id){return '<svg class="rare54" viewBox="0 0 64 64" aria-hidden="true" stroke="#160e29" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">'+glyphs[id]+'</svg>'}
 function shape(c,d,fill,stroke,width=1){
  const path=new Path2D(d);
  if(fill){c.fillStyle=fill;c.fill(path)}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(path)}
 }
 function arc(c,r,a,b,col,w){c.beginPath();c.arc(0,0,r,a,b);c.strokeStyle=col;c.lineWidth=w;c.stroke()}
 function gem(c,x,y,n,col){
  c.save();c.translate(x,y);c.scale(n,n);
  shape(c,'M0 -1.4L1 0L0 1.4L-1 0Z',col,'#ffffff',.1);
  shape(c,'M0 -1.4L0 0L-1 0Z','#fff9');shape(c,'M0 1.4L1 0L0 0Z','#09022f99');
  c.restore();
 }
 function flare(c,x,y,r,color){
  c.save();c.translate(x,y);c.scale(r,r);
  c.fillStyle=color;c.beginPath();c.moveTo(0,-1.3);c.quadraticCurveTo(.09,-.07,1,0);
  c.quadraticCurveTo(.09,.07,0,1.3);c.quadraticCurveTo(-.09,.07,-1,0);c.quadraticCurveTo(-.09,-.07,0,-1.3);c.fill();c.restore();
 }
 function metal(c,s){
  const g=c.createLinearGradient(-63,-100,62,97);
  [s.mid,s.metal,'#fff',s.mid,s.ink,s.metal,s.glow,s.ink].forEach((a,i)=>g.addColorStop([0,.19,.24,.39,.56,.67,.8,1][i],a));
  return g;
 }
 const plate={
  volt:['M-35 -83L-7 -102L31 -93L16 -82L30 -77L1 -66L-18 -71L-8 -82Z','M-31 -83L-6 -99L22 -93L-5 -91Z','M24 -77L0 -70L-10 -73L4 -78Z'],
  fox:['M-42 -77L-27 -101L-6 -91L10 -104L40 -78L28 -66L0 -58L-21 -67Z','M-36 -78L-27 -97L-15 -83L10 -100L3 -75L-4 -67Z','M-20 -71L3 -78L30 -78L0 -64Z'],
  sun:['M-38 -80L-34 -95L-18 -87L0 -109L18 -87L34 -95L38 -80L15 -66L0 -59L-15 -66Z','M-33 -89L-15 -79L0 -103L0 -72L-15 -70Z','M2 -72L17 -82L32 -88L17 -70L0 -63L-13 -70Z'],
  void:['M-43 -79Q-17 -74 -22 -107L-6 -94L0 -78L17 -110L20 -88L44 -81L29 -63L0 -51L-29 -63Z','M-38 -78L-17 -77L-20 -100L-10 -84L0 -66L13 -99L11 -75L32 -80L0 -59Z','M-27 -70L-8 -66L0 -57L8 -66L27 -70L9 -58L0 -55L-9 -58Z']
 };
 const mask={
  volt:['M-58 -16L-35 -43L0 -34L35 -43L58 -16L29 29L0 48L-29 29Z','M-48 -17L-20 -28L-4 -9L0 33L-20 12Z','M-43 -12L-10 -5L-14 4L-33 1Z'],
  fox:['M-58 -59L-21 -36L0 -40L21 -36L58 -59L48 -9L58 12L24 33L0 55L-24 33L-58 12L-48 -9Z','M-52 -49L-27 -32L-36 -18L-1 -31L-14 12L-44 9L-27 20L0 44L-33 27L-52 11L-43 -7Z','M-43 -7Q-17 -9 -8 12Q-35 14 -43 -7Z'],
  sun:['M-64 -27L-26 -17L-33 -43L0 -24L33 -43L26 -17L64 -27L49 8L19 21L0 52L-19 21L-49 8Z','M-56 -21L-19 -10L-28 -34L0 -12L0 39L-18 12L-47 5Z','M-54 -14L-13 -2L-10 8L-37 -1Z'],
  void:['M-64 -64Q-27 -25 -22 -40L0 -28L22 -40Q27 -25 64 -64L57 -20L39 1L48 20L21 31L0 59L-21 31L-48 20L-39 1L-57 -20Z','M-57 -51L-50 -22L-22 -14L-6 8L0 49L-18 25L-37 18L-25 14L-29 1L-50 -16Z','M-39 -10L-10 -1L-13 10L-30 4Z']
 };
 function shell(s,open){
  const key=s.id+open;if(cache.has(key))return cache.get(key);
  const cv=document.createElement('canvas');cv.width=cv.height=480;
  const c=cv.getContext('2d');c.translate(240,240);c.scale(2,2);c.lineJoin='round';
  const chrome=metal(c,s),n=s.id==='volt'?9:8;
  arc(c,78,0,tau,s.ink,40);arc(c,96,0,tau,chrome,7);arc(c,58,0,tau,s.glow,3);
  const [d,a,b]=plate[s.id];
  for(let j=0;j<n;j++){
   c.save();c.rotate(tau*j/n);
   c.save();c.translate(0,4);shape(c,d,'#080819','#080819',4);c.restore();
   shape(c,d,chrome,s.ink,2);shape(c,a,s.metal);shape(c,b,s.glow);
   shape(c,'M-18 -78L-5 -86L11 -82L-1 -73Z',s.ink);
   gem(c,-2,-80,4,s.glow);c.restore();
  }
  if(!open){
   const [outline,facet,eye]=mask[s.id];
   shape(c,outline,s.ink,'#060219',8);shape(c,outline,s.ink,s.metal,3);
   for(const flip of [1,-1]){
    c.save();c.scale(flip,1);shape(c,facet,chrome,s.ink,1);
    shape(c,eye,'#fff',s.glow,3);shape(c,'M-21 15L-8 20L-2 39Z',s.mid);c.restore();
   }
   gem(c,0,-17,9,s.glow);
   if(s.id==='sun')gem(c,0,-32,14,s.metal);
  }
  cache.set(key,cv);return cv;
 }
 function draw(c,id,x,y,r,t,team,open){
  const s=F.byId.get(id);if(!s)return;
  c.save();c.translate(x,y);c.scale(r/100,r/100);
  c.drawImage(shell(s,open),-120,-120,240,240);
  if(team)for(const a of [0,Math.PI])arc(c,98,a-.38,a+.38,team,5);
  const phase=t*.001;
  c.save();c.rotate(phase);
  const count=id==='void'?4:id==='sun'?3:2;
  for(let n=0;n<count;n++){
   arc(c,59,.06,.54,s.glow,3);flare(c,59,3,9+3*Math.cos(phase*4+n),'#fff');
   if(id==='void'){arc(c,106,.15,.61,s.glow,2);flare(c,91,55,6,s.metal)}
   c.rotate(tau/count);
  }
  c.restore();
  if(!open)flare(c,0,-18,5+3*Math.cos(phase*4),'white');
  c.restore();
 }
 function goal(c,x,y,width,dir,id,t){
  const s=F.byId.get(id);if(!s||t>=1||t<0)return;
  c.save();c.translate(x,y);c.scale(width/400,dir*width/400);
  c.globalAlpha=Math.min(1,(1-t)*3);
  const u=1-(1-t)**3;
  const halo=c.createRadialGradient(0,0,1,0,0,320);halo.addColorStop(0,s.glow+'db');halo.addColorStop(.52,s.mid+'55');halo.addColorStop(1,s.ink+'00');
  c.fillStyle=halo;c.fillRect(-320,-65,640,385);
  arc(c,30+180*u,0,Math.PI,s.metal,3+6*(1-t));
  if(id==='void'){
   c.save();c.translate(0,77);c.rotate(-t*4);c.scale(.6+.4*u,.6+.4*u);
   for(let i=0;i<5;i++){
    c.rotate(tau/5);c.beginPath();c.moveTo(0,46);c.bezierCurveTo(100,36,133,-72,205,-29);
    c.strokeStyle=i%2?s.glow:s.metal;c.lineWidth=9-i;c.stroke();
   }
   c.beginPath();c.arc(0,0,48,0,tau);c.fillStyle=s.ink;c.fill();arc(c,48,0,tau,s.glow,6);c.restore();
  }
  for(let j=0;j<=12;j++){
   const a=.08+j*(Math.PI-.16)/12,dx=Math.cos(a),dy=Math.sin(a);
   const len=(156+96*((j*71)%13)/12)*u;
   c.save();c.rotate(a);
   if(id==='volt'){
    c.beginPath();c.moveTo(30,0);c.lineTo(len*.5,-9);c.lineTo(len*.42,13);c.lineTo(len,0);
    c.strokeStyle=j%2?s.glow:s.metal;c.lineWidth=5;c.stroke();
   }else if(id==='sun')shape(c,'M32 0L94 -8L'+len+' 0L94 8Z',j%2?s.metal:s.glow);
   else if(id==='fox'){
    c.translate(len,0);c.rotate(t*3+j);shape(c,'M-30 0Q-4 -29 17 0Q0 22 -30 0',j%2?s.glow:s.mid);shape(c,'M-20 0L9 -5L-6 6Z',s.metal);
   }
   c.restore();flare(c,dx*len,dy*len,5+j%4*3,s.metal);
  }
  c.restore();
 }
 window.LeuraArmor={equipped,local,draw,icon,goal};
})();
