/* Shared drop tables. Browser art is generated once per combination, then cached. */
(function(root,make){
 const api=make();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.LeuraRegalia=api;
})(globalThis,function(){
 'use strict';
 const sets=[
 {id:'lilac',name:'Лиловый сон',short:'Лиловый',ink:'#160b32',mid:'#7435df',glow:'#d394ff',hi:'#ffe3ff',metal:'#efb7ff',names:['Искры сирени','Аметист','Звёздный дождь','Четыре луча','Лунный цветок','Сердце туманности']},
 {id:'onyx',name:'Чёрное солнце',short:'Оникс',ink:'#070911',mid:'#302f3c',glow:'#ffb540',hi:'#fff2bd',metal:'#f4aa43',names:['Золотой песок','Чёрный агат','Затмение','Печать солнца','Роза ветров','Корона затмения']},
 {id:'boreal',name:'Северное сияние',short:'Сияние',ink:'#041932',mid:'#075da8',glow:'#31ffe1',hi:'#d4ffff',metal:'#84eaff',names:['Ледяная крошка','Аквамарин','Полярное небо','Кристалл','Снежинка','Крылья авроры']}
 ];
 const edges=[null,'#fcf5ff','#ff7cc6','#ae70ff','#ffc555','#4afcea','#1a1b29'];
 const types=['trail','paddle','arena','crest','crest','crest'];
 const chances=[34,26,19,15,5,1];
 const rarities=['Редкая','Эпическая','Эпическая','Редкая','Легендарная','Мифическая'];
 const items=[],boxes=[];
 for(const s of sets){
  const rewards=s.names.map((name,i)=>{
   const type=types[i],id=type+'-'+s.id+(i>2?'-'+(i-2):'');
   items.push({id,name,type,price:0,color:s.glow,rarity:rarities[i],collection:s.name,suite:s.id,
    tier:Math.max(0,i-2),seasonExclusive:'atelier-040',description:['Сверкающий след шайбы','Гранёный корпус биты','Оформление поля','Накладка на биту','Рельефная накладка','Светящаяся накладка с орбитальным сиянием'][i]+' · '+s.name});
   return {item_id:id,probability:chances[i]/100};
  });
  boxes.push({id:'set-'+s.id,name:s.name,suite:s.id,rarity:'Тематический',model:'aurora',price:0,stars:0,color:s.glow,rewards});
 }
 const byId=new Map(items.map(i=>[i.id,i])),theme=id=>sets.find(t=>t.id===id);
 const tau=Math.PI*2;
 function disc(c,x,y,r,fill,line,w=1){
  c.beginPath();c.arc(x,y,r,0,tau);
  if(fill){c.fillStyle=fill;c.fill()}
  if(line){c.lineWidth=w;c.strokeStyle=line;c.stroke()}
 }
 function linear(c,n,colors){
  const g=c.createLinearGradient(-n*.52,-n,n*.52,n);
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
 }
 function radial(c,x,y,r,a,b){
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,a);g.addColorStop(1,b);return g;
 }
 function poly(c,points,fill,stroke,width=1){
  c.beginPath();for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  c.closePath();c.fillStyle=fill;c.fill();
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
 }
 function repeat(c,n,fn){c.save();for(let i=0;i<n;i++){fn(i);c.rotate(tau/n)}c.restore()}
 function spark(c,x,y,r,col){
  c.save();c.translate(x,y);
  poly(c,[0,-r,r*.19,-r*.2,r*.76,0,r*.18,r*.16,0,r,-r*.18,r*.16,-r*.76,0,-r*.19,-r*.2],col);c.restore();
 }
 function cut(c,x,y,w,h,t){
  poly(c,[x,y-h,x+w,y,x,y+h,x-w,y],t.glow,t.hi,.8);
  poly(c,[x,y-h,x,y,x-w,y],t.hi);
  poly(c,[x,y+h,x+w,y,x,y],t.mid);
  poly(c,[x,y+h,x-w,y,x,y],t.ink+'91');
 }
 function emblem(c,t,tier){
  const chrome=linear(c,55,['#ffffff',t.metal,t.hi,t.mid,t.metal,'#ffffff']);
  c.lineJoin='round';
  if(tier===1){
   if(t.id==='lilac')repeat(c,4,()=>cut(c,0,-23,10,23,t));
   if(t.id==='onyx'){repeat(c,12,()=>poly(c,[-4,-28,0,-44,4,-28],chrome));disc(c,0,0,24,chrome,t.hi,1.5);disc(c,7,-4,18,t.ink)}
   if(t.id==='boreal'){cut(c,0,0,28,44,t);spark(c,25,-20,10,'white')}
  }else if(tier===2){
   const n=t.id==='lilac'?8:t.id==='onyx'?4:6;
   repeat(c,n,()=>{
    if(n===8){
     c.beginPath();c.moveTo(0,0);c.bezierCurveTo(-22,-29,-10,-42,0,-48);c.bezierCurveTo(10,-42,22,-29,0,0);
     c.fillStyle=linear(c,39,[t.hi,t.glow,t.mid]);c.fill();c.strokeStyle=t.hi;c.lineWidth=1;c.stroke();
    }else if(n===4){cut(c,0,-25,11,26,t);c.save();c.rotate(tau/8);cut(c,0,-25,6,12,t);c.restore()}
    else{poly(c,[-2,0,-3,-28,-14,-36,-13,-40,-3,-34,0,-52,3,-34,13,-40,14,-36,3,-28,2,0],chrome)}
   });disc(c,0,0,13,t.ink,t.metal,3);cut(c,0,0,8,11,t);
  }else if(t.id==='lilac'){
   const heart=new Path2D('M0 43 C-13 30 -54 8 -47 -20 C-43 -44 -14 -49 0 -29 C14 -49 43 -44 47 -20 C54 8 13 30 0 43Z');
   c.lineWidth=7;c.strokeStyle='#7d1ecc';c.stroke(heart);c.fillStyle=linear(c,44,['#fff3ff','#ff8dff','#aa30fd','#57049d','#ffadff']);c.fill(heart);
   c.save();c.clip(heart);
   for(const [a,b,d,e,col] of [[-50,-39,0,-29,'#ffffffac'],[0,-29,31,-43,'#ffecff80'],[31,-43,49,0,'#5e10848c'],[49,0,0,44,'#ec58ff91'],[0,44,-49,0,'#4a05897a'],[-49,0,-50,-39,'#fb89ffb0']])poly(c,[1,5,a,b,d,e],col);
   c.restore();c.lineWidth=3.5;c.strokeStyle='#ffeaff';c.stroke(heart);spark(c,-25,-25,14,'#fff');spark(c,32,1,7,'#fff');
  }else if(t.id==='onyx'){
   const crown=[-48,-29,-22,-9,0,-41,22,-9,48,-29,34,23,-34,23];
   poly(c,crown,linear(c,42,['#fff9c8','#f59b27','#fff5ac','#af5511','#ffbc29']),t.hi,2);
   poly(c,[-34,28,34,28,30,36,-30,36],chrome,t.hi);
   for(const k of [-1,1]){disc(c,k*48,-32,5,t.hi);poly(c,[k*41,-19,k*31,19,k*20,19],t.ink)}
   disc(c,0,-44,5,t.hi);cut(c,0,0,12,18,{...t,glow:'#ff9945',mid:'#d8520b'});spark(c,26,-9,10,'white');
  }else{
   for(const k of [-1,1]){
    c.save();c.scale(k,1);
    poly(c,[3,0,18,-23,49,-35,42,-5,24,8,9,10],chrome,t.hi,2);
    poly(c,[8,11,32,7,36,26,17,40],linear(c,43,[t.hi,t.glow,t.mid]),t.hi,2);
    poly(c,[7,5,38,-23,31,-6],t.mid);poly(c,[12,14,28,14,21,29],t.ink);
    c.restore();
   }cut(c,0,0,8,33,t);spark(c,-36,-26,11,'white');
  }
 }
 function validate(d){
  if(!d||typeof d!=='object'||Array.isArray(d))return null;
  const {body,accent,material,mark,turn,size}=d;
  for(const v of [body,accent])if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))return null;
  if(!['gloss','matte','carbon','chrome'].includes(material)||!['none','speed','star','bolt','orbit','cross','wing','wave'].includes(mark))return null;
  if(!Number.isInteger(turn)||turn<0||turn>359||!Number.isInteger(size)||size<50||size>112)return null;
  return {body,accent,material,mark,turn,size};
 }
 function shade(hex,k){
  return '#'+[1,3,5].map(i=>{const n=parseInt(hex.slice(i,i+2),16);return Math.round(k<0?n*(1+k):n+(255-n)*k).toString(16).padStart(2,'0')}).join('');
 }
 function insignia(c,mark,col){
  c.lineJoin='round';c.lineCap='round';c.fillStyle=c.strokeStyle=col;c.lineWidth=7;
  if(mark==='speed'){
   c.save();c.transform(1,0,-.32,1,0,0);
   for(const [x,w] of [[-33,9],[-18,14],[2,24]])c.fillRect(x,-28,w,56);c.restore();
  }else if(mark==='star'){
   const pts=[];for(let i=0;i<10;i++){let a=tau*i/10-tau/4,r=i%2?19:46;pts.push(Math.cos(a)*r,Math.sin(a)*r)}poly(c,pts,col);
  }else if(mark==='bolt')poly(c,[3,-43,32,-43,10,-8,34,-8,-19,44,-6,9,-32,9],col);
  else if(mark==='orbit'){disc(c,0,0,22,col);c.rotate(-.43);c.beginPath();c.ellipse(0,0,44,10,0,0,tau);c.lineWidth=4;c.stroke();spark(c,32,-20,10,col)}
  else if(mark==='cross'){repeat(c,4,()=>poly(c,[-8,-5,-11,-38,11,-38,8,-5],col));disc(c,0,0,10,col)}
  else if(mark==='wing'){for(const k of [-1,1]){c.save();c.scale(k,1);poly(c,[2,-7,44,-30,37,-12,8,2,31,-5,25,9,10,15,20,14,7,30],col);c.restore()}}
  else if(mark==='wave'){for(const y of [-16,0,16]){c.beginPath();c.moveTo(-34,y+5);c.bezierCurveTo(-15,y-20,12,y+20,34,y-5);c.stroke()}}
 }
 function medallion(c,gear){
  const base=byId.get(gear.paddle),jewel=byId.get(gear.crest),j=theme(jewel?.suite);
  const d=gear.design;let t=theme(base?.suite)||{ink:'#0a1021',mid:'#263952',hi:'#eefaff',glow:gear.color||'#76c9ff',metal:gear.color||'#76c9ff'};
  if(d)t={...t,mid:d.body,ink:shade(d.body,-.73),metal:d.accent,glow:d.accent,hi:shade(d.accent,.74)};
  const edge=d?.accent||edges[gear.edge]||t.metal;
  const metal=linear(c,94,['#fff',edge,t.ink,edge,'#fff',t.ink,edge,t.hi]);
  disc(c,0,2,97,t.ink,'#080918',3);disc(c,0,0,95,metal,edge,2);
  disc(c,0,0,88,t.ink,t.ink,2);
  if(d&&!base){
   disc(c,0,0,86,linear(c,86,[shade(d.body,.37),d.body,t.ink,d.body]));
   repeat(c,12,i=>{
    c.beginPath();c.arc(0,0,78,-.19,.19);c.lineWidth=i%3===0?8:3;c.strokeStyle=i%3===0?edge:t.ink;c.stroke();
    if(i%3===0){disc(c,0,-77,4.7,t.ink,t.hi,1);disc(c,0,-77,2,edge)}
   });
   disc(c,0,0,70,null,t.ink,3);
  }else repeat(c,t.id==='onyx'?12:16,i=>{
   const w=t.id==='onyx'?20:14;
   poly(c,[-w,-84,0,-88,w,-83,w-4,-67,0,-63,-w+3,-68],linear(c,82,[t.hi,t.mid,t.ink]),edge,1);
   poly(c,[-w,-84,0,-88,0,-63,-w+3,-68],t.mid);
   poly(c,[0,-88,w,-83,w-4,-67,0,-63],t.ink+'b9');
   if(t.id==='lilac')disc(c,0,-76,4.8,radial(c,-2,-78,7,'white',t.mid),t.hi,.8);
   else if(i%2===0)cut(c,0,-76,5,9,{...t,glow:edge});
   else poly(c,[-7,-82,6,-82,0,-69],edge);
  });
  disc(c,0,0,65,metal,t.ink,2);disc(c,0,0,60,radial(c,-20,-35,89,t.mid,t.ink),t.ink,3);
  if(d){
   c.save();c.beginPath();c.arc(0,0,59,0,tau);c.clip();
   if(d.material==='chrome')disc(c,0,0,60,linear(c,53,[t.ink,t.mid,t.hi,t.mid,t.ink,t.mid,t.hi]));
   if(d.material==='matte')disc(c,0,0,60,radial(c,-21,-28,95,shade(t.mid,.15),shade(t.mid,-.15)));
   if(d.material==='carbon'){
    c.rotate(.62);
    for(let i=-9;i<=9;i++)for(let j=-9;j<=9;j++){
     c.fillStyle=(i+j)%2?'#ffffff23':'#00000066';c.fillRect(i*8,j*8,(i+j)%2?7:5,7);
    }
   }
   c.restore();
  }
  disc(c,0,0,55,null,edge,1.2);
  repeat(c,36,()=>{disc(c,0,-57,1,edge)});
  c.save();
  if(d){c.rotate(d.turn*Math.PI/180);c.scale(d.size/100,d.size/100)}
  if(jewel){c.shadowColor=j.glow;c.shadowBlur=6;emblem(c,j,jewel.tier);c.shadowBlur=0}
  else if(d){c.shadowColor='#030616bc';c.shadowBlur=6;c.shadowOffsetY=3;insignia(c,d.mark,edge)}
  else {repeat(c,3,()=>{c.save();c.rotate(.3);poly(c,[-9,-13,2,-45,15,-42,4,-10],metal);c.restore()});disc(c,0,0,9,metal)}
  c.restore();if(d?.material==='matte')return;
  c.beginPath();c.arc(0,0,52,3.54,5.86);c.quadraticCurveTo(-5,-33,-48,-20);c.fillStyle='#ffffff18';c.fill();
 }
 const cache=new Map();
 function sprite(gear){
  const k=[gear.paddle,gear.crest,gear.edge,gear.color,gear.design?JSON.stringify(gear.design):''].join('/');
  if(!cache.has(k)){
   const cv=document.createElement('canvas');cv.width=cv.height=384;const ctx=cv.getContext('2d');
   ctx.translate(192,192);ctx.scale(1.9,1.9);medallion(ctx,gear);
   if(cache.size>=56)cache.delete(cache.keys().next().value);cache.set(k,cv);
  }return cache.get(k);
 }
 function draw(c,gear,x,y,r,time=0,team){
  if(!gear||(!gear.preview&&!gear.design&&!gear.edge&&!byId.has(gear.paddle)&&!byId.has(gear.crest)))return;
  c.save();c.translate(x,y);c.scale(r/100,r/100);
  const crest=byId.get(gear.crest);
  if(crest?.tier===3){
   const t=theme(crest.suite);
   disc(c,0,0,123,radial(c,0,0,123,t.glow+'ad',t.glow+'00'));
   c.save();c.rotate(time*.00065);
   repeat(c,3,()=>{c.beginPath();c.arc(0,0,107,0,.92);c.strokeStyle=t.glow;c.lineWidth=2;c.stroke();spark(c,107,0,10,t.hi)});
   c.restore();
  }
  c.drawImage(sprite(gear),-100,-100,200,200);
  if(team){
   c.lineWidth=5;c.strokeStyle=team;
   for(const a of [-1,1]){c.beginPath();c.arc(0,0,98,a*1.57-.56,a*1.57+.56);c.stroke()}
  }
  if(crest?.tier===3){
   c.rotate(-time*.0009);repeat(c,5,i=>spark(c,0,-76,6+3*Math.sin(i+time*.003),'#fff'));
  }
  c.restore();
 }
 function field(c,x,y,w,h,id){
  const t=theme(byId.get(id)?.suite);if(!t)return false;
  c.save();c.translate(x,y);c.beginPath();c.rect(0,0,w,h);c.clip();
  c.fillStyle=linear(c,w,[t.mid,t.ink,t.mid]);c.fillRect(0,0,w,h);
  c.fillStyle=radial(c,w*.5,h*.45,h*.6,t.ink,t.mid+'33');c.fillRect(0,0,w,h);
  for(let i=1;i<=45;i++){
   const u=w*((i*.618)%1),v=h*((i*.24953)%1),r=w*(.014+(i%6)*.008);
   if(t.id==='lilac'){
    disc(c,u,v,r,radial(c,u-r*.4,v-r*.5,r*1.6,'#ffeaff3e','#d583ff03'),t.glow+'42',w*.0016);
    disc(c,u-r*.35,v-r*.6,r*.11,'#ffffff88');
   }else if(t.id==='boreal'){
    c.beginPath();c.moveTo(-w*.1,h*.15+i*w*.008);c.bezierCurveTo(w*.25,h*.5,w*.5,-h*.12+i*h*.007,w*1.2,h*.2+i*w*.006);
    c.strokeStyle=i%2?'#00ffdb15':'#4fc4ff16';c.lineWidth=w*.004;c.stroke();
   }else if(i<=13)disc(c,w/2,h/2,w*(.29+i*.034),null,t.glow+'29',w*.0015);
   spark(c,u,v,r*.24,t.hi+'95');
  }
  for(const a of [0,Math.PI]){
   c.save();c.translate(w/2,h/2);c.rotate(a);c.translate(0,-h*.29);c.scale(w/450,w/450);c.globalAlpha=.38;emblem(c,t,3);c.restore();
  }
  c.restore();return true;
 }
 function trail(c,id,x,y,r,time){
  const t=theme(byId.get(id)?.suite);if(!t)return;
  spark(c,x,y,r*(.8+.2*Math.sin(time*.008)),t.hi);
  disc(c,x,y,r*.2,t.glow);
 }
 const urls=new Map();
 function icon(item){
  if(urls.has(item.id))return urls.get(item.id);
  const cv=document.createElement('canvas');cv.width=cv.height=260;const c=cv.getContext('2d'),t=theme(item.suite);
  if(item.type==='arena')field(c,0,0,260,260,item.id);
  else if(item.type==='trail'){
   c.lineCap='round';
   for(let i=0;i<3;i++){c.beginPath();c.moveTo(30,197+i*14);c.quadraticCurveTo(108,186,202-i*21,44);c.strokeStyle=i===0?t.hi:t.glow;c.lineWidth=9-i*3;c.stroke()}
   for(let i=1;i<=8;i++)spark(c,37+i*22,240-i*23+Math.sin(i*12)*45,6+i*2,t.glow);
  }else if(item.type==='crest'){c.translate(130,130);c.scale(2,2);c.shadowColor=t.glow;c.shadowBlur=11;emblem(c,t,item.tier)}
  else draw(c,{paddle:item.id},130,130,119);
  const url=cv.toDataURL();urls.set(item.id,url);return url;
 }
 function art(item){const i=byId.get(item.id);return i?'<div class="item-art regalia-art"><img alt="" src="'+icon(i)+'"></div>':''}
 function kit(id){return {paddle:'paddle-'+id,arena:'arena-'+id,trail:'trail-'+id,crest:'crest-'+id+'-3',edge:0}}
 function vault(id){
  const t=theme(id);if(!t)return '';
  const key='set-'+id;
  if(!urls.has(key))urls.set(key,sprite(kit(id)).toDataURL());
  return '<span class="relic-case" style="--shine:'+t.glow+'"><img alt="" src="'+urls.get(key)+'"></span>';
 }
 function gleam(el,id){
  const item=byId.get(id);
  if(!el||item?.tier!==3||!el.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const t=theme(item.suite);
  const a=el.getBoundingClientRect();
  const x=a.left+a.width/2,y=a.top+a.height/2;
  for(let n=0;n<16;n++){
   const mote=document.createElement('i'),angle=tau*n/16;
   const r=(n%2?108:83),dx=Math.cos(angle)*r,dy=Math.sin(angle)*r*.77;
   mote.className='prism-glint';
   Object.assign(mote.style,{left:x+'px',top:y+'px',background:n%3?t.glow:t.hi});
   document.body.append(mote);
   const done=()=>mote.remove();
   mote.animate([{transform:'translate('+dx*.36+'px,'+dy*.36+'px) scale(.1)',opacity:0},
    {opacity:1,offset:.34},{transform:'translate('+dx+'px,'+dy+'px) scale(1.3) rotate(60deg)',opacity:0}],
    {duration:540+n%3*70,easing:'ease-out'}).finished.then(done,done);
  }
 }
 return {validate,items,boxes,byId,sets,edges,draw,field,trail,art,kit,vault,gleam};
});
