(()=>{
 'use strict';
 const S=window.LeuraShots,$=id=>document.getElementById(id);
 const dialog=document.createElement('dialog');
 dialog.id='shotRoom';dialog.setAttribute('aria-labelledby','shotTitle');
 dialog.innerHTML='<header><h2 id="shotTitle">Сможешь отбить?</h2><button aria-label="Закрыть">×</button></header><div class="shotNote" role="status"></div><div class="shotStage"></div><div class="shotTools"></div>';
 document.body.append(dialog);
 const [,note,stage,tools]=dialog.children;
 let version=0,frame=0,created=null;
 const uuid=()=>crypto.randomUUID();
 const call=(path,body,key)=>window.LeuraOnline.request('/api/challenges'+path,body?{method:'POST',headers:{'Idempotency-Key':key},body}:undefined);
 function cancel(){version++;cancelAnimationFrame(frame)}
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.onclose=()=>{cancel();stage.replaceChildren();window.DaksiArena?.restoreBack()};
 function screen(label){
  cancel();stage.replaceChildren();tools.replaceChildren();note.textContent=label;
  if(!dialog.open)dialog.showModal();
  window.DaksiArena?.setBack(()=>dialog.close());
  return version;
 }
 function action(label,fn){
  const btn=document.createElement('button');btn.textContent=label;btn.onclick=fn;tools.append(btn);return btn;
 }
 function launchUrl(data){
  return window.LeuraOnline.getProfile()?.dev?location.origin+'/?challenge='+data.id:data.link;
 }
 function share(data){
  const link=launchUrl(data),v=screen('Твой гол · 3 попытки · 7 дней');
  const input=document.createElement('input');input.value=link;input.readOnly=true;input.setAttribute('aria-label','Ссылка на вызов');stage.append(input);
  action('Скопировать ссылку',async()=>{
   try{await navigator.clipboard.writeText(link);if(v===version)note.textContent='Ссылка скопирована'}
   catch{input.select();note.textContent='Выделили ссылку. Скопируй её вручную.'}
  });
  const tg=window.Telegram?.WebApp;
  if(!window.LeuraOnline.getProfile()?.dev&&tg?.openTelegramLink)action('Поделиться в Telegram',()=>tg.openTelegramLink('https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('Сможешь отбить мой гол в LEURA?')));
  action('Попробовать самому',()=>load(data.id));
 }
 function offer(m){
  const button=$('challengeGoal');
  created=null;button.hidden=!m.has_shot||!m.match_id;
  if(button.hidden)return;
  const key=uuid();
  const create=async()=>{
   if(created)return share(created);
   const v=screen('Готовим повтор гола…');
   try{
    const data=await call('',{match_id:m.match_id},key);
    if(v===version){created=data;share(data)}
   }catch(e){if(v===version){note.textContent=e.message;action('Повторить',create)}}
  };
  button.onclick=create;
 }
 function lobby(challenge,score){
  const name=challenge.creator_name;
  screen(score?'Отбито '+score.saves+' из 3 · Твой рекорд '+score.personal_best+'/3':'Удар игрока '+name);
  const info=document.createElement('p');
  info.textContent='Три попытки отбить один гол. Веди биту по нижней половине поля. Без изменения рейтинга.';
  stage.append(info);
  action(score?'Попробовать ещё':'Начать · 3 попытки',()=>play(challenge));
  for(const entry of challenge.results.slice(0,5)){
   const row=document.createElement('div');row.textContent=entry.name;
   const val=document.createElement('b');val.textContent=entry.saves+'/3';row.append(val);stage.append(row);
  }
  action('Обновить результаты',()=>load(challenge.id));
 }
 async function load(id){
  const v=screen('Загружаем удар…');
  try{const item=await call('/'+id);if(v===version)lobby(item)}
  catch(e){if(v===version){note.textContent=e.message;action('Повторить',()=>load(id))}}
 }
 function play(challenge){
  const v=screen('Подготовься'),limit=S.deadline(challenge.shot),runs=[];
  if(!limit){note.textContent='Удар недоступен';return}
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  stage.append(canvas);
  let game,trace,point,prev,acc=0,ready=0,wait=0,ptr=null;
  function reset(){
   game=S.begin(challenge.shot);trace=[];point=null;ready=96;
   note.textContent='Попытка '+(runs.length+1)+'/3 · Приготовься';
  }
  reset();
  const f=game.board;
  canvas.width=f.width;canvas.height=f.height;
  canvas.style.width='min(100%, '+((f.width/f.height)*65)+'dvh)';
  function move(e){
   if(e.pointerId!==ptr)return;
   const r=canvas.getBoundingClientRect(),lift=e.pointerType==='touch'?(window.DaksiArena?.touchLift()??42):0;
   point=[Math.round(Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*f.width),Math.round(Math.max(0,Math.min(1,(e.clientY-r.top-lift)/r.height))*f.height)];
  }
  canvas.onpointerdown=e=>{if(ptr!==null)return;ptr=e.pointerId;canvas.setPointerCapture(ptr);move(e)};
  canvas.onpointermove=move;
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{if(ptr===e.pointerId)ptr=null};
  function render(now){
   const blue={...game.blue,ally:true,own:true,slot:'blue'};
   window.DaksiArenaRenderer.draw(ctx,{W:f.width,H:f.height,field:f,court:'leura',paddles:[blue],puck:game.puck,local:blue,remote:game.red,players:{},style:{},phase:'playing',matchID:'challenge',now,reduced:true,tableLight:'night'});
  }
  function loop(now){
   if(v!==version||!dialog.open)return;
   acc+=Math.min(.065,(now-(prev??now))/1000)*120;prev=now;
   while(acc>=1){
    acc--;
    if(wait){if(!--wait){if(runs.length===3)return submit();reset()}continue}
    if(ready){if(!--ready)note.textContent='Попытка '+(runs.length+1)+'/3 · Отбей!';continue}
    let target=null;
    if(point){target=[game.tick,...point];trace.push(target);point=null}
    S.tick(game,target);
    if(game.tick>=limit||game.score.red||game.score.blue){
     runs.push(trace);wait=92;note.textContent=(S.defended(game)?'Сейв!':'Пропущено')+' · '+runs.length+'/3';
    }
   }
   render(now);frame=requestAnimationFrame(loop);
  }
  const key=uuid();
  async function submit(){
   const current=screen('Проверяем три попытки…');
   try{const data=await call('/'+challenge.id+'/result',{runs},key);if(current===version)lobby(data.challenge,data)}
   catch(e){if(current===version){note.textContent=e.message;action('Отправить ещё раз',submit)}}
  }
  frame=requestAnimationFrame(loop);
 }
 window.LeuraChallenge={offer};
 const id=new URL(location.href).searchParams.get('challenge');
 if(/^[a-f0-9]{32}$/.test(id||''))window.addEventListener('load',async()=>{
  await window.LeuraOnline.ready;
  if(!document.getElementById('game').classList.contains('active')&&!window.LeuraSocial?.expanded())load(id);
 });
})();
