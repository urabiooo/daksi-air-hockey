/* One page of gear at a time. Preserve position on equip or account refresh. */
(()=>{
 const pages=new WeakMap();
 function paginate(grid,filters){
  const cards=[...grid.querySelectorAll(':scope > .shop-card')],key=JSON.stringify(filters);
  let page=pages.get(grid);
  if(!page){
   const bar=document.createElement('div');
   bar.className='gear-pages';
   bar.innerHTML='<button aria-label="Предыдущая страница">←</button><span aria-live="polite"></span><button aria-label="Следующая страница">→</button>';
   grid.before(bar);
   page={bar,index:0};pages.set(grid,page);
  }
  if(page.key!==key){page.index=0;page.key=key}
  const size=12,count=Math.ceil(cards.length/size),[prev,label,next]=page.bar.children;
  function show(n){
   page.index=Math.max(0,Math.min(count-1,n));
   const start=page.index*size;
   cards.forEach((card,i)=>card.hidden=i<start||i>=start+size);
   page.bar.hidden=!cards.length;
   label.textContent=(start+1)+'–'+Math.min(start+size,cards.length)+' из '+cards.length;
   prev.disabled=!page.index;next.disabled=page.index>=count-1;
  }
  prev.onclick=()=>show(page.index-1);next.onclick=()=>show(page.index+1);
  show(page.index);
 }
 window.LeuraHub={paginate};
 const picker=document.getElementById('clubModePicker'),button=document.getElementById('changeFormat');
 const dialog=document.createElement('dialog');
 dialog.id='chooseArena';dialog.setAttribute('aria-labelledby','chooseTitle');
 dialog.innerHTML='<header><h2 id="chooseTitle">Выбери режим</h2><button aria-label="Закрыть">×</button></header>';
 document.body.append(dialog);
 const placeholder=document.createComment('arena picker');
 picker.before(placeholder);
 const close=()=>{picker.open=false;if(dialog.open)dialog.close()};
 dialog.querySelector('button').onclick=close;
 dialog.addEventListener('click',e=>{if(e.target.closest('[data-arena-mode]'))close()});
 dialog.onclose=()=>{
  picker.open=false;placeholder.after(picker);button.focus({preventScroll:true});
  window.DaksiArena?.restoreBack();
 };
 picker.addEventListener('toggle',()=>{
  if(!picker.open)return close();
  if(dialog.open)return;
  dialog.append(picker);dialog.showModal();
  window.DaksiArena?.setBack(close);
  picker.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
 });
})();

// Simultaneous two-player table. Both players share the same 120 Hz match. No socket,
// practice receipts, profile changes, or ranked results are created here.
(()=>{
 'use strict';
 const $=id=>document.getElementById(id),P=window.LeuraPhysics,dialog=$('table51');
 const board=$('tableBoard'),canvas=$('tableIce'),ctx=canvas.getContext('2d',{alpha:false});
 const setup=$('tableSetup'),menu=$('tableMenu'),cue=$('tableCue');
 const sides=['blue','red'],labels={blue:'Синий',red:'Красный'};
 const hands=new Map(),choice={blue:0,red:1},seats={};
 let inputBox,mode='closed',limit=5,faces=[],gear,first='blue',match,frame=0,last=0,rotated=false;
 let preferences,unsubscribe,wins,lastGoal,best,round=0;
 const arena=()=>window.DaksiArena;
 const bridge=()=>window.LeuraTelegramBridge;
 function listFaces(){
  const profile=window.LeuraOnline?.getProfile(),practice=arena().getPracticeState();
  const owned=profile?.owned||profile?.inventory||practice.inventory;
  const ids=new Set([(profile?.equipped||practice.equipped)?.puck,window.LeuraPucks.starter,
    ...owned,'puck-fox','puck-moon']);
  return [...ids].map(id=>window.LeuraPucks.find(id)).filter(Boolean).map(item=>{
   const style=window.LeuraStudio.look(item,'worn');
   return {name:item.name,puck:item.id,stickers:style.stickers,finish:style.finish};
  });
 }
 function choose(side,step){
  const n=faces.length,i=choice[side]=(choice[side]+step+n)%n,face=faces[i],seat=seats[side];
  seat.querySelector('b').textContent=face.name;
  seat.querySelector('small').textContent=(i+1)+' / '+n;
  window.LeuraPuckArt.face(seat.querySelector('canvas'),face.puck,face.stickers,face.finish);
 }
 for(const side of sides){
  const node=seats[side]=dialog.querySelector('[data-seat='+side+']');
  node.innerHTML='<span>'+labels[side]+' · Выбери шайбу</span><div><button aria-label="Предыдущая шайба">‹</button><canvas width="288" height="288"></canvas><button aria-label="Следующая шайба">›</button></div><div><b></b><small></small></div>';
  const buttons=node.querySelectorAll('button');
  buttons.forEach((b,i)=>b.onclick=()=>choose(side,i?1:-1));
 }
 const limits=dialog.querySelectorAll('[data-limit]');
 for(const b of limits)b.onclick=()=>{
  limit=Number(b.dataset.limit);
  for(const other of limits)other.setAttribute('aria-pressed',String(b===other));
 };
 function release(id){
  hands.delete(id);
  if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
 }
 function clearTouches(){
  for(const id of hands.keys())release(id);
 }
 function halt(){
  arena()?.hush?.();window.LeuraEmotes?.table(false);
  cancelAnimationFrame(frame);frame=0;clearTouches();
 }
 function back(){
  if(mode==='play')pause();
  else if(mode==='pause')resume();
  else close();
 }
 function close(){
  halt();mode='closed';unsubscribe?.();unsubscribe=null;
  bridge()?.setPlaying(false);
  if(dialog.open)dialog.close();
  arena().restoreBack();window.DaksiArenaRenderer.reset(ctx);
  match=gear=best=null;
 }
 function prepare(){
  halt();mode='setup';setup.hidden=false;menu.hidden=board.hidden=true;
  bridge()?.setPlaying(false);bridge()?.setBack(back);
  for(const side of sides)choose(side,0);
 }
 $('tableOpen').onclick=()=>{
  if(dialog.open||!arena()||$('game').classList.contains('active'))return;
  faces=listFaces();choice.blue=0;choice.red=1;
  wins={blue:0,red:0};first=Math.random()<.5?'blue':'red';
  prepare();dialog.showModal();
  unsubscribe=bridge()?.onVisibility(active=>{if(!active)pause()});
 };
 window.addEventListener('pagehide',pause);
 window.addEventListener('blur',pause);
 dialog.oncancel=e=>{e.preventDefault();back()};
 $('tableExit').onclick=$('tableLeave').onclick=close;
 $('tableChange').onclick=prepare;
 function size(){
  if(!dialog.open||board.hidden)return;
  const {clientWidth:w,clientHeight:h}=$('tableSafe');
  if(!w||!h)return;
  const sideways=w>h;
  if(sideways!==rotated)clearTouches();
  inputBox=null;rotated=sideways;
  const cw=rotated?h:w,ch=rotated?w:h;
  // Keep the puck round when a short screen has extra width.
  const width=Math.min(cw,ch*match.board.width/match.board.height);
  board.style.width=width+'px';
  board.style.height=width*match.board.height/match.board.width+'px';
  board.style.transform='translate(-50%,-50%) rotate('+(rotated?90:0)+'deg)';
  const pixels=Math.max(1,Math.min(preferences.quality==='performance'?580:1000,Math.round(width*devicePixelRatio)));
  if(canvas.width!==pixels){
   canvas.width=pixels;canvas.height=Math.round(pixels*match.board.height/match.board.width);
  }
  if(mode!=='play')draw(performance.now());
 }
 new ResizeObserver(size).observe($('tableSafe'));
 function pointer(e){
  if(mode!=='play')return;
  const start=e.type==='pointerdown';
  if(!start&&!hands.has(e.pointerId))return;
  e.preventDefault();
  if(start||!inputBox)inputBox=canvas.getBoundingClientRect();
  const box=inputBox;
  const u=(e.clientX-box.left)/box.width,v=(e.clientY-box.top)/box.height;
  const x=(rotated?v:u)*match.board.width,y=(rotated?1-u:v)*match.board.height;
  if(start){
   const side=y<match.board.height/2?'red':'blue';
   if([...hands.values()].includes(side))return;
   canvas.setPointerCapture(e.pointerId);hands.set(e.pointerId,side);
  }
  // Physics limits each target to its own half, even when fingers cross.
  const side=hands.get(e.pointerId);
  P.input(match,side,{seq:match[side].seq+1,x,y});
 }
 canvas.onpointerdown=canvas.onpointermove=pointer;
 canvas.onpointercancel=canvas.onpointerup=canvas.onlostpointercapture=e=>release(e.pointerId);
 canvas.oncontextmenu=e=>e.preventDefault();
 function start(){
  const seed=Math.floor(Math.random()*0x7ffffffe)+1;
  match=P.createMatch({id:'table-'+(++round),seed,mode:'casual',goalLimit:limit,unlimited:true,countdown:3});
  window.LeuraHighlights.attach(match,match.board,P.keys(match));
  gear=Object.fromEntries(sides.map(side=>[side,{...faces[choice[side]],flair:window.LeuraArmor.equipped(),badge:seats[side].querySelector('canvas')} ]));
  preferences=window.LeuraPreferences.get();lastGoal=best=null;
  setup.hidden=menu.hidden=true;board.hidden=false;
  mode='play';size();scoreboard();resume();
 }
 function resume(){
  window.LeuraEmotes?.table(true);
  mode='play';menu.hidden=true;bridge()?.setPlaying(true);bridge()?.setBack(back);
  arena().unlockAudio();last=performance.now();
  cancelAnimationFrame(frame);frame=requestAnimationFrame(loop);
 }
 function pause(){
  if(mode!=='play')return;
  halt();mode='pause';
  for(const side of sides){
   const p=match[side];p.targetX=p.x;p.targetY=p.y;
  }
  showMenu(false);
 }
 $('tablePause').onclick=pause;$('tableResume').onclick=resume;
 $('tableStart').onclick=start;
 $('tableAgain').onclick=()=>{first=first==='blue'?'red':'blue';start()};
 function showMenu(done){
  $('tableTitle').textContent=done?labels[match.winner]+' победил':'Пауза';
  $('tableTitle').dataset.winner=done?match.winner:'';
  const score=$('tableScore').children;
  score[0].textContent=match.score.blue;score[2].textContent=match.score.red;
  score[1].textContent='До '+limit+' голов';
  const stats=$('tableStats'),teams=match.observer.report().teams;
  stats.replaceChildren();
  for(const [a,title,b] of [[teams.blue.shots,'Удары',teams.red.shots],[teams.blue.saves,'Сейвы',teams.red.saves],[wins.blue,'Победы в серии',wins.red]]){
   for(const v of [a,title,b]){
    const cell=document.createElement('span');cell.textContent=v;stats.append(cell);
   }
  }
  $('tableAgain').hidden=$('tableChange').hidden=!done;
  $('tableReplay').hidden=!done||!best;
  $('tableResume').hidden=done;
  menu.hidden=false;
 }
 function scoreboard(){
  $('tableRed').textContent=match.score.red;$('tableBlue').textContent=match.score.blue;
 }
 function goal(event,now){
  scoreboard();lastGoal={time:now,side:event.side};
  const replay=match.observer.replay(),shot=match.lastGoal;
  const value=shot.speed+(shot.corner?350:0)+Math.min(shot.banks,2)*550;
  if(replay.clips.goal?.length>1&&(!best||value>best.value)){
   best={value,frames:replay.clips.goal,turn:replay.turns.goal};
  }
  arena().onGoal(true);
 }
 $('tableReplay').onclick=()=>{
  const replay=match.observer.replay();
  window.LeuraShow.tableReplay({...replay,first,clips:{star:best.frames,...replay.clips},
   turns:{star:best.turn,...replay.turns}},gear,()=>bridge()?.setBack(back));
 };
 function draw(now){
  const m=match,b=m.board;
  const index=m.phase==='ended'?m.goalSequence-1:m.goalSequence;
  const face=gear[index%2?(first==='blue'?'red':'blue'):first];
  const reduced=arena().reducedMotion()||preferences.quality==='performance';
  ctx.setTransform(canvas.width/b.width,0,0,canvas.height/b.height,0,0);
  window.DaksiArenaRenderer.draw(ctx,{field:b,W:b.width,H:b.height,puck:m.puck,local:m.blue,remote:m.red,
    puckId:face.puck,stickers:face.stickers,finish:face.finish,phase:m.phase,matchID:m.id,now,
    tablePlayers:gear,court:'leura',style:{},tableLight:'night',highContrast:preferences.highContrast,
    impactSeq:m.impactSeq,impactIntensity:m.impactIntensity,impact:{x:m.impactX,y:m.impactY},
    contact:m.lastSave===m.impactSeq?'save':m.contactKind,reduced,stillScene:preferences.quietCourt});
  if(lastGoal&&!reduced&&!preferences.quietCourt&&now-lastGoal.time<840){
   const top=lastGoal.side==='blue';
   window.LeuraShow.paintGoal(ctx,b.width/2,top?b.top:b.bottom,b.goalRight-b.goalLeft,top?1:-1,
    gear[lastGoal.side].flair?.goal||gear[lastGoal.side].finish?.[3]||0,(now-lastGoal.time)/840);
  }
  const message=m.phase==='countdown'?(lastGoal?labels[lastGoal.side]+' · Гол!':String(Math.ceil(m.countdownTicks/P.constants.tickRate))):'';
  if(!message){if(!cue.hidden)cue.hidden=true;}
  else if(cue.hidden||cue.firstChild.textContent!==message){
   cue.hidden=false;cue.dataset.side=lastGoal?.side||'';
   for(const s of cue.children)s.textContent=message;
  }
 }
 function loop(now){
  if(mode!=='play')return;
  const seq=match.impactSeq;
  const events=P.step(match,(now-last)/1000);last=now;
  for(const event of events){
   if(event.type==='goal')goal(event,now);
   if(event.type==='result'){
    halt();arena().crowd('win');mode='ended';wins[match.winner]++;bridge()?.setPlaying(false);
    draw(now);showMenu(true);return;
   }
  }
  if(seq!==match.impactSeq&&match.phase==='playing'){
   if(match.lastSave===match.impactSeq)arena().crowd('save');
   arena().onImpact(match.impactIntensity,match.lastSave===match.impactSeq?'save':match.contactKind,!!match.contactSlot);
  }
  draw(now);frame=requestAnimationFrame(loop);
 }
})();
