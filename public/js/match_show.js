/* Match presentation only. All competitive numbers and frames come from the server. */
(()=>{
'use strict';
const $=id=>document.getElementById(id),TAU=Math.PI*2;
const quiet=()=>window.DaksiArena?.reducedMotion()||window.LeuraPreferences?.get().quality==='performance';
const tails=[null,'#58edff','#b68aff','#ff86ca','#ffbf44'];
const names=['Сверхновая','Чёрная дыра','Молния','Сакура','Иней','Дракон','Глитч','Пиксели'];
let pulse,own,roster={},lastWinner,practice,competition,record=null,duelId;
function paintGoal(c,x,y,width,dir,k,t){
 if(t<0||t>=1)return;
 c.save();c.translate(x,y);c.scale(width/400,width/400*dir);
 const color=['#ffd487','#b791ff','#74edff','#ff9fd6','#bdfaff','#66ffb0','#ff617d','#68eaff'][k]||'#fff';
 c.globalAlpha=Math.min(1,(1-t)*2);c.strokeStyle=c.fillStyle=color;c.lineCap='round';
 const ring=(r,w)=>{c.lineWidth=w;c.beginPath();c.arc(0,0,r,0,TAU);c.stroke();};
 const path=(pts,w)=>{c.beginPath();c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);c.lineWidth=w;c.stroke();};
 const ease=1-(1-t)**3;
 c.globalAlpha*=.85;ring(195*ease,10*(1-t)+1);
 if(k===1){
  c.translate(0,66);c.fillStyle='#050215';c.beginPath();c.arc(0,0,59,0,TAU);c.fill();ring(60,4);
  c.rotate(t*4);for(let i=0;i<5;i++){c.rotate(TAU/5);c.beginPath();c.moveTo(54,0);c.bezierCurveTo(85,-15,102,96,164,45);c.stroke();}
 }else if(k===2){
  for(let i=0;i<5;i++){const dx=i-2;path([[0,0],[dx*58,57],[dx*38,50],[dx*101,104],[dx*69,102],[dx*138,180+20*Math.sin(i+5*t)]],7-6*t);}
 }else if(k===4){
  for(let i=0;i<9;i++){c.save();c.rotate((i-4)*.36);c.scale(ease,ease);path([[0,0],[0,182]],5);for(let j of [65,117])path([[-29,j+25],[0,j],[29,j+25]],4);c.restore();}
 }else if(k===5){
  const pos=i=>[i*4.6-155,84+Math.sin(i*.104+6*t)*43];
  for(let i=0;i<64;i++){c.fillStyle=i%4?'#47dbbc':'#cefff3';c.beginPath();c.arc(...pos(i),3+i*.23,0,TAU);c.fill();}
  c.translate(...pos(63));c.rotate(-.25);c.fillStyle=color;
  const horn=new Path2D('M-28 2 L-48 -37 L-13 -21 L-20 -48 L12 -16 L47 -5 L32 9 L5 10 L34 21 L-13 25Z');
  c.fill(horn);c.fillStyle='#04142a';c.fillRect(1,-10,11,6);
  c.fillStyle='#ffde57';c.beginPath();c.arc(65,7,9+4*Math.sin(10*t),0,TAU);c.fill();
 }else for(let i=0;i<32;i++){
   const a=(i+.5)*Math.PI/32,d=(110+(i*79)%155)*ease,xx=Math.cos(a)*d,yy=Math.sin(a)*d;
   c.save();c.translate(xx,yy);c.fillStyle=i%3?color:'#f9ffff';
   if(k===3){c.rotate(t*4+i);c.beginPath();c.ellipse(0,25*t,7,14,0,0,TAU);c.fill();}
   else if(k===6)c.fillRect(Math.sin(i+16*t)*35,0,15+i%5*12,5);
   else if(k===7)c.fillRect(-6,-6,9+i%9,9+i%9);
   else path([[0,0],[xx*.32,yy*.32]],i%2?3:6);
   c.restore();
 }
 c.restore();
}
function begin(m,train,style,drill){
 const reconnect=m.reconnect&&m.match_id===duelId;
 own=m.side||'blue';duelId=m.match_id;practice=train;pulse=null;record=null;lastWinner=null;competition=!drill;
 if(!reconnect)roster=m.players||{};
 const me=window.LeuraOnline.getProfile();
 if(train)roster={blue:{name:me?.name||'Игрок',avatar_url:me?.avatar_url,rankLabel:'Тренировка',title:'Тренировка',puck:style.puckId,paddle:style.paddleId,stickers:style.stickers,finish:style.finish},red:{name:window.DaksiBrowser?.practiceLevel==='pro'?'DAKSI PRO':'DAKSI AI',rankLabel:'ИИ',puck:'puck-turbine',title:'Тренер'}};
 const duo=!!roster.blue2;
 $('game').classList.toggle('teams44',duo);
 for(const [side,label] of [[own,'Home'],[own==='blue'?'red':'blue','Away']]){
  const panel=$('pair'+label),tag=$('tag'+label);
  panel.replaceChildren();tag.replaceChildren();
  for(const [slot,player] of Object.entries(roster)){
   if(!slot.startsWith(side))continue;
   const line=document.createElement('span');
   line.textContent=player.name+(!duo&&player.rankLabel?' · '+player.rankLabel:'');
   tag.append(line);
   if(!duo)continue;
   const cell=document.createElement('div'),id=document.createElement('i');
   const name=document.createElement('b'),rank=document.createElement('small');
   const local=slot===m.slot;
   id.textContent=local?'ТЫ':slot.endsWith('2')?'02':'01';
   name.textContent=player.name;
   rank.textContent=(player.is_bot?'ИИ · ':'')+(player.rankLabel||'Игрок');
   cell.append(id,name,rank);panel.append(cell);
  }
 }
 $('boardWrap').classList.remove('match-point');
 $('best44').hidden=true;$('matchDetails').hidden=true;$('playClips').hidden=true;
 if($('clipDialog').open)closeReplay();
}
function introduce(){
 const cards=[...$('matchIntroCards').querySelectorAll('article')];
 const list=[...Object.entries(roster).filter(([k])=>k.startsWith(own)),...Object.entries(roster).filter(([k])=>!k.startsWith(own))];
 cards.forEach((card,i)=>{
  const p=list[i]?.[1];if(!p)return;
  const row=document.createElement('div');row.className='ice-kit';
  const face=document.createElement('canvas');face.width=face.height=196;row.append(face);
  const mallet=document.createElement('span');row.append(mallet);
  const shade=window.LeuraOnline?.getCatalog()?.items?.find(x=>x.id===p.paddle)?.color;
  if(/^#[0-9a-f]{6}$/i.test(shade))mallet.style.setProperty('--mallet',shade);
  card.prepend(row);
  window.LeuraPuckArt.face(face,p.puck,p.stickers||[],p.finish);
  if(!window.LeuraPreferences.get().showAvatars)card.querySelector('img')?.remove();
  if(p.is_bot)card.querySelector('.versus-side').textContent='ИИ';
  if(practice){card.querySelector('h2').textContent=p.name;card.querySelector('small').hidden=true;}
  row.dataset.rare=window.LeuraPucks.find(p.puck)?.rarity||'';
 });
}
function finishType(detail){
 if(!detail?.speed)return '';
 if(detail.banks>=2)return 'Двойной рикошет';
 if(detail.banks===1)return 'От борта';
 if(detail.corner)return 'В самый угол';
 if(detail.speed>=1850)return 'Силовой бросок';
 return 'Точный бросок';
}
function score(m,isLocal,style){
 const tied=m.score.blue===4&&m.score.red===4;
 $('boardWrap').classList.toggle('match-point',tied);
 const k=practice?(isLocal?style.finish?.[3]:4):roster[m.scorer]?.finish?.[3];
 pulse={local:isLocal,k:k||0,start:performance.now()};lastWinner=isLocal;
 const extra=finishType(m.last_goal);
 const label=$('goalCallout'),home=m.side==='red'?'red':'blue',away=home==='red'?'blue':'red';
 label.dataset.shot=tied?'Следующий гол решает':extra;
 label.dataset.score=m.score[home]+' : '+m.score[away];
 return isLocal?'ГОЛ!':'ГОЛ СОПЕРНИКА';
}
function field(c,s,now){
 const {field:f,W,H}=s;
 if(s.reduced)return;
 c.save();
 if(s.goals===8&&$('boardWrap').classList.contains('match-point')){
  c.strokeStyle='#ffbf5b';c.lineWidth=7;c.globalAlpha=.52+.19*Math.sin(now/330);
  for(const x of [f.left+4,f.right-4]){c.beginPath();c.moveTo(x,f.top);c.lineTo(x,f.bottom);c.stroke();}
 }
 c.globalAlpha=1;
 if(s.phase==='countdown'||s.phase==='ended'){
  if(pulse)paintGoal(c,W/2,pulse.local?f.top:f.bottom,f.goalRight-f.goalLeft,pulse.local?1:-1,pulse.k,(now-pulse.start)/840);
 }
 if(s.phase==='playing'&&s.ultra&&!s.stillScene&&s.court!=='neon'){
   const x=(now*.044)%(W*2)-W*.65;
   const g=c.createLinearGradient(x,0,x+W*.23,80);
   g.addColorStop(0,'#b6f8ff00');g.addColorStop(.58,'#b6f8ff0b');g.addColorStop(1,'#b6f8ff00');
   c.fillStyle=g;c.fillRect(f.left,f.top,W-2*f.left,H-2*f.top);
 }
 c.restore();
}
function finish(m){
 const metrics=m.metrics,box=$('matchDetails');box.hidden=true;
 if(!competition)return 220;
 if(metrics?.teams){
  const a=metrics.teams[own],b=metrics.teams[own==='blue'?'red':'blue'];
  const best=metrics.finishes?.filter(g=>g.side===own&&g.speed).sort((a,b)=>b.speed-a.speed)[0];
  const badge=$('best44');
  badge.hidden=!best;
  if(best){
   badge.querySelector('b').textContent=finishType(best);
   badge.querySelector('strong').textContent=Math.round(100*best.speed/window.LeuraPhysics.constants.puckMaxSpeed)+'%';
  }
  const pct=t=>t.shots?Math.round(t.onTarget*100/t.shots)+'%':'—';
  const power=t=>(t.peak/metrics.length).toFixed(2).replace('.',',');
  const team=m.replay?.slots?.length===4||m.mode?.includes('duo');
  const rows=[[team?'Мои':'Я','ИТОГИ',team?'Соперники':'Соперник'],[a.shots,'Удары',b.shots],[a.saves,'Сейвы',b.saves],[pct(a),'Точность',pct(b)],[power(a),'Макс. · полей/с',power(b)]];
  box.replaceChildren(...rows.map(row=>{
   const line=document.createElement('div');for(const v of row){const cell=document.createElement('span');cell.textContent=v;line.append(cell);}return line;
  }));
  box.hidden=false;
 }
 record=m.replay;
 $('playClips').hidden=!clipOptions();
 if(!['90','270'].includes($('game').dataset.boardRotation)&&m.reason==='goals'&&record?.clips.goal?.length>2&&!quiet()&&lastWinner!==null){
   const canvas=$('finishFilm'),frames=record.clips.goal;
   canvas.hidden=false;const id=duelId,start=performance.now(),end=frames.at(-1)[0];
   const draw=t=>{
     if(duelId!==id||t-start>=890||!$('game').classList.contains('active')){canvas.hidden=true;return;}
     renderFrame(canvas,frames,end-39+Math.min(39,(t-start)*.062),true);requestAnimationFrame(draw);
   };requestAnimationFrame(draw);return 920;
 }
 return 230;
}
let raf=0,recording,video,stream;
function renderFrame(canvas,frames,tick,winning=false){
 const f=window.LeuraModes.geometry(record.map),w=f.width,h=f.height,red=own==='red';
 if(canvas.height!==Math.round(canvas.width*h/w))canvas.height=Math.round(canvas.width*h/w);
 const ctx=canvas.getContext('2d');ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
 let i=1;while(i<frames.length-1&&frames[i][0]<tick)i++;
 const a=frames[i-1],b=frames[i],z=Math.max(0,Math.min(1,(tick-a[0])/(b[0]-a[0]||1)));
 const at=n=>a[n]+(b[n]-a[n])*z;
 const point=n=>({x:red?w-at(n):at(n),y:red?h-at(n+1):at(n+1)});
 const paddles=record.slots.map((slot,j)=>({...point(3+j*2),slot,ally:slot.startsWith(own),own:slot===own}));
 const puck=point(1);
 const label=winning?'goal':$('clipSelect').value;
 const turn=record.turns?.[label]||0;
 const faces=window.LeuraPucks.matchFaces(roster);
 const first=record.first;
 const player=first&&roster[turn%2?(first==='blue'?'red':'blue'):first];
 const puckId=player?player.puck:practice?roster.blue?.puck:faces[turn%faces.length];
 const designs=Object.values(roster).filter(p=>p.puck===puckId&&(p.stickers?.length||p.finish?.some(Boolean)));
 const design=player||(practice?roster.blue:designs[Math.floor(turn/faces.length)%designs.length]);
 window.DaksiArenaRenderer.draw(ctx,{W:w,H:h,field:f,court:'leura',tablePlayers:player?roster:null,paddles,puck,puckId,stickers:design?.stickers,finish:design?.finish,local:paddles.find(p=>p.ally),remote:paddles.find(p=>!p.ally),players:roster,style:{},phase:'playing',matchID:'clip',now:performance.now(),reduced:true,tableLight:'night'});
 ctx.fillStyle='#e2fbff';ctx.font='italic 900 29px sans-serif';ctx.fillText('LEURA   /   '+(winning?'ФИНИШ':'ПОВТОР'),48,80);
 if(winning&&tick>=frames.at(-1)[0]-9)paintGoal(ctx,w/2,lastWinner?f.top:f.bottom,f.goalRight-f.goalLeft,lastWinner?1:-1,pulse?.k||0,.48);
}
function clipOptions(){
 const options=$('clipSelect');options.replaceChildren();
 const titles={star:'Гол матча',goal:'Последний гол',power:'Самый сильный удар',save:'Лучший сейв',bank:'Гол от борта'};
 for(const [key,name] of Object.entries(titles)){
  if(record?.clips?.[key]?.length>=2)options.add(new Option(name,key));
 }
 return options.length;
}
let returnToTable=null;
function tableReplay(replay,players,onReturn){
 record=replay;roster=players;own='blue';practice=false;
 if(!clipOptions())return;
 returnToTable=onReturn;openReplay();
}
function pauseFilm(){
 cancelAnimationFrame(raf);raf=0;
 $('clipPause').textContent='▶';$('clipPause').setAttribute('aria-label','Продолжить повтор');
}
function seek(fraction){
 const frames=record.clips[$('clipSelect').value],first=frames[0][0],ticks=frames.at(-1)[0]-first;
 const f=Math.max(0,Math.min(1,fraction));
 renderFrame($('clipFilm'),frames,first+ticks*f);
 $('clipMeter').value=f;
 const seconds=t=>(t/window.LeuraPhysics.constants.tickRate).toFixed(1).replace('.',',');
 $('clipTime').textContent=seconds(ticks*f)+' / '+seconds(ticks)+' с';
}
function play(exporting=false,from=0){
 cancelAnimationFrame(raf);
 const frames=record.clips[$('clipSelect').value],start=performance.now();
 const ticks=frames.at(-1)[0]-frames[0][0];
 const rate=$('halfSpeed').checked?.5:1;
 $('clipPause').textContent='Ⅱ';$('clipPause').setAttribute('aria-label','Пауза');
 const run=t=>{
  const f=from+Math.max(0,t-start)*.001*window.LeuraPhysics.constants.tickRate*rate/Math.max(1,ticks);
  seek(f);
  if(f<1)raf=requestAnimationFrame(run);
  else{
   pauseFilm();
   if(exporting&&recording?.state==='recording')recording.stop();
  }
 };
 run(start);
}
$('clipPause').onclick=()=>{
 if(raf)return pauseFilm();
 const f=Number($('clipMeter').value);
 play(false,f>=1?0:f);
};
$('clipMeter').oninput=()=>{pauseFilm();seek(Number($('clipMeter').value));};
function lock(on){
 for(const id of ['makeClip','clipSelect','watchAgain','halfSpeed','clipPause','clipMeter'])$(id).disabled=on;
}
function closeReplay(){
 cancelAnimationFrame(raf);if(recording?.state==='recording')recording.stop();recording=null;
 if(video)URL.revokeObjectURL(video);video=null;
 stream?.getTracks().forEach(t=>t.stop());$('clipDialog').close();
 if(returnToTable){const cb=returnToTable;returnToTable=null;record=null;roster={};cb();}
 else window.DaksiArena.restoreBack();
}
$('clipDone').onclick=closeReplay;
$('clipDialog').oncancel=e=>{e.preventDefault();closeReplay();};
function openReplay(){
 $('clipDialog').showModal();window.DaksiArena.setBack(closeReplay);
 $('clipInfo').textContent='';$('saveVideo').hidden=$('sendVideo').hidden=true;lock(false);
 $('makeClip').hidden=!window.MediaRecorder||!$('clipFilm').captureStream;
 play();
}
$('playClips').onclick=openReplay;
$('watchAgain').onclick=()=>play();
$('clipSelect').onchange=()=>{$('saveVideo').hidden=$('sendVideo').hidden=true;$('clipInfo').textContent='';play();};
$('halfSpeed').onchange=()=>{
 $('saveVideo').hidden=$('sendVideo').hidden=true;$('clipInfo').textContent='';
 if(raf)play(false,Number($('clipMeter').value));
};
$('makeClip').onclick=()=>{
 const parts=[],canvas=$('clipFilm');if(video)URL.revokeObjectURL(video);
 $('saveVideo').hidden=$('sendVideo').hidden=true;
 try{
  const type=['video/mp4','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  stream=canvas.captureStream(30);recording=new MediaRecorder(stream,type?{mimeType:type}:{});
  const rec=recording;lock(true);$('clipInfo').textContent='Идёт запись…';
  rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
  rec.onstop=()=>{
    rec.stream.getTracks().forEach(t=>t.stop());
    if(!$('clipDialog').open||rec!==recording)return;
    lock(false);if(!parts.length){$('clipInfo').textContent='Устройство не смогло записать ролик.';return;}
    const file=new File(parts,['LEURA-'+$('clipSelect').value+(rec.mimeType.includes('mp4')?'.mp4':'.webm')],{type:rec.mimeType.split(';')[0]});
    video=URL.createObjectURL(file);const link=$('saveVideo');link.href=video;link.download=file.name;link.hidden=false;
    $('clipInfo').textContent='Ролик готов';
    if(navigator.canShare?.({files:[file]})){
     $('sendVideo').hidden=false;$('sendVideo').onclick=async()=>{try{await navigator.share({files:[file]});}catch{}};
    }
  };
  rec.start();play(true);
 }catch{stream?.getTracks().forEach(t=>t.stop());lock(false);$('clipInfo').textContent='Запись не поддерживается. Повтор доступен в игре.';}
};
window.LeuraShow={tableReplay,field,begin,introduce,score,finish,tails,names,paintGoal};
})();
