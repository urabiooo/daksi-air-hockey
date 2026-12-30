(async()=>{
 'use strict';
 await window.LeuraArenaReady;
 const $=s=>document.querySelector(s),api=window.LeuraOnline,arena=window.DaksiArena;
 const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const item=id=>api.getCatalog()?.items.find(x=>x.id===id);
 const box=id=>api.getCatalog()?.boxes.find(x=>x.id===id);
 const name=r=>r.kind==='case'?'Кейс «'+(box(r.box_id)?.name||r.box_id)+'»':r.kind==='item'?item(r.item_id)?.name||'Предмет сезона':
   r.amount+(r.kind==='layrs'?' лэйров':' фрагм.');
 const art=r=>r.kind==='item'&&item(r.item_id)?window.LeuraStudio.itemArt(item(r.item_id)):
  r.kind==='case'&&box(r.box_id)?api.vaultArt(box(r.box_id)):r.kind==='layrs'?'<i class="gold55">L</i>':'<i class="gem55">◆</i>';
 const dlg=document.createElement('dialog');dlg.id='prizes55';dlg.setAttribute('aria-labelledby','title55');
 dlg.innerHTML='<header><h2 id="title55">Награды</h2><button aria-label="Закрыть">×</button></header>'+
 '<nav><button data-hall="road">Путь</button><button data-hall="day">Задания</button><button data-hall="rank">Лиги</button></nav>'+
 '<div id="note55" role="status"></div><div id="list55"></div>';
 document.body.append(dlg);
 const list=$('#list55'),note=$('#note55');
 let tab='road',pass=null,missions=null,busy=false,epoch=0;
 const button=(id,label,disabled=false)=>'<button class="claim55" data-prize="'+id+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
 function road(){
  if(!pass)return '<p>Путь недоступен. Открой игру через Telegram или обнови данные.</p>'+button('retry','Обновить');
  const p=pass,goal=p.rewards.find(r=>r.kind==='item'&&!r.claimed)||p.rewards.at(-1);
  const next=Math.min(p.level+1,p.maxLevel),focus=p.rewards.find(r=>r.unlocked&&!r.claimed)?.level||next;
  const pct=p.level===p.maxLevel?100:100*(p.xp%p.xpPerLevel)/p.xpPerLevel;
  const until=t=>new Date(t).toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
  return '<section class="sky55"><div><small>ЗВЁЗДНЫЙ ПУТЬ</small><h3>Уровень '+p.level+' / '+p.maxLevel+'</h3>'+
   '<p>'+(p.active?(p.level===p.maxLevel?'Путь пройден':'Ещё '+(p.nextLevelXP-p.xp)+' XP до уровня '+next):p.claimable?'Забери призы до '+until(p.claimUntil):'Сезон завершён')+'</p>'+
   '<progress max="100" value="'+pct+'"></progress></div><aside>'+art(goal)+'</aside>'+
   '<footer>'+goal.level+' ур. · '+escape(name(goal))+'</footer></section>'+
   '<details class="seasonTip"><summary>Как получить опыт?</summary><p>За полный наградной матч от 45 секунд получишь 50 XP, ещё 25 за победу и по 5 за каждый гол команды. Задания дают дополнительный опыт. Сезон до '+until(p.endAt)+'.</p></details><div class="guide55"><b>Дорога наград</b><button data-focus55="'+focus+'">К моему уровню ↓</button></div>'+
   '<div class="path55">'+p.rewards.map(r=>{
     const ready=r.unlocked&&!r.claimed&&p.claimable;
     return '<div class="step55 '+(r.claimed?'taken':ready?'ready':r.kind==='item'?'special':'')+'" data-level55="'+r.level+'"><i>'+r.level+'</i><div><aside>'+art(r)+'</aside><b>'+escape(name(r))+'</b>'+
       (ready?button('level-'+r.level,'Забрать'):'<small>'+(r.claimed?'Получено':!p.claimable?'Закрыто':(r.level*p.xpPerLevel-p.xp)+' XP')+'</small>')+'</div></div>';
   }).join('')+'</div>';
 }
 function day(){
  const task=(t,xp)=>{
   const ready=xp?t.ready:t.completed, prize=xp?'+'+t.xp+' XP':escape(name(t.reward));
   return '<article><small>'+prize+'</small><b>'+escape(t.description)+'</b><progress max="'+t.goal+'" value="'+t.progress+'"></progress><footer><span>'+t.progress+' / '+t.goal+'</span>'+
    button((xp?'xp-':'daily-')+t.id,t.claimed?'Получено':ready?'Забрать':'В процессе',t.claimed||!ready)+'</footer></article>';
  };
  return '<p>Учитываются наградные матчи от 45 секунд, завершённые по счёту или времени.</p><h3>Сегодня</h3>'+
   (missions?missions.tasks.map(t=>task(t,false)).join(''):button('retry','Обновить'))+
   (pass?.active?'<h3>Опыт сезона</h3>'+pass.tasks.map(t=>task(t,true)).join(''):'');
 }
 function trophies(){
  const peak=window.LeuraFlair.peak(api.getProfile());
  return '<h3>Личный рекорд · '+peak+' RP</h3><p>В каждой серии есть броня, эффект гола и эмоция. Открытые предметы остаются у тебя.</p>'+
    window.LeuraFlair.sets.map(s=>'<section class="series55" style="--series:'+s.glow+'"><canvas width="164" height="164"></canvas><div><small>'+s.rank+'</small><b>'+s.series+'</b><span>'+(peak>=s.rp?'Открыто ✓':'Ещё '+(s.rp-peak)+' RP')+'</span></div></section>').join('')+
    '<footer>'+button('armor','В Арсенал')+button('rank','Дорога лиг')+'</footer>';
 }
 function render(){
  for(const b of dlg.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.dataset.hall===tab));
  list.innerHTML=tab==='rank'?trophies():tab==='day'?day():road();
  if(tab==='rank')list.querySelectorAll('canvas').forEach((c,i)=>window.DaksiArenaRenderer.previewMallet(c.getContext('2d'),{...window.LeuraStudio.look(null,'worn'),flair:{armor:window.LeuraFlair.sets[i].id}},82,82,64,0));
 }
 async function read(){
  const rev=++epoch;
  note.textContent='';list.innerHTML='<p>Загружаем награды…</p>';
  const [a,b]=await Promise.allSettled(['/api/season-pass','/api/missions'].map(path=>api.request(path)));
  if(rev!==epoch||!dlg.open)return;
  pass=a.value;missions=b.value;render();
 }
 async function claim(key){
  if(busy)return;
  const [kind,id]=key.split('-'),u=api.getProfile();
  if(!u)return;
  const daily=kind==='daily',level=kind==='level';
  const endpoint=daily?'/api/missions/claim':level?'/api/season-pass/claim':'/api/season-pass/task';
  const body=daily?{mission_id:id}:level?{level:Number(id)}:{task_id:id};
  const cycle=daily?missions.day:pass.id+(level?'':new Date(pass.serverTime).toISOString().slice(0,10));
  busy=true;note.textContent='Получаем награду…';
  try{
   const r=await api.request(endpoint,{method:'POST',headers:{'Idempotency-Key':['hall',cycle,key,u.id].join(':')},body});
   if(daily)missions=r.missions;else pass=r.pass;
   await api.refresh().catch(()=>{});
   note.textContent='Получено · '+(r.reward.xp?r.reward.xp+' XP':r.reward.duplicate?r.reward.fragments+' фрагм.':name(r.reward));
   arena.onReward();
  }catch(e){await read();note.textContent=e.message}
  finally{busy=false;render()}
 }
 dlg.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.closest('header'))return dlg.close();
  if(b.dataset.hall){note.textContent='';tab=b.dataset.hall;render();list.scrollTop=0;return}
  if(b.dataset.focus55){list.querySelector('[data-level55="'+b.dataset.focus55+'"]')?.scrollIntoView({block:'center'});return}
  const k=b.dataset.prize;
  if(k==='retry')return void read();
  if(k==='armor'||k==='rank'){
   dlg.close();if(k==='rank')$('#homePrize46').click();
   else{api.navigate('collection');$('#armory54').click()}
  }else if(k)void claim(k);
 };
 dlg.onclose=()=>{epoch++;if(!document.querySelector('dialog[open]'))arena.restoreBack()};
 $('#hall55').onclick=()=>{
  if(busy)return;
  tab='road';pass=missions=null;dlg.showModal();arena.setBack(()=>dlg.close());list.scrollTop=0;void read();
 };
 $('#marketListings').addEventListener('click',e=>{if(e.target.closest('.empty55 button'))window.Vault42.panel('sell')});
})();
