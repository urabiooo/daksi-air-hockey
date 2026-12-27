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
 if(window.LeuraFlair.byId.has(k))return window.LeuraArmor.goal(c,x,y,width,dir,k,t);
 c.save();c.translate(x,y);c.scale(width/400,width/400*dir);
 const color=['#ffd487','#b791ff','#74edff','#ff9fd6','#bdfaff','#66ffb0','#ff617d','#68eaff'][k]||'#fff';
 c.globalAlpha=Math.min(1,(1-t)*2);c.strokeStyle=c.fillStyle=color;c.lineCap='round';
 const ring=(r,w)=>{c.lineWidth=w;c.beginPath();c.arc(0,0,r,0,TAU);c.stroke();};
 const path=(pts,w)=>{c.beginPath();c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);c.lineWidth=w;c.stroke();};
 const ease=1-(1-t)**3;
 c.globalAlpha*=.85;ring(195*ease,10*(1-t)+1);
 // Two short waves run out along the goal line. The ice stays readable.
 for(const d of [-1,1]){
  const lead=190+230*ease;
  path([[d*190,2],[d*lead,2],[d*(lead+15),18]],10*(1-t)+1);
  for(let i=0;i<5;i++){
   const x=d*(76+i*64),y=18+(42+(i*53)%120)*ease;
   path([[x,y],[x+d*(12+i),y+18*(1-t)]],5*(1-t)+1);
  }
 }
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
 if(train)roster={blue:{name:me?.name||'Игрок',avatar_url:me?.avatar_url,rankLabel:'Тренировка',title:'Тренировка',puck:style.puckId,paddle:style.paddleId,design:style.design,crest:style.crest,edge:style.edge,flair:style.flair,stickers:style.stickers,finish:style.finish},red:{name:window.DaksiBrowser?.practiceLevel==='pro'?'DAKSI PRO':'DAKSI AI',rankLabel:'ИИ',puck:'puck-turbine',title:'Тренер'}};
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
  const mallet=document.createElement('canvas');mallet.width=mallet.height=160;mallet.className='paddle52';
  const skin=p.paddle&&p.paddle!=='paddle-ion'?window.LeuraOnline?.getCatalog()?.items?.find(i=>i.id===p.paddle):null;
  window.DaksiArenaRenderer.preview(mallet,'paddle',{flair:p.flair,design:p.design,edge:p.edge,crest:p.crest,paddle:p.paddle||'paddle-ion',color:skin?.color||(card.classList.contains('rival')?'#ff8574':'#63ecff')});
  row.append(mallet);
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
 const actor=roster[m.scorer]||roster[isLocal?own:own==='blue'?'red':'blue'];
 const k=practice?(isLocal?style.flair?.goal||style.finish?.[3]:4):actor?.flair?.goal||actor?.finish?.[3];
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
function podium(result,m,training){
 const modal=$('resultModal'),rank=$('resultRank'),r=m.record;
 modal.dataset.outcome=m.void?'void':result.draw?'draw':result.win?'win':'loss';
 modal.dataset.promotion='';
 const line=modal.querySelector('.eyebrow');
 line.textContent=m.void?'Матч завершён':training?'Тренировка':m.friendly?'С друзьями':window.LeuraModes.get(m.mode).ranked?'Рейтинговый матч':'Без рейтинга';
 if(result.win&&!m.void&&competition&&m.reason==='goals'){
  if(result.red===0)line.textContent+=' · ВСУХУЮ';
  else if(result.red===4)line.textContent+=' · РЕШАЮЩИЙ ГОЛ';
  window.DaksiArena?.crowd?.('win');
 }
 if(!r||rank.hidden||!window.LeuraModes.get(m.mode).ranked||!Number.isFinite(r.ratingAfter))return;
 const prev=window.LeuraRanks.rank(r.ratingBefore),next=window.LeuraRanks.rank(r.ratingAfter);
 const league=next.tierIndex>prev.tierIndex,promoted=next.stageOrdinal>prev.stageOrdinal;
 modal.dataset.promotion=league?'league':promoted?'stage':'';
 rank.style.setProperty('--progress52',100*next.progress+'%');
 rank.style.setProperty('--rank52',next.color);
 const mark=document.createElement('span');
 mark.className='level52';mark.innerHTML=window.LeuraCompetitive.emblem(next);
 const label=document.createElement('b'),meter=document.createElement('div'),target=document.createElement('span');
 label.textContent=league?'Новая лига!':promoted?'Новая ступень':next.stageOrdinal<prev.stageOrdinal?'Смена ступени':'Моя лига';
 target.textContent=next.maxRank?'Высшая ступень':'До следующей ступени '+(next.nextRating-r.ratingAfter)+' RP';
 target.className='target52';meter.className='meter52';meter.append(document.createElement('i'));
 rank.querySelector('small').textContent='+'+r.reward+' лэйров';
 rank.prepend(mark,label);rank.append(meter,target);rank.classList.add('progress52');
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
 if(!winning){
  const cue=cueFor(label,frames),near=Math.abs(tick-cue.tick);
  // Reconstruct the trail solely from the recorded positions, including on seek.
  ctx.save();
  ctx.beginPath();ctx.rect(f.left,f.top,f.right-f.left,f.bottom-f.top);ctx.clip();
  const color=label==='save'?'#65f4ff':'#ddff72';
  if(!quiet()){
   ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=color;
   let previous=null;
   for(const row of frames){
    const age=tick-row[0];if(age>52||age<0)continue;
    const px=red?w-row[1]:row[1],py=red?h-row[2]:row[2];
    if(previous){
     ctx.globalAlpha=.76*(1-age/53);ctx.lineWidth=7+6*(1-age/53);
     ctx.beginPath();ctx.moveTo(previous.x,previous.y);ctx.lineTo(px,py);ctx.stroke();
    }
    previous={x:px,y:py};
   }
   if(previous){
    ctx.globalAlpha=.84;ctx.lineWidth=10;ctx.beginPath();ctx.moveTo(previous.x,previous.y);ctx.lineTo(puck.x,puck.y);ctx.stroke();
   }
  }
  ctx.restore();
  if(near<=11){
   ctx.save();ctx.globalAlpha=1-near/12;ctx.strokeStyle=color;ctx.lineWidth=6;
   ctx.beginPath();ctx.arc(puck.x,puck.y,60+(quiet()?0:near*2.6),0,TAU);ctx.stroke();
   ctx.restore();
  }
  const header=label==='save'?'СЕЙВ':label==='power'?'УДАР':cue.banks>1?'ДВОЙНОЙ РИКОШЕТ':cue.banks?'ОТ БОРТА':'ГОЛ';
  ctx.save();ctx.scale(w/1000,1);
  ctx.font='italic 900 33px sans-serif';ctx.fillStyle=color;
  ctx.fillText('LEURA   /   '+header,46,56);
  if(cue.speed){
   ctx.textAlign='right';ctx.fillStyle='#fff';
   ctx.fillText(Math.round(cue.speed*100/window.LeuraPhysics.constants.puckMaxSpeed)+'%  '+(label==='save'?'ДО СЕЙВА':'СИЛА УДАРА'),954,56);
  }
  ctx.restore();
 }else{
  ctx.fillStyle='#e2fbff';ctx.font='italic 900 29px sans-serif';ctx.fillText('LEURA   /   ФИНИШ',48,80);
 }
 if(winning&&tick>=frames.at(-1)[0]-9)paintGoal(ctx,w/2,lastWinner?f.top:f.bottom,f.goalRight-f.goalLeft,lastWinner?1:-1,pulse?.k||0,.48);
}
function cueFor(key,frames){
 const cue=record.marks?.[key]||(key==='star'&&['goal','bank'].map(k=>record.turns?.[k]===record.turns?.star&&record.marks?.[k]).find(Boolean));
 const last=frames.at(-1)[0],first=frames[0][0];
 const tick=cue?.tick??last;
 return {...cue,tick:tick<first||tick>last?last:tick};
}
function syncCue(){
 const key=$('clipSelect').value,frames=record.clips[key];
 const cue=cueFor(key,frames),first=frames[0][0],ticks=frames.at(-1)[0]-first;
 const at=(cue.tick-first)/Math.max(1,ticks);
 const text=key==='power'?'Удар':key==='save'?'Сейв':key==='bank'&&at<1?'Отскок':'Гол';
 $('clipCue').textContent=text+' · '+((cue.tick-first)/window.LeuraPhysics.constants.tickRate).toFixed(2).replace('.',',')+' с';
 $('clipCue').onclick=()=>{pauseFilm();seek(at);};
 $('meterWrap53').style.setProperty('--cue53',100*at+'%');
}
function clipOptions(){
 const options=$('clipSelect');options.replaceChildren();
 const titles={star:'Гол матча',goal:'Последний гол',power:'Самый сильный удар',save:'Лучший сейв',bank:'Гол от борта'};
 for(const [key,name] of Object.entries(titles)){
  if(record?.clips?.[key]?.length>=2)options.add(new Option(name,key));
 }
 if(options.length){
  const best=['star','bank','goal'].find(k=>record.clips[k]?.length>1&&record.turns?.[k]===record.featured);
  if(best){
   options.value=best;
   if(best!=='star')options.selectedOptions[0].textContent='Гол матча'+(best==='bank'?' · от борта':'');
  }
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
 $('clipPause').textContent='▶︎';$('clipPause').setAttribute('aria-label','Продолжить повтор');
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
 const focus=cueFor($('clipSelect').value,frames).tick-frames[0][0];
 // Stretch only the neighbourhood of the event. Convert through the
 // playback clock so scrubbing stays on the actual simulation tick.
 const lo=Math.max(0,focus-25),hi=Math.min(ticks,focus+16);
 const stretch=$('halfSpeed').checked||quiet()?0:1.75;
 const slow=$('halfSpeed').checked?2:1;
 const startAt=ticks*from+stretch*Math.max(0,Math.min(hi,ticks*from)-lo);
 $('clipPause').textContent='Ⅱ';$('clipPause').setAttribute('aria-label','Пауза');
 const run=t=>{
  const played=startAt+Math.max(0,t-start)*.001*window.LeuraPhysics.constants.tickRate/slow;
  const tick=played-stretch*Math.min(hi-lo,Math.max(0,played-lo)/(1+stretch));
  const f=tick/Math.max(1,ticks);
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
 for(const id of ['makeClip','clipSelect','watchAgain','halfSpeed','clipPause','clipMeter','clipCue'])$(id).disabled=on;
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
 syncCue();$('clipDialog').showModal();window.DaksiArena.setBack(closeReplay);
 $('clipInfo').textContent='';$('saveVideo').hidden=$('sendVideo').hidden=true;lock(false);
 $('makeClip').hidden=!window.MediaRecorder||!$('clipFilm').captureStream;
 play();
}
$('playClips').onclick=openReplay;
$('watchAgain').onclick=()=>play();
$('clipSelect').onchange=()=>{syncCue();$('saveVideo').hidden=$('sendVideo').hidden=true;$('clipInfo').textContent='';play();};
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
window.LeuraShow={podium,tableReplay,field,begin,introduce,score,finish,tails,names,paintGoal};
})();

// A small, fixed, language-independent set. Only the key traverses the wire.
// The puck and its controls never live inside a popover or focus trap.
(()=>{
 'use strict';
 const {reactions,reactionDelay}=window.LeuraModes;
 const labels={fire:'Огонь',heart:'Сердце',laugh:'Смех',wow:'Вот это да!',star:'Круто!',gg:'GG · Хорошая игра'};
 const art={
  fire:'<path fill="#ff642d" d="M25 2Q43 10 39 27L48 19Q63 43 46 55Q30 66 13 54Q1 42 17 20L19 30Q29 19 25 2Z"/><path stroke="none" fill="#ffdc54" d="M31 24Q45 40 35 45L45 39Q49 57 32 57Q15 57 18 42L24 45Z"/>',
  heart:'<path fill="#ff477b" d="M32 56Q2 36 4 21C6 6 25 4 32 18C41 3 59 8 60 22Q60 37 32 56Z"/><path fill="none" stroke="#ffe2f2" stroke-width="5" d="M12 23Q12 16 19 16"/>',
  laugh:'<circle cx="32" cy="31" r="26" fill="#ffda59"/><path fill="none" d="M14 24L22 20L26 25M38 25L43 20L51 24"/><path fill="#391b3b" d="M15 31Q31 36 49 31Q45 51 32 51Q19 50 15 31"/><path stroke="none" fill="#ff6393" d="M23 45Q32 37 41 45Q32 55 23 45"/><path fill="#56dcff" d="M8 26Q-1 35 7 39Q17 40 8 26M56 26Q46 40 57 39Q65 37 56 26"/>',
  wow:'<circle cx="32" cy="32" r="26" fill="#ffd056"/><g fill="#fff"><ellipse cx="22" cy="25" rx="8" ry="10"/><ellipse cx="42" cy="25" rx="8" ry="10"/></g><path d="M23 25v3m18-3v3" stroke-width="6"/><ellipse cx="32" cy="45" rx="6" ry="8" fill="#492853"/>',
  star:'<path fill="#bdff46" d="M31 3L41 20L61 24L47 39L49 59L31 50L13 59L16 38L3 24L23 20Z"/><path fill="none" d="M23 29v4m17-4v4M25 39Q32 46 39 39"/>',
  gg:'<path fill="#8f74ff" d="M3 16L56 8L61 46L40 49L28 60L25 51L7 53Z"/><path d="M26 25Q14 19 15 33T28 39L28 32H23M48 22Q35 16 37 31T50 36L49 29H45" stroke="#fff" stroke-width="5" fill="none"/>',
  menu:'<circle cx="32" cy="32" r="25" fill="none"/><path d="M22 24v4m20-4v4m-21 9q11 14 22 0" fill="none" stroke-width="5"/>'
 };
 const extra=k=>typeof k==='string'&&k.startsWith('badge-')&&window.LeuraFlair.byId.get(k.slice(6));
 for(const set of window.LeuraFlair.sets)labels['badge-'+set.id]=set.emote;
 const icon=k=>extra(k)?window.LeuraArmor.icon(extra(k).id):'<svg aria-hidden="true" viewBox="0 0 64 64" stroke="'+(k==='menu'?'currentColor':'#11162d')+'" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">'+art[k]+'</svg>';
 function attach(host,seat,send){
  const node=document.createElement('div');
  node.className='emote52';node.dataset.controller=seat;node.hidden=true;
  const title=seat==='red'?'Эмоции красного':seat==='blue'?'Эмоции синего':'Эмоции';
  node.innerHTML='<button class="emoteOpen" aria-expanded="false" aria-label="'+title+'">'+icon('menu')+'</button>'+
   '<div class="emotePicker" role="group" aria-label="Выбери эмоцию" hidden>'+
   reactions.map(k=>'<button aria-label="'+labels[k]+'" title="'+labels[k]+'" data-emote="'+k+'">'+icon(k)+'</button>').join('')+'</div>';
  host.append(node);
  const trigger=node.firstChild,picker=node.lastChild;
  let timeout,cool,bonus;
  function close(){
   clearTimeout(timeout);picker.hidden=true;trigger.setAttribute('aria-expanded','false');
  }
  trigger.onclick=()=>{
   if(!picker.hidden)return close();
   picker.hidden=false;trigger.setAttribute('aria-expanded','true');
   timeout=setTimeout(close,4200);
  };
  picker.onclick=e=>{
   const key=e.target.closest('button')?.dataset.emote;
   if(!key||(!reactions.includes(key)&&key!==bonus)||trigger.disabled)return;
   close();
   if(!send(key))return;
   trigger.disabled=true;cool=setTimeout(()=>trigger.disabled=false,reactionDelay);
  };
  // Mobile WebViews need not synthesize a click for a second touch.
  // Handle that finger directly, without stealing the rink's pointer capture.
  node.addEventListener('pointerdown',e=>{
   const button=e.target.closest('button');
   if(button&&e.pointerType==='touch'&&!e.isPrimary){
    e.preventDefault();button.click();
   }
  });
  node.onkeydown=e=>{if(e.key==='Escape'){close();trigger.focus();e.preventDefault();e.stopPropagation()}};
  host.addEventListener('pointerdown',e=>{if(!node.contains(e.target)&&!picker.hidden)close()});
  return (on,emote)=>{
   picker.querySelector('.bonus54')?.remove();bonus=null;
   if(on&&window.LeuraFlair.byId.has(emote)){
    bonus='badge-'+emote;
    const btn=document.createElement('button');
    btn.className='bonus54';btn.dataset.emote=bonus;btn.setAttribute('aria-label',labels[bonus]);
    btn.style.setProperty('--ink54',extra(bonus).glow);btn.innerHTML=icon(bonus);picker.append(btn);
   }
   close();clearTimeout(cool);trigger.disabled=false;node.hidden=!on;
  };
 }
 function bubble(host,key,place,who){
  if(!reactions.includes(key)&&!extra(key))return;
  host.querySelector('.emoteBubble[data-place="'+place+'"]')?.remove();
  const el=document.createElement('div');
  el.className='emoteBubble';el.dataset.place=place;el.role='status';
  el.innerHTML=icon(key)+'<b></b>';
  el.lastChild.textContent=who;el.setAttribute('aria-label',who+' · '+labels[key]);
  host.append(el);setTimeout(()=>el.remove(),1750);
 }
 function clear(host){host.querySelectorAll('.emoteBubble').forEach(el=>el.remove())}
 const table=document.getElementById('tableBoard'),field=document.getElementById('boardWrap');
 const seats=['red','blue'].map(side=>attach(table,side,key=>{
  bubble(table,key,side,side==='red'?'Красный':'Синий');return true;
 }));
 const toggle=document.getElementById('reactionToggle');
 toggle.addEventListener('change',()=>{if(!toggle.checked)clear(field)});
 let send=null,players={},mySlot='',reply,botAllowed=0;
 const show=attach(field,'self',key=>send?.(key));
 function receive(slot,key){
  if(!send||!toggle.checked||!players[slot]||slot===mySlot||document.hidden)return;
  const ally=window.LeuraModes.team(slot)===window.LeuraModes.team(mySlot);
  bubble(field,key,ally?'mate':slot.endsWith('2')?'away2':'away',players[slot].is_bot?'ИИ':players[slot].name);
 }
 function begin(m,transmit,train){
  stop();
  players=m.players||{};mySlot=m.slot||m.side||'blue';
  send=key=>{
   if(!transmit(key))return false;
   bubble(field,key,'self','Ты');
   if(train&&toggle.checked&&performance.now()>=botAllowed){
    botAllowed=performance.now()+12000;
    reply=setTimeout(()=>{if(send&&toggle.checked&&!document.hidden)bubble(field,key==='gg'?'gg':'star','away','ИИ')},860);
   }
   return true;
  };
  show(true,train?window.LeuraArmor.equipped()?.emote:players[mySlot]?.flair?.emote);
 }
 function stop(){send=null;players={};show(false);clear(field);clearTimeout(reply);botAllowed=0}
 window.LeuraEmotes={begin,receive,stop,table(on){clear(table);seats.forEach(f=>f(on,window.LeuraArmor.equipped()?.emote))}};
})();
